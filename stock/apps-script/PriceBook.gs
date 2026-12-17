/* ================= TL PATHAK PRICE BOOK =================
 * Every buying rate, from every source, in one place — Indian and imported.
 * Lives in the same Apps Script project as StockAPI.gs and uses its helpers
 * (rows_, ensure_, catalogue_, locs_, gemini_, folder_, …).
 *
 * Tabs it creates in the stock Google Sheet:
 *   PB_Rates      one row per rate (WhatsApp, email, quotation, price list, phone, Tally)
 *   PB_Map        "this name means that TL Pathak model" (Tally names, supplier model names)
 *   PB_Rules      markup % and minimum margin % per category
 *   PB_Duty       HS code and import duty % per category (BCD, AIDC, SWS)
 *   PB_Freight    approximate freight from a supplier city / port to a branch city
 *   PB_Suppliers  the supplier record: Indian or import, GST, currency, terms, lead time, code
 *   PB_Requests   "please get a fresh rate / lower price" requests from the sales team
 * Script properties: PB_SETTINGS (interest %, clearing, sea freight %, …), PB_FX (exchange rates).
 *
 * Purchase bills (Purchases tab) and manufacturer price lists (Price_List_Items) are read
 * automatically as rates too, once their names are mapped to a model.
 *
 * Who sees what:
 *   everyone signed in   → Quote at, rate freshness, stock, delivery time (pbPrice) and may submit rates
 *   branch in-charge too → Lowest (floor price)
 *   "sees buy prices"    → buying rates, landed cost, margins — supplier names shown as codes (SUP-001)
 *   admin                → everything, real supplier names, approvals, settings
 */
const PB_RATES = 'PB_Rates', PB_MAP = 'PB_Map', PB_RULES = 'PB_Rules', PB_FREIGHT = 'PB_Freight', PB_SUP = 'PB_Suppliers', PB_REQ = 'PB_Requests', PB_DUTY = 'PB_Duty';
const PB_RATE_COLS = ['id','date','key','model','supplier','supplierCity','theirModel','rate','gstMode','gst','freight','deliveredTo','validTill','payTerms','accessories','source','proof','status','by','decidedBy','createdAt','notes','raw',
  'currency','fxRate','incoterm','seaFreight','insurance','clearing','inland','minQty','leadDays','itc','dutyPct'];
const PB_MAP_COLS = ['name','key','model','by','at'];
const PB_RULE_COLS = ['category','markup','minMargin'];
const PB_DUTY_COLS = ['category','hsCode','bcd','aidc','sws'];
const PB_FREIGHT_COLS = ['fromCity','toCity','amount'];
const PB_SUP_COLS = ['name','city','phone','notes','code','type','country','currency','incoterm','email','gstin','state','gstReg','msme','contact','payTerms','advancePct','creditDays','leadDays','createdAt'];
const PB_REQ_COLS = ['id','key','model','city','by','at','status'];
const PB_FRESH = 90, PB_OLD = 180;
const PB_DEF = { interestPct: 12, clearing: 0, seaPct: 6, insurancePct: 1.125, importLead: 50, localLead: 7, hideNames: true };

/* ---------------- tabs ---------------- */
function pbCols_(name, cols) {   // make sure the tab has every column (older tabs get the new ones on the right)
  const sh = ensure_(ss_(), name, cols);
  if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
  const h = sh.getRange(1, 1, 1, cols.length).getValues()[0];
  cols.forEach((c, i) => { if (h[i] !== c) sh.getRange(1, i + 1).setValue(c).setFontWeight('bold').setBackground('#0D2F6E').setFontColor('#ffffff'); });
  return sh;
}
function pbEnsure_() {
  if (P.getProperty('PB_READY') === '5') return;
  pbCols_(PB_RATES, PB_RATE_COLS); pbCols_(PB_MAP, PB_MAP_COLS); pbCols_(PB_FREIGHT, PB_FREIGHT_COLS); pbCols_(PB_SUP, PB_SUP_COLS); pbCols_(PB_REQ, PB_REQ_COLS);
  const r = pbCols_(PB_RULES, PB_RULE_COLS); if (r.getLastRow() < 2) r.appendRow(['Default', 20, 10]);
  const d = pbCols_(PB_DUTY, PB_DUTY_COLS); if (d.getLastRow() < 2) d.appendRow(['Default', '', 7.5, 0, 10]);
  pbCodes_();
  P.setProperty('PB_READY', '5');
}
/* Run once from the editor after pasting this file (setup() does not need to run again). */
function setupPriceBook() { P.deleteProperty('PB_READY'); pbEnsure_(); try { pbFx_(true); } catch (e) {} Logger.log('Price Book tabs are ready.'); }

/* ---------------- router (called from handle_ in StockAPI.gs) ---------------- */
function pb_(a, p, me, isPost) {
  pbEnsure_();
  const admin = me.role === 'admin', cost = admin || !!me.cost, viewer = me.role === 'viewer';
  const by = String(me.name || me.email).slice(0, 40);
  const need = x => { if (x === 'admin' && !admin) throw new Error('Admins only'); if (x === 'cost' && !cost) throw new Error('Your login cannot see buying prices'); };
  const V = { admin: admin, cost: cost };
  if (!isPost) {
    switch (a) {
      case 'pbBoot': return { ok: true, data: { me: { name: me.name, email: me.email, role: me.role, admin: admin, cost: cost, location: me.location || '' },
        locations: locs_().map(l => ({ id: l.id, name: l.name, city: pbCity_(l.city || l.name) })), pending: admin ? pbPendingCount_() : 0 } };
      case 'pbPrice': return { ok: true, data: pbPrice_(String(p.key || ''), String(p.city || ''), cost, cost || !!me.manager, +p.qty || 1, V) };
      case 'pbList': need('cost'); return { ok: true, data: pbHide_(pbList_(String(p.city || '')), V) };
      case 'pbPending': need('admin'); return { ok: true, data: pbPending_() };
      case 'pbSettings': need('admin'); return { ok: true, data: pbSettings_() };
      case 'pbMine': return { ok: true, data: pbMine_(by) };
      case 'pbUnmatched': need('admin'); return { ok: true, data: pbUnmatched_() };
      case 'pbRates': need('cost'); return { ok: true, data: pbHide_(pbRates_(), V) };
      case 'pbOverview': return { ok: true, data: pbOverview_(me, admin, cost, by) };
      case 'pbEmailStatus': need('admin'); return { ok: true, data: pbEmailStatus_() };
      case 'pbSuppliers': need('admin'); return { ok: true, data: pbSupplierList_() };
      case 'pbFx': need('cost'); return { ok: true, data: pbFx_(p.force === '1') };
      case 'pbCalc': need('cost'); { let r = {}; try { r = JSON.parse(String(p.rate || '{}')); } catch (e) {} return { ok: true, data: pbCalc_(r, String(p.city || '')) }; }
    }
    return { ok: false, error: 'Unknown action' };
  }
  if (viewer) return { ok: false, error: 'Your account is view-only' };
  if (a === 'pbRead') return { ok: true, data: pbRead_(String(p.text || ''), p.images || []) };
  if (a === 'pbEmailCheck') { need('admin'); return { ok: true, res: pbEmailScan_() }; }
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    let res;
    switch (a) {
      case 'pbSave': res = pbSave_(p.rates || [], p.images || [], by, admin); break;
      case 'pbDecide': need('admin'); res = pbDecide_(p.ids || [String(p.id || '')], !!p.ok, p.patch || null, by); break;
      case 'pbRequest': res = pbRequest_(String(p.key || ''), String(p.model || ''), String(p.city || ''), by, String(p.kind || 'rate'), String(p.note || '')); break;
      case 'pbCloseRequest': need('admin'); res = pbCloseRequest_(String(p.id || '')); break;
      case 'pbSaveSettings': need('admin'); res = pbSaveSettings_(p.settings || {}); break;
      case 'pbSaveSupplier': need('admin'); res = pbSaveSupplier_(p.supplier || {}, String(p.oldName || '')); break;
      case 'pbDeleteSupplier': need('admin'); res = pbDeleteSupplier_(String(p.name || '')); break;
      case 'pbSaveMap': need('admin'); res = pbSaveMap_(p.maps || [], by); break;
      case 'pbImport': need('admin'); res = pbImport_(p.rows || [], String(p.deliveredTo || ''), String(p.source || 'Tally'), by); break;
      case 'pbDeleteRate': need('admin'); res = pbDeleteRate_(String(p.id || '')); break;
      case 'pbUpdateRate': need('admin'); res = pbUpdateRate_(String(p.id || ''), p.patch || {}, by); break;
      case 'pbEmailSetup': need('admin'); res = pbEmailSetup_(!!p.on); break;
      default: return { ok: false, error: 'Unknown action' };
    }
    SpreadsheetApp.flush();
    return { ok: true, res: res };
  } finally { lock.releaseLock(); }
}

/* ---------------- small helpers ---------------- */
function pbNorm_(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function pbCity_(s) { const t = pbNorm_(s).replace(/\b(hq|showroom|warehouse|main|branch|ho|port)\b/g, ' ').trim(); const w = t.split(' ').filter(Boolean); return w.length ? w[w.length - 1].replace(/^\w/, c => c.toUpperCase()) : ''; }
function pbSameCity_(a, b) { const x = pbNorm_(pbCity_(a)), y = pbNorm_(pbCity_(b)); return !!x && x === y; }
function pbDay_(v) { const s = d_(v); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''; }
function pbAge_(date) { const t = Date.parse(date); return isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : 9999; }
function pbRound_(x) { return Math.round((+x || 0) / 100) * 100; }
function pbRow_(cols, o) { return cols.map(c => o[c] === undefined || o[c] === null ? '' : o[c]); }
function pbCat_() { const m = {}; catalogue_().catalog.forEach(c => m[String(c.key).toLowerCase()] = c); return m; }
function pbRules_() { const m = {}; rows_(PB_RULES, PB_RULE_COLS).forEach(r => { if (r.category) m[String(r.category).trim().toLowerCase()] = { markup: n_(r.markup), minMargin: n_(r.minMargin) }; }); if (!m['default']) m['default'] = { markup: 20, minMargin: 10 }; return m; }
function pbRuleFor_(rules, category) { return rules[String(category || '').trim().toLowerCase()] || rules['default']; }
function pbDutyMap_() { const m = {}; rows_(PB_DUTY, PB_DUTY_COLS).forEach(r => { if (r.category) m[String(r.category).trim().toLowerCase()] = { hsCode: String(r.hsCode || ''), bcd: n_(r.bcd), aidc: n_(r.aidc), sws: r.sws === '' ? 10 : n_(r.sws) }; }); if (!m['default']) m['default'] = { hsCode: '', bcd: 7.5, aidc: 0, sws: 10 }; return m; }
function pbMaps_() { const m = {}; rows_(PB_MAP, PB_MAP_COLS).forEach(r => { const n = pbNorm_(r.name); if (n && r.key) m[n] = { key: String(r.key).toLowerCase(), model: r.model }; }); return m; }
function pbSettingsObj_() { let s = {}; try { s = JSON.parse(P.getProperty('PB_SETTINGS') || '{}'); } catch (e) {} return Object.assign({}, PB_DEF, s); }
function pbSuppliers_() {
  return rows_(PB_SUP, PB_SUP_COLS).filter(r => r.name).map(r => { const o = {}; PB_SUP_COLS.forEach(c => o[c] = r[c] instanceof Date ? pbDay_(r[c]) : (r[c] === undefined ? '' : r[c]));
    o.name = String(o.name); o.type = o.type === 'Import' ? 'Import' : 'India'; o.currency = String(o.currency || (o.type === 'Import' ? 'USD' : 'INR')).toUpperCase();
    o.gstReg = String(o.gstReg || 'yes').toLowerCase() === 'no' ? 'no' : 'yes'; o.advancePct = n_(o.advancePct); o.creditDays = n_(o.creditDays); o.leadDays = n_(o.leadDays); o.phone = String(o.phone || ''); return o; });
}
function pbFreightTable_() { return rows_(PB_FREIGHT, PB_FREIGHT_COLS).filter(r => r.fromCity && r.toCity).map(r => ({ fromCity: String(r.fromCity), toCity: String(r.toCity), amount: n_(r.amount) })); }
/* Everything a landed-cost calculation needs, read once per request. */
function pbCtx_() {
  const sup = pbSuppliers_(), byName = {}; sup.forEach(s => byName[pbNorm_(s.name)] = s);
  return { ft: pbFreightTable_(), duty: pbDutyMap_(), fx: (pbFx_(false) || {}).rates || {}, set: pbSettingsObj_(), sup: n => byName[pbNorm_(n)] || null, cat: pbCat_(), suppliers: sup };
}

/* ---------------- exchange rates (free, no key: frankfurter.dev, ECB and central-bank rates) ---------------- */
function pbFx_(force) {
  let o = null; try { o = JSON.parse(P.getProperty('PB_FX') || 'null'); } catch (e) {}
  if (!force && o && Date.now() - o.at < 20 * 36e5) return o;
  try {
    const j = JSON.parse(UrlFetchApp.fetch('https://api.frankfurter.dev/v1/latest?base=INR', { muteHttpExceptions: true }).getContentText());
    if (j && j.rates) { const rates = {}; Object.keys(j.rates).forEach(c => { if (j.rates[c]) rates[c] = Math.round(10000 / j.rates[c]) / 10000; }); rates.INR = 1; o = { at: Date.now(), date: j.date || '', rates: rates, source: 'frankfurter.dev' }; P.setProperty('PB_FX', JSON.stringify(o)); }
  } catch (e) {}
  return o || { at: 0, rates: { INR: 1 } };
}

/* ---------------- landed cost: Indian and imported ----------------
 * Indian:  rate without GST (+ GST if it cannot be claimed back, or the supplier has no GST) + freight to the city
 * Import:  price × exchange rate (+ sea freight + insurance if FOB/EXW/FCA, insurance if CFR) = CIF in ₹
 *          + basic duty + AIDC + social welfare surcharge (on duty) + clearing/port charges + freight from port to the city.
 *          IGST paid at customs is claimed back, so it is not a cost.
 * Both:    + cost of money on any advance paid (advance % × interest % × lead days / 365), when an interest % is set. */
function pbLanded_(r, city, C, category) {
  const s = C.sup(r.supplier) || {}, set = C.set;
  const cur = String(r.currency || s.currency || 'INR').toUpperCase();
  const foreign = cur !== 'INR' || s.type === 'Import';
  const lead = n_(r.leadDays) || n_(s.leadDays) || (foreign ? set.importLead : set.localLead);
  const out = { foreign: foreign, currency: cur, leadDays: lead, approx: false, calcNotes: [] };
  let landed;
  if (!foreign) {
    const g = n_(r.gst) || 18, rate = n_(r.rate);
    let base = r.gstMode === 'incl' ? rate / (1 + g / 100) : rate, gstCost = 0;
    if (s.gstReg === 'no') { base = rate; out.calcNotes.push('supplier has no GST'); }
    else if (String(r.itc).toLowerCase() === 'no') { gstCost = base * g / 100; out.calcNotes.push('GST not claimable'); }
    let freight = n_(r.freight);
    const fromCity = r.supplierCity || s.city;
    if (city && r.deliveredTo && !pbSameCity_(r.deliveredTo, city) || city && !r.deliveredTo && !freight) {
      const f = C.ft.find(x => pbSameCity_(x.fromCity, fromCity) && pbSameCity_(x.toCity, city));
      if (f) freight = f.amount; else if (pbSameCity_(fromCity, city)) freight = 0; else out.approx = true;
    }
    landed = base + gstCost + freight;
    Object.assign(out, { base: Math.round(base), gstCost: Math.round(gstCost), freight: Math.round(freight) });
  } else {
    const fx = n_(r.fxRate) || n_(C.fx[cur]);
    if (!fx) { out.approx = true; out.calcNotes.push('no exchange rate for ' + cur); }
    const value = n_(r.rate) * (fx || 0), inc = String(r.incoterm || s.incoterm || 'FOB').toUpperCase();
    let sea = 0, ins = 0;
    if (inc === 'DDP') {
      landed = value + n_(r.inland); Object.assign(out, { fx: fx, incoterm: inc, value: Math.round(value), cif: Math.round(value), duty: 0, inland: Math.round(n_(r.inland)) });
    } else {
      if (/^(EXW|FCA|FOB)$/.test(inc)) { sea = n_(r.seaFreight); if (!sea) { sea = value * set.seaPct / 100; out.approx = true; out.calcNotes.push('sea freight estimated at ' + set.seaPct + '%'); } }
      if (inc !== 'CIF' && inc !== 'CIP') ins = n_(r.insurance) || (value + sea) * set.insurancePct / 100;
      const cif = value + sea + ins, D = C.duty[String(category || '').trim().toLowerCase()] || C.duty['default'];
      const bcdPct = r.dutyPct !== '' && r.dutyPct !== undefined && r.dutyPct !== null && String(r.dutyPct) !== '' ? n_(r.dutyPct) : D.bcd;
      const bcd = cif * bcdPct / 100, aidc = cif * D.aidc / 100, sws = (bcd + aidc) * D.sws / 100;
      const clearing = n_(r.clearing) || n_(set.clearing);
      if (!n_(r.clearing) && !n_(set.clearing)) out.calcNotes.push('clearing charges not set');
      let inland = n_(r.inland);
      const port = r.supplierCity && C.ft.some(x => pbSameCity_(x.fromCity, r.supplierCity)) ? r.supplierCity : (s.city || r.supplierCity || r.deliveredTo);
      if (!inland && city) { const f = C.ft.find(x => pbSameCity_(x.fromCity, port) && pbSameCity_(x.toCity, city)); if (f) inland = f.amount; else if (!pbSameCity_(port, city)) out.approx = true; }
      landed = cif + bcd + aidc + sws + clearing + inland;
      Object.assign(out, { fx: fx, incoterm: inc, value: Math.round(value), sea: Math.round(sea), insurance: Math.round(ins), cif: Math.round(cif), bcdPct: bcdPct, bcd: Math.round(bcd), aidc: Math.round(aidc), sws: Math.round(sws), duty: Math.round(bcd + aidc + sws), clearing: Math.round(clearing), inland: Math.round(inland), hsCode: D.hsCode });
    }
    out.base = Math.round(value); out.freight = Math.round((out.sea || 0) + (out.insurance || 0) + (out.inland || 0));
  }
  const adv = n_(r.advancePct) || n_(s.advancePct);
  if (adv && set.interestPct) { out.money = Math.round(landed * adv / 100 * set.interestPct / 100 * lead / 365); landed += out.money; }
  out.landed = Math.round(landed);
  return out;
}
function pbStatus_(r) {
  const age = pbAge_(r.date), expired = r.validTill && pbDay_(r.validTill) && pbDay_(r.validTill) < pbDay_(new Date());
  if (age > PB_OLD) return 'old';
  if (age > PB_FRESH || expired) return 'check';
  return 'fresh';
}
const PB_STATUS_TXT = { fresh: 'Fresh', check: 'Check rate', old: "Don't quote", none: 'No rate yet' };

/* Supplier names become codes (SUP-001) for "sees buy prices" users who are not admins. */
function pbHide_(data, V) {
  if (V.admin || !pbSettingsObj_().hideNames) return data;
  const code = {}; pbSuppliers_().forEach(s => code[pbNorm_(s.name)] = s.code || 'Supplier');
  const h = n => n ? (code[pbNorm_(n)] || 'Supplier') : n;
  const fix = o => { if (!o || typeof o !== 'object') return; ['supplier', 'bestFrom', 'nextFrom', 'costFrom'].forEach(k => { if (o[k]) o[k] = h(o[k]); }); if ('phone' in o) o.phone = ''; if ('raw' in o) o.raw = ''; };
  if (Array.isArray(data)) data.forEach(fix);
  else { fix(data); (data.rows || []).forEach(fix); (data.suppliers || []).forEach(fix); }
  return data;
}

/* ---------------- all rates for one or every model ---------------- */
function pbAllRates_(onlyKey) {
  const out = [], maps = pbMaps_(), sup = pbSuppliers_(), supCity = n => { const s = sup.find(x => pbNorm_(x.name) === pbNorm_(n)); return s ? s.city : ''; };
  const want = k => !onlyKey || k === onlyKey;
  rows_(PB_RATES, PB_RATE_COLS).forEach(r => {
    const k = String(r.key || '').toLowerCase();
    if (!k || r.status !== 'approved' || !want(k)) return;
    const x = pbRec_(r); x.supplierCity = x.supplierCity || supCity(r.supplier); out.push(x);
  });
  const groupKey = {};
  try { rows_(SH_ITEMS, ITEM_COLS).forEach(i => { if (i.catalogKey && i.group) groupKey[pbNorm_(i.group)] = String(i.catalogKey).toLowerCase(); }); } catch (e) {}
  const keyOf = (...names) => { for (const n of names) { const x = pbNorm_(n); if (!x) continue; if (maps[x]) return maps[x].key === 'skip' ? '' : maps[x].key; if (groupKey[x]) return groupKey[x]; } return ''; };
  try {
    rows_(SH_PUR, PUR_COLS).forEach(r => {
      const k = keyOf(r.desc, r.group); if (!k || !want(k)) return;
      out.push({ id: 'bill:' + r.invoiceId, key: k, supplier: String(r.supplier || ''), supplierCity: supCity(r.supplier), theirModel: String(r.desc || r.group || ''),
        rate: n_(r.rate), gstMode: 'extra', gst: n_(r.gst) || 18, freight: Math.max(0, Math.round(n_(r.landedPerUnit) - n_(r.rate))), deliveredTo: pbCity_(r.locationName),
        date: pbDay_(r.date), validTill: '', source: 'Bill', proof: '', notes: 'Invoice ' + r.invoiceNo, currency: 'INR', minQty: 1 });
    });
  } catch (e) {}
  try {
    rows_(SH_PLI, PLI_COLS).forEach(r => {
      const k = keyOf(r.model, r.desc, r.group); if (!k || !want(k)) return;
      out.push({ id: 'list:' + r.listId, key: k, supplier: String(r.manufacturer || ''), supplierCity: supCity(r.manufacturer), theirModel: String(r.model || r.desc || ''),
        rate: n_(r.netPrice), gstMode: 'extra', gst: n_(r.gst) || 18, freight: 0, deliveredTo: '', date: pbDay_(r.validFrom), validTill: '', source: 'Price list', proof: '', notes: '', currency: 'INR', minQty: 1 });
    });
  } catch (e) {}
  return out;
}
function pbRec_(r) {
  return { id: String(r.id), date: pbDay_(r.date), key: String(r.key || '').toLowerCase(), model: r.model, supplier: String(r.supplier || ''), supplierCity: String(r.supplierCity || ''),
    theirModel: String(r.theirModel || ''), rate: n_(r.rate), gstMode: String(r.gstMode || 'extra'), gst: n_(r.gst) || 18, freight: n_(r.freight),
    deliveredTo: String(r.deliveredTo || ''), validTill: pbDay_(r.validTill), payTerms: String(r.payTerms || ''), accessories: String(r.accessories || ''),
    source: String(r.source || ''), proof: String(r.proof || '').split(' ').filter(Boolean).map(privTok_).join(' '), notes: String(r.notes || ''), status: String(r.status || ''), by: String(r.by || ''), decidedBy: String(r.decidedBy || ''),
    createdAt: +r.createdAt || 0, raw: String(r.raw || ''), currency: String(r.currency || 'INR').toUpperCase() || 'INR', fxRate: n_(r.fxRate), incoterm: String(r.incoterm || ''),
    seaFreight: n_(r.seaFreight), insurance: n_(r.insurance), clearing: n_(r.clearing), inland: n_(r.inland), minQty: n_(r.minQty) || 1, leadDays: n_(r.leadDays),
    itc: String(r.itc || ''), dutyPct: r.dutyPct === '' || r.dutyPct === undefined ? '' : n_(r.dutyPct) };
}

/* Latest rate per supplier that fits the quantity, with landed cost to the city, best first. */
function pbCompare_(rates, city, C, qty, category) {
  qty = qty || 1;
  const latest = {};
  rates.filter(r => (r.minQty || 1) <= qty).forEach(r => {
    const s = pbNorm_(r.supplier) || r.id, cur = latest[s];
    if (!cur || r.date > cur.date || (r.date === cur.date && (r.minQty || 1) > (cur.minQty || 1))) latest[s] = r;
  });
  return Object.keys(latest).map(s => { const r = latest[s], L = pbLanded_(r, city, C, category);
    return Object.assign({}, r, L, { status: pbStatus_(r), days: pbAge_(r.date) }); })
    .sort((x, y) => (x.status === 'fresh' ? 0 : x.status === 'check' ? 1 : 2) - (y.status === 'fresh' ? 0 : y.status === 'check' ? 1 : 2) || x.landed - y.landed);
}
function pbBest_(cmp) {
  for (const st of ['fresh', 'check', 'old']) { const c = cmp.filter(x => x.status === st && x.landed > 0); if (c.length) return c.reduce((a, b) => b.landed < a.landed ? b : a); }
  return null;
}

/* ---------------- the price card ---------------- */
function pbPrice_(key, city, cost, floor, qty, V) {
  key = String(key || '').trim().toLowerCase();
  if (!key) throw new Error('No machine');
  const C = pbCtx_(), entry = C.cat[key] || null, cat = entry ? entry.category : '', rule = pbRuleFor_(pbRules_(), cat);
  const cmp = pbCompare_(pbAllRates_(key), city, C, qty, cat), best = pbBest_(cmp);
  const locs = locs_(), here = {}, units = [];
  let total = 0, local = 0;
  try {
    const items = rows_(SH_ITEMS, ITEM_COLS).map(toItem_).filter(i => isLive_(i) && String(i.catalogKey).toLowerCase() === key);
    const lastBill = {};
    if (cost) rows_(SH_PUR, PUR_COLS).forEach(r => { const g = pbNorm_(r.group); if (!g) return; const d = pbDay_(r.date); if (!lastBill[g] || d > lastBill[g].d) lastBill[g] = { d: d, landed: n_(r.landedPerUnit) }; });
    items.forEach(i => {
      const L = locs.find(l => l.id === i.locationId) || {}, nm = L.name || 'Unassigned', isHere = city && pbSameCity_(L.city || L.name, city);
      total += i.qty; if (isHere) local += i.qty; here[nm] = (here[nm] || 0) + i.qty;
      if (cost) { const b = lastBill[pbNorm_(i.group)]; units.push({ location: nm, here: !!isHere, qty: i.qty, cost: b ? Math.round(b.landed) : 0, days: i.createdAt ? Math.floor((Date.now() - i.createdAt) / 864e5) : 0 }); }
    });
  } catch (e) {}
  const status = best ? best.status : 'none';
  const lead = local ? 0 : total ? 3 : best ? best.leadDays : 0;
  const out = { key: key, model: entry ? entry.name : key, category: cat, city: city, qty: qty,
    quote: best ? pbRound_(best.landed * (1 + rule.markup / 100)) : 0, lowest: best ? pbRound_(best.landed * (1 + rule.minMargin / 100)) : 0,
    status: status, statusText: PB_STATUS_TXT[status], rateDate: best ? best.date : '', validTill: best ? best.validTill : '',
    delivery: local ? 'Ready stock in ' + city : total ? 'In stock at another branch · about 3–7 days' : best ? (best.foreign ? 'Import · about ' + best.leadDays + ' days' : 'To order · about ' + best.leadDays + ' days') : '',
    leadDays: lead, imported: !!(best && best.foreign),
    stock: { here: local, total: total, text: Object.keys(here).map(k => k + ' ' + here[k]).join(' · ') },
    reason: !best ? 'No buying rate in the price book yet. Ask your admin for a price.'
      : status === 'fresh' ? 'Based on a ' + best.days + '-day-old rate' + (city ? ', delivered to ' + city : '') + (qty > 1 ? ', for ' + qty + ' units' : '') + '.'
      : status === 'check' ? 'The rate is ' + best.days + ' days old or past its validity. Get it confirmed before quoting.'
      : 'The rate is ' + best.days + ' days old. Do not quote until it is updated.' };
  if (!floor) { delete out.lowest; out.floorHidden = true; }
  if (cost) {
    const unit = units.filter(u => u.here && u.cost).sort((a, b) => b.days - a.days)[0] || null;
    const acc = cmp.filter(r => r.accessories).length, accWarn = acc && acc < cmp.length ? 'Some suppliers list accessories and others do not — check what is included before comparing.' : '';
    Object.assign(out, { markup: rule.markup, minMargin: rule.minMargin, cost: best ? best.landed : 0, costFrom: best ? best.supplier : '', costApprox: best ? best.approx : false, accWarn: accWarn,
      suppliers: cmp.map(r => { const s = C.sup(r.supplier) || {}; return { supplier: r.supplier, city: r.supplierCity || s.city || '', country: s.country || '', type: r.foreign ? 'Import' : 'India', theirModel: r.theirModel, rate: r.rate, currency: r.currency, gstMode: r.gstMode, gst: r.gst,
        base: r.base, freight: r.freight, approx: r.approx, landed: r.landed, date: r.date, days: r.days, validTill: r.validTill, status: r.status, source: r.source, proof: r.proof, payTerms: r.payTerms, accessories: r.accessories,
        minQty: r.minQty, leadDays: r.leadDays, breakdown: r.foreign ? { fx: r.fx, incoterm: r.incoterm, value: r.value, sea: r.sea, insurance: r.insurance, cif: r.cif, bcdPct: r.bcdPct, duty: r.duty, clearing: r.clearing, inland: r.inland, hsCode: r.hsCode } : { gstCost: r.gstCost },
        money: r.money || 0, calcNotes: r.calcNotes || [], phone: s.phone || '' }; }),
      units: units, unit: unit, margin: unit && out.quote ? { cost: unit.cost, amount: out.quote - unit.cost, pct: Math.round((out.quote - unit.cost) / unit.cost * 100) } : (best && out.quote ? { cost: best.landed, amount: out.quote - best.landed, pct: Math.round((out.quote - best.landed) / best.landed * 100) } : null) });
  }
  return V ? pbHide_(out, V) : out;
}

/* Every model with a rate: the owner's list. */
function pbList_(city) {
  const C = pbCtx_(), rules = pbRules_(), by = {};
  pbAllRates_('').forEach(r => (by[r.key] = by[r.key] || []).push(r));
  const rows = Object.keys(by).map(k => {
    const e = C.cat[k] || {}, cmp = pbCompare_(by[k], city, C, 1, e.category), best = pbBest_(cmp), next = cmp.filter(x => x !== best)[0] || null, rule = pbRuleFor_(rules, e.category);
    const bills = by[k].filter(x => x.source === 'Bill' || x.source === 'Tally').sort((a, b) => b.date.localeCompare(a.date))[0] || null;
    return { key: k, model: e.name || (by[k][0].model) || k, category: e.category || '', best: best ? best.landed : 0, bestFrom: best ? best.supplier : '', imported: !!(best && best.foreign), status: best ? best.status : 'none', days: best ? best.days : 0,
      next: next ? next.landed : 0, nextFrom: next ? next.supplier : '', lastBuy: bills ? bills.rate : 0, lastBuyDate: bills ? bills.date : '', suppliers: cmp.length,
      quote: best ? pbRound_(best.landed * (1 + rule.markup / 100)) : 0, markup: rule.markup };
  }).sort((a, b) => String(a.category).localeCompare(String(b.category)) || String(a.model).localeCompare(String(b.model)));
  return { rows: rows, city: city, totals: { models: rows.length, check: rows.filter(r => r.status !== 'fresh').length } };
}

/* Landed cost of a draft rate (used while adding or editing). */
function pbCalc_(r, city) { const C = pbCtx_(), x = pbRec_(Object.assign({ status: 'approved' }, r)); const cat = (C.cat[x.key] || {}).category; return pbLanded_(x, city || x.deliveredTo, C, cat); }

/* ---------------- reading a WhatsApp message, email, quotation, PDF or price list ---------------- */
function pbRead_(text, images) {
  text = String(text || '').slice(0, 30000);
  if (!text.trim() && !(images || []).length) throw new Error('Paste the message or add a file first');
  const prompt = 'You read supplier rate messages for TL Pathak Group, an Indian machinery trader that buys from Indian factories and imports from abroad (China, Taiwan, Europe…). The input is a WhatsApp message, email, quotation, proforma invoice or price list (text, PDFs and/or photos). ' +
    'Today is ' + pbDay_(new Date()) + '. Return JSON only: {"supplier":"","supplierCity":"city or port","country":"","date":"YYYY-MM-DD or empty","items":[{"machine":"plain description incl. size/capacity","theirModel":"","rate":0,"currency":"INR|USD|CNY|EUR|…","incoterm":"EXW|FOB|CFR|CIF|DDP or empty","gstMode":"extra|incl","gst":18,"freight":0,"seaFreight":0,"deliveredTo":"city or empty","validTill":"YYYY-MM-DD or empty","payTerms":"","advancePct":0,"accessories":"","minQty":1,"leadDays":0,"specs":""}],"missing":["fields the message does not say"]}. ' +
    'rate = price for ONE machine as a number in the quoted currency (convert lakh for rupees: 1.72 L = 172000). If a lower price applies from a quantity, give one item per quantity break with minQty. gstMode "incl" only if the message says GST is included. freight = rupees per machine inside India; seaFreight = sea freight per machine if quoted. leadDays = delivery days if given. advancePct = advance % in the payment terms. ' +
    'One item per machine model with a price. Ignore spares unless they are the only items. Do not invent numbers.';
  const parts = [{ text: prompt + (text ? '\n\nMESSAGE:\n' + text : '') }];
  (images || []).slice(0, 8).forEach(d => { const m = String(d).match(/^data:((?:image\/[\w.+-]+)|application\/pdf);base64,(.+)$/); if (m) parts.push({ inline_data: { mime_type: m[1], data: m[2] } }); });
  const txt = gemini_(parts, true).replace(/^```(json)?|```$/g, '').trim();
  let r; try { r = JSON.parse(txt); } catch (e) { const a = txt.indexOf('{'), b = txt.lastIndexOf('}'); if (a >= 0 && b > a) r = JSON.parse(txt.slice(a, b + 1)); else throw new Error('AI reply was unclear - try again'); }
  const cat = catalogue_().catalog, maps = pbMaps_();
  const words = s => pbNorm_(String(s || '').replace(/(\d)([a-z])/gi, '$1 $2')).split(' ').filter(w => w.length > 1 && !{ the: 1, and: 1, for: 1, with: 1, machine: 1, machines: 1, type: 1, model: 1, rate: 1 }[w]);
  const score = (ws, c) => { const hay = words(c.name + ' ' + c.category + ' ' + c.subcategory); if (!ws.length || !hay.length) return 0; let h = 0; ws.forEach(w => { if (hay.indexOf(w) >= 0) h += /^\d/.test(w) ? 2 : 1; }); return h / (ws.length + 1); };
  const s = pbSuppliers_().find(x => pbNorm_(x.name) === pbNorm_(r.supplier));
  if (s) { r.supplierCity = r.supplierCity || s.city; r.country = r.country || s.country; r.known = { type: s.type, currency: s.currency, code: s.code }; }
  r.items = (r.items || []).slice(0, 200).map(it => {
    let known = maps[pbNorm_(it.theirModel)] || maps[pbNorm_(it.machine)]; if (known && known.key === 'skip') known = null;
    const ws = words(it.machine + ' ' + it.theirModel + ' ' + it.specs);
    const sug = cat.map(c => ({ key: c.key, name: c.name, category: c.category, score: score(ws, c) })).filter(x => x.score > 0.12).sort((a, b) => b.score - a.score).slice(0, 5);
    const cur = String(it.currency || (s && s.currency) || 'INR').toUpperCase().slice(0, 3) || 'INR';
    return Object.assign(it, { rate: n_(it.rate), gst: n_(it.gst) || 18, freight: n_(it.freight), seaFreight: n_(it.seaFreight), gstMode: it.gstMode === 'incl' ? 'incl' : 'extra', currency: cur,
      minQty: n_(it.minQty) || 1, leadDays: n_(it.leadDays), advancePct: n_(it.advancePct),
      key: known ? known.key : (sug[0] && sug[0].score >= 0.45 ? sug[0].key : ''), keyName: known ? (known.model || '') : (sug[0] && sug[0].score >= 0.45 ? sug[0].name : ''),
      sure: known ? 'mapped' : (sug[0] && sug[0].score >= 0.45 ? 'likely' : 'pick'), suggestions: sug });
  });
  return r;
}

/* ---------------- saving, approving ---------------- */
function pbSave_(rates, images, by, admin) {
  rates = (rates || []).slice(0, 300); if (!rates.length) throw new Error('Nothing to save');
  const cat = pbCat_(), now = Date.now(), sh = ss_().getSheetByName(PB_RATES), rows = [], maps = [];
  const recent = rows_(PB_RATES, PB_RATE_COLS).filter(r => r.status !== 'rejected' && now - (+r.createdAt || 0) < 15 * 864e5);
  let dups = 0, proof = null;
  rates.forEach((x, i) => {
    const key = String(x.key || '').toLowerCase(), model = (cat[key] || {}).name || x.keyName || '';
    if (!n_(x.rate)) return;
    const tm = String(x.theirModel || x.machine || '');
    if (recent.some(r => pbNorm_(r.supplier) === pbNorm_(x.supplier) && n_(r.rate) === n_(x.rate) && (n_(r.minQty) || 1) === (n_(x.minQty) || 1) && ((key && String(r.key).toLowerCase() === key) || pbNorm_(r.theirModel) === pbNorm_(tm)))) { dups++; return; }
    if (proof === null) proof = (images || []).length ? pbSaveFiles_(images, 'rate ' + (rates[0].supplier || '')).join(' ') : '';
    const st = admin && key ? 'approved' : 'pending';
    rows.push(pbRow_(PB_RATE_COLS, { id: 'r' + now.toString(36) + i.toString(36) + Math.random().toString(36).slice(2, 4), date: x.date || pbDay_(new Date()), key: key, model: model,
      supplier: String(x.supplier || '').slice(0, 80), supplierCity: String(x.supplierCity || '').slice(0, 40), theirModel: "'" + tm.slice(0, 120), rate: n_(x.rate),
      gstMode: x.gstMode === 'incl' ? 'incl' : 'extra', gst: n_(x.gst) || 18, freight: n_(x.freight), deliveredTo: String(x.deliveredTo || '').slice(0, 40), validTill: x.validTill || '',
      payTerms: String(x.payTerms || '').slice(0, 80), accessories: String(x.accessories || '').slice(0, 200), source: String(x.source || 'WhatsApp').slice(0, 20), proof: proof,
      status: st, by: by, decidedBy: st === 'approved' ? by : '', createdAt: now, notes: String(x.notes || '').slice(0, 300), raw: String(x.raw || '').slice(0, 500),
      currency: String(x.currency || 'INR').toUpperCase().slice(0, 3), fxRate: n_(x.fxRate) || '', incoterm: String(x.incoterm || '').toUpperCase().slice(0, 4), seaFreight: n_(x.seaFreight) || '',
      insurance: n_(x.insurance) || '', clearing: n_(x.clearing) || '', inland: n_(x.inland) || '', minQty: n_(x.minQty) || 1, leadDays: n_(x.leadDays) || '', itc: String(x.itc || '').toLowerCase() === 'no' ? 'no' : '',
      dutyPct: x.dutyPct === '' || x.dutyPct === undefined || x.dutyPct === null ? '' : n_(x.dutyPct) }));
    if (admin && key && tm) maps.push({ name: tm, key: key, model: model });
  });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, PB_RATE_COLS.length).setValues(rows);
  if (maps.length) pbSaveMap_(maps, by);
  if (rows.length) pbSupplierSeen_(rates[0]);
  if (!rows.length && !dups) throw new Error('No rate with a price to save');
  return { saved: rows.length, pending: rows.filter(r => r[PB_RATE_COLS.indexOf('status')] === 'pending').length, duplicates: dups };
}
function pbSupplierSeen_(x) {
  if (!x || !x.supplier) return;
  if (pbSuppliers_().some(y => pbNorm_(y.name) === pbNorm_(x.supplier))) return;
  const cur = String(x.currency || 'INR').toUpperCase(), imp = cur !== 'INR';
  ss_().getSheetByName(PB_SUP).appendRow(pbRow_(PB_SUP_COLS, { name: String(x.supplier).slice(0, 80), city: String(x.supplierCity || ''), phone: String(x.phone || ''), code: pbNextCode_(),
    type: imp ? 'Import' : 'India', country: String(x.country || (imp ? '' : 'India')), currency: cur, incoterm: imp ? String(x.incoterm || 'FOB').toUpperCase() : '', gstReg: 'yes', advancePct: n_(x.advancePct) || '', createdAt: Date.now() }));
}
function pbNextCode_() { let max = 0; rows_(PB_SUP, PB_SUP_COLS).forEach(r => { const m = String(r.code || '').match(/(\d+)$/); if (m) max = Math.max(max, +m[1]); }); return 'SUP-' + String(max + 1).padStart(3, '0'); }
function pbCodes_() {
  const sh = ss_().getSheetByName(PB_SUP), rows = rows_(PB_SUP, PB_SUP_COLS), ci = PB_SUP_COLS.indexOf('code') + 1;
  let max = 0; rows.forEach(r => { const m = String(r.code || '').match(/(\d+)$/); if (m) max = Math.max(max, +m[1]); });
  rows.forEach(r => { if (r.name && !r.code) sh.getRange(r._row, ci).setValue('SUP-' + String(++max).padStart(3, '0')); });
}
function pbPendingCount_() { return rows_(PB_RATES, PB_RATE_COLS).filter(r => r.status === 'pending').length + rows_(PB_REQ, PB_REQ_COLS).filter(r => r.status === 'open').length; }
function pbPending_() {
  const C = pbCtx_(), all = pbAllRates_('');
  const rates = rows_(PB_RATES, PB_RATE_COLS).filter(r => r.status === 'pending').map(r => {
    const x = pbRec_(r); x.model = x.model || (C.cat[x.key] || {}).name || '';
    const cat = (C.cat[x.key] || {}).category, L = pbLanded_(x, x.deliveredTo, C, cat); x.landed = L.landed; x.foreign = L.foreign;
    if (x.key) {
      const others = pbCompare_(all.filter(o => o.key === x.key), x.deliveredTo, C, x.minQty, cat), same = others.find(o => pbNorm_(o.supplier) === pbNorm_(x.supplier)), best = pbBest_(others.filter(o => pbNorm_(o.supplier) !== pbNorm_(x.supplier)));
      x.vsLast = same && same.landed ? Math.round((x.landed - same.landed) / same.landed * 1000) / 10 : null;
      x.vsBest = best ? { supplier: best.supplier, diff: x.landed - best.landed } : null;
    }
    return x;
  }).sort((a, b) => b.createdAt - a.createdAt);
  const requests = rows_(PB_REQ, PB_REQ_COLS).filter(r => r.status === 'open').map(r => ({ id: String(r.id), key: String(r.key), model: String(r.model || ''), city: String(r.city || ''), by: r.by, at: +r.at || 0 }));
  return { rates: rates, requests: requests };
}
function pbDecide_(ids, ok, patch, by) {
  const sh = ss_().getSheetByName(PB_RATES), rows = rows_(PB_RATES, PB_RATE_COLS), cat = pbCat_(), maps = [];
  let n = 0;
  ids.forEach(id => {
    const r = rows.find(x => String(x.id) === String(id)); if (!r) return;
    const set = (c, v) => sh.getRange(r._row, PB_RATE_COLS.indexOf(c) + 1).setValue(v);
    if (ok) {
      const P2 = patch || {}, key = String(P2.key || r.key || '').toLowerCase();
      if (!key) throw new Error('Pick the TL Pathak model for ' + (r.theirModel || 'this rate') + ' first');
      if (P2.key) { set('key', key); set('model', (cat[key] || {}).name || ''); }
      set('status', 'approved'); set('decidedBy', by);
      if (r.theirModel) maps.push({ name: String(r.theirModel), key: key, model: (cat[key] || {}).name || '' });
    } else { set('status', 'rejected'); set('decidedBy', by); }
    n++;
  });
  if (maps.length) pbSaveMap_(maps, by);
  return { done: n };
}
function pbDeleteRate_(id) { const r = rows_(PB_RATES, PB_RATE_COLS).find(x => String(x.id) === id); if (r) ss_().getSheetByName(PB_RATES).deleteRow(r._row); return {}; }
function pbUpdateRate_(id, patch, by) {
  const r = rows_(PB_RATES, PB_RATE_COLS).find(x => String(x.id) === id); if (!r) throw new Error('Rate not found — refresh');
  const sh = ss_().getSheetByName(PB_RATES), cat = pbCat_(), set = (c, v) => sh.getRange(r._row, PB_RATE_COLS.indexOf(c) + 1).setValue(v);
  ['rate', 'freight', 'gst', 'fxRate', 'seaFreight', 'insurance', 'clearing', 'inland', 'minQty', 'leadDays'].forEach(c => { if (patch[c] !== undefined) set(c, patch[c] === '' ? '' : n_(patch[c])); });
  if (patch.dutyPct !== undefined) set('dutyPct', patch.dutyPct === '' ? '' : n_(patch.dutyPct));
  ['supplier', 'supplierCity', 'theirModel', 'deliveredTo', 'validTill', 'payTerms', 'accessories', 'gstMode', 'date', 'notes', 'source', 'currency', 'incoterm', 'itc'].forEach(c => { if (patch[c] !== undefined) set(c, (c === 'theirModel' ? "'" : '') + String(patch[c]).slice(0, 300)); });
  if (patch.key) { const k = String(patch.key).toLowerCase(); set('key', k); set('model', (cat[k] || {}).name || ''); if (r.theirModel) pbSaveMap_([{ name: String(r.theirModel), key: k, model: (cat[k] || {}).name || '' }], by); }
  if (patch.status === 'approved' && !(patch.key || r.key)) throw new Error('Pick the TL Pathak model first');
  if (patch.status === 'approved' || patch.status === 'rejected' || patch.status === 'pending') { set('status', patch.status); set('decidedBy', patch.status === 'pending' ? '' : by); }
  return {};
}
function pbRequest_(key, model, city, by, kind, note) {
  if (!key) throw new Error('No machine');
  const better = kind === 'price';
  const open = rows_(PB_REQ, PB_REQ_COLS).find(r => r.status === 'open' && String(r.key) === key && String(r.by) === by && (String(r.model).indexOf('Better price') === 0) === better);
  if (open && !better) return { already: true };
  ss_().getSheetByName(PB_REQ).appendRow(['q' + Date.now().toString(36), key, ((better ? 'Better price: ' : '') + model + (note ? ' · ' + note : '')).slice(0, 200), city.slice(0, 40), by, Date.now(), 'open']);
  return { asked: true };
}
function pbCloseRequest_(id) { const r = rows_(PB_REQ, PB_REQ_COLS).find(x => String(x.id) === id); if (r) ss_().getSheetByName(PB_REQ).getRange(r._row, PB_REQ_COLS.indexOf('status') + 1).setValue('done'); return {}; }
function pbMine_(by) { return rows_(PB_RATES, PB_RATE_COLS).filter(r => String(r.by) === by).slice(-20).reverse().map(r => ({ date: pbDay_(r.date), model: r.model || r.theirModel, status: r.status, source: r.source })); }

/* ---------------- suppliers ---------------- */
function pbSupplierList_() {
  const list = pbSuppliers_(), rates = rows_(PB_RATES, PB_RATE_COLS).filter(r => r.status === 'approved'), L = pbList_(''), yr = Date.now() - 365 * 864e5;
  let bills = []; try { bills = rows_(SH_PUR, PUR_COLS); } catch (e) {}
  return list.map(s => {
    const n = pbNorm_(s.name), mine = rates.filter(r => pbNorm_(r.supplier) === n).sort((a, b) => pbDay_(a.date).localeCompare(pbDay_(b.date)));
    const byKey = {}; mine.forEach(r => (byKey[String(r.key)] = byKey[String(r.key)] || []).push(r));
    const ch = []; Object.keys(byKey).forEach(k => { const a = byKey[k].filter(r => Date.parse(pbDay_(r.date)) > yr); if (a.length > 1 && n_(a[0].rate)) ch.push((n_(a[a.length - 1].rate) - n_(a[0].rate)) / n_(a[0].rate) * 100); });
    const myBills = bills.filter(b => pbNorm_(b.supplier) === n);
    return Object.assign(s, { rates: mine.length, models: Object.keys(byKey).length, lastRate: mine.length ? pbDay_(mine[mine.length - 1].date) : '',
      cheapest: L.rows.filter(r => pbNorm_(r.bestFrom) === n).length, change: ch.length ? Math.round(ch.reduce((a, b) => a + b, 0) / ch.length * 10) / 10 : null,
      bills: myBills.length, billValue: Math.round(myBills.reduce((a, b) => a + n_(b.amount), 0)),
      recent: mine.slice(-8).reverse().map(r => ({ date: pbDay_(r.date), model: r.model || String(r.theirModel || ''), rate: n_(r.rate), currency: String(r.currency || 'INR'), key: String(r.key || '') })) });
  }).sort((a, b) => b.rates - a.rates || String(a.name).localeCompare(String(b.name)));
}
function pbSaveSupplier_(x, oldName) {
  if (!String(x.name || '').trim()) throw new Error('Write the supplier name');
  const sh = ss_().getSheetByName(PB_SUP), rows = rows_(PB_SUP, PB_SUP_COLS);
  const ex = rows.find(r => pbNorm_(r.name) === pbNorm_(oldName || x.name));
  if (!ex && rows.some(r => pbNorm_(r.name) === pbNorm_(x.name))) throw new Error('A supplier with this name already exists');
  const imp = x.type === 'Import';
  const o = { name: String(x.name).trim().slice(0, 80), city: String(x.city || '').slice(0, 40), phone: String(x.phone || '').replace(/[^\d+]/g, '').slice(0, 16), notes: String(x.notes || '').slice(0, 300),
    code: ex ? (ex.code || pbNextCode_()) : pbNextCode_(), type: imp ? 'Import' : 'India', country: String(x.country || (imp ? '' : 'India')).slice(0, 40), currency: String(x.currency || (imp ? 'USD' : 'INR')).toUpperCase().slice(0, 3),
    incoterm: imp ? String(x.incoterm || 'FOB').toUpperCase().slice(0, 4) : '', email: String(x.email || '').slice(0, 80), gstin: gst_(x.gstin || ''), state: String(x.state || '').slice(0, 40),
    gstReg: String(x.gstReg || 'yes') === 'no' ? 'no' : 'yes', msme: String(x.msme || '').slice(0, 30), contact: String(x.contact || '').slice(0, 60), payTerms: String(x.payTerms || '').slice(0, 80),
    advancePct: n_(x.advancePct) || '', creditDays: n_(x.creditDays) || '', leadDays: n_(x.leadDays) || '', createdAt: ex ? ex.createdAt : Date.now() };
  if (ex) sh.getRange(ex._row, 1, 1, PB_SUP_COLS.length).setValues([pbRow_(PB_SUP_COLS, o)]); else sh.appendRow(pbRow_(PB_SUP_COLS, o));
  if (ex && pbNorm_(oldName) !== pbNorm_(o.name)) {   // renamed: carry the rates over
    const rs = ss_().getSheetByName(PB_RATES), ci = PB_RATE_COLS.indexOf('supplier') + 1;
    rows_(PB_RATES, PB_RATE_COLS).forEach(r => { if (pbNorm_(r.supplier) === pbNorm_(oldName)) rs.getRange(r._row, ci).setValue(o.name); });
  }
  return { code: o.code };
}
function pbDeleteSupplier_(name) { const r = rows_(PB_SUP, PB_SUP_COLS).find(x => pbNorm_(x.name) === pbNorm_(name)); if (r) ss_().getSheetByName(PB_SUP).deleteRow(r._row); return {}; }

/* ---------------- names → models (Tally names, supplier model names) ---------------- */
function pbSaveMap_(maps, by) {
  const sh = ss_().getSheetByName(PB_MAP), rows = rows_(PB_MAP, PB_MAP_COLS), add = [];
  maps.forEach(m => {
    const n = pbNorm_(m.name), key = String(m.key || '').toLowerCase(); if (!n) return;
    const ex = rows.find(r => pbNorm_(r.name) === n);
    if (ex) { if (!key) sh.getRange(ex._row, 2).setValue('skip'); else { sh.getRange(ex._row, 2).setValue(key); sh.getRange(ex._row, 3).setValue(m.model || ''); } }
    else add.push([String(m.name).slice(0, 160), key || 'skip', m.model || '', by, Date.now()]);
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, PB_MAP_COLS.length).setValues(add);
  return { saved: maps.length };
}
/* Stock Live bill lines and price-list lines whose name is not tied to a model yet. */
function pbUnmatched_() {
  const maps = pbMaps_(), groupKey = {}, out = {};
  try { rows_(SH_ITEMS, ITEM_COLS).forEach(i => { if (i.catalogKey && i.group) groupKey[pbNorm_(i.group)] = 1; }); } catch (e) {}
  const known = (...names) => names.some(n => { const x = pbNorm_(n); return x && (maps[x] || groupKey[x]); });
  const add = (name, alt, source, supplier, rate, date) => {
    const k = pbNorm_(name); if (!k || !rate) return;
    const o = out[k] = out[k] || { name: String(name).slice(0, 160), alt: String(alt || '').slice(0, 120), source: source, supplier: '', count: 0, last: 0, lastDate: '' };
    o.count++; if (date >= o.lastDate) { o.lastDate = date; o.last = Math.round(rate); o.supplier = String(supplier || ''); }
  };
  try { rows_(SH_PUR, PUR_COLS).forEach(r => { if (known(r.desc, r.group)) return; add(r.desc || r.group, r.desc ? r.group : '', 'Bill', r.supplier, n_(r.rate), pbDay_(r.date)); }); } catch (e) {}
  try { rows_(SH_PLI, PLI_COLS).forEach(r => { if (String(r.type || '').toLowerCase().indexOf('spare') >= 0) return; if (known(r.model, r.desc, r.group)) return;
    add(r.model || r.desc || r.group, [r.desc, r.group].filter(Boolean).join(' · '), 'Price list', r.manufacturer, n_(r.netPrice), pbDay_(r.validFrom)); }); } catch (e) {}
  return Object.keys(out).map(k => out[k]).sort((a, b) => b.count - a.count).slice(0, 600);
}

/* ---------------- Tally purchase register import ---------------- */
function pbImport_(rows, deliveredTo, source, by) {
  rows = (rows || []).slice(0, 5000);
  const cat = pbCat_(), maps = [], seen = {}, now = Date.now(), out = [];
  rows.forEach((x, i) => {
    const key = String(x.key || '').toLowerCase(), nm = String(x.name || '').trim();
    if (nm && !seen[pbNorm_(nm)]) { seen[pbNorm_(nm)] = 1; maps.push({ name: nm, key: key === 'skip' ? '' : key, model: (cat[key] || {}).name || '' }); }
    if (!key || key === 'skip') return;
    const qty = n_(x.qty) || 1, rate = n_(x.rate) || (n_(x.amount) / qty);
    if (!rate) return;
    out.push(pbRow_(PB_RATE_COLS, { id: 't' + now.toString(36) + i.toString(36), date: pbDay_(x.date) || x.date || '', key: key, model: (cat[key] || {}).name || '', supplier: String(x.supplier || '').slice(0, 80),
      theirModel: "'" + nm.slice(0, 120), rate: Math.round(rate), gstMode: 'extra', gst: 18, freight: 0, deliveredTo: deliveredTo, source: source.slice(0, 20), status: 'approved', by: by, decidedBy: by,
      createdAt: now, notes: x.invoice ? 'Voucher ' + x.invoice : '', currency: 'INR', minQty: 1 }));
  });
  if (out.length) { const sh = ss_().getSheetByName(PB_RATES); sh.getRange(sh.getLastRow() + 1, 1, out.length, PB_RATE_COLS.length).setValues(out); }
  if (maps.length) pbSaveMap_(maps, by);
  return { imported: out.length, names: maps.length };
}

/* ---------------- settings ---------------- */
function pbSettings_() {
  const cats = {}; catalogue_().catalog.forEach(c => { if (c.category) cats[c.category] = 1; });
  return { rules: rows_(PB_RULES, PB_RULE_COLS).filter(r => r.category).map(r => ({ category: String(r.category), markup: n_(r.markup), minMargin: n_(r.minMargin) })),
    duty: rows_(PB_DUTY, PB_DUTY_COLS).filter(r => r.category).map(r => ({ category: String(r.category), hsCode: String(r.hsCode || ''), bcd: n_(r.bcd), aidc: n_(r.aidc), sws: r.sws === '' ? 10 : n_(r.sws) })),
    freight: pbFreightTable_(), learned: pbFreightLearn_(), categories: Object.keys(cats).sort(), general: pbSettingsObj_(), fx: pbFx_(false),
    cities: locs_().map(l => pbCity_(l.city || l.name)).filter((c, i, a) => c && a.indexOf(c) === i),
    maps: rows_(PB_MAP, PB_MAP_COLS).map(r => ({ name: String(r.name), key: String(r.key), model: String(r.model || '') })) };
}
function pbSaveSettings_(s) {
  const put = (name, cols, rows) => { const sh = ss_().getSheetByName(name); if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).clearContent(); if (rows.length) sh.getRange(2, 1, rows.length, cols.length).setValues(rows); };
  if (Array.isArray(s.rules)) { const r = s.rules.filter(x => x.category).map(x => [String(x.category).slice(0, 60), n_(x.markup), n_(x.minMargin)]); if (!r.some(x => String(x[0]).toLowerCase() === 'default')) r.unshift(['Default', 20, 10]); put(PB_RULES, PB_RULE_COLS, r); }
  if (Array.isArray(s.duty)) { const r = s.duty.filter(x => x.category).map(x => [String(x.category).slice(0, 60), "'" + String(x.hsCode || '').slice(0, 12), n_(x.bcd), n_(x.aidc), x.sws === '' ? 10 : n_(x.sws)]); if (!r.some(x => String(x[0]).toLowerCase() === 'default')) r.unshift(['Default', '', 7.5, 0, 10]); put(PB_DUTY, PB_DUTY_COLS, r); }
  if (Array.isArray(s.freight)) put(PB_FREIGHT, PB_FREIGHT_COLS, s.freight.filter(x => x.fromCity && x.toCity).map(x => [String(x.fromCity).slice(0, 40), String(x.toCity).slice(0, 40), n_(x.amount)]));
  if (s.general) { const g = {}; Object.keys(PB_DEF).forEach(k => { if (s.general[k] !== undefined) g[k] = k === 'hideNames' ? !!s.general[k] : n_(s.general[k]); }); P.setProperty('PB_SETTINGS', JSON.stringify(Object.assign(pbSettingsObj_(), g))); }
  if (s.fxRefresh) pbFx_(true);
  return {};
}
/* Freight per machine seen on purchase bills (bill freight shared across lines): supplier city → branch city. */
function pbFreightLearn_() {
  const sup = pbSuppliers_(), have = pbFreightTable_(), g = {};
  let bills = []; try { bills = rows_(SH_PUR, PUR_COLS); } catch (e) { return []; }
  bills.forEach(b => {
    const s = sup.find(x => pbNorm_(x.name) === pbNorm_(b.supplier)), from = s && s.city, to = pbCity_(b.locationName), f = n_(b.landedPerUnit) - n_(b.rate);
    if (!from || !to || f <= 0 || pbSameCity_(from, to)) return;
    const k = pbCity_(from) + '→' + to; (g[k] = g[k] || []).push(f);
  });
  return Object.keys(g).map(k => { const a = g[k].sort((x, y) => x - y), [from, to] = k.split('→'); return { fromCity: from, toCity: to, amount: Math.round(a[Math.floor(a.length / 2)] / 100) * 100, bills: a.length }; })
    .filter(x => !have.some(h => pbSameCity_(h.fromCity, x.fromCity) && pbSameCity_(h.toCity, x.toCity))).sort((a, b) => b.bills - a.bills).slice(0, 40);
}

/* ---------------- proof files (pictures and PDFs) ---------------- */
function pbSaveFiles_(arr, label) {
  const f = folder_('INV_FOLDER', 'TL Pathak Purchase Invoices'), urls = [];
  (arr || []).slice(0, 8).forEach((d, ix) => {
    const m = String(d).match(/^data:((?:image\/[\w.+-]+)|application\/pdf);base64,(.+)$/); if (!m) return;
    const pdf = m[1] === 'application/pdf';
    const file = f.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], String(label || 'rate').replace(/[^\w\- ]/g, '').slice(0, 40) + '_' + Date.now() + '_' + ix + (pdf ? '.pdf' : '.jpg')));
    // kept private: the Price Book app opens it through the signed-in 'file' action
    urls.push(pdf ? 'https://drive.google.com/file/d/' + file.getId() + '/view' : 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w1600');
  });
  return urls;
}

/* ---------------- every rate record (the Rates list) ---------------- */
function pbRates_() {
  const C = pbCtx_();
  return rows_(PB_RATES, PB_RATE_COLS).map(r => {
    const x = pbRec_(r), e = C.cat[x.key] || {}, s = C.sup(x.supplier) || {};
    x.model = x.model || e.name || ''; x.category = e.category || ''; x.supplierCity = x.supplierCity || s.city || ''; x.supplierType = s.type || (x.currency !== 'INR' ? 'Import' : 'India');
    const L = pbLanded_(x, x.deliveredTo, C, x.category); x.landed = L.landed; x.calc = L; x.fresh = x.status === 'approved' ? pbStatus_(x) : ''; x.days = pbAge_(x.date);
    return x;
  }).sort((a, b) => b.createdAt - a.createdAt).slice(0, 3000);
}

/* ---------------- overview (home screen to-do) ---------------- */
function pbOverview_(me, admin, cost, by) {
  const rates = rows_(PB_RATES, PB_RATE_COLS), reqs = rows_(PB_REQ, PB_REQ_COLS).filter(r => r.status === 'open');
  const o = { mine: rates.filter(r => String(r.by) === by).slice(-8).reverse().map(r => ({ date: pbDay_(r.date), model: r.model || String(r.theirModel || ''), supplier: admin ? String(r.supplier || '') : '', status: String(r.status || ''), source: String(r.source || '') })),
    myRequests: reqs.filter(r => String(r.by) === by).length };
  if (admin) { o.pending = rates.filter(r => r.status === 'pending').length; o.requests = reqs.length; try { o.unmatched = pbUnmatched_().length; } catch (e) { o.unmatched = 0; } o.email = pbEmailStatus_(); o.fx = pbFx_(false); }
  if (cost) {
    const L = pbList_('');
    o.models = L.rows.length; o.stale = L.rows.filter(r => r.status !== 'fresh').length; o.imported = L.rows.filter(r => r.imported).length;
    o.staleTop = L.rows.filter(r => r.status !== 'fresh').sort((a, b) => b.days - a.days).slice(0, 6).map(r => ({ key: r.key, model: r.model, days: r.days, status: r.status, bestFrom: r.bestFrom }));
    if (!admin) pbHide_(o.staleTop, { admin: false });
    const wk = Date.now() - 7 * 864e5; o.week = rates.filter(r => +r.createdAt > wk).length;
  }
  return o;
}

/* ---------------- email inbox: rates sent or forwarded to <you>+rates@gmail.com ---------------- */
function pbEmailAddr_() { const e = OWNER_EMAIL; const i = e.indexOf('@'); return P.getProperty('PB_EMAIL_ADDR') || (e.slice(0, i) + '+rates' + e.slice(i)); }
function pbEmailStatus_() {
  const on = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'pbEmailJob');
  return { on: on, address: pbEmailAddr_(), last: +(P.getProperty('PB_EMAIL_LAST') || 0), lastFound: +(P.getProperty('PB_EMAIL_FOUND') || 0), lastError: P.getProperty('PB_EMAIL_ERR') || '' };
}
function pbEmailSetup_(on) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'pbEmailJob').forEach(t => ScriptApp.deleteTrigger(t));
  if (on) ScriptApp.newTrigger('pbEmailJob').timeBased().everyMinutes(15).create();
  return pbEmailStatus_();
}
/* Run once from the editor to allow Gmail access and switch the email inbox on. */
function setupPriceBookEmail() { GmailApp.getInboxUnreadCount(); pbEmailSetup_(true); Logger.log('Email inbox is on. Send or forward supplier rates to ' + pbEmailAddr_()); }
function pbEmailJob() { try { pbEmailScan_(); } catch (e) { P.setProperty('PB_EMAIL_ERR', String(e && e.message || e).slice(0, 300)); } }
function pbEmailScan_() {
  pbEnsure_();
  const addr = pbEmailAddr_(), done = GmailApp.getUserLabelByName('Price Book/Done') || GmailApp.createLabel('Price Book/Done');
  const threads = GmailApp.search('(to:' + addr + ' OR label:price-book) -label:price-book-done newer_than:30d', 0, 15);
  let found = 0, dups = 0;
  threads.forEach(t => {
    const m = t.getMessages().pop();
    try {
      const from = m.getFrom(), name = (from.match(/^"?([^"<]+)"?\s*</) || [])[1] || from;
      const text = ('Subject: ' + m.getSubject() + '\nFrom: ' + from + '\n\n' + m.getPlainBody()).slice(0, 15000);
      const files = m.getAttachments({ includeInlineImages: false }).filter(a => /^image\/|application\/pdf/.test(a.getContentType()) && a.getSize() < 6e6).slice(0, 4)
        .map(a => 'data:' + a.getContentType() + ';base64,' + Utilities.base64Encode(a.getBytes()));
      const R = pbRead_(text, files);
      if ((R.items || []).some(it => n_(it.rate))) {
        const rates = R.items.filter(it => n_(it.rate)).map(it => Object.assign({}, it, { supplier: R.supplier || String(name).trim(), supplierCity: R.supplierCity || '', country: R.country || '', date: R.date || pbDay_(m.getDate()), source: 'Email', raw: text.slice(0, 500), notes: 'Email: ' + m.getSubject().slice(0, 120) }));
        const res = pbSave_(rates, files, 'Email inbox', false); found += res.saved; dups += res.duplicates;
      }
    } catch (e) { P.setProperty('PB_EMAIL_ERR', String(e && e.message || e).slice(0, 300)); }
    t.addLabel(done);
  });
  P.setProperty('PB_EMAIL_LAST', String(Date.now())); P.setProperty('PB_EMAIL_FOUND', String(found));
  if (found) P.deleteProperty('PB_EMAIL_ERR');
  return { threads: threads.length, rates: found, duplicates: dups };
}

/* ---------------- the morning summary (switched off in dailyJob for now) ---------------- */
function pbDaily_(force) {
  pbEnsure_();
  const A = alerts_(), to = String(A.emails || '').split(/[,;\s]+/).filter(x => /@/.test(x)).join(','); if (!to) return { sent: 0 };
  const pend = pbPending_(), list = pbList_('');
  if (!force && !pend.rates.length && !pend.requests.length) return { sent: 0 };
  let body = '<p><b>' + pend.rates.length + '</b> rates waiting for approval · <b>' + pend.requests.length + '</b> requests.</p>';
  if (pend.rates.length) body += table_(['Model', 'Supplier', 'Rate', 'Landed', 'Sent by'], pend.rates.slice(0, 20).map(r => [r.model || r.theirModel, r.supplier, (r.currency !== 'INR' ? r.currency + ' ' + r.rate : rs_(r.rate)), rs_(r.landed), r.by]));
  const stale = list.rows.filter(r => r.status !== 'fresh').slice(0, 15);
  if (stale.length) body += '<h3>Rates getting old</h3>' + table_(['Model', 'Best from', 'Age (days)'], stale.map(r => [r.model, r.bestFrom, r.days]));
  MailApp.sendEmail({ to: to, subject: 'TL Pathak Price Book — ' + pend.rates.length + ' to approve', htmlBody: mailWrap_('Price Book', body) });
  return { sent: 1 };
}
