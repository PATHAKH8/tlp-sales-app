/**
 * TL Pathak Group — Stock Live API (Google Apps Script)
 * ------------------------------------------------------
 * Paste into Extensions → Apps Script of your TL Pathak Google Sheet
 * (the same sheet your dashboard reads). Then:
 *   1. LOGINS – to share the TL Pathak dashboard's accounts (same email + password, register → admin approves),
 *      first set Script properties APP_SHEET_ID and APP_TOKEN_SECRET (see "users & sign-in" below).
 *      Then run setup() once (approve permissions). It makes sure pathakh@gmail.com is an admin.
 *      Standalone (no APP_SHEET_ID): setup() creates pathakh@gmail.com and prints a ONE-TIME password
 *      in View → Logs; the app asks you to choose your own at first sign-in. (resetAdminPassword() prints a new one.)
 *   2. Project Settings → Script properties → set:
 *        GEMINI_KEY   = your Gemini API key (photo reading + "Ask the stock")
 *        GEMINI_MODEL = optional, default gemini-3.8-flash (any current model id from ai.google.dev/pricing)
 *   3. Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.
 *      Copy the /exec URL into the stock app and the dashboard widget.
 *
 * Sheets created: Stock, Stock_Locations, Stock_Log, Purchase_Invoices, Purchases
 *   Purchases = one row per invoice line (group, rate, landed cost) → your dashboard reads buy prices from here.
 *   Purchase data, buy prices and price lists are only returned to admin accounts.
 * Users: shared with the dashboard's Users tab (linked mode) or Stock_Users here – passwords stored only as salted hashes.
 * Sales: Sales_Invoices (one row per bill), Sales (one row per line), Clients (one row per customer — your CRM list).
 */

/* Script properties are read once per request and kept in memory: each separate read is a trip to Google. */
const P_REAL = PropertiesService.getScriptProperties(); let P_MEMO = null;
const P = {
  getProperty(k) { if (!P_MEMO) P_MEMO = P_REAL.getProperties(); return Object.prototype.hasOwnProperty.call(P_MEMO, k) ? P_MEMO[k] : null; },
  getProperties() { if (!P_MEMO) P_MEMO = P_REAL.getProperties(); return Object.assign({}, P_MEMO); },
  setProperty(k, v) { P_REAL.setProperty(k, v); if (P_MEMO) P_MEMO[k] = String(v); return P; },
  deleteProperty(k) { P_REAL.deleteProperty(k); if (P_MEMO) delete P_MEMO[k]; return P; },
  setProperties(o, del) { P_REAL.setProperties(o, del); P_MEMO = null; return P; }
};
const SH_ITEMS = 'Stock', SH_LOC = 'Stock_Locations', SH_LOG = 'Stock_Log', SH_INV = 'Purchase_Invoices', SH_PUR = 'Purchases';
const INV_COLS = ['id','date','supplier','gstin','invoiceNo','locationId','locationName','subtotal','tax','freight','total','images','notes','by','createdAt','linesJson','company'];
const SINV_COLS = ['id','date','invoiceNo','seller','clientKey','clientName','clientGstin','clientPhone','locationId','locationName','subtotal','tax','freight','total','images','notes','by','createdAt','linesJson','stockOutJson','company'];
const SAL_COLS = ['invoiceId','date','invoiceNo','clientName','group','desc','serial','qty','rate','amount','gst','locationName'];
const CLI_COLS = ['key','name','contactPerson','phone','email','gstin','address','city','state','firstSeen','lastSale','updatedAt'];
const PL_COLS = ['id','manufacturer','brand','validFrom','currency','discount','terms','fileName','pages','itemCount','by','createdAt'];
const PLI_COLS = ['listId','manufacturer','validFrom','category','group','model','desc','specs','listPrice','gst','priceIncludesGst','netPrice','unit','notes','type','size'];
const SH_PL = 'Price_Lists', SH_PLI = 'Price_List_Items';
const SH_USR = 'Stock_Users', USR_COLS = ['email','name','role','location','active','salt','passHash','mustChange','createdAt','lastLogin'];
const OWNER_EMAIL = 'pathakh@gmail.com';
const ROLES = ['admin','staff','viewer'];
const SH_SINV = 'Sales_Invoices', SH_SAL = 'Sales', SH_CLI = 'Clients';
const SH_CNT = 'Stock_Counts', CNT_COLS = ['id','locationId','status','startedBy','startedAt','closedBy','closedAt','note','resultJson'];
const SH_CNL = 'Stock_Count_Lines', CNL_COLS = ['countId','itemId','delta','by','at'];
const SH_MIN = 'Stock_Minimums', MIN_COLS = ['locationId','group','min'];
const PUR_COLS = ['invoiceId','date','supplier','invoiceNo','group','desc','hsn','qty','unit','rate','amount','gst','landedPerUnit','locationName'];
const ITEM_COLS = ['id','name','category','type','size','group','brand','model','serial','condition','specsJson','specsText',
  'locationId','locationName','qty','status','reservedFor','notes','photos','addedBy','updatedBy','createdAt','updatedAt','soldAt',
  // the tie to the Quote Maker catalog. catalogKey is "category|name" in lower case, the same key the price list uses.
  'catalogKey','catalogName','matchStatus','matchedBy','matchedAt','subcategory','videos','voice','matchKind','matchNote'];
const LOC_COLS = ['id','name','kind','city','createdAt'];
const LOG_COLS = ['at','by','action','itemId','itemName','qty','from','to','note','fromName','toName'];
const CATS = ["Machine Tools","CNC","Sheet Metal","Construction","Material Handling","Wood & uPVC","Recycling","Special Purpose","Spares & Tools","Other"];
const COND = ["New","Used","Refurbished","Display"];

/* ---------------- setup ---------------- */
function setup() {
  const ss = ss_();
  ensure_(ss, SH_ITEMS, ITEM_COLS);
  const loc = ensure_(ss, SH_LOC, LOC_COLS);
  ensure_(ss, SH_LOG, LOG_COLS);
  ensure_(ss, SH_INV, INV_COLS);
  ensure_(ss, SH_PUR, PUR_COLS);
  ensure_(ss, SH_SINV, SINV_COLS);
  ensure_(ss, SH_SAL, SAL_COLS);
  ensure_(ss, SH_CLI, CLI_COLS);
  ensure_(ss, SH_PL, PL_COLS);
  ensure_(ss, SH_PLI, PLI_COLS);
  if (loc.getLastRow() < 2) {
    const now = Date.now();
    [['howrah-hq','Howrah HQ Showroom','showroom','Salkia, Howrah'],['kolkata','Kolkata Showroom','showroom','Kolkata'],
     ['bengaluru','Bengaluru Showroom','showroom','Bengaluru'],['coimbatore','Coimbatore Showroom','showroom','Coimbatore'],
     ['cuttack','Cuttack Showroom','showroom','Cuttack'],['bhubaneswar','Bhubaneswar Showroom','showroom','Bhubaneswar'],
     ['ludhiana','Ludhiana Showroom','showroom','Ludhiana'],['howrah-wh','Howrah Main Warehouse','warehouse','Howrah']]
      .forEach(r => loc.appendRow([...r, now]));
  }
  folder_();
  folder_('INV_FOLDER', 'TL Pathak Purchase Invoices');
  folder_('SALE_FOLDER', 'TL Pathak Sales Invoices');
  if (!linked_()) ensure_(ss, SH_USR, USR_COLS);
  bump_();
  const owner = findUser_(OWNER_EMAIL);
  if (owner && linked_()) {
    if (owner.role !== 'admin' || !owner.active) upsertUser_({ email: OWNER_EMAIL, role: 'admin', active: true }, false);
    Logger.log('Linked to the dashboard accounts. Sign in as ' + OWNER_EMAIL + ' with your DASHBOARD password.');
  } else if (!owner) {
    const tmp = upsertUser_({ email: OWNER_EMAIL, name: 'Hitesh Pathak', role: 'admin', active: true }, true);
    Logger.log('Admin account created: ' + OWNER_EMAIL + '   ONE-TIME password: ' + tmp + '   (you will set your own at first sign-in)');
  } else Logger.log('Setup done. Admin ' + OWNER_EMAIL + ' already exists (run resetAdminPassword() if you forgot the password).');
  try { P.deleteProperty('PB_READY'); pbEnsure_(); } catch (e) {}   // Price Book tabs
  Logger.log('Add GEMINI_KEY in Project Settings → Script properties.');
}
function resetAdminPassword() {
  if (!linked_()) ensure_(ss_(), SH_USR, USR_COLS);
  const tmp = upsertUser_({ email: OWNER_EMAIL, name: (findUser_(OWNER_EMAIL) || {}).name || 'Hitesh Pathak', role: 'admin', active: true }, true);
  Logger.log('New ONE-TIME password for ' + OWNER_EMAIL + ': ' + tmp);
}
let SS_MEMO = null, APPSS_MEMO = null;
function ss_() { if (SS_MEMO) return SS_MEMO; const id = P.getProperty('SHEET_ID'); return SS_MEMO = (id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet()); }
function ensure_(ss, name, cols) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) { sh.appendRow(cols); sh.setFrozenRows(1); sh.getRange(1, 1, 1, cols.length).setFontWeight('bold').setBackground('#0D2F6E').setFontColor('#ffffff'); }
  return sh;
}
function folder_(key, name) {
  key = key || 'PHOTO_FOLDER'; name = name || 'TL Pathak Stock Photos';
  let id = P.getProperty(key);
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder(name);
  P.setProperty(key, f.getId());
  return f;
}
function bump_() { P.setProperty('VER', String(Date.now())); }

/* ---------------- http ---------------- */
function doGet(e) { return handle_(e.parameter || {}, false); }
function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return out_({ ok: false, error: 'Bad JSON' }); }
  return handle_(body, true);
}
function out_(o, cb) {
  const s = JSON.stringify(o);
  if (cb && /^[A-Za-z_$][\w$]*$/.test(cb)) return ContentService.createTextOutput(cb + '(' + s + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
}
function handle_(p, isPost) {
  P_MEMO = null; SS_MEMO = null; APPSS_MEMO = null; ROWS_MEMO = null; AI_WHO = null;   // fresh for every request
  const cb = p.callback;
  try {
    const a = p.action || 'all';
    if (a === 'login') return out_(login_(String(p.email || ''), String(p.password || '')), cb);
    if (a === 'register') { const lk = LockService.getScriptLock(); lk.waitLock(20000); try { return out_(register_(p.name, p.email, String(p.password || '')), cb); } finally { lk.releaseLock(); } }
    if (a === 'mode') return out_({ ok: true, linked: linked_(), shared: linked_() && !!P.getProperty('APP_TOKEN_SECRET') }, cb);
    const me = session_(String(p.session || ''));
    if (!me) return out_({ ok: false, error: 'SIGNED_OUT' }, cb);
    if (a === 'logout') { P.deleteProperty('S_' + p.session); return out_({ ok: true }, cb); }
    if (a === 'changePassword') return out_(changePw_(me, String(p.old || ''), String(p.password || '')), cb);
    if (me.mustChange) return out_({ ok: false, error: 'CHANGE_PASSWORD' }, cb);
    if (a === 'me') return out_({ ok: true, user: pub_(me) }, cb);
    const admin = me.role === 'admin', viewer = me.role === 'viewer', cost = admin || !!me.cost;
    AI_WHO = me;
    const wbr = (admin || me.allBranches) ? '' : (me.location || '-none-');   // where they may CHANGE stock ('' = everywhere)
    const br = (admin || me.allBranches || me.manager) ? '' : wbr;           // what they SEE ('' = every branch) — managers see all, change own
    if (a === 'myLocation') { if (!wbr && p.location) { P.setProperty('LOC_' + me.email, String(p.location)); P.setProperty('UVER', String(Date.now())); } return out_({ ok: true, location: wbr || String(p.location || '') }, cb); }
    if (a === 'users') { if (!admin) return out_({ ok: false, error: 'Admins only' }, cb); return out_({ ok: true, linked: linked_(), users: allUsers_().map(pub_) }, cb); }
    if (a === 'saveUser' || a === 'resetPassword') {
      if (!admin) return out_({ ok: false, error: 'Admins only' }, cb);
      const u = p.user || {}; if (a === 'resetPassword') { const ex = findUser_(p.email); if (!ex) throw new Error('No such user'); u.email = ex.email; }
      if (typeof u.active === 'string') u.active = u.active === 'true'; if (typeof u.cost === 'string') u.cost = u.cost === 'true';
      if (String(u.email).toLowerCase() === OWNER_EMAIL && (u.role !== 'admin' || u.active === false)) throw new Error('The owner account must stay an active admin');
      const isNew = !findUser_(u.email);
      const tmp = upsertUser_(u, a === 'resetPassword' || isNew);
      return out_({ ok: true, tempPassword: tmp || '', users: allUsers_().map(pub_) }, cb);
    }
    if (String(a).slice(0, 2) === 'pb') return out_(pb_(a, p, me, isPost), cb);   // Price Book (PriceBook.gs)
    if (!isPost) {
      if (a === 'ver') { try { backupDaily_(false); } catch (e) {} return out_({ ok: true, ver: P.getProperty('VER') || '0' }, cb); }
      if (a === 'itemLog') { const it = toItem_(findItem_(String(p.id || ''))); if (br && String(it.locationId) !== br) throw new Error('Not at your branch');
        return out_({ ok: true, data: rows_(SH_LOG, LOG_COLS).filter(r => String(r.itemId) === it.id).slice(-300).map(r => ({ at: +r.at, by: r.by, action: r.action, qty: +r.qty || 0, from: r.from, to: r.to, note: r.note })) }, cb); }
      if (a === 'log') return out_({ ok: true, data: logRange_(+p.from || 0, +p.to || Date.now(), br || String(p.location || '')) }, cb);
      if (a === 'all') return out_({ ok: true, data: state_(cost, br, me) }, cb);
      if (a === 'file') {   // a private bill, price-list page or Price Book proof, only for people allowed to see it
        const fid = String(p.id || '').replace(/^tlpfile:/, '').replace(/\.pdf$/, '');
        if (!/^[\w-]{20,}$/.test(fid) || !fileOk_(me, fid, cost, br)) throw new Error('You cannot open this file');
        const f = DriveApp.getFileById(fid); if (f.getSize() > 16 * 1024 * 1024) throw new Error('File too big to open here');
        const b = f.getBlob();
        return out_({ ok: true, data: { mime: b.getContentType() || 'application/octet-stream', b64: Utilities.base64Encode(b.getBytes()) } }, cb);
      }
      if (a === 'buyPrices') { if (!cost) return out_({ ok: false, error: 'Your login cannot see buy prices' }, cb); return out_({ ok: true, data: buyPrices_() }, cb); }
      if (a === 'summary') return out_({ ok: true, data: summary_(p.q || '', br || p.location || '') }, cb);
      if (a === 'catalogue') return out_({ ok: true, data: catalogue_() }, cb);
      if (a === 'byKey') return out_({ ok: true, data: byKey_(String(p.key || '')) }, cb);
      if (a === 'keys') return out_({ ok: true, data: keys_(br) }, cb);
      if (a === 'cats') return out_({ ok: true, data: catsPayload_(me, admin) }, cb);
      if (a === 'demand') return out_({ ok: true, data: demand_() }, cb);
      if (a === 'mediaData') {   // one photo or video of a machine, so the phone can share the real file on WhatsApp
        const it = toItem_(findItem_(String(p.id || ''))); if (br && String(it.locationId) !== br && !me.manager) throw new Error('Not at your branch');
        const u = p.k === 'v' ? ((it.videos[+p.ix || 0] || {}).u || '') : String(it.photos[+p.ix || 0] || '');
        const fid = (u.match(/(?:\/d\/|[?&]id=)([\w-]{20,})/) || [])[1]; if (!fid) throw new Error('Not a stored file');
        const f = DriveApp.getFileById(fid); if (f.getSize() > 16 * 1024 * 1024) return out_({ ok: true, data: { tooBig: true } }, cb);
        const b = f.getBlob();
        return out_({ ok: true, data: { mime: b.getContentType() || 'application/octet-stream', name: f.getName(), b64: Utilities.base64Encode(b.getBytes()) } }, cb);
      }
      if (a === 'voiceData') {   // the recording itself, so phones play it without depending on Drive's player
        const it = toItem_(findItem_(String(p.id || ''))); if (br && String(it.locationId) !== br) throw new Error('Not at your branch');
        const v = it.voice[+p.ix || 0]; if (!v) throw new Error('Voice note not found');
        const fid = (String(v.u).match(/\/d\/([\w-]{20,})/) || [])[1]; const b = DriveApp.getFileById(fid).getBlob();
        return out_({ ok: true, data: { mime: b.getContentType() || 'audio/webm', b64: Utilities.base64Encode(b.getBytes()) } }, cb);
      }
      if (a === 'perf' && admin) { PERF_T = {}; const t = Date.now(); state_(cost, br, me); PERF_T.total = Date.now() - t; return out_({ ok: true, data: PERF_T }, cb); }
      return out_({ ok: false, error: 'Unknown action' }, cb);
    }
    if (viewer) return out_({ ok: false, error: 'Your account is view-only' });
    if (a === 'vidStart' || a === 'vidPart') {   // video pieces go straight to Drive; no lock needed
      if (!admin && !(me.perms && (me.perms.add || me.perms.edit))) throw new Error('Your admin has not allowed you to add stock details');
      return out_({ ok: true, res: a === 'vidStart' ? vidStart_(p, me, wbr) : vidPart_(p) });
    }
    if (a === 'vision') return out_({ ok: true, result: vision_(String(p.prompt || ''), p.images || []) });
    if (a === 'json') return out_({ ok: true, result: jsonText_(String(p.prompt || '')) });
    if (a === 'transcribe') return out_({ ok: true, text: transcribe_(String(p.audio || '')) });
    if (a === 'text') return out_({ ok: true, answer: gemini_([{ text: String(p.prompt || '').slice(0, 200000) }], false) });

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const by = String(me.name || me.email).slice(0, 40);
      let res = {};
      const CC = CacheService.getScriptCache(), cid = p.cid ? 'cid_' + String(p.cid).slice(0, 60) : '';
      if (cid) { const hit = CC.get(cid); if (hit) return out_({ ok: true, dup: true, res: JSON.parse(hit), data: state_(cost, br, me) }); }
      if (wbr) guardBranch_(a, p, wbr);
      const need = a === 'adjust' ? ((+p.delta || 0) > 0 ? 'add' : 'edit') : NEED[a];
      if (need && !admin && !(me.perms && me.perms[need])) throw new Error('Your admin has not allowed you to ' + NEED_TXT[need]);
      switch (a) {
        case 'note': { const it = toItem_(findItem_(String(p.id || ''))); const tx = String(p.text || '').trim().slice(0, 600); if (!tx) throw new Error('Write something first');
          log_({ by: by, action: 'note', itemId: it.id, itemName: it.name, from: it.locationId, note: tx }); res = {}; break; }
        case 'countStart': res = countStart_(wbr || String(p.locationId || ''), by); break;
        case 'countAdd': res = countAdd_(String(p.countId || ''), String(p.itemId || ''), +p.delta || 0, by, wbr); break;
        case 'countClose': if (!admin) throw new Error('Only an admin can finish a stock count'); res = countClose_(String(p.countId || ''), !!p.apply, by); break;
        case 'saveMins': if (!admin) throw new Error('Admins only'); res = saveMins_(String(p.locationId || '*'), p.rows || []); break;
        case 'saveAlerts': if (!admin) throw new Error('Admins only'); P.setProperty('ALERTS', JSON.stringify({ emails: String((p.alerts || {}).emails || '').slice(0, 500), low: !!(p.alerts || {}).low, monthly: !!(p.alerts || {}).monthly })); res = {}; break;
        case 'sendReportNow': if (!admin) throw new Error('Admins only'); res = sendReports_(true); break;
        case 'backupNow': if (!admin) throw new Error('Admins only'); res = backupDaily_(true); break;
        case 'fillSpecs': res = fillSpecsAction_(p.id, p.extra || [], by); break;
        case 'addItem': res = addItem_(p.item || {}, p.photos || [], by); break;
        case 'adjust': res = adjust_(p.id, +p.delta || 0, by, p.photos); break;
        case 'updateItem': res = updateItem_(p.id, p.patch || {}, by); break;
        case 'move': res = move_(p.id, p.to, +p.qty || 1, p.status || 'In stock', p.note || '', by); break;
        case 'sell': res = sell_(p.id, +p.qty || 1, p.note || '', by); break;
        case 'reserve': res = reserve_(p.id, !!p.on, p.name || '', by); break;
        case 'deleteItem': if (!admin) throw new Error('Admins only'); res = deleteItem_(p.id, by); break;
        case 'matchItem': res = matchItem_(p.id, p.catalogKey || '', p.catalogName || '', by, me, p.kind, p.note); break;
        case 'catTodo': res = catTodo_(p.ids || [], !!p.undo, p.note || '', by, me); break;
        case 'unmatchItem': res = matchItem_(p.id, '', '', by, me); break;
        case 'saveVariant': if (!canConfirmAny_(me)) throw new Error('Only an admin or a branch in-charge adds a variant'); res = saveVariant_(p.variant || {}, by); break;
        case 'vidDone': res = vidDone_(p, by); break;
        case 'addVideo': res = addVideo_(String(p.id || ''), { u: String(p.url || ''), n: String(p.name || '') }, by); break;
        case 'voiceNote': res = voiceNote_(String(p.id || ''), p, by); break;
        case 'removeVoice': res = removeVoice_(String(p.id || ''), +p.ix || 0, by); break;
        case 'removeVideo': res = removeVideo_(String(p.id || ''), +p.ix || 0, by); break;
        case 'mergeItems': res = mergeItems_(p.keepId, p.dropId, by, me); break;
        case 'saveCat': res = saveCat_(p.cat || {}, by, admin); break;
        case 'deleteCat': if (!admin) throw new Error('Admins only'); res = deleteCat_(String(p.id || ''), by); break;
        case 'approveCat': if (!admin) throw new Error('Admins only'); res = approveCat_(String(p.id || ''), !!p.ok); break;
        case 'saveProduct': res = saveProduct_(p.prod || {}, by, me); break;
        case 'editProduct': res = editProduct_(String(p.id || ''), p.patch || {}, by, me); break;
        case 'catMedia': if (!admin) throw new Error('Admins only'); res = catMedia_(p.items || []); break;
        case 'aiCompare': res = aiCompare_(String(p.itemId || ''), String(p.key || '').toLowerCase(), me); break;
        case 'decideProduct': res = decideProduct_(String(p.id || ''), !!p.ok, p.patch || null, by, me); break;
        case 'bulkMatch': res = (p.ids || []).slice(0, 200).map(id => matchItem_(String(id), p.catalogKey || '', p.catalogName || '', by, me, p.kind, p.note)).length; break;
        case 'saveLocation': if (!admin) throw new Error('Admins only'); res = saveLoc_(p.loc || {}); break;
        case 'deleteLocation': if (!admin) throw new Error('Admins only'); res = deleteLoc_(p.id); break;
        case 'addPhotos': res = addPhotos_(p.id, p.photos || [], by); break;
        case 'linkBillLine': res = linkBillLine_(p.id, +p.line, String(p.group || ''), wbr, cost ? '' : by); break;
        case 'saveCompany': if (!admin) throw new Error('Admins only'); res = saveCompany_(p.company || {}); break;
        case 'deleteCompany': if (!admin) throw new Error('Admins only'); res = deleteCompany_(String(p.id || '')); break;
        case 'savePurchase': res = savePurchase_(p.rec || {}, p.photos || [], by); break;   // anyone (not view-only) may record a bill; seeing bills is controlled in state_
        case 'saveSale': res = saveSale_(p.rec || {}, p.photos || [], by); break;
        case 'deleteSale': if (!admin) throw new Error('Admins only'); res = deleteSale_(p.id); break;
        case 'savePriceList': if (!cost) throw new Error('Your login cannot see buy prices'); res = savePriceList_(p.rec || {}, p.photos || [], by); break;
        case 'deletePriceList': if (!admin) throw new Error('Admins only'); res = deletePriceList_(p.id); break;
        case 'deletePurchase': if (!admin) throw new Error('Admins only'); res = deletePurchase_(p.id); break;
        default: throw new Error('Unknown action');
      }
      bump_();
      SpreadsheetApp.flush();
      if (cid) { try { CC.put(cid, JSON.stringify(res || {}), 21600); } catch (e) {} }
      if (['saveProduct','decideProduct','editProduct','catMedia','saveVariant'].indexOf(a) >= 0) catalogueGone_();
      if (['saveCat','deleteCat','approveCat'].indexOf(a) >= 0) catsGone_();
      return out_({ ok: true, res: res, data: state_(cost, br, me) });
    } finally { lock.releaseLock(); }
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) }, cb);
  }
}

/* ---------------- table helpers ---------------- */
/* ---------------- companies (bills belong to one of the group's companies) ---------------- */
function companies_() { try { return JSON.parse(P.getProperty('COMPANIES') || '[]'); } catch (e) { return []; } }
function coOfLoc_(locId) { const c = companies_().find(x => (x.locs || []).indexOf(String(locId || '')) >= 0); return c ? c.id : ''; }
function gst_(g) { return String(g || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15); }
/* the bill's company: chosen on the bill, else our GSTIN printed on it, else the branch's company */
function billCo_(rec, ourGstin) {
  const cos = companies_(), pick = String(rec.company || '');
  if (pick && cos.some(c => c.id === pick)) return pick;
  const g = gst_(ourGstin); const byG = g.length === 15 ? cos.find(c => gst_(c.gstin) === g) : null;
  return byG ? byG.id : coOfLoc_(rec.locationId);
}
function saveCompany_(c) {
  const name = String(c.name || '').trim(); if (!name) throw new Error('Company name needed');
  const cos = companies_(), id = c.id || ('co-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) + '-' + Date.now().toString(36).slice(-3));
  const locs = (c.locs || []).map(String);
  cos.forEach(x => { if (x.id !== id) x.locs = (x.locs || []).filter(l => locs.indexOf(l) < 0); });   // a branch bills as one company
  const rec = { id: id, name: name.slice(0, 80), gstin: gst_(c.gstin), locs: locs };
  const ix = cos.findIndex(x => x.id === id); if (ix >= 0) cos[ix] = rec; else cos.push(rec);
  P.setProperty('COMPANIES', JSON.stringify(cos)); return { id: id };
}
function deleteCompany_(id) { P.setProperty('COMPANIES', JSON.stringify(companies_().filter(x => x.id !== id))); return {}; }
/* who sees which bills: own bills always; plus the companies listed ('*' = all). Older settings carry over. */
/* what a login may DO. Admin: everything. View-only: nothing. Staff: as the admin ticks (defaults = everything except confirm, which branch in-charges get). */
const PERMS = ['add', 'edit', 'move', 'sell', 'buy', 'confirm', 'stickers', 'count', 'ai'];
function perms_(email, role, location) {
  const o = {}; if (role === 'admin' || role === 'viewer') { PERMS.forEach(k => o[k] = role === 'admin'); return o; }
  let v = null; try { v = JSON.parse(P.getProperty('PERM_' + email) || 'null'); } catch (e) {}
  PERMS.forEach(k => o[k] = v && v[k] !== undefined ? !!v[k] : (k === 'confirm' ? !!location : true));
  return o;
}
const NEED = { countStart: 'count', countAdd: 'count', fillSpecs: 'edit', addItem: 'add', addPhotos: 'add', updateItem: 'edit', reserve: 'edit', move: 'move', sell: 'sell', saveSale: 'sell', savePurchase: 'buy', linkBillLine: 'buy', matchItem: 'confirm', unmatchItem: 'confirm', bulkMatch: 'confirm', catTodo: 'confirm', saveProduct: 'add', decideProduct: 'confirm', saveCat: 'add', editProduct: 'confirm', saveVariant: 'confirm', mergeItems: 'confirm', vidDone: 'add', addVideo: 'add', removeVideo: 'edit', voiceNote: 'add', removeVoice: 'edit' };
const NEED_TXT = { add: 'add stock', edit: 'change stock details', move: 'move stock', sell: 'sell or record sales bills', buy: 'record purchase bills', confirm: 'confirm machines', count: 'do stock counts' };
function vis_(email, admin, cost) {
  if (admin) return { b: ['*'], s: ['*'] };
  let v = null; try { v = JSON.parse(P.getProperty('VIS_' + email) || 'null'); } catch (e) {}
  if (!v) v = { b: cost ? ['*'] : [], s: P.getProperty('SALES_' + email) === '1' ? ['*'] : [] };
  return { b: (v.b || []).map(String), s: (v.s || []).map(String) };
}
function canSee_(list, co) { return list.indexOf('*') >= 0 || (!!co && list.indexOf(co) >= 0); }
function hdr_(name, cols) { const sh = ss_().getSheetByName(name), h = sh.getRange(1, 1, 1, cols.length).getValues()[0]; cols.forEach((c, i) => { if (h[i] !== c) sh.getRange(1, i + 1).setValue(c); }); }
let PERF_T = {};
let ROWS_MEMO = null;   // on only while state_ runs (read-only), so one refresh reads each sheet once
function rows_(name, cols) {
  if (ROWS_MEMO && ROWS_MEMO[name + cols.length]) return ROWS_MEMO[name + cols.length].slice();
  const r = rows0_(name, cols); if (ROWS_MEMO) ROWS_MEMO[name + cols.length] = r; return ROWS_MEMO ? r.slice() : r;
}
function rows0_(name, cols) {
  const sh = ss_().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).getValues();
  return v.map((r, ix) => { const o = { _row: ix + 2 }; cols.forEach((c, i) => o[c] = r[i]); return o; });
}
function toItem_(r) {
  let specs = [];
  try { specs = r.specsJson ? JSON.parse(r.specsJson) : []; } catch (e) {}
  return { id: String(r.id), name: r.name, category: r.category, type: r.type, size: r.size, group: r.group, brand: r.brand,
    model: String(r.model || ''), serial: String(r.serial || ''), condition: r.condition, specs: specs, locationId: r.locationId,
    qty: +r.qty || 0, status: r.status || 'In stock', reservedFor: r.reservedFor, notes: r.notes,
    photos: r.photos ? String(r.photos).split(' ').filter(Boolean) : [], addedBy: r.addedBy, updatedBy: r.updatedBy,
    createdAt: +r.createdAt || 0, updatedAt: +r.updatedAt || 0, soldAt: +r.soldAt || 0,
    catalogKey: String(r.catalogKey || ''), catalogName: String(r.catalogName || ''),
    matchStatus: String(r.matchStatus || '') || (r.catalogKey ? 'ok' : 'check'),
    matchedBy: String(r.matchedBy || ''), matchedAt: +r.matchedAt || 0, subcategory: String(r.subcategory || ''), videos: vids_(r.videos), voice: vids_(r.voice), matchKind: String(r.matchKind || ''), matchNote: String(r.matchNote || '') };
}
function locs_() { return rows_(SH_LOC, LOC_COLS).map(r => ({ id: String(r.id), name: r.name, kind: r.kind || 'showroom', city: r.city })); }
function locName_(id) { const l = locs_().find(x => x.id === id); return l ? l.name : ''; }
function findItem_(id) { const r = rows_(SH_ITEMS, ITEM_COLS).find(x => String(x.id) === String(id)); if (!r) throw new Error('Item not found — refresh'); return r; }
function writeItem_(rowNum, it) {
  const sh = ss_().getSheetByName(SH_ITEMS); itemHdr_();
  const specs = (it.specs || []).filter(s => s && (s.label || s.value));
  const rec = Object.assign({}, it, {
    specsJson: JSON.stringify(specs), specsText: specs.map(s => s.label + ': ' + s.value).join('; '),
    locationName: locName_(it.locationId), photos: (it.photos || []).join(' '), videos: (it.videos || []).length ? JSON.stringify(it.videos) : '', voice: (it.voice || []).length ? JSON.stringify(it.voice) : ''
  });
  const row = ITEM_COLS.map(c => rec[c] === undefined || rec[c] === null ? '' : rec[c]);
  if (rowNum) sh.getRange(rowNum, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
}
function log_(o) {
  const sh = ss_().getSheetByName(SH_LOG);
  const rec = Object.assign({ at: Date.now() }, o, { fromName: o.from ? locName_(o.from) : '', toName: o.to ? locName_(o.to) : '' });
  sh.appendRow(LOG_COLS.map(c => rec[c] === undefined ? '' : rec[c]));
}
/* what a login sees: branch (br) first, then bills —
   buy-price logins see every purchase bill, 'sales' logins every sales bill & client; others only the bills they entered */
function state_(admin, br, me) {
  ROWS_MEMO = {};
  try { return state0_(admin, br, me); } finally { ROWS_MEMO = null; }
}
function state0_(admin, br, me) {
  const T0 = Date.now(); let TL = T0; const tk = n => { const t = Date.now(); PERF_T[n] = (PERF_T[n] || 0) + t - TL; TL = t; };
  const myBy = me ? String(me.name || me.email).slice(0, 40) : '', V = me ? (me.vis || vis_(me.email, me.role === 'admin', admin)) : { b: ['*'], s: ['*'] };
  tk('vis');
  const mine = x => !br || String(x.locationId || '') === br;
  const items = rows_(SH_ITEMS, ITEM_COLS).map(toItem_).filter(mine);
  tk('items');
  const lg = rows_(SH_LOG, LOG_COLS).filter(r => !br || String(r.from) === br || String(r.to) === br).slice(-150).reverse().map(r => ({ at: +r.at, by: r.by, action: r.action, itemId: String(r.itemId), itemName: r.itemName, qty: +r.qty || 0, from: r.from, to: r.to, note: r.note }));
  tk('log');
  const st = { items: items, locations: locs_(), log: lg, ver: P.getProperty('VER') || '0', branch: br || '', writeBranch: me && !(me.role === 'admin' || me.allBranches) ? (me.location || '-none-') : '' };
  tk('locs');
  st.sales = sales_().filter(mine).filter(x => String(x.by) === myBy || canSee_(V.s, x.company));
  tk('sales');
  const ck = {}; st.sales.forEach(x => ck[x.clientKey] = 1);
  st.clients = clients_().filter(c => (V.s.indexOf('*') >= 0 && !br) || ck[c.key]);
  tk('clients');
  st.purchases = purchases_().filter(mine).filter(x => String(x.by) === myBy || canSee_(V.b, x.company));
  tk('purchases');
  const lvl = l => l.indexOf('*') >= 0 ? 'all' : l.length ? 'some' : 'own';
  st.see = { buys: lvl(V.b), sales: lvl(V.s) };
  st.perms = me ? (me.perms || perms_(me.email, me.role, me.location)) : null;
  tk('perms');
  try { st.counts = counts_(br); } catch (e) { st.counts = []; }
  tk('counts');
  try { st.lows = lows_(br); if (me && me.role === 'admin') { st.mins = mins_(); st.alerts = alerts_(); } } catch (e) { st.lows = []; }
  tk('lows+mins+alerts');
  if (me && me.role === 'admin') st.backup = { day: P.getProperty('BACKUP_DAY') || '', url: P.getProperty('BACKUP_FOLDER') ? 'https://drive.google.com/drive/folders/' + P.getProperty('BACKUP_FOLDER') : '' };
  st.companies = companies_().map(c => ({ id: c.id, name: c.name, gstin: c.gstin, locs: c.locs || [] }));
  tk('companies');
  if (admin) st.priceLists = priceLists_();
  tk('priceLists');
  return st;
}
/* branch-locked staff: may only add to, change or move stock out of their own branch */
function guardBranch_(a, p, br) {
  const no = () => { throw new Error('You can only change stock at your own branch'); };
  if (a === 'addItem') { p.item = p.item || {}; p.item.locationId = br; return; }
  if (a === 'savePurchase' || a === 'saveSale') { p.rec = p.rec || {}; p.rec.locationId = br; return; }
  if (['adjust','updateItem','move','sell','reserve','addPhotos','fillSpecs','vidDone','addVideo','removeVideo','voiceNote','removeVoice'].indexOf(a) >= 0) { if (String(toItem_(findItem_(p.id)).locationId) !== br) no(); }
}
function groupOf_(i) { return i.group || [i.type, i.size].filter(Boolean).join(' · ') || i.name || 'Ungrouped'; }
function isLive_(i) { return i.status !== 'Sold' && (+i.qty || 0) > 0; }

/* ---------------- photos ---------------- */
function savePhotos_(arr, label, inv) {
  const f = inv === 'sale' ? folder_('SALE_FOLDER', 'TL Pathak Sales Invoices') : inv ? folder_('INV_FOLDER', 'TL Pathak Purchase Invoices') : folder_(), urls = [];
  (arr || []).slice(0, 6).forEach((d, ix) => {
    const m = String(d).match(/^data:(image\/[a-z]+);base64,(.+)$/);
    if (!m) return;
    const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], (label || 'machine').replace(/[^\w\- ]/g, '').slice(0, 40) + '_' + Date.now() + '_' + ix + '.jpg');
    const file = f.createFile(blob);
    // Machine photos are public so they load anywhere and can go on WhatsApp. Bills and price lists
    // stay private to the owner's Drive: the app fetches them through the 'file' action after sign-in.
    if (!inv) file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    urls.push('https://lh3.googleusercontent.com/d/' + file.getId() + '=w1600');
  });
  return urls;
}

/* ---------------- the tie to the Quote Maker catalog ---------------- */
// Run this once from the editor after updating the code: it adds the new column names to the
// right of the Stock tab. Nothing already in the sheet is touched or moved.
function migrate() {
  const sh = ss_().getSheetByName(SH_ITEMS);
  if (!sh) return 'No Stock tab yet. Run setup() first.';
  const width = Math.max(sh.getLastColumn(), 1);
  const head = sh.getRange(1, 1, 1, width).getValues()[0].map(h => String(h || ''));
  for (let i = 0; i < head.length; i++) {
    if (head[i] && head[i] !== ITEM_COLS[i]) return 'Stopped: column ' + (i + 1) + ' is "' + head[i] + '" but the code expects "' + ITEM_COLS[i] + '". Nothing was changed.';
  }
  const add = ITEM_COLS.filter(c => head.indexOf(c) === -1);
  if (add.length) {
    sh.getRange(1, head.length + 1, 1, add.length).setValues([add])
      .setFontWeight('bold').setBackground('#0D2F6E').setFontColor('#ffffff');
  }
  bump_();
  return add.length ? ('Added: ' + add.join(', ')) : 'Already up to date.';
}

function appSS_() { if (APPSS_MEMO) return APPSS_MEMO; const id = P.getProperty('APP_SHEET_ID'); return APPSS_MEMO = (id ? SpreadsheetApp.openById(id) : ss_()); }
// The Quote Maker sheet grows columns over time, so these tabs are read by heading, not by position.
function appRows_(name) {
  let sh = null;
  try { sh = appSS_().getSheetByName(name); } catch (e) { return []; }
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getRange(1, 1, sh.getLastRow(), Math.max(sh.getLastColumn(), 1)).getValues();
  const head = v[0].map(h => String(h || '').trim());
  return v.slice(1).map(r => { const o = {}; head.forEach((h, i) => { if (h) o[h] = r[i]; }); return o; })
    .filter(o => Object.keys(o).some(k => o[k] !== '' && o[k] !== null));
}
function catKey_(category, name) { return (String(category || '') + '|' + String(name || '')).trim().toLowerCase().replace(/\s+/g, ' '); }
function parseSpecs_(x) { try { const o = JSON.parse(x || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }

// Everything the app needs to say "this machine on the floor is that machine in the catalog".
/* The catalogue (840+ machines from the Quote Maker) is kept ready for 3 minutes, in pieces: one cache entry holds up to ~100 KB. */
function catalogue_() {
  const C = CacheService.getScriptCache();
  try { const n = +C.get('CATL_N') || 0; if (n) { const g = C.getAll(Array.from({ length: n }, (_, i) => 'CATL_' + i)); const parts = []; for (let i = 0; i < n; i++) { if (!g['CATL_' + i]) { parts.length = 0; break; } parts.push(g['CATL_' + i]); } if (parts.length === n) return JSON.parse(parts.join('')); } } catch (e) {}
  const out = catalogue0_();
  try { const s = JSON.stringify(out), o = {}, size = 90000, n = Math.ceil(s.length / size); if (n <= 40) { for (let i = 0; i < n; i++) o['CATL_' + i] = s.slice(i * size, (i + 1) * size); o.CATL_N = String(n); C.putAll(o, 180); } } catch (e) {}
  return out;
}
function catalogueGone_() { try { CacheService.getScriptCache().remove('CATL_N'); } catch (e) {} }
function catalogue0_() {
  const cat = appRows_('Catalog').map(r => ({
    key: String(r.key || ''), name: String(r.name || ''), category: String(r.category || ''),
    subcategory: String(r.subcategory || ''), specs: parseSpecs_(r.specs)
  })).filter(c => c.key);
  const variants = appRows_('Variants').map(r => ({
    id: String(r.id || ''), familyKey: String(r.family_key || ''), label: String(r.spec_label || ''),
    value: String(r.spec_value || ''), name: String(r.name || ''), category: String(r.category || '')
  })).filter(v => v.familyKey && v.label);
  const rules = {};
  appRows_('SpecRules').forEach(r => {
    const c = String(r.category || '').trim();
    if (c) rules[c] = String(r.labels || '').split(',').map(x => x.trim()).filter(Boolean);
  });
  const have = {}; cat.forEach(c => have[c.key] = 1);
  prods_().filter(x => x.status === 'approved' && x.key && !have[x.key]).forEach(x => cat.push({ key: x.key, name: x.name, category: x.category, subcategory: x.subcategory, specs: x.specs, fromStock: true, image: x.photo }));
  const media = {}; appRows_(MEDIA_TAB).forEach(r => { const k = String(r.key || '').toLowerCase(); if (k) media[k] = r; });
  cat.forEach(c => { const m = media[c.key]; if (!m) return; if (m.image && !c.image) c.image = String(m.image); if (m.pdf) c.pdf = String(m.pdf); if (m.video) c.video = String(m.video); });
  const at = cat.length ? String((appRows_('Catalog')[0] || {}).updated_at || '') : '';
  return { catalog: cat, variants: variants, rules: rules, at: at, linked: !!P.getProperty('APP_SHEET_ID') };
}

// What is on the floor for one catalog machine, split by the specs that decide a variant.
// Every catalogue machine on the floor at once (for the sales app Dashboard cards). Staff see only their own branch.
function keys_(location) {
  const locs = locs_(), ln = id => (locs.find(l => l.id === id) || {}).name || 'Unassigned'; const out = {};
  rows_(SH_ITEMS, ITEM_COLS).map(toItem_).filter(isLive_).forEach(i => {
    const k = String(i.catalogKey || '').trim().toLowerCase(); if (!k) return; if (location && i.locationId !== location) return;
    const K = out[k] = out[k] || { total: 0, free: 0, byLocation: {} };
    K.total += i.qty; if (i.status === 'In stock') K.free += i.qty;
    const nm = ln(i.locationId); K.byLocation[nm] = (K.byLocation[nm] || 0) + i.qty;
    if (i.matchKind === 'close') (K.close = K.close || []).push({ qty: i.qty, note: i.matchNote || 'small difference', at: nm });
  });
  return { keys: out, ver: P.getProperty('VER') || '0' };
}

function byKey_(key) {
  key = String(key || '').trim().toLowerCase();
  if (!key) return { key: '', lines: [], unconfirmed: 0 };
  const cg = catalogue_(), locs = locs_(), ln = id => (locs.find(l => l.id === id) || {}).name || 'Unassigned';
  const entry = cg.catalog.filter(c => c.key === key)[0] || null;
  const labels = (entry && cg.rules[entry.category]) || [];
  const lines = {}; let unconfirmed = 0;
  rows_(SH_ITEMS, ITEM_COLS).map(toItem_).filter(isLive_).forEach(i => {
    const own = {};
    (i.specs || []).forEach(sp => { if (sp && sp.label) own[String(sp.label).trim().toLowerCase()] = String(sp.value || ''); });
    if (i.catalogKey !== key) {
      // not tied to this machine yet, but it reads like it
      if (i.matchStatus !== 'ok' && groupOf_(i).toLowerCase().indexOf(String(entry ? entry.name : '').toLowerCase().split(' ')[0] || '~') >= 0) unconfirmed += i.qty;
      return;
    }
    const picked = labels.map(l => ({ label: l, value: own[l.trim().toLowerCase()] || '' }));
    const id = picked.map(p => p.label + '=' + p.value).join('|') || 'plain';
    const L = lines[id] = lines[id] || { specs: picked, total: 0, free: 0, byLocation: {}, confirmed: i.matchStatus === 'ok' };
    L.total += i.qty;
    if (i.status === 'In stock') L.free += i.qty;
    const nm = ln(i.locationId); L.byLocation[nm] = (L.byLocation[nm] || 0) + i.qty;
  });
  return { key: key, name: entry ? entry.name : '', category: entry ? entry.category : '', labels: labels,
    lines: Object.keys(lines).map(k => lines[k]), unconfirmed: unconfirmed };
}

// An admin may confirm any machine. A branch in-charge may confirm the machines at their own branch.
function canConfirmAny_(me) { return !!(me && (me.role === 'admin' || (me.perms && me.perms.confirm))); }
function canConfirm_(me, item) {
  if (!me) return false;
  if (me.role === 'admin') return true;
  if (!(me.perms && me.perms.confirm)) return false;
  return !!(item && (me.allBranches || (me.location && String(item.locationId || '') === String(me.location))));
}

/* kind: 'exact' (this very machine) or 'close' (same machine, small difference — the note says what differs) */
function matchItem_(id, catalogKey, catalogName, by, me, kind, note) {
  const r = findItem_(id), it = toItem_(r);
  if (!canConfirm_(me, it)) throw new Error('You can confirm only the machines at your own branch.');
  it.catalogKey = String(catalogKey || '').trim().toLowerCase();
  it.catalogName = String(catalogName || '');
  it.matchStatus = it.catalogKey ? 'ok' : 'check';
  it.matchKind = it.catalogKey ? (kind === 'close' ? 'close' : 'exact') : '';
  it.matchNote = it.catalogKey && kind === 'close' ? String(note || '').trim().slice(0, 200) : '';
  it.matchedBy = by; it.matchedAt = it.catalogKey ? Date.now() : '';
  it.updatedAt = Date.now(); it.updatedBy = by;
  writeItem_(r._row, it);
  log_({ by: by, action: it.catalogKey ? 'match' : 'unmatch', itemId: it.id, itemName: it.name, qty: it.qty, note: it.catalogName + (it.matchKind === 'close' ? ' ≈ ' + (it.matchNote || 'small difference') : '') });
  bump_();
  return { catalogKey: it.catalogKey, matchStatus: it.matchStatus };
}
/* Not in the catalogue yet: park it on the catalogue to-do list (or bring it back to the Confirm screen) */
function catTodo_(ids, undo, note, by, me) {
  let n = 0;
  ids.slice(0, 200).forEach(id => {
    const r = findItem_(String(id)), it = toItem_(r);
    if (!canConfirm_(me, it) || it.catalogKey) return;
    it.matchStatus = undo ? 'check' : 'todo'; it.matchKind = ''; it.matchNote = undo ? '' : String(note || '').slice(0, 200);
    it.matchedBy = by; it.matchedAt = Date.now(); it.updatedAt = Date.now(); it.updatedBy = by;
    writeItem_(r._row, it); n++;
    log_({ by: by, action: 'edit', itemId: it.id, itemName: it.name, qty: it.qty, note: undo ? 'Back to Confirm' : 'Not in catalogue yet — on the catalogue to-do list' });
  });
  if (n) bump_();
  return { n: n };
}

// A variant is the same family with one deciding spec different. It is written to the Quote Maker
// sheet, never to the master catalog sheets.
function saveVariant_(v, by) {
  const familyKey = String(v.familyKey || '').trim().toLowerCase();
  const label = String(v.label || '').trim(), value = String(v.value || '').trim();
  if (!familyKey || !label || !value) throw new Error('A variant needs the machine, the spec and its value.');
  const ss = appSS_();
  let sh = ss.getSheetByName('Variants');
  const COLS = ['id','family_key','spec_label','spec_value','name','category','created_by','created_by_name','created_at'];
  if (!sh) { sh = ss.insertSheet('Variants'); sh.appendRow(COLS); sh.setFrozenRows(1); sh.getRange(1,1,1,COLS.length).setFontWeight('bold'); }
  const head = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(h => String(h || '').trim());
  const already = appRows_('Variants').some(r => String(r.family_key || '').toLowerCase() === familyKey
    && String(r.spec_label || '').toLowerCase() === label.toLowerCase() && String(r.spec_value || '').toLowerCase() === value.toLowerCase());
  if (!already) {
    const o = { id: 'vr' + Date.now().toString(36), family_key: familyKey, spec_label: label, spec_value: value,
      name: String(v.name || ''), category: String(v.category || ''), created_by: '', created_by_name: by, created_at: new Date().toISOString() };
    sh.appendRow(head.map(h => o[h] === undefined ? '' : o[h]));
  }
  bump_();
  return { ok: true, familyKey: familyKey, label: label, value: value, already: already };
}

// Two people added the same machine. Keep one row, add the other's quantity to it, drop the second.
function mergeItems_(keepId, dropId, by, me) {
  if (!keepId || !dropId || keepId === dropId) throw new Error('Pick two different machines.');
  const kr = findItem_(keepId), keep = toItem_(kr);
  const dr = findItem_(dropId), drop = toItem_(dr);
  if (!canConfirm_(me, keep) || !canConfirm_(me, drop)) throw new Error('You can merge only the machines at your own branch.');
  if (keep.locationId !== drop.locationId) throw new Error('These two are at different branches. Move one first.');
  keep.qty = keep.qty + drop.qty;
  if (!keep.serial && drop.serial) keep.serial = drop.serial;
  if (!keep.photos.length) keep.photos = drop.photos;
  if (!keep.catalogKey && drop.catalogKey) { keep.catalogKey = drop.catalogKey; keep.catalogName = drop.catalogName; keep.matchStatus = drop.matchStatus; }
  keep.updatedAt = Date.now(); keep.updatedBy = by;
  writeItem_(kr._row, keep);
  deleteItem_(dropId, by);
  log_({ by: by, action: 'merge', itemId: keep.id, itemName: keep.name, qty: drop.qty, note: 'merged ' + dropId });
  bump_();
  return { id: keep.id, qty: keep.qty };
}

/* ---------------- actions ---------------- */
function addItem_(it, photos, by) {
  const now = Date.now();
  const item = {
    id: 'it' + now.toString(36) + Math.random().toString(36).slice(2, 6),
    name: String(it.name || it.group || '').slice(0, 120), category: validCat_(it.category), subcategory: String(it.subcategory || '').slice(0, 80),
    type: it.type || '', size: it.size || '', group: it.group || it.name || '', brand: it.brand || '', model: it.model || '',
    serial: it.serial || '', condition: COND.indexOf(it.condition) >= 0 ? it.condition : 'New', specs: it.specs || [],
    locationId: it.locationId || '', qty: Math.max(1, +it.qty || 1), status: it.status || 'In stock', reservedFor: '',
    notes: it.notes || '', photos: savePhotos_(photos, it.name), addedBy: by, updatedBy: by, createdAt: now, updatedAt: now, soldAt: '',
    catalogKey: String(it.catalogKey || ''), catalogName: String(it.catalogName || ''),
    matchStatus: it.catalogKey ? (it.matchStatus === 'ok' ? 'ok' : 'ok') : 'check',
    matchedBy: it.catalogKey ? by : '', matchedAt: it.catalogKey ? now : ''
  };
  if (!item.locationId) throw new Error('Location missing');
  const src = fillSpecs_(item, []);
  writeItem_(0, item);
  log_({ by: by, action: 'add', itemId: item.id, itemName: item.name, qty: item.qty, to: item.locationId });
  return { id: item.id, specsFrom: src };
}
function adjust_(id, delta, by, photos) {
  const r = findItem_(id), it = toItem_(r);
  it.qty = Math.max(0, it.qty + delta);
  if (it.qty > 0 && it.status === 'Sold') it.status = 'In stock';
  if (photos && photos.length && !it.photos.length) it.photos = savePhotos_(photos, it.name);
  it.updatedAt = Date.now(); it.updatedBy = by;
  writeItem_(r._row, it);
  log_({ by: by, action: delta > 0 ? 'add' : 'remove', itemId: it.id, itemName: it.name, qty: Math.abs(delta), [delta > 0 ? 'to' : 'from']: it.locationId });
  return { qty: it.qty };
}
function updateItem_(id, patch, by) {
  const r = findItem_(id), it = toItem_(r), oldQty = it.qty;
  ['name','category','subcategory','type','size','group','brand','model','serial','condition','specs','status','reservedFor','notes'].forEach(k => { if (patch[k] !== undefined) it[k] = patch[k]; });
  if (patch.category !== undefined) it.category = validCat_(patch.category);
  if (patch.qty !== undefined) it.qty = Math.max(0, +patch.qty || 0);
  if (it.status !== 'Reserved') it.reservedFor = '';
  it.updatedAt = Date.now(); it.updatedBy = by;
  writeItem_(r._row, it);
  log_({ by: by, action: 'edit', itemId: it.id, itemName: it.name, from: it.locationId, note: oldQty !== it.qty ? ('qty ' + oldQty + ' → ' + it.qty) : '' });
  return {};
}
function move_(id, to, n, st, note, by) {
  if (!to) throw new Error('Choose destination');
  const r = findItem_(id), it = toItem_(r), now = Date.now(), from = it.locationId;
  if (!isLive_(it)) throw new Error('Nothing left to move');
  n = Math.min(it.qty, Math.max(1, n));
  if (n >= it.qty) {
    it.locationId = to; it.status = st; it.updatedAt = now; it.updatedBy = by; writeItem_(r._row, it);
  } else {
    it.qty -= n; it.updatedAt = now; it.updatedBy = by; writeItem_(r._row, it);
    const all = rows_(SH_ITEMS, ITEM_COLS);
    const dr = all.find(x => { const d = toItem_(x); return d.id !== it.id && isLive_(d) && d.locationId === to && groupOf_(d) === groupOf_(it) && d.model === it.model && !d.serial && !it.serial && d.status === st && (d.condition || 'New') === (it.condition || 'New'); });
    if (dr) { const d = toItem_(dr); d.qty += n; d.updatedAt = now; d.updatedBy = by; writeItem_(dr._row, d); }
    else { const c = Object.assign({}, it, { id: 'it' + now.toString(36) + Math.random().toString(36).slice(2, 6), qty: n, locationId: to, status: st, createdAt: now, addedBy: by }); writeItem_(0, c); }
  }
  log_({ by: by, action: 'move', itemId: id, itemName: it.name, qty: n, from: from, to: to, note: note + (st === 'In transit' ? (note ? ' · ' : '') + 'in transit' : '') });
  return {};
}
function sell_(id, n, note, by) {
  const r = findItem_(id), it = toItem_(r);
  if (!isLive_(it)) throw new Error('Nothing left to sell');
  n = Math.min(it.qty, Math.max(1, n));
  it.qty -= n;
  if (it.qty <= 0) { it.status = 'Sold'; it.soldAt = Date.now(); }
  it.updatedAt = Date.now(); it.updatedBy = by;
  writeItem_(r._row, it);
  log_({ by: by, action: 'sell', itemId: id, itemName: it.name, qty: n, from: it.locationId, note: note });
  return {};
}
function reserve_(id, on, name, by) {
  const r = findItem_(id), it = toItem_(r);
  it.status = on ? 'Reserved' : 'In stock'; it.reservedFor = on ? name : '';
  it.updatedAt = Date.now(); it.updatedBy = by;
  writeItem_(r._row, it);
  log_({ by: by, action: 'reserve', itemId: id, itemName: it.name, qty: it.qty, from: it.locationId, note: on ? (name || 'reserved') : 'Released' });
  return {};
}
function addPhotos_(id, photos, by) {
  const r = findItem_(id), it = toItem_(r);
  if (it.photos.length >= 8) throw new Error('This machine already has 8 photos');
  it.photos = it.photos.concat(savePhotos_(photos.slice(0, 8 - it.photos.length), it.name)).slice(0, 8);
  it.updatedAt = Date.now(); it.updatedBy = by; writeItem_(r._row, it);
  return { photos: it.photos.length };
}
/* a machine snapped from a multi-item bill: tie that bill line to the machine's group, so its buy price shows on the machine */
function linkBillLine_(id, n, group, br, onlyBy) {
  if (!group) return {};
  const ir = rows_(SH_INV, INV_COLS).find(x => String(x.id) === String(id));
  if (!ir) throw new Error('Bill not found — refresh');
  if (br && String(ir.locationId) !== br) throw new Error('You can only change bills at your own branch');
  if (onlyBy && String(ir.by) !== onlyBy) throw new Error('You can only change bills you entered');
  let lines = []; try { lines = JSON.parse(ir.linesJson || '[]'); } catch (e) {}
  if (!lines[n]) throw new Error('Bill line not found');
  lines[n].group = group;
  const ish = ss_().getSheetByName(SH_INV); ish.getRange(ir._row, INV_COLS.indexOf('linesJson') + 1).setValue(JSON.stringify(lines));
  const pr = rows_(SH_PUR, PUR_COLS).filter(x => String(x.invoiceId) === String(id));
  if (pr[n]) ss_().getSheetByName(SH_PUR).getRange(pr[n]._row, PUR_COLS.indexOf('group') + 1).setValue(group);
  return {};
}
/* ---------------- specs: fill the gaps from what we already know ----------------
   Never overwrites a value someone typed. Sources, best first: the purchase bill line
   for this machine, the manufacturer price list (by model), then anything the app sends (catalogue). */
function specKey_(l) { return String(l || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function cleanSpecs_(a) { return (Array.isArray(a) ? a : []).filter(x => x && x.label && String(x.value || '').trim()).slice(0, 14).map(x => ({ label: String(x.label).slice(0, 40), value: String(x.value).slice(0, 80) })); }
function parseSpecText_(t) {
  return String(t || '').split(/\s*[;|\n]\s*/).map(x => x.trim()).filter(Boolean).map(x => {
    const m = x.match(/^(.{2,40}?)\s*[:=]\s*(.+)$/) || x.match(/^([^\d]{2,40}?)\s+(\d.*)$/);
    return m ? { label: m[1].trim(), value: m[2].trim() } : { label: 'Spec', value: x };
  });
}
function mergeSpecs_(mine, more) {
  const have = {}; (mine || []).forEach(s => have[specKey_(s.label)] = 1); let n = 0;
  cleanSpecs_(more).forEach(s => { const k = specKey_(s.label); if (k && !have[k] && mine.length < 16) { mine.push(s); have[k] = 1; n++; } });
  return n;
}
function plSpecs_(item) {
  const rows = rows_(SH_PLI, PLI_COLS), md = specKey_(item.model);
  let r = md ? rows.find(x => specKey_(x.model) === md) : null;
  if (!r && item.group) { const g = rows.filter(x => String(x.group || '').toLowerCase() === String(item.group).toLowerCase() && x.specs); if (g.length === 1 || (g.length && g.every(x => x.specs === g[0].specs))) r = g[0]; }
  return r && r.specs ? parseSpecText_(r.specs) : [];
}
function billSpecs_(item) {
  const g = String(groupOf_(item)).toLowerCase(), md = specKey_(item.model), out = [];
  rows_(SH_INV, INV_COLS).slice(-300).reverse().forEach(r => { let L = []; try { L = JSON.parse(r.linesJson || '[]'); } catch (e) {}
    L.forEach(l => { if ((l.specs || []).length && ((md && specKey_(l.model) === md) || String(l.group || '').toLowerCase() === g)) out.push.apply(out, l.specs); }); });
  return out;
}
function fillSpecs_(item, extra) {
  item.specs = cleanSpecs_(item.specs); const src = [];
  try { if (mergeSpecs_(item.specs, billSpecs_(item))) src.push('purchase bill'); } catch (e) {}
  try { if (mergeSpecs_(item.specs, plSpecs_(item))) src.push('price list'); } catch (e) {}
  if (mergeSpecs_(item.specs, extra)) src.push('catalogue');
  return src;
}
function fillSpecsAction_(id, extra, by) {
  const r = findItem_(id), it = toItem_(r), before = it.specs.length, src = fillSpecs_(it, extra);
  if (it.specs.length > before) { it.updatedAt = Date.now(); it.updatedBy = by; writeItem_(r._row, it); }
  return { added: it.specs.length - before, from: src };
}
/* ---------------- stock counts (stock-taking) ----------------
   One open count per branch. Everyone counting adds lines (+1 per scan, or a +/- tap).
   An admin finishes it: either applies the counted numbers to stock (logged), or cancels. */
function counts_(br) {
  const ss = ss_(); if (!ss.getSheetByName(SH_CNT)) return [];
  const all = rows_(SH_CNT, CNT_COLS).filter(c => !br || String(c.locationId) === br);
  const open = all.filter(c => c.status === 'open'), ids = {}; open.forEach(c => ids[c.id] = { counted: {}, people: {}, scans: 0, last: 0 });
  if (open.length && ss.getSheetByName(SH_CNL)) rows_(SH_CNL, CNL_COLS).forEach(l => { const o = ids[l.countId]; if (!o) return;
    o.counted[l.itemId] = (o.counted[l.itemId] || 0) + (+l.delta || 0); o.people[l.by] = 1; o.scans++; o.last = Math.max(o.last, +l.at || 0); });
  const pub = c => ({ id: String(c.id), locationId: String(c.locationId), status: c.status, startedBy: c.startedBy, startedAt: +c.startedAt || 0, closedBy: c.closedBy || '', closedAt: +c.closedAt || 0 });
  return open.map(c => Object.assign(pub(c), { counted: ids[c.id].counted, people: Object.keys(ids[c.id].people), scans: ids[c.id].scans, last: ids[c.id].last }))
    .concat(all.filter(c => c.status !== 'open').slice(-12).reverse().map(c => { let r = []; try { r = JSON.parse(c.resultJson || '[]'); } catch (e) {} return Object.assign(pub(c), { result: r }); }));
}
function countStart_(loc, by) {
  if (!loc) throw new Error('Choose the branch to count');
  const sh = ensure_(ss_(), SH_CNT, CNT_COLS); ensure_(ss_(), SH_CNL, CNL_COLS);
  const ex = rows_(SH_CNT, CNT_COLS).find(c => String(c.locationId) === loc && c.status === 'open');
  if (ex) return { id: String(ex.id), existing: true };
  const id = 'ct' + Date.now().toString(36);
  sh.appendRow([id, loc, 'open', by, Date.now(), '', '', '', '']);
  log_({ by: by, action: 'count', itemName: 'Stock count started', to: loc });
  return { id: id };
}
function countAdd_(countId, itemId, delta, by, br) {
  const c = rows_(SH_CNT, CNT_COLS).find(x => String(x.id) === countId);
  if (!c || c.status !== 'open') throw new Error('This count is already finished');
  if (br && String(c.locationId) !== br) throw new Error('You can only count your own branch');
  const it = toItem_(findItem_(itemId));
  if (String(it.locationId) !== String(c.locationId)) throw new Error('That machine is booked at ' + (locName_(it.locationId) || 'another branch') + ' — move it here first');
  if (!delta) return {};
  ss_().getSheetByName(SH_CNL).appendRow([countId, itemId, delta, by, Date.now()]);
  return {};
}
function countClose_(countId, apply, by) {
  const c = rows_(SH_CNT, CNT_COLS).find(x => String(x.id) === countId);
  if (!c || c.status !== 'open') throw new Error('This count is already finished');
  const counted = {}; rows_(SH_CNL, CNL_COLS).forEach(l => { if (String(l.countId) === countId) counted[l.itemId] = (counted[l.itemId] || 0) + (+l.delta || 0); });
  const loc = String(c.locationId), result = [], now = Date.now();
  rows_(SH_ITEMS, ITEM_COLS).forEach(r => { const it = toItem_(r); if (String(it.locationId) !== loc) return;
    const book = isLive_(it) ? it.qty : 0, got = Math.max(0, counted[it.id] || 0);
    if (!book && !got) return;
    result.push({ itemId: it.id, name: it.name, group: groupOf_(it), book: book, counted: got });
    if (apply && got !== book) {
      it.qty = got; if (got > 0 && it.status === 'Sold') it.status = 'In stock'; it.updatedAt = now; it.updatedBy = by; writeItem_(r._row, it);
      log_({ by: by, action: 'count', itemId: it.id, itemName: it.name, qty: Math.abs(got - book), from: loc, note: 'Stock count: books ' + book + ' → counted ' + got });
    } });
  const sh = ss_().getSheetByName(SH_CNT);
  sh.getRange(c._row, 3).setValue(apply ? 'applied' : 'cancelled'); sh.getRange(c._row, 6, 1, 2).setValues([[by, now]]); sh.getRange(c._row, 9).setValue(JSON.stringify(result).slice(0, 49000));
  log_({ by: by, action: 'count', itemName: apply ? 'Stock count applied' : 'Stock count cancelled', from: loc, note: result.filter(x => x.book !== x.counted).length + ' differences' });
  return { result: result, applied: apply };
}
/* ---------------- minimum stock & low-stock alerts ---------------- */
function mins_() { return ss_().getSheetByName(SH_MIN) ? rows_(SH_MIN, MIN_COLS).filter(r => r.group && +r.min > 0).map(r => ({ locationId: String(r.locationId || '*'), group: String(r.group), min: +r.min })) : []; }
function saveMins_(loc, rows) {
  const sh = ensure_(ss_(), SH_MIN, MIN_COLS);
  const keep = mins_().filter(r => r.locationId !== loc).concat((rows || []).filter(r => r.group && +r.min > 0).map(r => ({ locationId: loc, group: String(r.group).slice(0, 90), min: Math.min(9999, Math.round(+r.min)) })));
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, 3).setValues(keep.map(r => [r.locationId, r.group, r.min]));
  return { saved: keep.length };
}
function lows_(br) {
  const M = mins_().slice();
  // a category's default minimum covers every machine group in it that has no minimum of its own
  let defs = {}; try { cats_().forEach(c => { if (!c.parent && c.active && +c.minDefault > 0) defs[c.name] = +c.minDefault; }); } catch (e) {}
  if (Object.keys(defs).length) { const has = {}; M.forEach(m => has[m.group.toLowerCase()] = 1); const seen = {};
    rows_(SH_ITEMS, ITEM_COLS).forEach(r => { const it = toItem_(r), g = groupOf_(it), gl = g.toLowerCase(); if (!defs[it.category] || has[gl] || seen[gl]) return; seen[gl] = 1;
      M.push({ locationId: '*', group: g, min: defs[it.category], auto: true }); }); }
  if (!M.length) return [];
  const by = {}, tot = {};
  rows_(SH_ITEMS, ITEM_COLS).forEach(r => { const it = toItem_(r); if (!isLive_(it) || it.status !== 'In stock') return; const g = groupOf_(it).toLowerCase();
    by[it.locationId + '|' + g] = (by[it.locationId + '|' + g] || 0) + it.qty; tot[g] = (tot[g] || 0) + it.qty; });
  return M.filter(m => !br || m.locationId === '*' || m.locationId === br).map(m => { const g = m.group.toLowerCase(); const have = m.locationId === '*' ? (tot[g] || 0) : (by[m.locationId + '|' + g] || 0); return Object.assign({}, m, { have: have }); }).filter(m => m.have < m.min);
}
function alerts_() { try { return Object.assign({ emails: OWNER_EMAIL, low: true, monthly: true }, JSON.parse(P.getProperty('ALERTS') || '{}')); } catch (e) { return { emails: OWNER_EMAIL, low: true, monthly: true }; } }
/* runs every morning (install once with installAutomations): backup, low-stock email, and on the 1st the monthly report */
function dailyJob() { try { backupDaily_(false); } catch (e) {} sendReports_(false); /* Price Book email switched off for now: add  try { pbDaily_(false); } catch (e) {}  here to turn it on */ }
function installAutomations() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailyJob').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(9).inTimezone('Asia/Kolkata').create();
  Logger.log('Daily 9 am job installed. Alerts go to: ' + alerts_().emails);
}
function sendReports_(force) {
  const A = alerts_(), to = String(A.emails || '').split(/[,;\s]+/).filter(x => /@/.test(x)).join(','); if (!to) return { sent: 0 };
  const tz = Session.getScriptTimeZone(), now = new Date(); let sent = 0;
  const lows = lows_('');
  if ((A.low || force) && lows.length) {
    MailApp.sendEmail({ to: to, subject: 'TL Pathak Stock — ' + lows.length + ' low-stock item' + (lows.length > 1 ? 's' : '') + ' (' + Utilities.formatDate(now, tz, 'd MMM') + ')', htmlBody: mailWrap_('Low stock today',
      table_(['Branch', 'Machine group', 'In stock', 'Minimum', 'Short by'], lows.map(l => [l.locationId === '*' ? 'All branches' : locName_(l.locationId), l.group, l.have, l.min, l.min - l.have]))) });
    sent++;
  }
  if ((A.monthly && now.getDate() === 1) || force) {
    const f = new Date(now.getFullYear(), now.getMonth() - (force ? 0 : 1), 1), t = force ? now : new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, -1);
    const R = monthly_(f.getTime(), t.getTime());
    MailApp.sendEmail({ to: to, subject: 'TL Pathak Stock — ' + (force ? 'report so far this month' : 'monthly report ' + Utilities.formatDate(f, tz, 'MMMM yyyy')), htmlBody: R.html,
      attachments: [Utilities.newBlob('\ufeff' + R.csv, 'text/csv', 'TL-Pathak-stock-' + Utilities.formatDate(f, tz, 'yyyy-MM') + '.csv')] });
    sent++;
  }
  return { sent: sent, to: to };
}
function mailWrap_(title, body) { return '<div style="font-family:Arial,sans-serif;color:#111;max-width:760px"><div style="background:#0D2F6E;color:#fff;padding:12px 16px;font-size:18px;font-weight:bold">TL Pathak Group · ' + title + '</div><div style="padding:12px 4px">' + body + '</div><div style="color:#888;font-size:12px;padding:8px 4px">Sent by TL Pathak Stock Live. Change alerts in the app: ⚙ → Alerts & reports.</div></div>'; }
function esc_(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function table_(h, rows) { return '<table style="border-collapse:collapse;width:100%;font-size:13px"><tr>' + h.map(x => '<th style="background:#0D2F6E;color:#fff;text-align:left;padding:5px 7px">' + esc_(x) + '</th>').join('') + '</tr>' + rows.map((r, i) => '<tr>' + r.map(c => '<td style="padding:4px 7px;border-bottom:1px solid #ddd;' + (i % 2 ? 'background:#f5f7fb' : '') + '">' + esc_(c) + '</td>').join('') + '</tr>').join('') + '</table>'; }
function rs_(n) { return '₹' + Math.round(+n || 0).toLocaleString('en-IN'); }
function monthly_(from, to) {
  const tz = Session.getScriptTimeZone(), fd = Utilities.formatDate(new Date(from), tz, 'yyyy-MM-dd'), td = Utilities.formatDate(new Date(to), tz, 'yyyy-MM-dd');
  const items = rows_(SH_ITEMS, ITEM_COLS).map(toItem_).filter(i => isLive_(i)), cost = {}; buyPrices_().forEach(b => cost[b.group] = b.lastLanded || b.last || 0);
  const cos = companies_(), coN = id => (cos.find(c => c.id === id) || {}).name || 'No company set';
  const byLoc = {}, byCo = {}, csv = [['Branch', 'Company', 'Machine', 'Group', 'Model', 'Serial', 'Qty', 'Status', 'Days in stock', 'Value at cost']];
  items.forEach(i => { const L = locName_(i.locationId), C = coN(coOfLoc_(i.locationId)), g = groupOf_(i), v = (cost[g] || 0) * i.qty, days = Math.floor((Date.now() - (+i.createdAt || Date.now())) / 864e5);
    byLoc[L] = byLoc[L] || { q: 0, v: 0 }; byLoc[L].q += i.qty; byLoc[L].v += v; byCo[C] = byCo[C] || { q: 0, v: 0 }; byCo[C].q += i.qty; byCo[C].v += v;
    csv.push([L, C, i.name, g, i.model, i.serial, i.qty, i.status, days, Math.round(v)]); });
  const lg = logRange_(from, to, ''), sum = { add: 0, sell: 0, move: 0 }; lg.forEach(e => { if (sum[e.action] !== undefined) sum[e.action] += e.qty || 0; });
  const inP = x => x.date >= fd && x.date <= td, sales = sales_().filter(inP), buys = purchases_().filter(inP);
  const sByCo = {}; sales.forEach(x => { const C = coN(x.company); sByCo[C] = (sByCo[C] || 0) + (+x.total || 0); });
  const old = items.filter(i => Date.now() - (+i.createdAt || Date.now()) > 90 * 864e5).sort((a, b) => (+a.createdAt || 0) - (+b.createdAt || 0));
  const lows = lows_('');
  const html = mailWrap_('Stock report ' + Utilities.formatDate(new Date(from), tz, 'd MMM') + ' – ' + Utilities.formatDate(new Date(to), tz, 'd MMM yyyy'),
    '<p style="font-size:15px">In stock now: <b>' + items.reduce((a, i) => a + i.qty, 0) + '</b> · Added: <b>' + sum.add + '</b> · Sold: <b>' + sum.sell + '</b> · Moved: <b>' + sum.move + '</b><br>Sales bills: <b>' + sales.length + ' (' + rs_(sales.reduce((a, x) => a + (+x.total || 0), 0)) + ')</b> · Purchase bills: <b>' + buys.length + ' (' + rs_(buys.reduce((a, x) => a + (+x.total || 0), 0)) + ')</b></p>' +
    '<h3 style="color:#0D2F6E">Stock by branch</h3>' + table_(['Branch', 'Units', 'Value at cost'], Object.keys(byLoc).sort().map(k => [k, byLoc[k].q, byLoc[k].v ? rs_(byLoc[k].v) : '—'])) +
    '<h3 style="color:#0D2F6E">Stock value by company</h3>' + table_(['Company', 'Units', 'Value at cost'], Object.keys(byCo).sort().map(k => [k, byCo[k].q, byCo[k].v ? rs_(byCo[k].v) : '—'])) +
    (Object.keys(sByCo).length ? '<h3 style="color:#0D2F6E">Sales by company</h3>' + table_(['Company', 'Sales'], Object.keys(sByCo).map(k => [k, rs_(sByCo[k])])) : '') +
    (old.length ? '<h3 style="color:#0D2F6E">Old stock — over 90 days (' + old.length + ')</h3>' + table_(['Machine', 'Branch', 'Qty', 'Days'], old.slice(0, 25).map(i => [i.name, locName_(i.locationId), i.qty, Math.floor((Date.now() - (+i.createdAt)) / 864e5)])) : '') +
    (lows.length ? '<h3 style="color:#B3261E">Low stock</h3>' + table_(['Branch', 'Group', 'Have', 'Min'], lows.map(l => [l.locationId === '*' ? 'All' : locName_(l.locationId), l.group, l.have, l.min])) : '') +
    '<p style="color:#555">Full stock list attached (opens in Excel).</p>');
  return { html: html, csv: csv.map(r => r.map(v => { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\r\n') };
}
/* ---------------- full movement log for reports ---------------- */
function logRange_(from, to, loc) {
  return rows_(SH_LOG, LOG_COLS).filter(r => { const t = +r.at || 0; return t >= from && t <= to && (!loc || String(r.from) === loc || String(r.to) === loc); })
    .slice(-5000).map(r => ({ at: +r.at, by: r.by, action: r.action, itemId: String(r.itemId), itemName: r.itemName, qty: +r.qty || 0, from: r.from, to: r.to, note: r.note }));
}
/* ---------------- daily backup: a dated copy of this whole spreadsheet, last 30 kept ---------------- */
function backupDaily_(force) {
  const day = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  if (!force && P.getProperty('BACKUP_DAY') === day) return { day: day, skipped: true };
  P.setProperty('BACKUP_DAY', day);
  const f = folder_('BACKUP_FOLDER', 'TL Pathak Stock Backups');
  DriveApp.getFileById(ss_().getId()).makeCopy('TL Pathak Stock backup ' + day + (force ? ' ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH-mm') : ''), f);
  const files = [], it = f.getFiles(); while (it.hasNext()) files.push(it.next());
  files.sort((x, y) => y.getDateCreated() - x.getDateCreated()).slice(30).forEach(x => { try { x.setTrashed(true); } catch (e) {} });
  return { day: day, url: 'https://drive.google.com/drive/folders/' + f.getId() };
}
function deleteItem_(id, by) {
  const r = findItem_(id);
  ss_().getSheetByName(SH_ITEMS).deleteRow(r._row);
  log_({ by: by, action: 'delete', itemId: id, itemName: r.name, from: r.locationId });
  return {};
}
function saveLoc_(l) {
  const name = String(l.name || '').trim(); if (!name) throw new Error('Name needed');
  const sh = ss_().getSheetByName(SH_LOC);
  const ex = l.id ? rows_(SH_LOC, LOC_COLS).find(x => String(x.id) === String(l.id)) : null;
  if (ex) sh.getRange(ex._row, 2, 1, 3).setValues([[name, l.kind || 'showroom', l.city || '']]);
  else sh.appendRow([name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36).slice(-3), name, l.kind || 'showroom', l.city || '', Date.now()]);
  return {};
}
function deleteLoc_(id) {
  const n = rows_(SH_ITEMS, ITEM_COLS).map(toItem_).filter(i => isLive_(i) && i.locationId === id).length;
  if (n) throw new Error('Move its ' + n + ' stock records out first');
  const ex = rows_(SH_LOC, LOC_COLS).find(x => String(x.id) === String(id));
  if (ex) ss_().getSheetByName(SH_LOC).deleteRow(ex._row);
  return {};
}

/* ---------------- summary (for dashboard / quote maker) ---------------- */
function summary_(q, location) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const locs = locs_(), ln = id => (locs.find(l => l.id === id) || {}).name || 'Unassigned';
  const groups = {};
  rows_(SH_ITEMS, ITEM_COLS).map(toItem_).filter(isLive_).forEach(i => {
    if (location && i.locationId !== location) return;
    if (words.length) {
      const hay = [i.name, groupOf_(i), i.type, i.size, i.brand, i.model, i.category, ln(i.locationId)].join(' ').toLowerCase();
      if (!words.every(w => hay.indexOf(w) >= 0)) return;
    }
    const g = groupOf_(i);
    const G = groups[g] = groups[g] || { group: g, category: i.category || 'Other', total: 0, free: 0, reserved: 0, inTransit: 0, byLocation: {}, photo: '' };
    G.total += i.qty;
    if (i.status === 'In stock') G.free += i.qty;
    if (i.status === 'Reserved') G.reserved += i.qty;
    if (i.status === 'In transit') G.inTransit += i.qty;
    const L = ln(i.locationId); G.byLocation[L] = (G.byLocation[L] || 0) + i.qty;
    if (!G.photo && i.photos.length) G.photo = i.photos[0];
  });
  const list = Object.keys(groups).map(k => groups[k]).sort((a, b) => a.category.localeCompare(b.category) || a.group.localeCompare(b.group));
  const byLoc = {}; list.forEach(g => Object.keys(g.byLocation).forEach(l => byLoc[l] = (byLoc[l] || 0) + g.byLocation[l]));
  return { groups: list, byLocation: byLoc, total: list.reduce((a, g) => a + g.total, 0), free: list.reduce((a, g) => a + g.free, 0), ver: P.getProperty('VER') || '0' };
}


/* ---------------- private files (bills, price lists, Price Book proof) ---------------- */
// What the app sees instead of a Drive link: "tlpfile:<id>" (".pdf" added for PDFs). The app swaps it
// for the real picture through the signed-in 'file' action, so a copied link opens nothing.
function privTok_(u) {
  u = String(u || ''); if (/^tlpfile:/.test(u)) return u;
  const m = u.match(/(?:\/d\/|[?&]id=)([\w-]{20,})/); if (!m) return u;
  return 'tlpfile:' + m[1] + (/\/view(\?|$)/.test(u) ? '.pdf' : '');
}
function fileOk_(me, fid, cost, br) {
  const has = s => String(s || '').indexOf(fid) >= 0, myBy = String(me.name || me.email).slice(0, 40);
  const V = me.vis || vis_(me.email, me.role === 'admin', cost);
  const here = r => !br || String(r.locationId || '') === br, co = r => String(r.company || '') || coOfLoc_(r.locationId);
  if (rows_(SH_INV, INV_COLS).some(r => has(r.images) && here(r) && (String(r.by) === myBy || canSee_(V.b, co(r))))) return true;
  if (rows_(SH_SINV, SINV_COLS).some(r => has(r.images) && here(r) && (String(r.by) === myBy || canSee_(V.s, co(r))))) return true;
  if (!cost) return false;
  if (rows_(SH_PL, PL_COLS).some(r => has(r.pages))) return true;
  try { if (rows_(PB_RATES, PB_RATE_COLS).some(r => has(r.proof))) return true; } catch (e) {}
  return false;
}
// Run ONCE from the editor after updating: takes "anyone with the link" off every bill, price list and
// Price Book file already saved. Machine photos, videos and voice notes are left as they are.
function lockBillFiles() {
  let n = 0;
  ['INV_FOLDER', 'SALE_FOLDER'].forEach(k => {
    const id = P.getProperty(k); if (!id) return;
    const it = DriveApp.getFolderById(id).getFiles();
    while (it.hasNext()) { const f = it.next(); if (f.getSharingAccess() !== DriveApp.Access.PRIVATE) { f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); n++; } }
  });
  Logger.log('Made private: ' + n + ' files');
}

/* ---------------- AI limits ---------------- */
// Admin ticks "Use AI" per person (on unless unticked). Daily caps, changeable in Script properties:
//   AI_DAY_USER (default 60 per person)   AI_DAY_ALL (default 600 for the whole company). Admins are never blocked.
let AI_WHO = null;
function aiGate_() {
  const me = AI_WHO; if (!me) return;                    // timed jobs and the editor are not limited
  const admin = me.role === 'admin';
  if (!admin && me.role !== 'viewer' && (me.perms || perms_(me.email, me.role, me.location)).ai === false) throw new Error('Your admin has not turned on AI features for your login');
  const day = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  {   // no lock here: a rare miss of one count is fine, a stalled request is not
    let c = {}; try { c = JSON.parse(P_REAL.getProperty('AI_COUNT') || '{}'); } catch (e) {}
    if (c.day !== day) c = { day: day, all: 0, u: {} };
    const uMax = +(P.getProperty('AI_DAY_USER') || 60), aMax = +(P.getProperty('AI_DAY_ALL') || 600), e = String(me.email || '');
    if (!admin && (c.u[e] || 0) >= uMax) throw new Error('AI limit reached for today (' + uMax + ' uses). It resets at midnight — ask the admin if you need more.');
    if (!admin && c.all >= aMax) throw new Error('The company AI limit for today is used up. It resets at midnight.');
    c.u[e] = (c.u[e] || 0) + 1; c.all++;
    P_REAL.setProperty('AI_COUNT', JSON.stringify(c));
  }
}

/* ---------------- Gemini ---------------- */
function gemini_(parts, json, temp) {
  aiGate_();
  const key = P.getProperty('GEMINI_KEY');
  if (!key) throw new Error('GEMINI_KEY not set in Script properties');
  const model = P.getProperty('GEMINI_MODEL') || 'gemini-3.8-flash';
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ contents: [{ role: 'user', parts: parts }], generationConfig: json ? { responseMimeType: 'application/json', temperature: temp === undefined ? 0.2 : temp } : { temperature: temp === undefined ? 0.3 : temp } })
  });
  const j = JSON.parse(res.getContentText());
  if (j.error) throw new Error('Gemini: ' + j.error.message);
  const c = ((j.candidates || [])[0] || {}).content;
  if (!c || !c.parts) throw new Error('Gemini gave no answer — try a clearer photo');
  return c.parts.map(p => p.text || '').join('');
}
function vision_(prompt, images) {
  if (!images.length) throw new Error('No photo');
  const parts = [{ text: prompt.slice(0, 60000) }];
  images.slice(0, 6).forEach(d => { const m = String(d).match(/^data:(image\/[a-z]+);base64,(.+)$/); if (m) parts.push({ inline_data: { mime_type: m[1], data: m[2] } }); });
  const txt = gemini_(parts, true).replace(/^```(json)?|```$/g, '').trim();
  try { return JSON.parse(txt); } catch (e) { const a = txt.indexOf('{'), b = txt.lastIndexOf('}'); if (a >= 0 && b > a) return JSON.parse(txt.slice(a, b + 1)); throw new Error('AI reply was unclear - try again'); }
}

/* ---------------- purchases (admin only) ---------------- */
function n_(v) { const x = parseFloat(String(v === undefined || v === null ? '' : v).replace(/[^\d.\-]/g, '')); return isFinite(x) ? x : 0; }
function purchases_() {
  return rows_(SH_INV, INV_COLS).map(r => {
    let lines = []; try { lines = r.linesJson ? JSON.parse(r.linesJson) : []; } catch (e) {}
    const d = r.date instanceof Date ? Utilities.formatDate(r.date, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r.date || '');
    return { id: String(r.id), date: d, supplier: r.supplier, gstin: r.gstin, invoiceNo: String(r.invoiceNo || ''), locationId: r.locationId,
      subtotal: n_(r.subtotal), tax: n_(r.tax), freight: n_(r.freight), total: n_(r.total), images: r.images ? String(r.images).split(' ').filter(Boolean).map(privTok_) : [],
      notes: r.notes, by: r.by, createdAt: +r.createdAt || 0, lines: lines, company: String(r.company || '') || coOfLoc_(r.locationId) };
  });
}
function addOrInc_(it, qty, by) {
  const all = rows_(SH_ITEMS, ITEM_COLS), now = Date.now();
  const mr = all.find(x => { const d = toItem_(x); return isLive_(d) && d.locationId === it.locationId && groupOf_(d).toLowerCase() === groupOf_(it).toLowerCase() && !d.serial && d.status === 'In stock' && (d.condition || 'New') === 'New' && !d.model; });
  if (mr) { const d = toItem_(mr); d.qty += qty; d.updatedAt = now; d.updatedBy = by; writeItem_(mr._row, d); log_({ by: by, action: 'add', itemId: d.id, itemName: d.name, qty: qty, to: d.locationId }); return; }
  const item = { id: 'it' + now.toString(36) + Math.random().toString(36).slice(2, 6), name: it.name, category: it.category || 'Machine Tools', type: '', size: '', group: it.group, brand: '', model: it.model || '', serial: '', condition: 'New', specs: it.specs || [], locationId: it.locationId, qty: qty, status: 'In stock', reservedFor: '', notes: it.notes || '', photos: [], addedBy: by, updatedBy: by, createdAt: now, updatedAt: now, soldAt: '' };
  fillSpecs_(item, []); writeItem_(0, item); log_({ by: by, action: 'add', itemId: item.id, itemName: item.name, qty: qty, to: item.locationId });
}
function savePurchase_(rec, photos, by) {
  const now = Date.now(), id = 'pi' + now.toString(36) + Math.random().toString(36).slice(2, 5);
  const lines = (rec.lines || []).slice(0, 60).map(l => ({ desc: String(l.desc || '').slice(0, 200), hsn: String(l.hsn || ''), qty: n_(l.qty), unit: String(l.unit || 'Nos'), rate: n_(l.rate), amount: n_(l.amount), gst: n_(l.gst), group: String(l.group || '').trim(), addStock: !!l.addStock, model: String(l.model || '').slice(0, 60), specs: cleanSpecs_(l.specs) }));
  const sub = lines.reduce((a, l) => a + l.amount, 0) || 1, freight = n_(rec.freight), ln = locName_(rec.locationId || '');
  const images = savePhotos_(photos, (rec.supplier || 'invoice') + ' ' + (rec.invoiceNo || ''), true);
  hdr_(SH_INV, INV_COLS);
  ss_().getSheetByName(SH_INV).appendRow([id, rec.date || '', rec.supplier || '', rec.gstin || '', "'" + (rec.invoiceNo || ''), rec.locationId || '', ln, n_(rec.subtotal), n_(rec.tax), freight, n_(rec.total), images.join(' '), rec.notes || '', by, now, JSON.stringify(lines), billCo_(rec, rec.buyerGstin)]);
  const pur = ss_().getSheetByName(SH_PUR);
  lines.forEach(l => { const landed = l.rate + (freight * l.amount / sub) / (l.qty || 1); pur.appendRow([id, rec.date || '', rec.supplier || '', "'" + (rec.invoiceNo || ''), l.group, l.desc, l.hsn, l.qty, l.unit, l.rate, l.amount, l.gst, Math.round(landed * 100) / 100, ln]); });
  lines.filter(l => l.addStock && l.group && l.qty > 0).forEach(l => addOrInc_({ name: l.desc || l.group, group: l.group, model: l.model, specs: l.specs, locationId: rec.locationId, notes: 'From invoice ' + (rec.invoiceNo || '') + ' · ' + (rec.supplier || '') }, Math.round(l.qty), by));
  log_({ by: by, action: 'purchase', itemName: (rec.supplier || 'Supplier') + ' inv ' + (rec.invoiceNo || ''), to: rec.locationId || '', note: lines.some(l => l.addStock) ? 'stock added' : '' });
  return { id: id };
}
function deletePurchase_(id) {
  const ss = ss_();
  const ir = rows_(SH_INV, INV_COLS).find(x => String(x.id) === String(id));
  if (ir) ss.getSheetByName(SH_INV).deleteRow(ir._row);
  const pr = rows_(SH_PUR, PUR_COLS).filter(x => String(x.invoiceId) === String(id)).map(x => x._row).sort((a, b) => b - a);
  pr.forEach(r => ss.getSheetByName(SH_PUR).deleteRow(r));
  return {};
}
function buyPrices_() {
  const g = {};
  rows_(SH_PUR, PUR_COLS).forEach(r => { if (!r.group) return; const d = r.date instanceof Date ? Utilities.formatDate(r.date, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r.date); (g[r.group] = g[r.group] || []).push({ rate: n_(r.rate), landed: n_(r.landedPerUnit), qty: n_(r.qty) || 1, supplier: r.supplier, date: d }); });
  return Object.keys(g).map(k => { const a = g[k].sort((x, y) => String(y.date).localeCompare(String(x.date))); const tq = a.reduce((s, x) => s + x.qty, 0) || 1;
    return { group: k, last: a[0].rate, lastLanded: a[0].landed, avg: Math.round(a.reduce((s, x) => s + x.rate * x.qty, 0) / tq), min: Math.min.apply(null, a.map(x => x.rate)), supplier: a[0].supplier, date: a[0].date, buys: a.length }; });
}

/* ---------------- sales & clients ---------------- */
function d_(v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(v || ''); }
function sales_() {
  const cl = rows_(SH_CLI, CLI_COLS);
  return rows_(SH_SINV, SINV_COLS).map(r => {
    let lines = [], so = []; try { lines = JSON.parse(r.linesJson || '[]'); so = JSON.parse(r.stockOutJson || '[]'); } catch (e) {}
    const c = (cl.find(x => String(x.key) === String(r.clientKey)) || {});
    return { id: String(r.id), date: d_(r.date), invoiceNo: String(r.invoiceNo || ''), seller: r.seller, clientKey: String(r.clientKey), locationId: r.locationId,
      client: { name: r.clientName || c.name || '', gstin: r.clientGstin || c.gstin || '', phone: String(r.clientPhone || c.phone || ''), email: c.email || '', address: c.address || '', city: c.city || '', state: c.state || '', contactPerson: c.contactPerson || '' },
      subtotal: n_(r.subtotal), tax: n_(r.tax), freight: n_(r.freight), total: n_(r.total), images: r.images ? String(r.images).split(' ').filter(Boolean).map(privTok_) : [],
      notes: r.notes, by: r.by, createdAt: +r.createdAt || 0, lines: lines, stockOut: so, company: String(r.company || '') || coOfLoc_(r.locationId) };
  });
}
function clients_() {
  return rows_(SH_CLI, CLI_COLS).map(r => ({ id: String(r.key), key: String(r.key), name: r.name, contactPerson: r.contactPerson, phone: String(r.phone || ''), email: r.email, gstin: r.gstin, address: r.address, city: r.city, state: r.state, firstSeen: d_(r.firstSeen), lastSale: d_(r.lastSale) }));
}
function saveSale_(rec, photos, by) {
  const now = Date.now(), id = 'si' + now.toString(36) + Math.random().toString(36).slice(2, 5), ss = ss_();
  const c = rec.client || {}, key = String(rec.clientKey || ('n-' + String(c.name || 'client').toLowerCase().replace(/[^a-z0-9]+/g, '-'))).slice(0, 80);
  if (!c.name) throw new Error('Client name needed');
  // client upsert (keeps existing values when the new bill leaves a field blank)
  const cli = ss.getSheetByName(SH_CLI), ex = rows_(SH_CLI, CLI_COLS).find(x => String(x.key) === key);
  const merged = {}; CLI_COLS.forEach(k => merged[k] = ex ? ex[k] : '');
  ['name','contactPerson','phone','email','gstin','address','city','state'].forEach(k => { if (c[k]) merged[k] = (k === 'phone' ? "'" : '') + c[k]; });
  merged.key = key; merged.lastSale = rec.date || ''; merged.updatedAt = now; if (!ex) merged.firstSeen = rec.date || '';
  const crow = CLI_COLS.map(k => merged[k] === undefined ? '' : merged[k]);
  if (ex) cli.getRange(ex._row, 1, 1, crow.length).setValues([crow]); else cli.appendRow(crow);
  // stock out
  const lines = (rec.lines || []).slice(0, 60).map(l => ({ desc: String(l.desc || ''), hsn: String(l.hsn || ''), serial: String(l.serial || ''), qty: n_(l.qty), unit: String(l.unit || 'Nos'), rate: n_(l.rate), amount: n_(l.amount), gst: n_(l.gst), group: String(l.group || '').trim(), itemId: String(l.itemId || ''), fromStock: !!l.fromStock }));
  const stockOut = [], rank = (i, l) => (l.itemId && i.id === l.itemId ? -100 : 0) + (l.serial && i.serial && i.serial.toLowerCase() === l.serial.toLowerCase() ? 0 : 10) + ({ 'In stock': 0, 'Reserved': 1, 'Demo': 2, 'In transit': 3 }[i.status] || 4);
  lines.filter(l => l.fromStock && l.group && l.qty > 0).forEach(l => {
    let need = Math.round(l.qty);
    rows_(SH_ITEMS, ITEM_COLS).map(r => ({ r: r, i: toItem_(r) })).filter(x => isLive_(x.i) && x.i.locationId === rec.locationId && groupOf_(x.i).toLowerCase() === l.group.toLowerCase())
      .sort((a, b) => rank(a.i, l) - rank(b.i, l)).forEach(x => {
        if (need <= 0) return; const t = Math.min(x.i.qty, need); x.i.qty -= t; need -= t;
        if (x.i.qty <= 0) { x.i.status = 'Sold'; x.i.soldAt = now; x.i.reservedFor = ''; }
        x.i.updatedAt = now; x.i.updatedBy = by; writeItem_(x.r._row, x.i); stockOut.push({ itemId: x.i.id, qty: t, line: l.desc });
        log_({ by: by, action: 'sell', itemId: x.i.id, itemName: x.i.name, qty: t, from: x.i.locationId, note: 'Inv ' + (rec.invoiceNo || '') + ' · ' + c.name });
      });
  });
  const images = savePhotos_(photos, c.name + ' ' + (rec.invoiceNo || ''), 'sale'), ln = locName_(rec.locationId || '');
  hdr_(SH_SINV, SINV_COLS);
  ss.getSheetByName(SH_SINV).appendRow([id, rec.date || '', "'" + (rec.invoiceNo || ''), rec.seller || '', key, c.name, c.gstin || '', "'" + (c.phone || ''), rec.locationId || '', ln, n_(rec.subtotal), n_(rec.tax), n_(rec.freight), n_(rec.total), images.join(' '), rec.notes || '', by, now, JSON.stringify(lines), JSON.stringify(stockOut), billCo_(rec, rec.sellerGstin)]);
  const sal = ss.getSheetByName(SH_SAL);
  lines.forEach(l => sal.appendRow([id, rec.date || '', "'" + (rec.invoiceNo || ''), c.name, l.group, l.desc, l.serial, l.qty, l.rate, l.amount, l.gst, ln]));
  if (!stockOut.length) log_({ by: by, action: 'sale', itemName: c.name + ' inv ' + (rec.invoiceNo || ''), from: rec.locationId || '' });
  return { id: id };
}
function deleteSale_(id) {
  const ss = ss_();
  const r = rows_(SH_SINV, SINV_COLS).find(x => String(x.id) === String(id));
  if (r) ss.getSheetByName(SH_SINV).deleteRow(r._row);
  rows_(SH_SAL, SAL_COLS).filter(x => String(x.invoiceId) === String(id)).map(x => x._row).sort((a, b) => b - a).forEach(n => ss.getSheetByName(SH_SAL).deleteRow(n));
  return {};
}

/* ---------------- manufacturer price lists (admin) ---------------- */
function jsonText_(prompt) {
  const txt = gemini_([{ text: prompt.slice(0, 200000) }], true).replace(/^```(json)?|```$/g, '').trim();
  try { return JSON.parse(txt); } catch (e) { const a = txt.indexOf('{'), b = txt.lastIndexOf('}'); if (a >= 0 && b > a) return JSON.parse(txt.slice(a, b + 1)); throw new Error('AI reply was unclear - try again'); }
}
function plNet_(it, disc) { const p = n_(it.listPrice), g = n_(it.gst); const ex = it.priceIncludesGst && g ? p / (1 + g / 100) : p; return Math.round(ex * (1 - n_(disc) / 100)); }
function priceLists_() {
  const items = rows_(SH_PLI, PLI_COLS);
  return rows_(SH_PL, PL_COLS).map(r => ({ id: String(r.id), manufacturer: r.manufacturer, brand: r.brand, validFrom: d_(r.validFrom), currency: r.currency || 'INR', discount: n_(r.discount), terms: r.terms, fileName: r.fileName,
    pages: r.pages ? String(r.pages).split(' ').filter(Boolean).map(privTok_) : [], itemCount: +r.itemCount || 0, by: r.by, createdAt: +r.createdAt || 0,
    items: items.filter(i => String(i.listId) === String(r.id)).map(i => ({ category: i.category, group: i.group, model: String(i.model || ''), desc: i.desc, specs: i.specs, listPrice: n_(i.listPrice), gst: n_(i.gst), priceIncludesGst: i.priceIncludesGst === true || i.priceIncludesGst === 'TRUE', unit: i.unit, notes: i.notes, type: i.type, size: i.size })) }));
}
function savePriceList_(rec, photos, by) {
  const now = Date.now(), id = 'pl' + now.toString(36) + Math.random().toString(36).slice(2, 5), ss = ss_();
  const items = (rec.items || []).slice(0, 3000);
  const pages = savePhotos_(photos, (rec.manufacturer || 'price list') + ' price list', true);
  ss.getSheetByName(SH_PL).appendRow([id, rec.manufacturer || '', rec.brand || '', rec.validFrom || '', rec.currency || 'INR', n_(rec.discount), rec.terms || '', rec.fileName || '', pages.join(' '), items.length, by, now]);
  if (items.length) {
    const rows = items.map(i => [id, rec.manufacturer || '', rec.validFrom || '', i.category || '', i.group || '', "'" + (i.model || ''), i.desc || '', i.specs || '', n_(i.listPrice), n_(i.gst), !!i.priceIncludesGst, plNet_(i, rec.discount), i.unit || '', i.notes || '', i.type || '', i.size || '']);
    const sh = ss.getSheetByName(SH_PLI); sh.getRange(sh.getLastRow() + 1, 1, rows.length, PLI_COLS.length).setValues(rows);
  }
  return { id: id };
}
function deletePriceList_(id) {
  const ss = ss_();
  const r = rows_(SH_PL, PL_COLS).find(x => String(x.id) === String(id)); if (r) ss.getSheetByName(SH_PL).deleteRow(r._row);
  rows_(SH_PLI, PLI_COLS).filter(x => String(x.listId) === String(id)).map(x => x._row).sort((a, b) => b - a).forEach(n => ss.getSheetByName(SH_PLI).deleteRow(n));
  return {};
}

/* ---------------- users & sign-in ----------------
 * TWO MODES
 *  A) LINKED to the TL Pathak dashboard / sales app (recommended): set Script properties
 *       APP_SHEET_ID      = ID of the "TL Pathak App Data" Google Sheet (from its URL)
 *       APP_TOKEN_SECRET  = copy of TOKEN_SECRET from the dashboard's Apps Script properties
 *     → the SAME accounts (Users tab) work in both apps: register → admin approves → sign in.
 *       role "admin" = admin here; "can_view_cost" ticked = sees buy prices / purchase bills / price lists.
 *       A person already signed in to the dashboard on that browser is signed in here automatically.
 *  B) STANDALONE: accounts live in this sheet's Stock_Users tab.
 */
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function tru_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function linked_() { return !!P.getProperty('APP_SHEET_ID'); }
function appUsers_() {
  const sh = appSS_().getSheetByName('Users');
  if (!sh) throw new Error('Users tab not found in the dashboard sheet (APP_SHEET_ID)');
  const v = sh.getDataRange().getValues(), h = (v[0] || []).map(x => String(x).trim());
  const rows = [];
  for (let r = 1; r < v.length; r++) { const o = { _row: r + 1 }; h.forEach((k, c) => o[k] = v[r][c]); if (o.email) rows.push(o); }
  return { sh: sh, h: h, rows: rows };
}
function setCells_(t, row, changes) { Object.keys(changes).forEach(k => { const c = t.h.indexOf(k); if (c >= 0) t.sh.getRange(row._row, c + 1).setValue(changes[k]); }); }
function hasStock_(access) { const a = String(access || '').trim(); return !a || a.split(',').map(x => x.trim()).indexOf('stock') >= 0; }
/* one shape for both modes: {id,email,name,role(admin|staff|viewer),cost,active,pending,location,mustChange,lastLogin} */
function userFrom_(raw) {
  if (linked_()) {
    const admin = String(raw.role || '').toLowerCase() === 'admin';
    return { id: String(raw.id || ''), email: norm_(raw.email), name: raw.full_name || raw.email, role: admin ? 'admin' : 'staff', cost: admin || tru_(raw.can_view_cost),
      active: tru_(raw.approved) && (admin || hasStock_(raw.access)), pending: !tru_(raw.approved), noStock: tru_(raw.approved) && !admin && !hasStock_(raw.access),
      location: P.getProperty('LOC_' + norm_(raw.email)) || '', allBranches: admin || P.getProperty('ALLB_' + norm_(raw.email)) === '1', manager: !admin && P.getProperty('MGR_' + norm_(raw.email)) === '1', vis: vis_(norm_(raw.email), admin, admin || tru_(raw.can_view_cost)), perms: perms_(norm_(raw.email), admin ? 'admin' : 'staff', P.getProperty('LOC_' + norm_(raw.email)) || ''), mustChange: P.getProperty('MC_' + norm_(raw.email)) === '1', lastLogin: +(P.getProperty('LL_' + norm_(raw.email)) || 0),
      _salt: raw.salt, _hash: raw.password_hash, _raw: raw };
  }
  return { id: norm_(raw.email), email: norm_(raw.email), name: raw.name || raw.email, role: raw.role || 'staff', cost: raw.role === 'admin', active: tru_(raw.active),
    pending: !tru_(raw.active) && P.getProperty('PEND_' + norm_(raw.email)) === '1',
    location: raw.location || '', allBranches: raw.role === 'admin' || P.getProperty('ALLB_' + norm_(raw.email)) === '1', manager: raw.role !== 'admin' && P.getProperty('MGR_' + norm_(raw.email)) === '1', vis: vis_(norm_(raw.email), raw.role === 'admin', raw.role === 'admin'), perms: perms_(norm_(raw.email), raw.role || 'staff', raw.location || ''), mustChange: tru_(raw.mustChange), lastLogin: +raw.lastLogin || 0, _salt: raw.salt, _hash: raw.passHash, _raw: raw };
}
function pub_(u) { return { email: u.email, name: u.name, role: u.role, cost: !!u.cost, active: !!u.active, pending: !!u.pending, noStock: !!u.noStock, location: u.location || '', allBranches: !!u.allBranches, manager: !!u.manager, vis: u.vis || { b: [], s: [] }, perms: u.perms || {}, mustChange: !!u.mustChange, lastLogin: u.lastLogin || 0 }; }
function allUsers_() { return linked_() ? appUsers_().rows.map(userFrom_) : rows_(SH_USR, USR_COLS).map(userFrom_); }
function findUser_(email) { const e = norm_(email); return e ? allUsers_().find(u => u.email === e) || null : null; }
/* hashing: linked mode uses the dashboard's exact scheme so passwords match in both apps */
function toHex_(b) { let s = ''; for (let i = 0; i < b.length; i++) { const x = (b[i] + 256) % 256; s += (x < 16 ? '0' : '') + x.toString(16); } return s; }
function hashDash_(pw, salt) { let v = salt + ':' + pw; for (let i = 0; i < 300; i++) v = toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, v, Utilities.Charset.UTF_8)); return v; }
function hash_(pw, salt) { let h = salt + '|' + pw; for (let i = 0; i < 300; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8)); return h; }
function hashFor_(pw, salt) { return linked_() ? hashDash_(pw, salt) : hash_(pw, salt); }
function tempPw_() { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 10; i++) s += c.charAt(Math.floor(Math.random() * c.length)); return s; }
function setPassword_(u, pw, mustChange) {
  const salt = Utilities.getUuid(), h = hashFor_(pw, salt);
  if (linked_()) { const t = appUsers_(), row = t.rows.find(r => norm_(r.email) === u.email); setCells_(t, row, { salt: salt, password_hash: h, updated_at: new Date().toISOString() }); }
  else { const sh = ss_().getSheetByName(SH_USR), row = rows_(SH_USR, USR_COLS).find(r => norm_(r.email) === u.email); sh.getRange(row._row, USR_COLS.indexOf('salt') + 1, 1, 2).setValues([[salt, h]]); }
  setMustChange_(u.email, mustChange);
}
function setMustChange_(email, on) {
  if (linked_()) { if (on) P.setProperty('MC_' + email, '1'); else P.deleteProperty('MC_' + email); return; }
  const row = rows_(SH_USR, USR_COLS).find(r => norm_(r.email) === email); if (row) ss_().getSheetByName(SH_USR).getRange(row._row, USR_COLS.indexOf('mustChange') + 1).setValue(!!on);
}
/* create or edit a user (admin). Returns a one-time password when one is issued. */
function upsertUser_(u, newTempPassword) {
  P.setProperty('UVER', String(Date.now()));
  const email = norm_(u.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email');
  const ex = findUser_(email), now = Date.now();
  if (u.location !== undefined) { if (u.location) P.setProperty('LOC_' + email, u.location); else P.deleteProperty('LOC_' + email); }
  if (u.perms && typeof u.perms === 'object') { const o = {}; PERMS.forEach(k => o[k] = u.perms[k] === true || u.perms[k] === 'true'); P.setProperty('PERM_' + email, JSON.stringify(o)); }
  if (u.vis && typeof u.vis === 'object') P.setProperty('VIS_' + email, JSON.stringify({ b: (u.vis.b || []).map(String).slice(0, 30), s: (u.vis.s || []).map(String).slice(0, 30) }));
  if (u.manager !== undefined) { if (u.manager === true || u.manager === 'true') P.setProperty('MGR_' + email, '1'); else P.deleteProperty('MGR_' + email); }
  if (u.allBranches !== undefined) { if (u.allBranches === true || u.allBranches === 'true') P.setProperty('ALLB_' + email, '1'); else P.deleteProperty('ALLB_' + email); }
  if (linked_()) {
    const t = appUsers_();
    if (!ex) {
      const row = { id: Utilities.getUuid(), email: email, full_name: String(u.name || email.split('@')[0]), role: u.role === 'admin' ? 'admin' : 'sales', approved: u.active !== false,
        can_view_cost: u.role === 'admin' || !!u.cost, can_edit_prices: u.role === 'admin', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), salt: '', password_hash: '',
        access: u.role === 'admin' ? '' : 'stock' };   // a blank list would open every app; new people start with Stock only
      let rowNo = 2; const ids = t.sh.getRange(2, 1, Math.max(t.sh.getLastRow() - 1, 1), 1).getValues();
      for (let i = 0; i < ids.length; i++) if (ids[i][0] !== '') rowNo = i + 3;   // the dashboard pre-fills checkbox rows
      t.sh.getRange(rowNo, 1, 1, t.h.length).setValues([t.h.map(k => row[k] === undefined ? '' : row[k])]);
    } else {
      const row = t.rows.find(r => norm_(r.email) === email), ch = { updated_at: new Date().toISOString() };
      if (u.name) ch.full_name = u.name;
      if (u.role) ch.role = u.role === 'admin' ? 'admin' : (String(row.role).toLowerCase() === 'admin' ? 'sales' : row.role || 'sales');
      if (u.active !== undefined) ch.approved = !!u.active;
      if (u.cost !== undefined || u.role === 'admin') ch.can_view_cost = u.role === 'admin' || !!u.cost;
      if (u.active && String(row.access || '').trim() && !hasStock_(row.access)) ch.access = String(row.access).trim() + ',stock';
      setCells_(t, row, ch);
    }
  } else {
    const sh = ss_().getSheetByName(SH_USR), raw = ex ? ex._raw : { email: email, createdAt: now, salt: '', passHash: '', mustChange: true, lastLogin: '' };
    raw.name = String(u.name || raw.name || email.split('@')[0]).slice(0, 60); raw.role = ROLES.indexOf(u.role) >= 0 ? u.role : (raw.role || 'staff');
    raw.location = u.location !== undefined ? u.location : (raw.location || ''); raw.active = u.active === undefined ? (ex ? ex.active : true) : !!u.active;
    const line = USR_COLS.map(k => raw[k] === undefined ? '' : raw[k]);
    if (ex) sh.getRange(raw._row, 1, 1, line.length).setValues([line]); else sh.appendRow(line);
  }
  let tmp = '';
  if (newTempPassword) { tmp = tempPw_(); setPassword_(findUser_(email), tmp, true); }
  if (u.active) P.deleteProperty('PEND_' + email);
  if (ex && u.active === false) endSessions_(email);
  return tmp;
}
function register_(name, email, pw) {
  email = norm_(email); name = String(name || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: 'Enter a valid email' };
  if (!name) return { ok: false, error: 'Enter your name' };
  if (pw.length < 8) return { ok: false, error: 'Password must be at least 8 characters' };
  if (findUser_(email)) return { ok: false, error: 'This email is already registered — sign in, or ask the admin to reset your password' };
  if (allUsers_().filter(u => u.pending).length >= 100) return { ok: false, error: 'Too many pending registrations — ask the admin' };
  upsertUser_({ email: email, name: name, role: 'staff', active: false }, false);
  if (!linked_()) P.setProperty('PEND_' + email, '1');
  setPassword_(findUser_(email), pw, false);
  return { ok: true, pending: true };
}
function issueSession_(u) {
  const sec = P.getProperty('APP_TOKEN_SECRET');
  if (linked_() && sec && u.id) {   // same token format as the dashboard → one sign-in works in both apps
    const payload = u.id + '.' + (Date.now() + 30 * 864e5);
    return { token: payload + '.' + toHex_(Utilities.computeHmacSha256Signature(payload, sec)), shared: true };
  }
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  P.setProperty('S_' + token, JSON.stringify({ email: u.email, exp: Date.now() + 30 * 864e5 }));
  return { token: token, shared: false };
}
function login_(email, pw) {
  const e = norm_(email), cache = CacheService.getScriptCache(), k = 'lf_' + e, fails = +(cache.get(k) || 0);
  if (fails >= 8) return { ok: false, error: 'Too many wrong tries — wait 15 minutes' };
  const u = findUser_(e);
  if (!u || !u._hash || hashFor_(pw, u._salt) !== u._hash) { cache.put(k, String(fails + 1), 900); Utilities.sleep(400); return { ok: false, error: 'Wrong email or password' }; }
  cache.remove(k);
  if (u.pending) return { ok: false, error: 'Your account is waiting for admin approval' };
  if (u.noStock) return { ok: false, error: 'Your login does not include the stock app — ask the admin' };
  if (!u.active) return { ok: false, error: 'Your account is disabled — ask the admin' };
  const s = issueSession_(u);
  P.setProperty('LL_' + u.email, String(Date.now()));
  if (!linked_()) { const row = rows_(SH_USR, USR_COLS).find(r => norm_(r.email) === u.email); ss_().getSheetByName(SH_USR).getRange(row._row, USR_COLS.indexOf('lastLogin') + 1).setValue(Date.now()); }
  cleanSessions_();
  return { ok: true, session: s.token, shared: s.shared, user: pub_(u) };
}
function session_(token) {
  if (!token) return null;
  const sec = P.getProperty('APP_TOKEN_SECRET'), parts = String(token).split('.');
  if (linked_() && sec && parts.length === 3) {
    const payload = parts[0] + '.' + parts[1];
    if (toHex_(Utilities.computeHmacSha256Signature(payload, sec)) !== parts[2] || +parts[1] < Date.now()) return null;
    const ck = 'U' + (P.getProperty('UVER') || '0') + '_' + parts[0], C = CacheService.getScriptCache();
    let u = null; try { u = JSON.parse(C.get(ck) || 'null'); } catch (e) {}
    if (!u) { u = allUsers_().find(x => x.id === parts[0]) || null; if (u) try { C.put(ck, JSON.stringify(u), 120); } catch (e) {} }
    return u && u.active ? u : null;
  }
  if (token.length < 40) return null;
  let s; try { s = JSON.parse(P.getProperty('S_' + token) || 'null'); } catch (e) { return null; }
  if (!s || s.exp < Date.now()) { if (s) P.deleteProperty('S_' + token); return null; }
  const u = findUser_(s.email);
  return u && u.active ? u : null;
}
function changePw_(me, old, pw) {
  if (hashFor_(old, me._salt) !== me._hash) return { ok: false, error: 'Current password is wrong' };
  if (pw.length < 8) return { ok: false, error: 'Use at least 8 characters' };
  if (pw === old) return { ok: false, error: 'Choose a new password' };
  setPassword_(me, pw, false);
  return { ok: true, user: pub_(Object.assign({}, me, { mustChange: false })) };
}
function endSessions_(email) { const all = P.getProperties(); Object.keys(all).forEach(k => { if (k.indexOf('S_') === 0) { try { if (JSON.parse(all[k]).email === email) P.deleteProperty(k); } catch (e) {} } }); }
function cleanSessions_() { const all = P.getProperties(), now = Date.now(); Object.keys(all).forEach(k => { if (k.indexOf('S_') === 0) { try { if (JSON.parse(all[k]).exp < now) P.deleteProperty(k); } catch (e) { P.deleteProperty(k); } } }); }

/* ---------------- voice → text ---------------- */
function transcribe_(d) {
  const m = d.match(/^data:(audio\/[\w.+-]+);base64,(.+)$/);
  if (!m) throw new Error('No audio received');
  if (m[2].length > 8e6) throw new Error('Recording too long — keep it under 90 seconds');
  // No topic hints in this prompt on purpose: hints make the model "hear" words in silence or noise.
  const raw = gemini_([
    { text: 'Listen to this audio clip. First decide honestly whether it contains clear human speech. ' +
      'If it does, write exactly what was said as clear English — whatever language was spoken (Hindi, Bengali, Odia, Punjabi, Kannada, Tamil, Telugu, Marathi, Gujarati, Urdu, Arabic, Chinese or a mix), translate it to English; ' +
      'keeping numbers, units, codes and names exactly. Never guess, complete or add words that were not spoken. ' +
      'Reply ONLY JSON: {"speech": true or false, "text": "..."} — use {"speech": false, "text": ""} for silence, noise, music or tones.' },
    { inline_data: { mime_type: m[1], data: m[2] } }
  ], true);
  let o = {}; try { o = JSON.parse(String(raw).replace(/^```(json)?|```$/g, '').trim()); } catch (e) { return ''; }
  const t = String(o.text || '').trim();
  return o.speech === true && t && !/NO_SPEECH/i.test(t) ? t : '';
}


/* ================= SHARED PRODUCT CATEGORIES & PRODUCTS (Stock + Quote Maker CRM) =================
   Kept in the Quote Maker sheet (APP_SHEET_ID) so both apps read the same list.
   Product_Categories: top categories and their subcategories (parent = id of the top). Renaming keeps
   the old name as an alias, so quotes, keys and stock made under the old name still find it.
   Stock_Products: machines added to the catalogue from the stock app's Confirm screen. */
const CAT_TAB = 'Product_Categories', PROD_TAB = 'Stock_Products';
const CAT_COLS = ['id','name','parent','aliases','division','company','gst','hsn','min_default','spec_template','sort','active','status','created_by','updated_at'];
const PROD_COLS = ['id','key','name','category','subcategory','price','specs','photo','item_ids','status','created_by','created_at','approved_by','approved_at','note'];
const DIVS = { 'Machine Tools': 'Machine Tools', CNC: 'CNC', 'Sheet Metal': 'Sheet Metal', Construction: 'Construction', 'Material Handling': 'Material Handling',
  'Wood & uPVC': 'Wood & uPVC', Recycling: 'Recycling', 'Special Purpose': 'Special Purpose Machines', 'Spares & Tools': '', Other: '' };
const DEF_SPECS = { 'Machine Tools': 'Swing over bed, Distance between centres, Spindle bore, Motor HP', CNC: 'Controller, Travel X/Y/Z, Spindle speed, Tool positions',
  'Sheet Metal': 'Capacity (thickness), Working length, Tonnage, Motor HP', Construction: 'Capacity, Motor HP, Phase, Weight',
  'Material Handling': 'Capacity, Lift height, Fork length, Power', 'Wood & uPVC': 'Working width, Motor HP, Spindle speed', Recycling: 'Output (kg/hr), Motor HP, Power',
  'Special Purpose': 'Capacity, Motor HP, Power supply', 'Spares & Tools': 'Size, Fits machine', Other: '' };

function itemHdr_() {
  if (P.getProperty('ITEMCOLS') === String(ITEM_COLS.length)) return;
  try { hdr_(SH_ITEMS, ITEM_COLS); P.setProperty('ITEMCOLS', String(ITEM_COLS.length)); } catch (e) {}
}
function appTab_(name, cols) {
  const ss = appSS_(); let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) { sh.appendRow(cols); sh.setFrozenRows(1); sh.getRange(1, 1, 1, cols.length).setFontWeight('bold'); return sh; }
  const h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(x => String(x || '').trim());
  cols.forEach(c => { if (h.indexOf(c) < 0) { h.push(c); sh.getRange(1, h.length).setValue(c); } });
  return sh;
}
function appUpsert_(name, cols, o) {
  const sh = appTab_(name, cols), lc = sh.getLastColumn(), lr = sh.getLastRow();
  const head = sh.getRange(1, 1, 1, lc).getValues()[0].map(x => String(x || '').trim()), idc = head.indexOf('id');
  let row = 0;
  if (lr > 1) { const ids = sh.getRange(2, idc + 1, lr - 1, 1).getValues(); for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(o.id)) { row = i + 2; break; } }
  if (row) { const cur = sh.getRange(row, 1, 1, lc).getValues()[0]; sh.getRange(row, 1, 1, lc).setValues([head.map((h, i) => o[h] === undefined ? cur[i] : o[h])]); }
  else sh.appendRow(head.map(h => o[h] === undefined ? '' : o[h]));
}
function appDel_(name, id) {
  const sh = appSS_().getSheetByName(name); if (!sh || sh.getLastRow() < 2) return;
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(x => String(x || '').trim()), idc = head.indexOf('id');
  const ids = sh.getRange(2, idc + 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === String(id)) sh.deleteRow(i + 2);
}
const cw_ = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w.length > 2 && ['the','and','for','with','machine','machines','equipment','equipments','type'].indexOf(w) < 0);
function catSim_(a, b) { const A = cw_(a), B = cw_(b); let n = 0; A.forEach(w => { if (B.some(x => x.slice(0, 5) === w.slice(0, 5))) n++; }); return n; }
const slug_ = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

/* First read: the stock app's 10 categories, every Quote Maker category tied to one of them
   (as an alias, or as a new category when nothing fits) and their subcategories under it. */
function seedCats_() {
  const now = new Date().toISOString(), rows = [];
  CATS.forEach((c, i) => rows.push({ id: 'c-' + slug_(c), name: c, parent: '', aliases: [], division: DIVS[c] || '', company: '', gst: 18, hsn: '', min_default: '',
    spec_template: DEF_SPECS[c] || '', sort: (i + 1) * 10, active: true, status: 'approved', created_by: 'setup', updated_at: now }));
  let cat = []; try { cat = appRows_('Catalog'); } catch (e) {}
  const raw = {}; cat.forEach(r => { const c = String(r.category || '').trim(); if (!c) return; raw[c] = raw[c] || {}; const sc = String(r.subcategory || '').trim(); if (sc && !/^general$/i.test(sc)) raw[c][sc] = 1; });
  Object.keys(raw).forEach(rc => {
    let best = null, bs = 0; rows.filter(r => !r.parent).forEach(r => { const s = catSim_(rc, r.name); if (s > bs) { bs = s; best = r; } });
    if (!best) { best = { id: 'c-' + slug_(rc), name: rc.replace(/\b\w+/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase()), parent: '', aliases: [], division: '', company: '', gst: 18, hsn: '', min_default: '', spec_template: '', sort: rows.length * 10, active: true, status: 'approved', created_by: 'setup', updated_at: now }; rows.push(best); }
    if (best.name.toLowerCase() !== rc.toLowerCase() && best.aliases.indexOf(rc) < 0) best.aliases.push(rc);
    Object.keys(raw[rc]).forEach((sc, k) => {
      if (rows.some(r => r.parent === best.id && r.name.toLowerCase() === sc.toLowerCase())) return;
      rows.push({ id: best.id + '--' + slug_(sc), name: sc, parent: best.id, aliases: [], division: '', company: '', gst: '', hsn: '', min_default: '', spec_template: '', sort: (k + 1) * 10, active: true, status: 'approved', created_by: 'setup', updated_at: now });
    });
  });
  const sh = appTab_(CAT_TAB, CAT_COLS);
  if (sh.getLastRow() > 1) return;
  sh.getRange(2, 1, rows.length, CAT_COLS.length).setValues(rows.map(r => CAT_COLS.map(c => c === 'aliases' ? r.aliases.join(' | ') : (r[c] === undefined ? '' : r[c]))));
}
function cats_() {
  const C = CacheService.getScriptCache(); try { const h = C.get('CATS2'); if (h) return JSON.parse(h); } catch (e) {}
  const out = cats0_(); try { C.put('CATS2', JSON.stringify(out), 300); } catch (e) {} return out;
}
function catsGone_() { try { CacheService.getScriptCache().remove('CATS2'); } catch (e) {} }
function cats0_() {
  let rows = appRows_(CAT_TAB);
  if (!rows.length) { const lk = LockService.getScriptLock(); try { lk.waitLock(15000); if (!appRows_(CAT_TAB).length) seedCats_(); } finally { try { lk.releaseLock(); } catch (e) {} } rows = appRows_(CAT_TAB); }
  return rows.map(r => ({ id: String(r.id || ''), name: String(r.name || '').trim(), parent: String(r.parent || ''),
    aliases: String(r.aliases || '').split('|').map(x => x.trim()).filter(Boolean), division: String(r.division || ''), company: String(r.company || ''),
    gst: r.gst === '' || r.gst === undefined ? '' : +r.gst, hsn: String(r.hsn || ''), minDefault: r.min_default === '' || r.min_default === undefined ? '' : +r.min_default,
    specs: String(r.spec_template || '').split(',').map(x => x.trim()).filter(Boolean), sort: +r.sort || 0,
    active: !(r.active === false || String(r.active).toLowerCase() === 'false'), status: String(r.status || 'approved'), by: String(r.created_by || ''), at: String(r.updated_at || '') }))
    .filter(c => c.id && c.name).sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name));
}
function validCat_(c) {
  c = String(c || '').trim(); if (!c) return 'Other';
  if (CATS.indexOf(c) >= 0) return c;
  try { const hit = cats_().find(x => !x.parent && (x.name.toLowerCase() === c.toLowerCase() || x.aliases.some(a => a.toLowerCase() === c.toLowerCase()))); if (hit) return hit.name; } catch (e) {}
  return 'Other';
}
function prods_() {
  return appRows_(PROD_TAB).map(r => ({ id: String(r.id || ''), key: String(r.key || ''), name: String(r.name || ''), category: String(r.category || ''), subcategory: String(r.subcategory || ''),
    price: +r.price || 0, specs: parseSpecs_(r.specs), photo: String(r.photo || ''), itemIds: String(r.item_ids || '').split(' ').filter(Boolean),
    status: String(r.status || 'proposed'), by: String(r.created_by || ''), at: String(r.created_at || ''), approvedBy: String(r.approved_by || ''), note: String(r.note || '') })).filter(x => x.id);
}
function catsPayload_(me, admin) {
  const by = String(me.name || me.email).slice(0, 40), conf = admin || !!(me.perms && me.perms.confirm);
  return { cats: cats_().filter(c => c.status === 'approved' || admin || c.by === by),
    products: prods_().filter(x => x.status === 'approved' || conf || x.by === by), canEdit: !!admin, canDecide: conf };
}
function saveCat_(c, by, admin) {
  catsGone_();
  const all = cats_(), name = String(c.name || '').trim().slice(0, 60);
  if (!name) throw new Error('Give the category a name');
  const old = c.id ? all.find(x => x.id === c.id) : null;
  if (c.id && !old) throw new Error('That category is gone — refresh');
  if (!admin && old) throw new Error('Only an admin can change a category. You can suggest a new one.');
  const parent = String(c.parent || '');
  if (parent) { const pr = all.find(x => x.id === parent); if (!pr || pr.parent) throw new Error('A subcategory goes under a main category'); if (old && old.id === parent) throw new Error('A category cannot sit under itself'); if (old && all.some(x => x.parent === old.id)) throw new Error('This category has its own subcategories, so it stays a main category'); }
  if (all.some(x => x.id !== (old && old.id) && x.parent === parent && x.name.toLowerCase() === name.toLowerCase())) throw new Error('"' + name + '" already exists there');
  const id = old ? old.id : ((parent ? parent + '--' : 'c-') + slug_(name) + '-' + Date.now().toString(36).slice(-3));
  let aliases = (Array.isArray(c.aliases) ? c.aliases : String(c.aliases || '').split('|')).map(x => String(x).trim()).filter(Boolean);
  if (old && old.name !== name && aliases.map(a => a.toLowerCase()).indexOf(old.name.toLowerCase()) < 0) aliases.push(old.name);   // the old name keeps working
  const specs = (Array.isArray(c.specs) ? c.specs : String(c.specs || '').split(',')).map(x => String(x).trim()).filter(Boolean).slice(0, 12);
  const sibs = all.filter(x => x.parent === parent);
  appUpsert_(CAT_TAB, CAT_COLS, { id: id, name: name, parent: parent, aliases: aliases.join(' | '), division: String(c.division || '').slice(0, 40), company: String(c.company || '').slice(0, 40),
    gst: c.gst === '' || c.gst === undefined || c.gst === null ? '' : Math.max(0, Math.min(28, +c.gst || 0)), hsn: String(c.hsn || '').replace(/[^0-9]/g, '').slice(0, 8),
    min_default: c.minDefault === '' || c.minDefault === undefined || c.minDefault === null ? '' : Math.max(0, parseInt(c.minDefault) || 0), spec_template: specs.join(', '),
    sort: c.sort !== undefined && c.sort !== '' ? +c.sort || 0 : (old ? old.sort : (sibs.length ? Math.max.apply(null, sibs.map(x => x.sort)) + 10 : 10)),
    active: c.active === false ? false : true, status: admin ? 'approved' : 'proposed', created_by: old ? old.by : by, updated_at: new Date().toISOString() });
  let moved = 0;
  if (old && old.name !== name) {   // stock already filed under the old name follows the rename
    const pName = parent ? (all.find(x => x.id === parent) || {}).name : '';
    rows_(SH_ITEMS, ITEM_COLS).forEach(r => {
      const it = toItem_(r);
      if (!parent && it.category === old.name) { it.category = name; writeItem_(r._row, it); moved++; }
      else if (parent && it.subcategory === old.name && it.category === pName) { it.subcategory = name; writeItem_(r._row, it); moved++; }
    });
  }
  return { id: id, status: admin ? 'approved' : 'proposed', moved: moved };
}
function catInUse_(c, all) {
  const items = rows_(SH_ITEMS, ITEM_COLS).map(toItem_).filter(isLive_);
  if (!c.parent) return items.some(i => i.category === c.name) || all.some(x => x.parent === c.id);
  const pn = (all.find(x => x.id === c.parent) || {}).name; return items.some(i => i.category === pn && i.subcategory === c.name);
}
function deleteCat_(id, by) {
  catsGone_();
  const all = cats_(), c = all.find(x => x.id === id); if (!c) return { gone: true };
  if (CATS.indexOf(c.name) >= 0 && !c.parent || catInUse_(c, all)) { appUpsert_(CAT_TAB, CAT_COLS, { id: id, active: false, updated_at: new Date().toISOString() }); return { hidden: true }; }
  appDel_(CAT_TAB, id); return { deleted: true };
}
function approveCat_(id, ok) {
  catsGone_();
  if (ok) appUpsert_(CAT_TAB, CAT_COLS, { id: id, status: 'approved', updated_at: new Date().toISOString() }); else appDel_(CAT_TAB, id);
  return {};
}
/* The Quote Maker files a product under its own category name (the sheet's). A new product goes under the
   name the Quote Maker already uses for that category when there is one, so it sits with its family. */
function crmCat_(top) {
  const c = cats_().find(x => !x.parent && x.name.toLowerCase() === String(top || '').toLowerCase());
  if (!c) return String(top || '');
  let used = {}; try { appRows_('Catalog').forEach(r => used[String(r.category || '').trim().toLowerCase()] = String(r.category || '').trim()); } catch (e) {}
  for (const a of c.aliases) if (used[a.toLowerCase()]) return used[a.toLowerCase()];
  return c.name;
}
function saveProduct_(x, by, me) {
  catalogueGone_();
  const name = String(x.name || '').trim().slice(0, 120); if (!name) throw new Error('Give the product a name');
  const top = String(x.category || '').trim();
  const category = top ? crmCat_(top) : UNCAT, key = catKey_(category, name);
  const cg = catalogue_().catalog, hit = cg.find(c => c.key === key);
  if (hit) return { exists: true, key: hit.key, name: hit.name };
  const pend = prods_().find(p => p.key === key); if (pend) throw new Error('"' + name + '" is already waiting for approval');
  const ids = (x.itemIds || []).map(String).filter(Boolean).slice(0, 200);
  const items = ids.map(id => toItem_(findItem_(id)));
  const ok = me.role === 'admin' || (me.perms && me.perms.confirm && items.every(it => canConfirm_(me, it)));
  let specs = x.specs || {}; if (Array.isArray(specs)) { const o = {}; specs.forEach(s => { if (s && s.label && String(s.value || '').trim()) o[String(s.label).trim()] = String(s.value).trim(); }); specs = o; }
  const rec = { id: 'sp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), key: key, name: name, category: category, subcategory: String(x.subcategory || '').slice(0, 80),
    price: Math.max(0, +x.price || 0), specs: JSON.stringify(specs).slice(0, 5000), photo: String(x.photo || '').slice(0, 500), item_ids: ids.join(' '),
    status: ok ? 'approved' : 'proposed', created_by: by, created_at: new Date().toISOString(), approved_by: ok ? by : '', approved_at: ok ? new Date().toISOString() : '', note: String(x.note || '').slice(0, 300) };
  appUpsert_(PROD_TAB, PROD_COLS, rec);
  if (ok) items.forEach(it => matchItem_(it.id, key, name, by, me));
  return { id: rec.id, key: key, status: rec.status };
}
function decideProduct_(id, ok, patch, by, me) {
  catalogueGone_();
  const x = prods_().find(p => p.id === id); if (!x) throw new Error('Already decided — refresh');
  if (!ok) { appDel_(PROD_TAB, id); return { rejected: true }; }
  const o = { id: id, status: 'approved', approved_by: by, approved_at: new Date().toISOString() };
  if (patch && me.role === 'admin') { if (patch.price !== undefined) o.price = Math.max(0, +patch.price || 0); if (patch.subcategory !== undefined) o.subcategory = String(patch.subcategory).slice(0, 80); }
  appUpsert_(PROD_TAB, PROD_COLS, o);
  x.itemIds.forEach(iid => { try { const it = toItem_(findItem_(iid)); if (canConfirm_(me, it)) matchItem_(iid, x.key, x.name, by, me); } catch (e) {} });
  return { key: x.key };
}

/* How often each catalogue machine was quoted in the Quote Maker (last 30/90/180 days), for buying decisions. */
function demand_() {
  const CC = CacheService.getScriptCache(), hit = CC.get('DEMAND2'); if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  const ents = catalogue_().catalog.map(e => ({ key: e.key, cat: e.category, w: cw_(String(e.name).split(' — ')[0]).concat(cw_((String(e.name).split(' — ')[1] || ''))) })).filter(e => e.w.length);
  const now = Date.now(), D = 86400000, out = {}; let rows = []; try { rows = appRows_('Quotes'); } catch (e) {}
  rows.forEach(r => {
    const t = new Date(r.date || r.created_at).getTime() || 0; if (!t || now - t > 180 * D) return;
    const hay = ' ' + String((r.machine || '') + ' ' + (r.items_text || '')).toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
    const st = String(r.status || '').toLowerCase(), open = !/won|lost|closed|cancel|order|dead/.test(st), won = /won|order/.test(st);
    ents.forEach(e => {
      if (!e.w.every(w => hay.indexOf(' ' + w) >= 0)) return;
      const o = out[e.key] = out[e.key] || { q30: 0, q90: 0, q180: 0, open: 0, won: 0, last: 0, cat: e.cat };
      o.q180++; if (now - t <= 90 * D) o.q90++; if (now - t <= 30 * D) o.q30++; if (open) o.open++; if (won) o.won++; if (t > o.last) o.last = t;
    });
  });
  const res = { keys: out, at: now, quotes: rows.length };
  try { CC.put('DEMAND2', JSON.stringify(res).slice(0, 95000), 600); } catch (e) {}
  return res;
}

/* ---- moving / renaming a catalogue product added from Stock ----
   Its key is "category|name", so a move gives it a new key: every machine tied to the old key is
   re-tied to the new one (so "Ready stock" in the Quote Maker keeps working) and the old catalogue row goes. */
const UNCAT = 'Uncategorised';
function editProduct_(id, patch, by, me) {
  catalogueGone_();
  const x = prods_().find(p => p.id === id); if (!x) throw new Error('That product is gone — refresh');
  const admin = me.role === 'admin';
  const name = patch.name !== undefined ? String(patch.name).trim().slice(0, 120) : x.name; if (!name) throw new Error('Give the product a name');
  const category = patch.category !== undefined ? (String(patch.category).trim() ? crmCat_(String(patch.category).trim()) : UNCAT) : x.category;
  const key = catKey_(category, name);
  if (key !== x.key) {
    if (catalogue_().catalog.some(c => c.key === key) || prods_().some(p => p.id !== id && p.key === key)) throw new Error('"' + name + '" is already in that category of the catalogue');
  }
  const o = { id: id, key: key, name: name, category: category };
  if (patch.subcategory !== undefined) o.subcategory = String(patch.subcategory).slice(0, 80);
  if (admin && patch.price !== undefined) o.price = Math.max(0, +patch.price || 0);
  if (patch.specs !== undefined) { let sp = patch.specs; if (Array.isArray(sp)) { const t = {}; sp.forEach(s => { if (s && s.label && String(s.value || '').trim()) t[String(s.label).trim()] = String(s.value).trim(); }); sp = t; } o.specs = JSON.stringify(sp || {}).slice(0, 5000); }
  o.note = ('moved/edited by ' + by + ' ' + new Date().toISOString().slice(0, 10)).slice(0, 300);
  appUpsert_(PROD_TAB, PROD_COLS, o);
  let moved = 0;
  if (key !== x.key || name !== x.name) {
    rows_(SH_ITEMS, ITEM_COLS).forEach(r => { const it = toItem_(r); if (it.catalogKey !== x.key) return;
      it.catalogKey = key; it.catalogName = name; it.updatedAt = Date.now(); it.updatedBy = by; writeItem_(r._row, it); moved++; });
    if (key !== x.key) { try { const sh = appSS_().getSheetByName('Catalog'); if (sh && sh.getLastRow() > 1) { const v = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues(); for (let i = v.length - 1; i >= 0; i--) if (String(v[i][0]).toLowerCase() === x.key) sh.deleteRow(i + 2); } } catch (e) {} }
    log_({ by: by, action: 'edit', itemId: '', itemName: name, qty: 0, note: 'Catalogue product ' + (x.category !== category ? 'moved ' + x.category + ' → ' + category : 'renamed from ' + x.name) + (moved ? ' · ' + moved + ' machine record(s) re-tied' : '') });
    bump_();
  }
  return { key: key, retied: moved };
}

/* ---- catalogue pictures, PDFs and videos (sent by the Quote Maker, which keeps them) ---- */
const MEDIA_TAB = 'Catalog_Media', MEDIA_COLS = ['key', 'image', 'pdf', 'video', 'updated_at'];
function catMedia_(items) {
  catalogueGone_();
  const now = new Date().toISOString();
  const rows = items.slice(0, 5000).map(x => [String(x.key || '').toLowerCase().slice(0, 300), String(x.image || '').slice(0, 1000), String(x.pdf || '').slice(0, 1000), String(x.video || '').slice(0, 1000), now])
    .filter(r => r[0] && (r[1] || r[2] || r[3]));
  const sh = appTab_(MEDIA_TAB, MEDIA_COLS);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(sh.getLastColumn(), MEDIA_COLS.length)).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, MEDIA_COLS.length).setValues(rows);
  return { saved: rows.length };
}

/* ---- AI: is the machine on the floor the same as the catalogue machine? ---- */
function imgData_(u) {
  u = String(u || ''); if (!u) return '';
  if (/^data:image\//.test(u)) return u;
  const id = (u.match(/(?:[?&]id=|\/d\/|\/file\/d\/)([\w-]{20,})/) || [])[1];
  const tries = [];
  if (/lh3\.googleusercontent\.com\/d\//.test(u)) tries.push({ url: u.replace(/=[ws]\d+.*$/, '') + '=w900' });
  if (id) tries.push({ url: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w900', auth: true });
  if (!/drive\.google\.com|lh3\.googleusercontent/.test(u)) tries.push({ url: u });
  for (const t of tries) {
    try {
      const o = { muteHttpExceptions: true, followRedirects: true }; if (t.auth) o.headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
      const r = UrlFetchApp.fetch(t.url, o); if (r.getResponseCode() !== 200) continue;
      const b = r.getBlob(), ct = String(b.getContentType() || '').split(';')[0], by = b.getBytes();
      if (/^image\/(jpeg|png|webp)$/.test(ct) && by.length < 7e6) return 'data:' + ct + ';base64,' + Utilities.base64Encode(by);
    } catch (e) {}
  }
  if (id) { try { const b = DriveApp.getFileById(id).getBlob(), ct = String(b.getContentType() || ''), by = b.getBytes(); if (/^image\//.test(ct) && by.length < 7e6) return 'data:' + ct + ';base64,' + Utilities.base64Encode(by); } catch (e) {} }
  return '';
}
function aiCompare_(itemId, key, me) {
  const it = toItem_(findItem_(itemId));
  const c = catalogue_().catalog.find(x => x.key === key); if (!c) throw new Error('That machine is no longer in the catalogue');
  const mine = (it.photos || []).slice(0, 2).map(imgData_).filter(Boolean);
  const theirs = c.image ? [imgData_(c.image)].filter(Boolean) : [];
  if (!mine.length && !theirs.length) throw new Error('No pictures to compare — the specs table is all we have');
  const sp = o => Object.keys(o).map(k => k + ': ' + o[k]).join('; ');
  const mySpecs = {}; (it.specs || []).forEach(s => { if (s && s.label) mySpecs[s.label] = s.value; });
  const prompt = 'You check stock for an industrial machinery dealer. Decide if MACHINE A (photographed in our showroom) is the same product as CATALOGUE MACHINE B.\n' +
    'Images: the first ' + mine.length + ' image(s) are machine A' + (theirs.length ? ', the last image is catalogue machine B' : ' (no catalogue picture available)') + '.\n' +
    'A: ' + (it.name || '') + ' | brand ' + (it.brand || '-') + ' | model ' + (it.model || '-') + ' | specs: ' + (sp(mySpecs) || 'none') + '\n' +
    'B: ' + c.name + ' | category ' + c.category + ' | specs: ' + (sp(c.specs || {}) || 'none') + '\n' +
    'Same product means same machine type and design; colour, badge or photo angle do not matter. A different size or capacity of the same design is "variant".\n' +
    'Reply with ONLY this JSON: {"verdict":"same|variant|different|unsure","confidence":0-100,"why":"one short sentence","differences":["short points"],"variant":{"label":"","value":""}}';
  const o = vision_(prompt, mine.concat(theirs));
  return { verdict: String(o.verdict || 'unsure'), confidence: Math.max(0, Math.min(100, +o.confidence || 0)), why: String(o.why || '').slice(0, 300),
    differences: (o.differences || []).slice(0, 6).map(x => String(x).slice(0, 140)), variant: o.variant && o.variant.label ? { label: String(o.variant.label).slice(0, 40), value: String(o.variant.value || '').slice(0, 60) } : null,
    pics: { mine: mine.length, theirs: theirs.length } };
}

/* ================= MACHINE VIDEOS =================
   Short clips are uploaded in 4 MB pieces straight into a Drive file (Drive's resumable upload), so neither
   the phone nor this script holds the whole video at once. YouTube / Drive links can be added instead. */
function vids_(v) { try { const a = v ? JSON.parse(v) : []; return Array.isArray(a) ? a.slice(0, 6) : []; } catch (e) { return []; } }
const VID_MAX = 80 * 1024 * 1024;
function vidStart_(p, me, wbr) {
  const it = toItem_(findItem_(String(p.id || '')));
  if (wbr && String(it.locationId) !== wbr) throw new Error('You can only change stock at your own branch');
  if (it.videos.length >= 6) throw new Error('This machine already has 6 videos — remove one first');
  const size = +p.size || 0; if (!size || size > VID_MAX) throw new Error('Video too large (max 80 MB). Record a shorter clip or paste a YouTube / Drive link.');
  const mime = /^video\/[\w.+-]+$/.test(String(p.mime || '')) ? String(p.mime) : 'video/mp4';
  const ext = /webm/.test(mime) ? 'webm' : /quicktime/.test(mime) ? 'mov' : 'mp4';
  const name = (String(it.name || 'machine').replace(/[^\w\- ]/g, '').slice(0, 40) || 'machine') + '_' + Date.now() + '.' + ext;
  const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) },
    payload: JSON.stringify({ name: name, parents: [folder_('VIDEO_FOLDER', 'TL Pathak Stock Videos').getId()] }) });
  const loc = r.getHeaders().Location || r.getHeaders().location;
  if (r.getResponseCode() !== 200 || !loc) throw new Error('Drive did not accept the upload (' + r.getResponseCode() + ')');
  const upId = 'vu' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  CacheService.getScriptCache().put(upId, JSON.stringify({ loc: loc, size: size, mime: mime, itemId: it.id, name: String(p.name || '') }), 21600);
  return { upId: upId, chunk: 4 * 1024 * 1024 };
}
function vidPart_(p) {
  const st = JSON.parse(CacheService.getScriptCache().get(String(p.upId || '')) || 'null'); if (!st) throw new Error('Upload expired — start again');
  const bytes = Utilities.base64Decode(String(p.data || '')), start = +p.start || 0, end = start + bytes.length - 1;
  const r = UrlFetchApp.fetch(st.loc, { method: 'put', payload: bytes, muteHttpExceptions: true, contentType: st.mime,
    headers: { 'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size } });
  const code = r.getResponseCode();
  if (code === 308) return { next: end + 1 };
  if (code === 200 || code === 201) { const f = JSON.parse(r.getContentText()); st.fileId = f.id; CacheService.getScriptCache().put(String(p.upId), JSON.stringify(st), 21600); return { done: true, fileId: f.id }; }
  throw new Error('Video piece was not accepted (' + code + ') — try again');
}
function vidDone_(p, by) {
  const st = JSON.parse(CacheService.getScriptCache().get(String(p.upId || '')) || 'null');
  if (!st || !st.fileId) throw new Error('Upload not finished — try again');
  try { DriveApp.getFileById(st.fileId).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  return addVideo_(st.itemId, { u: 'https://drive.google.com/file/d/' + st.fileId + '/view', n: st.name || 'Video', k: 'drive' }, by);
}
function addVideo_(id, v, by) {
  const u = String(v.u || '').trim();
  if (!/^https:\/\/(www\.)?(youtube\.com|youtu\.be|m\.youtube\.com|drive\.google\.com)\//.test(u)) throw new Error('Paste a YouTube or Google Drive link');
  const r = findItem_(id), it = toItem_(r);
  if (it.videos.length >= 6) throw new Error('This machine already has 6 videos — remove one first');
  it.videos.push({ u: u.slice(0, 300), n: String(v.n || '').slice(0, 60), k: /drive\.google/.test(u) ? 'drive' : 'yt', by: by, at: Date.now() });
  it.updatedAt = Date.now(); it.updatedBy = by; writeItem_(r._row, it);
  log_({ by: by, action: 'edit', itemId: it.id, itemName: it.name, from: it.locationId, note: 'Video added' });
  return { videos: it.videos.length };
}
function removeVideo_(id, ix, by) {
  const r = findItem_(id), it = toItem_(r); if (!it.videos[ix]) return {};
  it.videos.splice(ix, 1); it.updatedAt = Date.now(); it.updatedBy = by; writeItem_(r._row, it);
  log_({ by: by, action: 'edit', itemId: it.id, itemName: it.name, from: it.locationId, note: 'Video removed' });
  return { videos: it.videos.length };
}

/* ================= VOICE NOTES =================
   The recording is kept in Drive and its English text (translated from any language on the phone side
   through transcribe_) is stored next to it and written into the machine's history. */
function voiceNote_(id, p, by) {
  const m = String(p.audio || '').match(/^data:(audio\/[\w.+-]+)(?:;[^,]*)?;base64,(.+)$/);
  if (!m) throw new Error('No recording received');
  if (m[2].length > 6e6) throw new Error('Recording too long — keep voice notes under 2 minutes');
  let en = String(p.text || '').trim().slice(0, 3000);
  const r = findItem_(id), it = toItem_(r);
  if (it.voice.length >= 6) throw new Error('This machine already has 6 voice notes — remove one first');
  const ext = /mp4|m4a|aac/.test(m[1]) ? 'm4a' : /ogg/.test(m[1]) ? 'ogg' : /wav/.test(m[1]) ? 'wav' : /mpeg|mp3/.test(m[1]) ? 'mp3' : 'webm';
  const f = folder_('VOICE_FOLDER', 'TL Pathak Stock Voice Notes').createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], (String(it.name || 'machine').replace(/[^\w\- ]/g, '').slice(0, 40) || 'machine') + '_' + Date.now() + '.' + ext));
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  it.voice.push({ u: 'https://drive.google.com/file/d/' + f.getId() + '/view', en: en, secs: Math.max(0, Math.min(600, Math.round(+p.secs || 0))), by: by, at: Date.now() });
  it.updatedAt = Date.now(); it.updatedBy = by; writeItem_(r._row, it);
  log_({ by: by, action: 'note', itemId: it.id, itemName: it.name, from: it.locationId, note: ('🎤 ' + (en || 'Voice note (no words heard)')).slice(0, 600) });
  return { voice: it.voice.length };
}
function removeVoice_(id, ix, by) {
  const r = findItem_(id), it = toItem_(r); if (!it.voice[ix]) return {};
  const gone = it.voice.splice(ix, 1)[0]; it.updatedAt = Date.now(); it.updatedBy = by; writeItem_(r._row, it);
  log_({ by: by, action: 'edit', itemId: it.id, itemName: it.name, from: it.locationId, note: ('Voice note removed: ' + (gone.en || '')).slice(0, 300) });
  return { voice: it.voice.length };
}
