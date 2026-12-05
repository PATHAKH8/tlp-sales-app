/* ================= TL PATHAK PRICE BOOK =================
 * Every buying rate, from every source, in one place.
 * Lives in the same Apps Script project as StockAPI.gs and uses its helpers
 * (rows_, ensure_, catalogue_, locs_, gemini_, savePhotos_, …).
 *
 * Tabs it creates in the stock Google Sheet:
 *   PB_Rates      one row per rate (WhatsApp, email, quotation, price list, phone, Tally)
 *   PB_Map        "this name means that TL Pathak model" (Tally names, supplier model names)
 *   PB_Rules      markup % and minimum margin % per category
 *   PB_Freight    approximate freight from a supplier city to a branch city
 *   PB_Suppliers  supplier name, city, WhatsApp number
 *   PB_Requests   "please get a fresh rate" requests from the sales team
 *
 * Purchase bills (Purchases tab) and manufacturer price lists (Price_List_Items) are read
 * automatically as rates too, once their names are mapped to a model.
 *
 * Who sees what:
 *   everyone signed in   → Quote at, rate freshness, stock (pbPrice) and may submit rates
 *   branch in-charge too → Lowest (floor price)
 *   admin / "sees buy prices" → suppliers, buying rates, landed cost, margins (pbPrice details, pbList)
 *   admin only           → approve rates, settings, Tally import
 */
const PB_RATES = 'PB_Rates', PB_MAP = 'PB_Map', PB_RULES = 'PB_Rules', PB_FREIGHT = 'PB_Freight', PB_SUP = 'PB_Suppliers', PB_REQ = 'PB_Requests';
const PB_RATE_COLS = ['id','date','key','model','supplier','supplierCity','theirModel','rate','gstMode','gst','freight','deliveredTo','validTill','payTerms','accessories','source','proof','status','by','decidedBy','createdAt','notes','raw'];
const PB_MAP_COLS = ['name','key','model','by','at'];
const PB_RULE_COLS = ['category','markup','minMargin'];
const PB_FREIGHT_COLS = ['fromCity','toCity','amount'];
const PB_SUP_COLS = ['name','city','phone','notes'];
const PB_REQ_COLS = ['id','key','model','city','by','at','status'];
const PB_FRESH = 90, PB_OLD = 180;

function pbEnsure_() {
  if (P.getProperty('PB_READY') === '3') return;
  const ss = ss_();
  ensure_(ss, PB_RATES, PB_RATE_COLS); ensure_(ss, PB_MAP, PB_MAP_COLS); ensure_(ss, PB_FREIGHT, PB_FREIGHT_COLS);
  ensure_(ss, PB_SUP, PB_SUP_COLS); ensure_(ss, PB_REQ, PB_REQ_COLS);
  const r = ensure_(ss, PB_RULES, PB_RULE_COLS);
  if (r.getLastRow() < 2) r.appendRow(['Default', 20, 10]);
  P.setProperty('PB_READY', '3');
}
/* Run once from the editor after pasting this file (setup() does not need to run again). */
function setupPriceBook() { P.deleteProperty('PB_READY'); pbEnsure_(); Logger.log('Price Book tabs are ready.'); }

/* ---------------- router (called from handle_ in StockAPI.gs) ---------------- */
function pb_(a, p, me, isPost) {
  pbEnsure_();
  const admin = me.role === 'admin', cost = admin || !!me.cost, viewer = me.role === 'viewer';
  const by = String(me.name || me.email).slice(0, 40);
  const need = x => { if (x === 'admin' && !admin) throw new Error('Admins only'); if (x === 'cost' && !cost) throw new Error('Your login cannot see buying prices'); };
  if (!isPost) {
    switch (a) {
      case 'pbBoot': return { ok: true, data: { me: { name: me.name, email: me.email, role: me.role, admin: admin, cost: cost, location: me.location || '' },
        locations: locs_().map(l => ({ id: l.id, name: l.name, city: pbCity_(l.city || l.name) })), pending: admin ? pbPendingCount_() : 0 } };
      case 'pbPrice': return { ok: true, data: pbPrice_(String(p.key || ''), String(p.city || ''), cost, cost || !!me.manager) };
      case 'pbList': need('cost'); return { ok: true, data: pbList_(String(p.city || '')) };
      case 'pbPending': need('admin'); return { ok: true, data: pbPending_() };
      case 'pbSettings': need('admin'); return { ok: true, data: pbSettings_() };
      case 'pbMine': return { ok: true, data: pbMine_(by) };
      case 'pbUnmatched': need('admin'); return { ok: true, data: pbUnmatched_() };
    }
    return { ok: false, error: 'Unknown action' };
  }
  if (viewer) return { ok: false, error: 'Your account is view-only' };
  if (a === 'pbRead') return { ok: true, data: pbRead_(String(p.text || ''), p.images || []) };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    let res;
    switch (a) {
      case 'pbSave': res = pbSave_(p.rates || [], p.images || [], by, admin); break;
      case 'pbDecide': need('admin'); res = pbDecide_(p.ids || [String(p.id || '')], !!p.ok, p.patch || null, by); break;
      case 'pbRequest': res = pbRequest_(String(p.key || ''), String(p.model || ''), String(p.city || ''), by, String(p.kind || 'rate'), String(p.note || '')); break;
      case 'pbCloseRequest': need('admin'); res = pbCloseRequest_(String(p.id || '')); break;
      case 'pbSaveSettings': need('admin'); res = pbSaveSettings_(p.settings || {}); break;
      case 'pbSaveMap': need('admin'); res = pbSaveMap_(p.maps || [], by); break;
      case 'pbImport': need('admin'); res = pbImport_(p.rows || [], String(p.deliveredTo || ''), String(p.source || 'Tally'), by); break;
      case 'pbDeleteRate': need('admin'); res = pbDeleteRate_(String(p.id || '')); break;
      default: return { ok: false, error: 'Unknown action' };
    }
    SpreadsheetApp.flush();
    return { ok: true, res: res };
  } finally { lock.releaseLock(); }
}

/* ---------------- small helpers ---------------- */
function pbNorm_(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function pbCity_(s) { const t = pbNorm_(s).replace(/\b(hq|showroom|warehouse|main|branch|ho)\b/g, ' ').trim(); const w = t.split(' ').filter(Boolean); return w.length ? w[w.length - 1].replace(/^\w/, c => c.toUpperCase()) : ''; }
function pbSameCity_(a, b) { const x = pbNorm_(pbCity_(a)), y = pbNorm_(pbCity_(b)); return !!x && x === y; }
function pbDay_(v) { const s = d_(v); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''; }
function pbAge_(date) { const t = Date.parse(date); return isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : 9999; }
function pbRound_(x) { return Math.round((+x || 0) / 100) * 100; }
function pbCat_() { const m = {}; catalogue_().catalog.forEach(c => m[String(c.key).toLowerCase()] = c); return m; }
function pbRules_() { const m = {}; rows_(PB_RULES, PB_RULE_COLS).forEach(r => { if (r.category) m[String(r.category).trim().toLowerCase()] = { markup: n_(r.markup), minMargin: n_(r.minMargin) }; }); if (!m['default']) m['default'] = { markup: 20, minMargin: 10 }; return m; }
function pbRuleFor_(rules, category) { return rules[String(category || '').trim().toLowerCase()] || rules['default']; }
function pbMaps_() { const m = {}; rows_(PB_MAP, PB_MAP_COLS).forEach(r => { const n = pbNorm_(r.name); if (n && r.key) m[n] = { key: String(r.key).toLowerCase(), model: r.model }; }); return m; }
function pbSuppliers_() { return rows_(PB_SUP, PB_SUP_COLS).filter(r => r.name).map(r => ({ name: String(r.name), city: String(r.city || ''), phone: String(r.phone || ''), notes: String(r.notes || '') })); }
function pbFreightTable_() { return rows_(PB_FREIGHT, PB_FREIGHT_COLS).filter(r => r.fromCity && r.toCity).map(r => ({ fromCity: String(r.fromCity), toCity: String(r.toCity), amount: n_(r.amount) })); }

/* Base rate without GST, plus freight to the city asked for. */
function pbLanded_(r, city, freightTable) {
  const base = r.gstMode === 'incl' && r.gst ? r.rate / (1 + r.gst / 100) : r.rate;
  let freight = r.freight, approx = false;
  if (city && r.deliveredTo && !pbSameCity_(r.deliveredTo, city)) {
    const f = freightTable.find(x => pbSameCity_(x.fromCity, r.supplierCity) && pbSameCity_(x.toCity, city));
    if (f) freight = f.amount; else if (pbSameCity_(r.supplierCity, city)) freight = 0; else approx = true;
  } else if (city && !r.deliveredTo) {
    const f = freightTable.find(x => pbSameCity_(x.fromCity, r.supplierCity) && pbSameCity_(x.toCity, city));
    if (f) freight = f.amount; else if (!freight) approx = true;
  }
  return { base: Math.round(base), freight: Math.round(freight || 0), landed: Math.round(base + (freight || 0)), approx: approx };
}
function pbStatus_(r) {
  const age = pbAge_(r.date), expired = r.validTill && pbDay_(r.validTill) && pbDay_(r.validTill) < pbDay_(new Date());
  if (age > PB_OLD) return 'old';
  if (age > PB_FRESH || expired) return 'check';
  return 'fresh';
}
const PB_STATUS_TXT = { fresh: 'Fresh', check: 'Check rate', old: "Don't quote", none: 'No rate yet' };

/* ---------------- all rates for one or every model ---------------- */
// Returns [{key, supplier, supplierCity, theirModel, rate, gstMode, gst, freight, deliveredTo, date, validTill, source, proof, id, …}]
function pbAllRates_(onlyKey) {
  const out = [], maps = pbMaps_(), sup = pbSuppliers_(), supCity = n => { const s = sup.find(x => pbNorm_(x.name) === pbNorm_(n)); return s ? s.city : ''; };
  const want = k => !onlyKey || k === onlyKey;
  rows_(PB_RATES, PB_RATE_COLS).forEach(r => {
    const k = String(r.key || '').toLowerCase();
    if (!k || r.status !== 'approved' || !want(k)) return;
    out.push({ id: String(r.id), key: k, model: r.model, supplier: String(r.supplier || ''), supplierCity: String(r.supplierCity || '') || supCity(r.supplier),
      theirModel: String(r.theirModel || ''), rate: n_(r.rate), gstMode: String(r.gstMode || 'extra'), gst: n_(r.gst) || 18, freight: n_(r.freight),
      deliveredTo: String(r.deliveredTo || ''), date: pbDay_(r.date), validTill: pbDay_(r.validTill), payTerms: String(r.payTerms || ''),
      accessories: String(r.accessories || ''), source: String(r.source || ''), proof: String(r.proof || ''), notes: String(r.notes || '') });
  });
  // Purchase bills: group or description mapped to a model. The stock items tied to a model also teach the group name.
  const groupKey = {};
  try { rows_(SH_ITEMS, ITEM_COLS).forEach(i => { if (i.catalogKey && i.group) groupKey[pbNorm_(i.group)] = String(i.catalogKey).toLowerCase(); }); } catch (e) {}
  const keyOf = (...names) => { for (const n of names) { const x = pbNorm_(n); if (!x) continue; if (maps[x]) return maps[x].key === 'skip' ? '' : maps[x].key; if (groupKey[x]) return groupKey[x]; } return ''; };
  try {
    rows_(SH_PUR, PUR_COLS).forEach(r => {
      const k = keyOf(r.desc, r.group); if (!k || !want(k)) return;
      out.push({ id: 'bill:' + r.invoiceId, key: k, supplier: String(r.supplier || ''), supplierCity: supCity(r.supplier), theirModel: String(r.desc || r.group || ''),
        rate: n_(r.rate), gstMode: 'extra', gst: n_(r.gst) || 18, freight: Math.max(0, Math.round(n_(r.landedPerUnit) - n_(r.rate))), deliveredTo: pbCity_(r.locationName),
        date: pbDay_(r.date), validTill: '', source: 'Bill', proof: '', notes: 'Invoice ' + r.invoiceNo });
    });
  } catch (e) {}
  try {
    rows_(SH_PLI, PLI_COLS).forEach(r => {
      const k = keyOf(r.model, r.desc, r.group); if (!k || !want(k)) return;
      out.push({ id: 'list:' + r.listId, key: k, supplier: String(r.manufacturer || ''), supplierCity: supCity(r.manufacturer), theirModel: String(r.model || r.desc || ''),
        rate: n_(r.netPrice), gstMode: 'extra', gst: n_(r.gst) || 18, freight: 0, deliveredTo: '', date: pbDay_(r.validFrom), validTill: '', source: 'Price list', proof: '', notes: '' });
    });
  } catch (e) {}
  return out;
}

/* Latest rate per supplier, with landed cost to the city, best first. */
function pbCompare_(rates, city, freightTable) {
  const latest = {};
  rates.forEach(r => { const s = pbNorm_(r.supplier) || r.id; if (!latest[s] || r.date > latest[s].date) latest[s] = r; });
  return Object.keys(latest).map(s => { const r = latest[s], L = pbLanded_(r, city, freightTable);
    return Object.assign({}, r, L, { status: pbStatus_(r), days: pbAge_(r.date) }); })
    .sort((x, y) => (x.status === 'fresh' ? 0 : x.status === 'check' ? 1 : 2) - (y.status === 'fresh' ? 0 : y.status === 'check' ? 1 : 2) || x.landed - y.landed);
}
function pbBest_(cmp) {
  for (const st of ['fresh', 'check', 'old']) { const c = cmp.filter(x => x.status === st); if (c.length) return c.reduce((a, b) => b.landed < a.landed ? b : a); }
  return null;
}

/* ---------------- the price card ---------------- */
function pbPrice_(key, city, cost, floor) {
  key = String(key || '').trim().toLowerCase();
  if (!key) throw new Error('No machine');
  const cat = pbCat_(), entry = cat[key] || null, rules = pbRules_(), rule = pbRuleFor_(rules, entry && entry.category);
  const ft = pbFreightTable_(), cmp = pbCompare_(pbAllRates_(key), city, ft), best = pbBest_(cmp);
  // stock at this city and everywhere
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
  const out = { key: key, model: entry ? entry.name : key, category: entry ? entry.category : '', city: city,
    quote: best ? pbRound_(best.landed * (1 + rule.markup / 100)) : 0, lowest: best ? pbRound_(best.landed * (1 + rule.minMargin / 100)) : 0,
    status: status, statusText: PB_STATUS_TXT[status], rateDate: best ? best.date : '', validTill: best ? best.validTill : '',
    stock: { here: local, total: total, text: Object.keys(here).map(k => k + ' ' + here[k]).join(' · ') },
    reason: !best ? 'No buying rate in the price book yet. Ask your admin for a price.'
      : status === 'fresh' ? 'Based on a ' + best.days + '-day-old rate' + (city ? ', delivered to ' + city : '') + '.'
      : status === 'check' ? 'The rate is ' + best.days + ' days old or past its validity. Get it confirmed before quoting.'
      : 'The rate is ' + best.days + ' days old. Do not quote until it is updated.' };
  if (!floor) { delete out.lowest; out.floorHidden = true; }
  if (cost) {
    const unit = units.filter(u => u.here && u.cost).sort((a, b) => b.days - a.days)[0] || null;
    Object.assign(out, { markup: rule.markup, minMargin: rule.minMargin, cost: best ? best.landed : 0, costFrom: best ? best.supplier : '', costApprox: best ? best.approx : false,
      suppliers: cmp.map(r => ({ supplier: r.supplier, city: r.supplierCity, theirModel: r.theirModel, rate: r.rate, gstMode: r.gstMode, gst: r.gst, base: r.base, freight: r.freight,
        approx: r.approx, landed: r.landed, date: r.date, days: r.days, validTill: r.validTill, status: r.status, source: r.source, proof: r.proof, payTerms: r.payTerms, accessories: r.accessories, phone: (pbSuppliers_().find(s => pbNorm_(s.name) === pbNorm_(r.supplier)) || {}).phone || '' })),
      units: units, unit: unit, margin: unit && out.quote ? { cost: unit.cost, amount: out.quote - unit.cost, pct: Math.round((out.quote - unit.cost) / unit.cost * 100) } : (best && out.quote ? { cost: best.landed, amount: out.quote - best.landed, pct: Math.round((out.quote - best.landed) / best.landed * 100) } : null) });
  }
  return out;
}

/* Every model with a rate: the owner's list. */
function pbList_(city) {
  const cat = pbCat_(), rules = pbRules_(), ft = pbFreightTable_(), by = {};
  pbAllRates_('').forEach(r => (by[r.key] = by[r.key] || []).push(r));
  const rows = Object.keys(by).map(k => {
    const cmp = pbCompare_(by[k], city, ft), best = pbBest_(cmp), next = cmp.filter(x => x !== best)[0] || null, e = cat[k] || {}, rule = pbRuleFor_(rules, e.category);
    const bills = by[k].filter(x => x.source === 'Bill' || x.source === 'Tally').sort((a, b) => b.date.localeCompare(a.date))[0] || null;
    return { key: k, model: e.name || (by[k][0].model) || k, category: e.category || '', best: best ? best.landed : 0, bestFrom: best ? best.supplier : '', status: best ? best.status : 'none', days: best ? best.days : 0,
      next: next ? next.landed : 0, nextFrom: next ? next.supplier : '', lastBuy: bills ? bills.rate : 0, lastBuyDate: bills ? bills.date : '', suppliers: cmp.length,
      quote: best ? pbRound_(best.landed * (1 + rule.markup / 100)) : 0, markup: rule.markup };
  }).sort((a, b) => String(a.category).localeCompare(String(b.category)) || String(a.model).localeCompare(String(b.model)));
  return { rows: rows, city: city, totals: { models: rows.length, check: rows.filter(r => r.status !== 'fresh').length } };
}

/* ---------------- reading a WhatsApp message, email, quotation or price list ---------------- */
function pbRead_(text, images) {
  text = String(text || '').slice(0, 20000);
  if (!text.trim() && !(images || []).length) throw new Error('Paste the message or add a photo first');
  const prompt = 'You read supplier rate messages for TL Pathak Group, an Indian machinery trader. The input is a WhatsApp message, email, quotation or price list (text and/or photos). ' +
    'Today is ' + pbDay_(new Date()) + '. Return JSON only: {"supplier":"","supplierCity":"","date":"YYYY-MM-DD or empty","items":[{"machine":"plain description of the machine incl. size/capacity","theirModel":"","rate":0,"gstMode":"extra|incl","gst":18,"freight":0,"deliveredTo":"city or empty","validTill":"YYYY-MM-DD or empty","payTerms":"","accessories":"","specs":""}],"missing":["fields the message does not say"]}. ' +
    'rate = price for ONE machine in rupees as a number (convert lakh: 1.72 L = 172000). gstMode "incl" only if the message says GST is included. freight = rupees per machine if given, else 0. ' +
    'One item per machine model with a price. Ignore spares unless they are the only items. Do not invent numbers.';
  let r;
  if (images && images.length) r = vision_(prompt + (text ? '\n\nMESSAGE TEXT:\n' + text : ''), images);
  else r = jsonText_(prompt + '\n\nMESSAGE:\n' + text);
  const cat = catalogue_().catalog, maps = pbMaps_();
  const words = s => pbNorm_(s).split(' ').filter(w => w.length > 1 && !{ the: 1, and: 1, for: 1, with: 1, machine: 1, machines: 1, type: 1, model: 1, rate: 1 }[w]);
  const score = (ws, c) => { const hay = words(c.name + ' ' + c.category + ' ' + c.subcategory); if (!ws.length || !hay.length) return 0; let h = 0; ws.forEach(w => { if (hay.indexOf(w) >= 0) h += /^\d/.test(w) ? 2 : 1; }); return h / (ws.length + 1); };
  r.items = (r.items || []).slice(0, 200).map(it => {
    let known = maps[pbNorm_(it.theirModel)] || maps[pbNorm_(it.machine)]; if (known && known.key === 'skip') known = null;
    const ws = words(it.machine + ' ' + it.theirModel + ' ' + it.specs);
    const sug = cat.map(c => ({ key: c.key, name: c.name, category: c.category, score: score(ws, c) })).filter(x => x.score > 0.12).sort((a, b) => b.score - a.score).slice(0, 5);
    return Object.assign(it, { rate: n_(it.rate), gst: n_(it.gst) || 18, freight: n_(it.freight), gstMode: it.gstMode === 'incl' ? 'incl' : 'extra',
      key: known ? known.key : (sug[0] && sug[0].score >= 0.45 ? sug[0].key : ''), keyName: known ? (known.model || '') : (sug[0] && sug[0].score >= 0.45 ? sug[0].name : ''),
      sure: known ? 'mapped' : (sug[0] && sug[0].score >= 0.45 ? 'likely' : 'pick'), suggestions: sug });
  });
  const s = pbSuppliers_().find(x => pbNorm_(x.name) === pbNorm_(r.supplier));
  if (s && !r.supplierCity) r.supplierCity = s.city;
  return r;
}

/* ---------------- saving, approving ---------------- */
function pbSave_(rates, images, by, admin) {
  rates = (rates || []).slice(0, 300); if (!rates.length) throw new Error('Nothing to save');
  const proof = (images || []).length ? savePhotos_(images, 'rate ' + (rates[0].supplier || ''), true).join(' ') : '';
  const cat = pbCat_(), now = Date.now(), sh = ss_().getSheetByName(PB_RATES), rows = [], maps = [];
  rates.forEach((x, i) => {
    const key = String(x.key || '').toLowerCase(), model = (cat[key] || {}).name || x.keyName || '';
    if (!n_(x.rate)) return;
    rows.push(['r' + now.toString(36) + i.toString(36) + Math.random().toString(36).slice(2, 4), x.date || pbDay_(new Date()), key, model, String(x.supplier || '').slice(0, 80), String(x.supplierCity || '').slice(0, 40),
      "'" + String(x.theirModel || x.machine || '').slice(0, 120), n_(x.rate), x.gstMode === 'incl' ? 'incl' : 'extra', n_(x.gst) || 18, n_(x.freight), String(x.deliveredTo || '').slice(0, 40),
      x.validTill || '', String(x.payTerms || '').slice(0, 80), String(x.accessories || '').slice(0, 200), String(x.source || 'WhatsApp').slice(0, 20), proof,
      admin && key ? 'approved' : 'pending', by, admin && key ? by : '', now, String(x.notes || '').slice(0, 300), String(x.raw || '').slice(0, 500)]);
    if (admin && key && (x.theirModel || x.machine)) maps.push({ name: x.theirModel || x.machine, key: key, model: model });
  });
  if (!rows.length) throw new Error('No rate with a price to save');
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, PB_RATE_COLS.length).setValues(rows);
  if (maps.length) pbSaveMap_(maps, by);
  pbSupplierSeen_(rates[0]);
  return { saved: rows.length, pending: rows.filter(r => r[17] === 'pending').length };
}
function pbSupplierSeen_(x) {
  if (!x || !x.supplier) return;
  const s = pbSuppliers_().find(y => pbNorm_(y.name) === pbNorm_(x.supplier));
  if (!s) ss_().getSheetByName(PB_SUP).appendRow([String(x.supplier).slice(0, 80), String(x.supplierCity || ''), String(x.phone || ''), '']);
}
function pbPendingCount_() { return rows_(PB_RATES, PB_RATE_COLS).filter(r => r.status === 'pending').length + rows_(PB_REQ, PB_REQ_COLS).filter(r => r.status === 'open').length; }
function pbPending_() {
  const ft = pbFreightTable_(), all = pbAllRates_(''), cat = pbCat_();
  const rates = rows_(PB_RATES, PB_RATE_COLS).filter(r => r.status === 'pending').map(r => {
    const x = { id: String(r.id), date: pbDay_(r.date), key: String(r.key || '').toLowerCase(), model: r.model || (cat[String(r.key || '').toLowerCase()] || {}).name || '', supplier: String(r.supplier || ''), supplierCity: String(r.supplierCity || ''),
      theirModel: String(r.theirModel || ''), rate: n_(r.rate), gstMode: String(r.gstMode || 'extra'), gst: n_(r.gst) || 18, freight: n_(r.freight), deliveredTo: String(r.deliveredTo || ''),
      validTill: pbDay_(r.validTill), payTerms: String(r.payTerms || ''), accessories: String(r.accessories || ''), source: String(r.source || ''), proof: String(r.proof || ''), by: r.by, createdAt: +r.createdAt || 0, notes: String(r.notes || '') };
    const L = pbLanded_(x, x.deliveredTo, ft); x.landed = L.landed;
    if (x.key) {
      const others = pbCompare_(all.filter(o => o.key === x.key), x.deliveredTo, ft), same = others.find(o => pbNorm_(o.supplier) === pbNorm_(x.supplier)), best = pbBest_(others.filter(o => pbNorm_(o.supplier) !== pbNorm_(x.supplier)));
      x.vsLast = same ? Math.round((x.landed - same.landed) / same.landed * 1000) / 10 : null;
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
    if (ok) {
      const P2 = patch || {}, set = (c, v) => sh.getRange(r._row, PB_RATE_COLS.indexOf(c) + 1).setValue(v);
      ['rate', 'freight', 'gst'].forEach(c => { if (P2[c] !== undefined && P2[c] !== '') set(c, n_(P2[c])); });
      ['supplier', 'supplierCity', 'deliveredTo', 'validTill', 'payTerms', 'accessories', 'gstMode', 'date'].forEach(c => { if (P2[c] !== undefined) set(c, String(P2[c]).slice(0, 200)); });
      const key = String(P2.key || r.key || '').toLowerCase();
      if (!key) throw new Error('Pick the TL Pathak model for ' + (r.theirModel || 'this rate') + ' first');
      if (P2.key) { set('key', key); set('model', (cat[key] || {}).name || ''); }
      set('status', 'approved'); set('decidedBy', by);
      if (r.theirModel) maps.push({ name: String(r.theirModel), key: key, model: (cat[key] || {}).name || '' });
    } else { sh.getRange(r._row, PB_RATE_COLS.indexOf('status') + 1).setValue('rejected'); sh.getRange(r._row, PB_RATE_COLS.indexOf('decidedBy') + 1).setValue(by); }
    n++;
  });
  if (maps.length) pbSaveMap_(maps, by);
  return { done: n };
}
function pbDeleteRate_(id) { const r = rows_(PB_RATES, PB_RATE_COLS).find(x => String(x.id) === id); if (r) ss_().getSheetByName(PB_RATES).deleteRow(r._row); return {}; }
function pbRequest_(key, model, city, by, kind, note) {
  if (!key) throw new Error('No machine');
  const better = kind === 'price';
  const open = rows_(PB_REQ, PB_REQ_COLS).find(r => r.status === 'open' && String(r.key) === key && String(r.by) === by && (String(r.model).indexOf('Better price') === 0) === better);
  if (open && !better) return { already: true };
  ss_().getSheetByName(PB_REQ).appendRow(['q' + Date.now().toString(36), key, ((better ? 'Better price: ' : '') + model + (note ? ' · ' + note : '')).slice(0, 200), city.slice(0, 40), by, Date.now(), 'open']);
  return { asked: true };
}
function pbCloseRequest_(id) { const r = rows_(PB_REQ, PB_REQ_COLS).find(x => String(x.id) === id); if (r) ss_().getSheetByName(PB_REQ).getRange(r._row, PB_REQ_COLS.indexOf('status') + 1).setValue('done'); return {}; }
function pbMine_(by) {
  return rows_(PB_RATES, PB_RATE_COLS).filter(r => String(r.by) === by).slice(-20).reverse().map(r => ({ date: pbDay_(r.date), model: r.model || r.theirModel, status: r.status, source: r.source }));
}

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
// rows: [{date, supplier, name, qty, rate, amount, key}] — key '' or 'skip' = not imported, name remembered
function pbImport_(rows, deliveredTo, source, by) {
  rows = (rows || []).slice(0, 5000);
  const cat = pbCat_(), maps = [], seen = {}, now = Date.now(), out = [];
  rows.forEach((x, i) => {
    const key = String(x.key || '').toLowerCase(), nm = String(x.name || '').trim();
    if (nm && !seen[pbNorm_(nm)]) { seen[pbNorm_(nm)] = 1; maps.push({ name: nm, key: key === 'skip' ? '' : key, model: (cat[key] || {}).name || '' }); }
    if (!key || key === 'skip') return;
    const qty = n_(x.qty) || 1, rate = n_(x.rate) || (n_(x.amount) / qty);
    if (!rate) return;
    out.push(['t' + now.toString(36) + i.toString(36), pbDay_(x.date) || x.date || '', key, (cat[key] || {}).name || '', String(x.supplier || '').slice(0, 80), '', "'" + nm.slice(0, 120), Math.round(rate), 'extra', 18, 0,
      deliveredTo, '', '', '', source.slice(0, 20), '', 'approved', by, by, now, x.invoice ? 'Voucher ' + x.invoice : '', '']);
  });
  if (out.length) { const sh = ss_().getSheetByName(PB_RATES); sh.getRange(sh.getLastRow() + 1, 1, out.length, PB_RATE_COLS.length).setValues(out); }
  if (maps.length) pbSaveMap_(maps, by);
  return { imported: out.length, names: maps.length };
}

/* ---------------- settings ---------------- */
function pbSettings_() {
  const cats = {}; catalogue_().catalog.forEach(c => { if (c.category) cats[c.category] = 1; });
  return { rules: rows_(PB_RULES, PB_RULE_COLS).filter(r => r.category).map(r => ({ category: String(r.category), markup: n_(r.markup), minMargin: n_(r.minMargin) })),
    freight: pbFreightTable_(), suppliers: pbSuppliers_(), categories: Object.keys(cats).sort(),
    cities: locs_().map(l => pbCity_(l.city || l.name)).filter((c, i, a) => c && a.indexOf(c) === i),
    maps: rows_(PB_MAP, PB_MAP_COLS).map(r => ({ name: String(r.name), key: String(r.key), model: String(r.model || '') })) };
}
function pbSaveSettings_(s) {
  const put = (name, cols, rows) => { const sh = ss_().getSheetByName(name); if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).clearContent(); if (rows.length) sh.getRange(2, 1, rows.length, cols.length).setValues(rows); };
  if (Array.isArray(s.rules)) { const r = s.rules.filter(x => x.category).map(x => [String(x.category).slice(0, 60), n_(x.markup), n_(x.minMargin)]); if (!r.some(x => String(x[0]).toLowerCase() === 'default')) r.unshift(['Default', 20, 10]); put(PB_RULES, PB_RULE_COLS, r); }
  if (Array.isArray(s.freight)) put(PB_FREIGHT, PB_FREIGHT_COLS, s.freight.filter(x => x.fromCity && x.toCity).map(x => [String(x.fromCity).slice(0, 40), String(x.toCity).slice(0, 40), n_(x.amount)]));
  if (Array.isArray(s.suppliers)) put(PB_SUP, PB_SUP_COLS, s.suppliers.filter(x => x.name).map(x => [String(x.name).slice(0, 80), String(x.city || '').slice(0, 40), String(x.phone || '').replace(/[^\d+]/g, '').slice(0, 16), String(x.notes || '').slice(0, 200)]));
  return {};
}

/* ---------------- the morning summary (email; runs inside dailyJob) ---------------- */
function pbDaily_(force) {
  pbEnsure_();
  const A = alerts_(), to = String(A.emails || '').split(/[,;\s]+/).filter(x => /@/.test(x)).join(','); if (!to) return { sent: 0 };
  const pend = pbPending_(), list = pbList_(''), since = Date.now() - 864e5;
  const fresh = rows_(PB_RATES, PB_RATE_COLS).filter(r => r.status === 'approved' && +r.createdAt > since);
  const ups = [];
  fresh.forEach(r => {
    const prev = rows_(PB_RATES, PB_RATE_COLS).filter(o => o.status === 'approved' && String(o.key) === String(r.key) && pbNorm_(o.supplier) === pbNorm_(r.supplier) && +o.createdAt < +r.createdAt).sort((a, b) => +b.createdAt - +a.createdAt)[0];
    if (prev && n_(prev.rate) && n_(r.rate) > n_(prev.rate)) ups.push([r.model || r.theirModel, r.supplier, rs_(prev.rate), rs_(r.rate), '+' + Math.round((n_(r.rate) - n_(prev.rate)) / n_(prev.rate) * 1000) / 10 + '%']);
  });
  const stale = list.rows.filter(r => r.status !== 'fresh').slice(0, 15);
  if (!force && !pend.rates.length && !pend.requests.length && !ups.length) return { sent: 0 };
  let body = '<p><b>' + pend.rates.length + '</b> rate' + (pend.rates.length === 1 ? '' : 's') + ' waiting for your approval · <b>' + pend.requests.length + '</b> request' + (pend.requests.length === 1 ? '' : 's') + ' for a fresh rate.</p>';
  if (pend.rates.length) body += '<h3>To approve</h3>' + table_(['Model', 'Supplier', 'Rate', 'Landed', 'Sent by'], pend.rates.slice(0, 20).map(r => [r.model || r.theirModel, r.supplier, rs_(r.rate) + (r.gstMode === 'incl' ? ' incl. GST' : ' + GST'), rs_(r.landed), r.by]));
  if (pend.requests.length) body += '<h3>Sales team asked for a fresh rate</h3>' + table_(['Model', 'For', 'Asked by'], pend.requests.map(r => [r.model || r.key, r.city, r.by]));
  if (ups.length) body += '<h3 style="color:#a01217">Price increases</h3>' + table_(['Model', 'Supplier', 'Was', 'Now', 'Change'], ups);
  if (stale.length) body += '<h3>Rates getting old</h3>' + table_(['Model', 'Best from', 'Age (days)', 'Status'], stale.map(r => [r.model, r.bestFrom, r.days, PB_STATUS_TXT[r.status]]));
  body += '<p><a href="https://pathakh8.github.io/tlp-sales-app/prices/">Open the Price Book</a></p>';
  MailApp.sendEmail({ to: to, subject: 'TL Pathak Price Book — ' + pend.rates.length + ' to approve (' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'd MMM') + ')', htmlBody: mailWrap_('Price Book this morning', body) });
  return { sent: 1 };
}
