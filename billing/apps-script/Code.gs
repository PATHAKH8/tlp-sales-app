/**
 * TL Pathak Billing — server (Google Apps Script)
 * Stores bills in a Google Sheet, checks who may do what, keeps the provider key and
 * GST portal API passwords secret, and talks to the GST provider (swappable).
 *
 * Sign-in is shared with the Sales app, Stock and the app home (same token).
 * First time: set Script properties APP_SHEET_ID (the Sales app sheet) and APP_TOKEN_SECRET
 * (copy of TOKEN_SECRET from the Sales app's Apps Script properties), run setup() once,
 * then Deploy › New deployment › Web app (Execute as: Me · Who has access: Anyone) and put
 * the /exec URL in billing/config.json on GitHub.
 */

var PROPS = PropertiesService.getScriptProperties();

/* ---------------- one-time setup ---------------- */
function setup() {
  var id = PROPS.getProperty('SHEET_ID');
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('TL Pathak Billing Data');
  PROPS.setProperty('SHEET_ID', ss.getId());
  ensureTab_(ss, 'Invoices', ['id', 'companyId', 'type', 'no', 'date', 'buyer', 'buyerGstin', 'total', 'irn', 'ackNo', 'ewbNo', 'ewbValidTill', 'status', 'cancelled', 'createdBy', 'updatedAt', 'json']);
  ensureTab_(ss, 'State', ['key', 'json', 'updatedAt']);
  ensureTab_(ss, 'Log', ['time', 'user', 'action', 'companyId', 'docNo', 'result', 'detail']);
  if (!PROPS.getProperty('APP_SHEET_ID')) PROPS.setProperty('APP_SHEET_ID', '1k5CiScn8wOirHdnOFpRc0aTJSUG8Xvj9XtdIggbm-IU');
  Logger.log('Billing data sheet: ' + ss.getUrl());
  if (!PROPS.getProperty('APP_TOKEN_SECRET')) Logger.log('STILL TO DO: add Script property APP_TOKEN_SECRET = TOKEN_SECRET from the Sales app script.');
  try { Logger.log('Sales app sheet OK: ' + salesSheet_().getName()); } catch (e) { Logger.log('Cannot open the Sales app sheet: ' + e.message); }
}

/* ---------------- web entry ---------------- */
function doGet() { return json_({ ok: true, data: { app: 'TL Pathak Billing', time: new Date() } }); }

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request' }); }
  var lock = LockService.getScriptLock();
  try {
    var user = session_(req.token);
    if (!user) return json_({ ok: false, error: 'Please sign in again (session ended)' });
    var fn = ACTIONS[req.action];
    if (!fn) return json_({ ok: false, error: 'Unknown action ' + req.action });
    lock.waitLock(20000);
    return json_({ ok: true, data: fn(req.data || {}, user) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

var ACTIONS = {
  ping: function (d, u) {
    var st = getState_('settings') || {};
    return { message: 'Hello ' + u.name + '. Provider: ' + (st.provider || 'not set') + (st.testMode ? ' (sandbox)' : '') + '. Key saved: ' + (PROPS.getProperty('API_KEY') ? 'yes' : 'no') };
  },
  bootstrap: function (d, u) {
    var st = getState_('settings') || {};
    st.keySet = !!PROPS.getProperty('API_KEY');
    var companies = getState_('companies');
    if (!companies || !companies.length) { companies = salesCompanies_(); if (companies.length) setState_('companies', companies); }
    companies = companies.map(function (c) { c.portalPassSet = !!PROPS.getProperty('PORTAL_' + c.id); return c; });
    return { companies: companies, users: billingUsers_(), me: u.id, settings: st, invoices: listInvoices_(u), parties: getState_('parties') || [], items: getState_('items') || [] };
  },
  saveState: function (d, u) {
    try { if (d.parties) setState_('parties', d.parties.slice(-250)); } catch (e) {}   // anyone who bills may add parties and items
    try { if (d.items) setState_('items', d.items.slice(-300)); } catch (e) {}
    if (u.role !== 'Admin' && (u.perms || []).indexOf('settings') < 0) return true;
    if (d.companies) setState_('companies', d.companies.map(function (c) { delete c.portalPassSet; return c; }));
    if (d.users) { var map = {}; d.users.forEach(function (x) { if (x.role !== 'Admin') map[x.id] = { role: x.role, companies: x.companies || [], perms: x.perms || [], limit: Number(x.limit) || 0 }; }); setState_('billingUsers', map); }
    if (d.settings) { delete d.settings.apiKey; setState_('settings', d.settings); }
    log_(u, 'saveState', '', '', 'ok', '');
    return true;
  },
  saveSecrets: function (d, u) {
    need_(u, 'settings');
    if (d.apiKey) PROPS.setProperty('API_KEY', d.apiKey);
    Object.keys(d.portal || {}).forEach(function (id) { PROPS.setProperty('PORTAL_' + id, JSON.stringify(d.portal[id])); });
    log_(u, 'saveSecrets', '', '', 'ok', Object.keys(d.portal || {}).join(','));
    return true;
  },
  saveInvoice: function (inv, u) { canCompany_(u, inv.companyId); upsertInvoice_(inv, u); return true; },
  listClients: function () { return salesClients_(); },
  listItems: function () {
    return rows_('Prices').map(function (o) { return { desc: str_(o.name), hsn: '', unit: (str_(o.unit) || 'NOS').toUpperCase().slice(0, 3), rate: Number(o.price) || 0, gst: 18 }; })
      .filter(function (x) { return x.desc; }).slice(0, 2000);
  },
  salesCompanies: function (d, u) { need_(u, 'settings'); return salesCompanies_(); },
  listQuotes: function () { return salesQuotes_(); },
  gstinLookup: function (d) { return Provider.gstin(d.gstin); },
  generate: function (d, u) {
    var inv = d.invoice, perm = { B2B: 'b2b', B2C: 'b2c', EXP: 'exp', SEZ: 'exp', CRN: 'crn', DBN: 'crn', CHL: 'chl' }[inv.type];
    need_(u, perm); canCompany_(u, inv.companyId);
    if (d.kind === 'ewb') need_(u, 'ewb');
    if (u.role !== 'Admin' && u.limit && inv.total > u.limit) throw new Error('Above your approval limit — ask the admin');
    var co = company_(inv.companyId);
    var r = d.kind === 'irn' ? Provider.einvoice(co, d.payload)
      : (inv.irn && Provider.fromIrnOk()) ? Provider.ewbFromIrn(co, inv.irn, inv.transport || {})
      : Provider.ewb(co, d.payload);
    inv.irn = r.irn || inv.irn; inv.ewbNo = r.ewbNo || inv.ewbNo; inv.status = 'final';
    upsertInvoice_(inv, u);
    log_(u, d.kind, inv.companyId, inv.no, 'ok', r.irn || r.ewbNo || '');
    return r;
  },
  cancelIrn: function (d, u) {
    need_(u, 'cancel'); canCompany_(u, d.companyId);
    var r = Provider.cancelIrn(company_(d.companyId), d.irn, d.reason || {});
    markInvoice_(d.invoiceId, { cancelled: true });
    log_(u, 'cancelIrn', d.companyId, d.irn, 'ok', '');
    return r;
  },
  ewbPdf: function (d, u) {
    canCompany_(u, d.companyId);
    return Provider.ewbPdf(company_(d.companyId), d.ewbNo, d.printType || 'detailed');
  },
  ewbAction: function (d, u) {
    need_(u, d.act === 'cancel' ? 'cancel' : 'ewb'); canCompany_(u, d.companyId);
    var r = Provider.ewbAction(company_(d.companyId), d.act, d.ewbNo, d.extra || {});
    var patch = {};
    if (r.ewbValidTill) patch.ewbValidTill = r.ewbValidTill;
    if (d.act === 'close') patch.ewbClosed = true;
    if (d.act === 'cancel') patch.ewbCancelled = true;
    markInvoice_(d.invoiceId, patch);
    log_(u, 'ewb-' + d.act, d.companyId, d.ewbNo, 'ok', '');
    return r;
  }
};

/* ---------------- provider adapters (swappable) ---------------- */
var Provider = (function () {
  var DEFAULTS = {
    gstinapi: {
      base: 'https://www.gstinapi.in', header: 'x-api-key',
      paths: { einvoice: '/v1/einvoice', einvoiceCancel: '/v1/einvoice/cancel', ewb: '/v1/ewaybill', ewbVehicle: '/v1/ewaybill/update-vehicle',
        ewbExtend: '/v1/ewaybill/extend-validity', ewbCancel: '/v1/ewaybill/cancel', ewbClose: '/v1/ewaybill/close', ewbFromIrn: '/v1/ewaybill/from-irn', ewbPdf: '/v1/ewaybill/pdf', gstin: '/v1/gstin/{gstin}' }
    },
    apisathi: { base: '', header: 'Authorization', paths: {} },
    custom: { base: '', header: 'Authorization', paths: {} }
  };

  function cfg() {
    var st = getState_('settings') || {};
    var name = st.provider || 'gstinapi';
    if (name === 'manual') throw new Error('Provider is set to free JSON upload — no online filing.');
    var d = DEFAULTS[name] || DEFAULTS.custom, adv = st.advanced || {}, paths = {};
    Object.keys(d.paths).concat(Object.keys(adv.paths || {})).forEach(function (k) { paths[k] = (adv.paths && adv.paths[k]) || d.paths[k]; });
    var key = PROPS.getProperty('API_KEY');
    if (!key) throw new Error('Provider API key not saved yet (Settings › GST portal).');
    return { name: name, base: (adv.baseUrl || d.base).replace(/\/$/, ''), header: adv.header || d.header, paths: paths, key: key, test: !!st.testMode };
  }

  function creds(co) {
    var p = PROPS.getProperty('PORTAL_' + co.id);
    if (!p) throw new Error('Portal API username/password not saved for ' + co.name);
    p = JSON.parse(p);
    return { gstin: co.gstin, user: p.user || co.portalUser, pass: p.pass };
  }

  function call(c, pathKey, body, method) {
    var path = c.paths[pathKey];
    if (!path) throw new Error('No path set for "' + pathKey + '" — fill it in Settings › GST portal › Advanced.');
    if (!c.base) throw new Error('Provider base URL not set (Settings › GST portal › Advanced).');
    var headers = {}; headers[c.header] = c.header.toLowerCase() === 'authorization' && c.key.indexOf(' ') < 0 ? 'Bearer ' + c.key : c.key;
    var opt = { method: method || 'post', contentType: 'application/json', headers: headers, muteHttpExceptions: true };
    if (body && (method || 'post') !== 'get') opt.payload = JSON.stringify(body);
    var url = c.base + path.replace('{gstin}', encodeURIComponent(body && body.gstinLookup || ''));
    var res = UrlFetchApp.fetch(url, opt), code = res.getResponseCode(), text = res.getContentText(), j;
    try { j = JSON.parse(text); } catch (e) { j = { raw: text }; }
    if (code >= 300 || j.success === false || j.status === 'error' || j.error) {
      throw new Error(errText(j) || ('Provider error ' + code));
    }
    return j;
  }

  /* gstinapi.in: e-invoice calls use einv_username, e-way bill calls use gstin_username */
  function wrap(c, co, payload, kind, flat) {
    var k = creds(co), b = { gstin: k.gstin, password: k.pass, test_mode: c.test };
    if (kind === 'einv') b.einv_username = k.user; else b.gstin_username = k.user;
    if (flat) { for (var f in flat) b[f] = flat[f]; } else b.payload = payload;
    return b;
  }

  function errText(j) {
    var e = j.error || j.message || j.errors || j.ErrorDetails || j.error_message;
    if (Array.isArray(e)) return e.map(function (x) { return x.ErrorMessage || x.message || JSON.stringify(x); }).join('; ');
    if (e && typeof e === 'object') return e.message || e.ErrorMessage || JSON.stringify(e);
    return e ? String(e) : '';
  }

  /* find a value anywhere in the response, whatever the provider calls it */
  function find(o, names) {
    if (!o || typeof o !== 'object') return undefined;
    for (var i = 0; i < names.length; i++) if (o[names[i]] !== undefined && o[names[i]] !== null && o[names[i]] !== '') return o[names[i]];
    for (var k in o) { if (o[k] && typeof o[k] === 'object') { var v = find(o[k], names); if (v !== undefined) return v; } }
    return undefined;
  }
  function norm(j, c) {
    var valid = find(j, ['EwbValidTill', 'ewbValidTill', 'validUpto', 'valid_upto', 'ewaybill_valid_upto', 'ValidUpto']);
    var qr = find(j, ['SignedQRCode', 'signedQRCode', 'signed_qr_code', 'SignedQrCode', 'qr_code_image']);
    return {
      test: c.test,
      irn: find(j, ['Irn', 'irn', 'IRN']),
      ackNo: String(find(j, ['AckNo', 'ackNo', 'ack_no']) || ''),
      ackDt: toIso(find(j, ['AckDt', 'ackDt', 'ack_date'])),
      signedQr: qr && !/^data:|^iVBOR/.test(String(qr)) ? qr : undefined,
      signedQrImg: qr && /^data:|^iVBOR/.test(String(qr)) ? (/^data:/.test(String(qr)) ? qr : 'data:image/png;base64,' + qr) : undefined,
      ewbNo: find(j, ['EwbNo', 'ewbNo', 'ewayBillNo', 'ewb_no', 'ewaybill_no']) ? String(find(j, ['EwbNo', 'ewbNo', 'ewayBillNo', 'ewb_no', 'ewaybill_no'])) : undefined,
      ewbValidTill: valid ? toIso(valid) : undefined,
      credits: find(j, ['credits_remaining', 'creditsRemaining', 'balance', 'credits']),
      ewbError: (function () { var e = find(j, ['ewaybill_error', 'EwbErrorDetails', 'ewbError']); return e ? (typeof e === 'object' ? (e.message || e.ErrorMessage || JSON.stringify(e)) : String(e)) : undefined; })(),
      ewbFix: find(j, ['fix'])
    };
  }
  function toIso(v) {
    if (!v) return '';
    var m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i); // 19/12/2026 11:59:00 PM
    if (m) { var hr = Number(m[4]); if (m[7]) { if (/pm/i.test(m[7]) && hr < 12) hr += 12; if (/am/i.test(m[7]) && hr === 12) hr = 0; }
      return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), hr, Number(m[5]), Number(m[6] || 0)).toISOString(); }
    var d = new Date(String(v).replace(' ', 'T')); return isNaN(d) ? String(v) : d.toISOString();
  }

  return {
    einvoice: function (co, payload) { var c = cfg(); return norm(call(c, 'einvoice', wrap(c, co, payload, 'einv')), c); },
    ewb: function (co, payload) { var c = cfg(); return norm(call(c, 'ewb', wrap(c, co, payload, 'ewb')), c); },
    cancelIrn: function (co, irn, reason) {
      var c = cfg(), f = c.name === 'gstinapi'
        ? { irn: irn, cancel_reason: String(reason.code || '2'), cancel_remark: reason.remark || 'Cancelled' } : null;
      var r = norm(call(c, 'einvoiceCancel', wrap(c, co, { Irn: irn, CnlRsn: String(reason.code || '2'), CnlRem: reason.remark || 'Cancelled' }, 'einv', f)), c);
      r.irn = r.irn || irn; return r;
    },
    ewbAction: function (co, act, ewbNo, x) {
      var c = cfg(), key = { vehicle: 'ewbVehicle', extend: 'ewbExtend', cancel: 'ewbCancel', close: 'ewbClose' }[act], p, f = null;
      var st = Number(x.stcd || String(co.gstin).slice(0, 2));
      if (act === 'vehicle') p = { ewbNo: Number(ewbNo), vehicleNo: x.vehicle, fromPlace: x.place, fromState: st, reasonCode: String(x.reason || '4'), reasonRem: 'Updated from TL Pathak Billing', transMode: '1' };
      if (act === 'extend') p = { ewbNo: Number(ewbNo), vehicleNo: x.vehicle, fromPlace: x.place, fromState: st, remainingDistance: Number(x.remainingKm) || 0, transMode: '1', consignmentStatus: 'M', extnRsnCode: Number(x.reason || 99), extnRemarks: 'Extended from TL Pathak Billing', fromPincode: Number(co.pin) };
      if (act === 'cancel') p = { ewbNo: Number(ewbNo), cancelRsnCode: Number(x.reason || 4), cancelRmrk: 'Cancelled from TL Pathak Billing' };
      if (act === 'close') p = { ewbNo: Number(ewbNo) };
      if (c.name === 'gstinapi') {
        f = { ewaybill_no: String(ewbNo) };
        if (act === 'vehicle') { f.vehicle_no = x.vehicle; f.from_place = x.place; f.from_state = st; f.reason_code = String(x.reason || '4'); f.reason_remark = 'Updated from TL Pathak Billing'; f.trans_mode = '1'; }
        if (act === 'extend') { f.vehicle_no = x.vehicle; f.from_place = x.place; f.from_state = st; f.from_pincode = Number(co.pin); f.remaining_distance = Number(x.remainingKm) || 0; f.extension_reason_code = Number(x.reason || 99); f.extension_remark = 'Extended from TL Pathak Billing'; f.consignment_status = 'M'; f.trans_mode = '1'; }
        if (act === 'cancel') { f.cancel_reason = Number(x.reason || 4); f.cancel_remark = 'Cancelled from TL Pathak Billing'; f.cancel_reason_code = Number(x.reason || 4); }
      }
      return norm(call(c, key, wrap(c, co, p, 'ewb', f)), c);
    },
    ewbPdf: function (co, ewbNo, type) {
      var c = cfg(), j = call(c, 'ewbPdf', wrap(c, co, null, 'ewb', { ewaybill_no: String(ewbNo), print_type: type, format: 'base64' }));
      var pdf = find(j, ['pdf_base64', 'pdf', 'PdfBase64']);
      if (!pdf) throw new Error('The provider sent no PDF for e-way bill ' + ewbNo);
      return { pdf: pdf, credits: find(j, ['credits_remaining']) };
    },
    fromIrnOk: function () { var c = cfg(); return !!c.paths.ewbFromIrn; },
    ewbFromIrn: function (co, irn, t) {
      var c = cfg(), road = !t.mode || String(t.mode) === '1';
      var f = { irn: irn, distance: Number(t.distance) || 0, trans_mode: String(t.mode || '1') };
      if (t.vehicle) { f.vehicle_no = String(t.vehicle).replace(/\s/g, '').toUpperCase(); if (road) f.vehicle_type = 'R'; }
      if (t.transId) f.trans_id = t.transId; if (t.transName) f.trans_name = t.transName;
      if (t.docNo) f.trans_doc_no = t.docNo;
      return norm(call(c, 'ewbFromIrn', wrap(c, co, null, 'einv', f)), c);
    },
    gstin: function (g) {
      var c = cfg(), j = call(c, 'gstin', { gstinLookup: g }, 'get'), d = j.data || j;
      var addr = d.pradr && d.pradr.addr ? d.pradr.addr : (d.address || {});
      var line = typeof addr === 'string' ? addr : [addr.bno, addr.flno, addr.bnm, addr.st, addr.loc].filter(String).join(', ');
      return {
        name: d.lgnm || d.legal_name || d.legalName || d.tradeNam || d.trade_name, addr: line,
        city: addr.dst || addr.city || d.city || '', pin: String(addr.pncd || d.pincode || ''), stcd: String(g).slice(0, 2),
        status: (d.sts || d.status || 'Found') + (d.tradeNam ? ' · ' + d.tradeNam : '')
      };
    }
  };
})();

/* ---------------- Sales app link (same sheet the Sales app, Stock and home use) ---------------- */
function salesSheet_() { return SpreadsheetApp.openById(PROPS.getProperty('APP_SHEET_ID')); }
function rows_(name) {
  var sh = salesSheet_().getSheetByName(name);
  if (!sh) return [];
  var v = sh.getDataRange().getValues(), head = v.shift().map(function (x) { return String(x).trim(); });
  return v.filter(function (r) { return r.join('') !== ''; }).map(function (r) { var o = {}; head.forEach(function (k, i) { o[k] = r[i]; }); return o; });
}
function str_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function stcd_(v, gstin) { var s = str_(v); if (/^\d{1,2}$/.test(s)) return ('0' + s).slice(-2); return gstin ? gstin.slice(0, 2) : ''; }
function salesClients_() {
  return rows_('Clients').map(function (o) {
    var g = str_(o.gstin).toUpperCase();
    return { name: str_(o.name), gstin: g, addr: str_(o.address), city: str_(o.city), pin: (str_(o.address).match(/\b[1-9]\d{5}\b/) || [''])[0],
      stcd: stcd_(o.state_code, g), phone: str_(o.phone) };
  }).filter(function (c) { return c.name; });
}
function salesQuotes_() {
  return rows_('Quotes').slice(-200).reverse().map(function (o) {
    var snap = null; try { snap = o.form_json ? JSON.parse(o.form_json) : null; } catch (e) {}
    var f = (snap && snap.f) || {}, extras = (snap && snap.extra) || [];
    var items = str_(o.items_text).split('\n').filter(String).map(function (line, i) {
      var m = line.match(/^(.*) x (.*?) @ ([\d.]+)$/), desc = m ? m[1] : line, qtyText = m ? m[2] : '1';
      var ex = extras.filter(function (x) { return x.name && desc.indexOf(x.name) === 0; })[0];
      var hsn = ex ? str_(ex.hsn) : (i === 0 ? str_(f['qp-hsn']) : '');
      var unit = (qtyText.replace(/^[\d.\s]+/, '').trim().toUpperCase() || 'NOS').slice(0, 3);
      return { desc: desc, hsn: hsn.replace(/\D/g, ''), qty: parseFloat(qtyText) || 1, unit: /^(NOS|SET|PCS|KGS|MTR|BOX)$/.test(unit) ? unit : 'NOS', rate: m ? Number(m[3]) : 0, gst: 18, disc: 0 };
    });
    if (!items.length && o.machine) items = [{ desc: str_(o.machine), hsn: str_(f['qp-hsn']).replace(/\D/g, ''), qty: Number(o.qty) || 1, unit: 'NOS', rate: Number(o.amount) || 0, gst: 18, disc: 0 }];
    var g = str_(o.customer_gstin).toUpperCase(), d = o.date;
    return { ref: str_(o.quote_no), date: d instanceof Date ? Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd') : str_(d).slice(0, 10), companyId: str_(o.company_id),
      client: { name: str_(o.customer), gstin: g, addr: str_(o.customer_address), city: '', pin: (str_(o.customer_address).match(/\b[1-9]\d{5}\b/) || [''])[0],
        stcd: stcd_(o.customer_state_code, g), phone: str_(o.customer_phone) }, items: items };
  }).filter(function (q) { return q.ref; });
}
/* Companies already set up in the Sales app (Settings › Companies) become billing companies */
function salesCompanies_() {
  return rows_('Companies').filter(function (o) { return str_(o.name) && o.active !== false; }).map(function (o) {
    var g = str_(o.gstin).toUpperCase(), pre = (str_(o.quote_prefix) || str_(o.name).replace(/[^A-Za-z]/g, '').slice(0, 3)).toUpperCase().slice(0, 5);
    var series = {}; ['B2B', 'B2C', 'EXP', 'SEZ', 'CRN', 'DBN', 'CHL'].forEach(function (k) {
      series[k] = { prefix: pre + ({ B2B: '', B2C: 'B', EXP: 'E', SEZ: 'S', CRN: 'C', DBN: 'D', CHL: 'T' }[k]) + '/{FY}/', next: 1, pad: k === 'B2B' || k === 'B2C' || k === 'CHL' ? 4 : 3 };
    });
    return { id: 'co' + str_(o.id), name: str_(o.name) + (str_(o.branch) ? '' : ''), legalName: str_(o.name), branch: str_(o.branch), gstin: g,
      stcd: stcd_(o.state_code, g), addr: str_(o.address), city: str_(o.city), pin: str_(o.pincode), phone: str_(o.phone), email: str_(o.email),
      bank: { name: str_(o.bank_account_name), branch: str_(o.bank_branch), acct: str_(o.bank_account_no), ifsc: str_(o.bank_ifsc).toUpperCase() },
      prefix: pre, hsnDigits: 6, einvoice: true, portalUser: '', logo: '', jurisdiction: str_(o.jurisdiction) || str_(o.city), series: series, salesId: str_(o.id) };
  });
}

/* ---------------- users & sessions (one sign-in with the Sales app) ---------------- */
function salesUsers_() {
  var C = CacheService.getScriptCache(), c = C.get('salesUsers');
  if (c) return JSON.parse(c);
  var list = rows_('Users').map(function (o) {
    return { id: str_(o.id), email: str_(o.email).toLowerCase(), name: str_(o.full_name) || str_(o.email), admin: str_(o.role).toLowerCase() === 'admin' && o.approved === true,
      approved: o.approved === true, access: str_(o.access), companyId: str_(o.company_id) };
  }).filter(function (u) { return u.id; });
  try { C.put('salesUsers', JSON.stringify(list), 120); } catch (e) {}
  return list;
}
function canOpenBilling_(su) { if (su.admin) return true; var a = su.access; return !a || a.split(',').map(function (x) { return x.trim(); }).indexOf('billing') !== -1; }
function billingUsers_() {
  var map = getState_('billingUsers') || {};
  return salesUsers_().filter(function (su) { return su.approved && canOpenBilling_(su); }).map(function (su) {
    var b = map[su.id] || {};
    return { id: su.id, name: su.name, email: su.email, role: su.admin ? 'Admin' : (b.role || 'View only'), companies: b.companies || (su.companyId ? ['co' + su.companyId] : []),
      perms: su.admin ? [] : (b.perms || []), limit: b.limit || 0 };
  });
}
function session_(token) {
  var sec = PROPS.getProperty('APP_TOKEN_SECRET'), parts = String(token || '').split('.');
  if (!sec) throw new Error('Billing server not linked to the Sales app yet (APP_TOKEN_SECRET missing).');
  if (parts.length !== 3) return null;
  var payload = parts[0] + '.' + parts[1];
  if (toHex_(Utilities.computeHmacSha256Signature(payload, sec)) !== parts[2] || Number(parts[1]) < Date.now()) return null;
  var su = salesUsers_().filter(function (x) { return x.id === parts[0]; })[0];
  if (!su || !su.approved) return null;
  if (!canOpenBilling_(su)) throw new Error('Your login does not include Billing — ask the admin.');
  return billingUsers_().filter(function (x) { return x.id === su.id; })[0] || null;
}
function need_(u, perm) { if (u.role !== 'Admin' && (u.perms || []).indexOf(perm) < 0) throw new Error('You do not have permission for this (' + perm + ')'); }
function canCompany_(u, id) { if (u.role !== 'Admin' && (u.companies || []).indexOf(id) < 0) throw new Error('You cannot bill from this company'); }
function company_(id) {
  var c = (getState_('companies') || []).filter(function (x) { return x.id === id; })[0];
  if (!c) throw new Error('Company not found — save Settings first');
  if (!c.gstin) throw new Error('GSTIN missing for ' + c.name);
  return c;
}

/* ---------------- storage ---------------- */
function ss_() { return SpreadsheetApp.openById(PROPS.getProperty('SHEET_ID')); }
function ensureTab_(ss, name, head) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) { sh.appendRow(head); sh.setFrozenRows(1); }
  return sh;
}
function getState_(key) {
  var c = CacheService.getScriptCache().get('S_' + key);
  if (c) return JSON.parse(c);
  var v = ss_().getSheetByName('State').getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (v[i][0] === key) { try { CacheService.getScriptCache().put('S_' + key, v[i][1], 300); } catch (e) {} return JSON.parse(v[i][1]); }
  return null;
}
function setState_(key, val) {
  var sh = ss_().getSheetByName('State'), v = sh.getDataRange().getValues(), s = JSON.stringify(val);
  if (s.length > 49000) throw new Error('Too much data for one cell (' + key + '). Use a smaller logo.');
  for (var i = 1; i < v.length; i++) if (v[i][0] === key) { sh.getRange(i + 1, 2, 1, 2).setValues([[s, new Date()]]); CacheService.getScriptCache().remove('S_' + key); return; }
  sh.appendRow([key, s, new Date()]); CacheService.getScriptCache().remove('S_' + key);
}
function upsertInvoice_(inv, u) {
  var sh = ss_().getSheetByName('Invoices'), ids = sh.getRange(1, 1, Math.max(1, sh.getLastRow()), 1).getValues();
  var row = [inv.id, inv.companyId, inv.type, inv.no, inv.date, inv.buyer && inv.buyer.name, inv.buyer && inv.buyer.gstin, inv.total || '', inv.irn || '', inv.ackNo || '',
    inv.ewbNo || '', inv.ewbValidTill || '', inv.status || '', inv.cancelled ? 'Y' : '', inv.createdBy || u.name, new Date(), JSON.stringify(inv)];
  for (var i = 1; i < ids.length; i++) if (ids[i][0] === inv.id) { sh.getRange(i + 1, 1, 1, row.length).setValues([row]); return; }
  sh.appendRow(row);
}
function markInvoice_(id, patch) {
  var sh = ss_().getSheetByName('Invoices'), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (v[i][0] === id) {
    var inv = JSON.parse(v[i][16]); Object.keys(patch).forEach(function (k) { inv[k] = patch[k]; });
    upsertInvoice_(inv, { name: inv.createdBy }); return;
  }
}
function listInvoices_(u) {
  var v = ss_().getSheetByName('Invoices').getDataRange().getValues(); v.shift();
  var all = u.role === 'Admin' || (u.perms || []).indexOf('allBranches') >= 0;
  return v.slice(-500).map(function (r) { try { return JSON.parse(r[16]); } catch (e) { return null; } })
    .filter(function (i) { return i && (all || (u.companies || []).indexOf(i.companyId) >= 0); });
}
function log_(u, action, co, no, result, detail) {
  try { ss_().getSheetByName('Log').appendRow([new Date(), u.email || u.name, action, co, no, result, String(detail).slice(0, 200)]); } catch (e) {}
}

/* ---------------- utils ---------------- */
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function toHex_(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) { var b = (bytes[i] + 256) % 256; s += (b < 16 ? '0' : '') + b.toString(16); } return s; }
