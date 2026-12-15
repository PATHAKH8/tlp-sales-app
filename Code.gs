/**
 * TL Pathak Sales App - backend (Google Apps Script, bound to the "TL Pathak App Data" spreadsheet)
 *
 * What it does:
 *   - Logins: users register in the app; you approve them in the Users tab (tick "approved").
 *   - Cloud sync: dealers, company settings and the sheet list live in tabs of this spreadsheet.
 *   - Purchase rates: the product catalog is read here, on Google's side. Cost columns are
 *     removed before the data is sent, unless the user is an admin or has "can_view_cost" ticked.
 *
 * Deploy: Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone.
 */

// ---------- Settings you may change ----------
// Catalog spreadsheets the app may read. Sheets added in the app's admin screen are allowed automatically.
var MASTER_SHEET_IDS = ['1rc06IMufPw-KEmPgOEtDzoitoMIDm45SpJ3CcaLP32g'];
// A column is treated as a purchase-rate column when its header matches this.
var COST_HEADER = /cost|purchase|standard_price|buy\s*price|buying|dealer\s*price|landed/i;
var SESSION_DAYS = 30;
// ---------------------------------------------

var TABLES = { profiles: 'Users', dealers: 'Dealers', company_settings: 'Company', google_sheet_sources: 'SheetSources', companies: 'Companies', quotes: 'Quotes', clients: 'Clients', leads: 'Leads', prices: 'Prices', catalog: 'Catalog', variants: 'Variants', spec_rules: 'SpecRules', lead_steps: 'LeadSteps', lead_log: 'LeadLog', plants: 'Plants' };
var LEAD_FOLDER_NAME = 'TL Pathak Leads (cards and notes)';
var QUOTE_FOLDER_NAME = 'TL Pathak Quotations';
var HEADERS = {
  Users: ['id', 'email', 'full_name', 'role', 'approved', 'can_view_cost', 'can_edit_prices', 'dealer_id', 'created_at', 'updated_at', 'salt', 'password_hash', 'company_id', 'can_see_all_quotes', 'phone', 'access', 'prefs'],
  Companies: ['id', 'name', 'branch', 'address', 'city', 'state_code', 'pincode', 'gstin', 'email', 'phone', 'website', 'bank_account_name', 'bank_branch', 'bank_account_no', 'bank_ifsc', 'cover_city', 'quote_prefix', 'jurisdiction', 'is_default', 'active', 'created_at', 'updated_at'],
  Quotes: ['id', 'quote_no', 'date', 'valid_until', 'company_id', 'company_name', 'customer', 'contact', 'customer_state', 'customer_gstin', 'machine', 'qty', 'amount', 'grand_total', 'design', 'status', 'follow_up', 'notes', 'pdf_url', 'pdf_file_id', 'created_by', 'created_by_name', 'created_at', 'updated_at', 'customer_state_code', 'customer_address', 'customer_phone', 'customer_email', 'items_text', 'lead_id', 'form_json', 'made_by_name', 'made_by_phone', 'made_by_email', 'revision'],
  Clients: ['id', 'name', 'contact', 'phone', 'email', 'address', 'city', 'state_code', 'gstin', 'notes', 'source', 'created_by', 'created_by_name', 'created_at', 'updated_at'],
  Leads: ['id', 'kind', 'name', 'company', 'designation', 'phone', 'email', 'website', 'address', 'gstin', 'requirement', 'items_text', 'raw_text', 'image_url', 'image_file_id', 'status', 'quote_no', 'event', 'created_by', 'created_by_name', 'created_at', 'updated_at', 'follow_up', 'notes'],
  Dealers: ['id', 'name', 'dealer_code', 'location_type', 'contact_person', 'address', 'city', 'state', 'pincode', 'phone', 'whatsapp', 'email', 'gstin', 'logo_url', 'markup_percent', 'transport_charge', 'gst_percent', 'quotation_terms', 'notes', 'active', 'created_at', 'updated_at'],
  Company: ['id', 'logo_url', 'google_sheet_url', 'updated_at'],
  SheetSources: ['id', 'sheet_id', 'gid', 'sheet_url', 'category_name', 'active', 'sort_order', 'last_status', 'last_error', 'product_count', 'last_synced_at', 'created_at', 'updated_at', 'mapping'],
  // The price list. One row per machine, kept beside the catalog it belongs to.
  Prices: ['id', 'product_key', 'name', 'category', 'subcategory', 'price', 'cost', 'unit', 'photos', 'details', 'created_by', 'created_by_name', 'created_at', 'updated_at'],
  PriceLog: ['id', 'product_key', 'name', 'price', 'cost', 'changed_by', 'changed_by_name', 'note', 'created_at'],
  // A plain list of what is in the catalog, written whenever this app loads it. The stock app
  // reads this tab to match a machine on the floor to a machine in the catalog.
  Catalog: ['key', 'name', 'category', 'subcategory', 'specs', 'updated_at'],
  // Variants added from the stock app (same family, one deciding spec different). Laid over
  // the catalog here; the master sheets are never written to.
  Variants: ['id', 'family_key', 'spec_label', 'spec_value', 'name', 'category', 'created_by', 'created_by_name', 'created_at'],
  // Which specs decide that two machines of one family are different machines to sell.
  // One row per category, labels separated by commas. Admin only.
  SpecRules: ['id', 'category', 'labels', 'updated_by_name', 'updated_at'],
  // The working side of a lead, whichever source it came from: what the salesman does next,
  // when it is due, and how it ended. One row per lead.
  LeadSteps: ['id', 'lead_key', 'source', 'owner_email', 'owner_name', 'stage', 'next_step', 'next_due',
    'last_outcome', 'lost_reason', 'order_value', 'updated_by_name', 'updated_at'],
  // Everything that has happened on a lead, so the whole team can read the story.
  LeadLog: ['id', 'lead_key', 'kind', 'text', 'by_email', 'by_name', 'created_at'],
  // Turnkey plant setups (conveyor idler, scaffolding, almirah...). One row per plant.
  // Everything that makes up the plant - its capacity tiers, the machine list of each tier,
  // the scope text and the payback starting figures - is kept as JSON in data_json, so a new
  // field never needs a new column. Only an admin may write; admin_only hides a plant from the
  // team on the server, not in the browser. No purchase rate is ever stored here.
  Plants: ['id', 'name', 'slug', 'product', 'admin_only', 'sort_order', 'active',
    'data_json', 'created_by', 'created_by_name', 'created_at', 'updated_at']
};
var PRICE_FOLDER_NAME = 'TL Pathak Price list photos';
var SECRET_COLUMNS = ['salt', 'password_hash'];
var PROFILE_EDITABLE = ['full_name', 'role', 'approved', 'can_view_cost', 'can_edit_prices', 'dealer_id', 'company_id', 'can_see_all_quotes', 'updated_at', 'phone', 'access'];
var QUOTE_OWNER_EDITABLE = ['status', 'follow_up', 'notes', 'updated_at'];
var TEXT_TABS = { Clients: true, Leads: true };   // phone numbers and GSTINs must stay as typed

// ---------- Menu and one-time setup ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('TL Pathak App')
    .addItem('Set up / repair tabs', 'setup')
    .addItem('Reset a user password', 'resetPasswordMenu')
    .addToUi();
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var heads = HEADERS[name];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, heads.length).setValues([heads]).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {
      var have = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String);
      heads.forEach(function (h) { if (have.indexOf(h) === -1) { have.push(h); sh.getRange(1, have.length).setValue(h).setFontWeight('bold'); } });
    }
  });
  var company = ss.getSheetByName('Company');
  if (company.getLastRow() < 2) company.appendRow([1, '', '', new Date().toISOString()]);
  var users = ss.getSheetByName('Users');
  users.getRange(2, 5, 500, 3).insertCheckboxes();           // approved, can_view_cost, can_edit_prices
  users.hideColumns(11, 2);                                   // salt, password_hash
  getSecret_();
  getQuoteFolder_();
  try { SpreadsheetApp.getUi().alert('Set-up complete. Now deploy the script as a web app.'); } catch (e) {}
}

function resetPasswordMenu() {
  var ui = SpreadsheetApp.getUi();
  var email = ui.prompt('Reset password', 'User email:', ui.ButtonSet.OK_CANCEL);
  if (email.getSelectedButton() !== ui.Button.OK) return;
  var pass = ui.prompt('Reset password', 'New password (at least 8 characters):', ui.ButtonSet.OK_CANCEL);
  if (pass.getSelectedButton() !== ui.Button.OK) return;
  var newPass = pass.getResponseText();
  if (newPass.length < 8) { ui.alert('Password must be at least 8 characters.'); return; }
  var t = readTable_('Users');
  var user = findUserByEmail_(t, email.getResponseText());
  if (!user) { ui.alert('No user with that email.'); return; }
  var salt = Utilities.getUuid();
  updateRow_(t, user, { salt: salt, password_hash: hashPassword_(newPass, salt), updated_at: new Date().toISOString() });
  ui.alert('Password updated for ' + user.email + '.');
}

// ---------- Web entry points ----------
function doGet() {
  return ContentService.createTextOutput('TL Pathak app backend is running.');
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents);
    out = route_(req);
  } catch (err) {
    out = { error: { message: String(err && err.message ? err.message : err) } };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function route_(req) {
  switch (req.action) {
    case 'register': return register_(req);
    case 'login': return login_(req);
    case 'me': return me_(req);
    case 'db': return db_(req);
    case 'sheet': return sheet_(req);
    case 'user_create': return userCreate_(req);
    case 'user_password': return userPassword_(req);
    case 'quote_number': return quoteNumber_(req);
    case 'quote_save': return quoteSave_(req);
    case 'lead_save': return leadSave_(req);
    case 'team_list': return req.secret ? teamForHub_(req) : teamList_(req);
    case 'hub': return hub_(req);
    case 'batch': return batch_(req);
    case 'price_save': return priceSave_(req);
    case 'price_photo': return pricePhoto_(req);
    case 'price_log': return priceLog_(req);
    case 'catalog_snapshot': return catalogSnapshot_(req);
    case 'me_update': return meUpdate_(req);
    case 'ocr': return ocr_(req);
    case 'clients_import': return clientsImport_(req);
    case 'sheet_rows': return sheetRows_(req);
    default: throw new Error('Unknown action.');
  }
}

// ---------- Accounts ----------
function register_(req) {
  var email = String(req.email || '').trim().toLowerCase();
  var name = String(req.name || '').trim();
  var password = String(req.password || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');
  if (!name) throw new Error('Enter your name.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = readTable_('Users');
    if (findUserByEmail_(t, email)) throw new Error('This email is already registered.');
    var pending = t.rows.filter(function (r) { return r.approved !== true; }).length;
    if (pending >= 100) throw new Error('Too many pending registrations. Ask the administrator.');
    var first = t.rows.length === 0;                           // the first account becomes the administrator
    var salt = Utilities.getUuid();
    var now = new Date().toISOString();
    var row = {
      id: Utilities.getUuid(), email: email, full_name: name, role: first ? 'admin' : 'sales',
      approved: first, can_view_cost: first, can_edit_prices: first, dealer_id: '',
      created_at: now, updated_at: now, salt: salt, password_hash: hashPassword_(password, salt)
    };
    appendRow_(t, row);
    return { data: { user: { id: row.id, email: email }, first_admin: first }, error: null };
  } finally {
    lock.releaseLock();
  }
}

function login_(req) {
  var email = String(req.email || '').trim().toLowerCase();
  var cache = CacheService.getScriptCache();
  var failKey = 'fail_' + email;
  var fails = Number(cache.get(failKey) || 0);
  if (fails >= 8) throw new Error('Too many wrong attempts. Try again in 10 minutes.');
  var user = findUserByEmail_(readTable_('Users'), email);
  if (!user || !user.password_hash || hashPassword_(String(req.password || ''), user.salt) !== user.password_hash) {
    cache.put(failKey, String(fails + 1), 600);
    throw new Error('Wrong email or password.');
  }
  cache.remove(failKey);
  // The profile is already in hand here. Sending it with the sign-in saves the app
  // a second round trip, and one round trip is about 1.7 seconds.
  var profile = {};
  for (var k in user) if (k !== 'password_hash' && k !== 'salt') profile[k] = user[k];
  return { data: { token: makeToken_(user.id), user: { id: user.id, email: user.email }, profile: profile }, error: null };
}

function me_(req) {
  var user = requireUser_(req.token, false);
  return { data: { user: { id: user.id, email: user.email } }, error: null };
}

function requireUser_(token, mustBeApproved) {
  var uid = readToken_(token);
  var t = readTable_('Users');
  var user = null;
  for (var i = 0; i < t.rows.length; i++) if (String(t.rows[i].id) === uid) user = t.rows[i];
  if (!user) throw new Error('Please sign in again.');
  if (mustBeApproved && user.approved !== true) throw new Error('Your account is awaiting administrator approval.');
  return user;
}

function isAdmin_(user) { return String(user.role || '').toLowerCase() === 'admin' && user.approved === true; }
function canSeeCost_(user) { return isAdmin_(user) || user.can_view_cost === true; }
// Parts of the app a user may open: finder, quotes, leads, clients. A blank list means every part.
function canUse_(user, part) {
  if (isAdmin_(user)) return true;
  var a = String(user.access || '').trim();
  if (!a) return true;
  return a.split(',').map(function (x) { return x.trim(); }).indexOf(part) !== -1;
}
function requirePart_(user, part) { if (!canUse_(user, part)) throw new Error('Your login does not have access to this part of the app. Ask the administrator.'); }

function hashPassword_(password, salt) {
  var value = salt + ':' + password;
  for (var i = 0; i < 300; i++) {
    value = toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8));
  }
  return value;
}

function toHex_(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) { var b = (bytes[i] + 256) % 256; s += (b < 16 ? '0' : '') + b.toString(16); }
  return s;
}

function getSecret_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('TOKEN_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('TOKEN_SECRET', s); }
  return s;
}

function sign_(payload) { return toHex_(Utilities.computeHmacSha256Signature(payload, getSecret_())); }

function makeToken_(uid) {
  var payload = uid + '.' + (Date.now() + SESSION_DAYS * 86400000);
  return payload + '.' + sign_(payload);
}

function readToken_(token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('Please sign in again.');
  var payload = parts[0] + '.' + parts[1];
  if (sign_(payload) !== parts[2] || Number(parts[1]) < Date.now()) throw new Error('Please sign in again.');
  return parts[0];
}

// ---------- Tables stored as tabs ----------
function readTable_(tab) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab);
  if (!sh && HEADERS[tab]) {                                    // new tabs (Clients, Leads) are created the first time they are needed
    sh = SpreadsheetApp.getActiveSpreadsheet().insertSheet(tab);
    sh.getRange(1, 1, 1, HEADERS[tab].length).setValues([HEADERS[tab]]).setFontWeight('bold');
    sh.setFrozenRows(1);
    if (TEXT_TABS[tab]) sh.getRange(2, 1, sh.getMaxRows() - 1, sh.getMaxColumns()).setNumberFormat('@');
  }
  if (!sh) throw new Error('Tab "' + tab + '" is missing. Run TL Pathak App > Set up / repair tabs.');
  var values = sh.getDataRange().getValues();
  var headers = (values[0] || []).map(function (h) { return String(h).trim(); });
  if (HEADERS[tab]) {                                           // a column added in a later version is created here, so no repair run is needed
    var add = HEADERS[tab].filter(function (h) { return headers.indexOf(h) === -1; });
    if (add.length) {
      sh.getRange(1, headers.length + 1, 1, add.length).setValues([add]).setFontWeight('bold');
      headers = headers.concat(add);
      if (values.length) values[0] = headers.slice();
      for (var k = 1; k < values.length; k++) for (var z = 0; z < add.length; z++) values[k].push('');
    }
  }
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var obj = {}, empty = true;
    for (var c = 0; c < headers.length; c++) {
      if (!headers[c]) continue;
      var v = values[r][c];
      if (v instanceof Date) v = v.toISOString();
      if (v === '') v = null; else if (v !== false) empty = false;
      obj[headers[c]] = v;
    }
    if (empty) continue;                                       // blank row (e.g. unticked checkboxes only)
    Object.defineProperty(obj, '_row', { value: r + 1, enumerable: false });
    rows.push(obj);
  }
  return { sheet: sh, headers: headers, rows: rows };
}

function ensureColumns_(t, obj) {
  Object.keys(obj).forEach(function (k) {
    if (t.headers.indexOf(k) === -1) {
      t.headers.push(k);
      t.sheet.getRange(1, t.headers.length).setValue(k).setFontWeight('bold');
    }
  });
}

function cell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') v = JSON.stringify(v);
  if (typeof v === 'string' && v.length > 49000) throw new Error('A value is too long to store (an image may be too large).');
  return v;
}

function appendRow_(t, obj) {
  ensureColumns_(t, obj);
  var line = t.headers.map(function (h) { return cell_(obj[h]); });
  var rowNo = Math.max(t.sheet.getLastRow(), 1) + 1;
  if (t.sheet.getName() === 'Users') {                         // checkboxes pre-fill rows, so find the first free one
    rowNo = 2;
    var ids = t.sheet.getRange(2, 1, Math.max(t.sheet.getLastRow() - 1, 1), 1).getValues();
    for (var i = 0; i < ids.length; i++) if (ids[i][0] !== '') rowNo = i + 3;
  }
  t.sheet.getRange(rowNo, 1, 1, line.length).setValues([line]);
}

function updateRow_(t, row, changes) {
  ensureColumns_(t, changes);
  Object.keys(changes).forEach(function (k) {
    t.sheet.getRange(row._row, t.headers.indexOf(k) + 1).setValue(cell_(changes[k]));
    row[k] = changes[k];
  });
}

function findUserByEmail_(t, email) {
  email = String(email || '').trim().toLowerCase();
  for (var i = 0; i < t.rows.length; i++) if (String(t.rows[i].email || '').toLowerCase() === email) return t.rows[i];
  return null;
}

function publicRow_(row) {
  var out = {};
  Object.keys(row).forEach(function (k) { if (SECRET_COLUMNS.indexOf(k) === -1) out[k] = row[k]; });
  return out;
}

// ---------- Generic data access used by the app ----------
function db_(req) {
  var tab = TABLES[req.table];
  if (!tab) throw new Error('Unknown table.');
  var isProfiles = req.table === 'profiles';
  var user = requireUser_(req.token, !isProfiles);
  var admin = isAdmin_(user);
  var op = req.op || 'select';
  if (req.table === 'prices' && op !== 'select') throw new Error('Prices are saved with price_save.');
  if (req.table === 'catalog' && op !== 'select') throw new Error('The catalog list is written by catalog_snapshot.');
  if (req.table === 'variants' && op !== 'select' && !admin) throw new Error('Only an admin may change variants.');
  if (req.table === 'spec_rules' && op !== 'select' && !admin) throw new Error('Only an admin may change the deciding specs.');
  if (req.table === 'quotes') requirePart_(user, 'quotes');
  if (req.table === 'leads') requirePart_(user, 'leads');
  if (req.table === 'clients' && !canUse_(user, 'clients') && !canUse_(user, 'quotes')) requirePart_(user, 'clients');
  if (req.table === 'plants') requirePart_(user, 'plants');
  if (req.table === 'plants' && op !== 'select' && !admin) throw new Error('Only an admin may change a turnkey plant.');
  var filters = req.filters || [];
  var matches = function (row) {
    for (var i = 0; i < filters.length; i++) if (String(row[filters[i][0]]) !== String(filters[i][1])) return false;
    return true;
  };
  var seeCost = admin || user.can_view_cost === true;
  var finish = function (rows) {
    rows = rows.map(publicRow_);
    if (req.table === 'prices' && !seeCost) rows = rows.map(function (r) { var o = {}; Object.keys(r).forEach(function (k) { if (k !== 'cost') o[k] = r[k]; }); return o; });
    if (req.single) return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: 'No matching row found.' } };
    return { data: rows, error: null };
  };

  if (op === 'select') {
    var t = readTable_(tab);
    var rows = t.rows.filter(matches);
    if (isProfiles && !admin) rows = rows.filter(function (r) { return String(r.id) === String(user.id); });
    // A plant marked admin-only never leaves the server for anyone but an admin, so it cannot
    // be read out of the browser either.
    if (req.table === 'plants' && !admin) rows = rows.filter(function (r) { return r.admin_only !== true && String(r.admin_only).toLowerCase() !== 'true'; });
    if ((req.table === 'quotes' || req.table === 'leads') && !admin && user.can_see_all_quotes !== true) rows = rows.filter(function (r) { return String(r.created_by) === String(user.id); });
    if (req.order) {
      var col = req.order.col, dir = req.order.asc === false ? -1 : 1;
      rows.sort(function (a, b) {
        var x = a[col] === null || a[col] === undefined ? '' : a[col], y = b[col] === null || b[col] === undefined ? '' : b[col];
        return (x > y ? 1 : x < y ? -1 : 0) * dir;
      });
    }
    return finish(rows);
  }

  var ownQuoteEdit = req.table === 'quotes' && op === 'update' && !admin;
  var isClients = req.table === 'clients', isLeads = req.table === 'leads';
  var staffWrite = !admin && ((isClients && op !== 'delete') || (isLeads && (op === 'update' || op === 'delete')));   // staff keep the client list and their own leads up to date
  if (!admin && !ownQuoteEdit && !staffWrite) throw new Error('Administrator access required.');
  if (isLeads && (op === 'insert' || op === 'upsert')) throw new Error('Leads are saved from the scanner screen.');
  if (req.table === 'quotes' && (op === 'insert' || op === 'upsert')) throw new Error('Quotes are saved from the quotation screen.');
  if (isProfiles && (op === 'insert' || op === 'upsert')) throw new Error('duplicate: accounts are created by registration.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var tw = readTable_(tab);
    var now = new Date().toISOString();
    if (op === 'insert' || op === 'upsert') {
      var items = Array.isArray(req.payload) ? req.payload : [req.payload];
      var made = [];
      items.forEach(function (item) {
        var existing = null;
        if (op === 'upsert' && req.conflict) {
          var keys = String(req.conflict).split(',');
          tw.rows.forEach(function (r) {
            if (keys.every(function (k) { return String(r[k] === null ? '' : r[k]) === String(item[k] === null || item[k] === undefined ? '' : item[k]); })) existing = r;
          });
        }
        if (existing) { updateRow_(tw, existing, item); made.push(existing); }
        else {
          var row = { id: Utilities.getUuid(), created_at: now };
          Object.keys(item).forEach(function (k) { if (k !== 'id' || item[k]) row[k] = item[k]; });
          if (isClients) { row.created_by = user.id; row.created_by_name = user.full_name || user.email; }
          appendRow_(tw, row);
          tw.rows.push(row);
          made.push(row);
        }
      });
      return finish(made);
    }
    if (op === 'update') {
      var changes = req.payload || {};
      if (isProfiles) {
        var safe = {};
        PROFILE_EDITABLE.forEach(function (k) { if (k in changes) safe[k] = changes[k]; });
        changes = safe;
      }
      delete changes.id;
      var hit = tw.rows.filter(matches);
      if (ownQuoteEdit) {
        var safeQ = {};
        QUOTE_OWNER_EDITABLE.forEach(function (k) { if (k in changes) safeQ[k] = changes[k]; });
        changes = safeQ;
        hit = hit.filter(function (r) { return String(r.created_by) === String(user.id); });
        if (!hit.length) throw new Error('You can only update your own quotations.');
      }
      if (isLeads && !admin) hit = hit.filter(function (r) { return String(r.created_by) === String(user.id); });
      hit.forEach(function (r) { updateRow_(tw, r, changes); });
      return finish(hit);
    }
    if (op === 'delete') {
      if (!filters.length) throw new Error('Refusing to delete every row.');
      var gone = tw.rows.filter(matches);
      if (isLeads && !admin) gone = gone.filter(function (r) { return String(r.created_by) === String(user.id); });
      if (isProfiles && gone.some(function (r) { return String(r.id) === String(user.id); })) throw new Error('You cannot delete your own account.');
      gone.sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { tw.sheet.deleteRow(r._row); });
      return { data: null, error: null };
    }
    throw new Error('Unsupported operation.');
  } finally {
    lock.releaseLock();
  }
}

// ---------- Catalog (purchase rates are removed here unless the user may see them) ----------
function allowedSheetIds_() {
  var ids = {};
  MASTER_SHEET_IDS.forEach(function (id) { ids[id] = true; });
  readTable_('SheetSources').rows.forEach(function (r) { if (r.sheet_id) ids[String(r.sheet_id)] = true; });
  var company = readTable_('Company').rows[0];
  if (company && company.google_sheet_url) {
    var m, re = /\/spreadsheets\/d\/([a-zA-Z0-9_-]+)|"id"\s*:\s*"([a-zA-Z0-9_-]+)"/g;
    while ((m = re.exec(String(company.google_sheet_url)))) ids[m[1] || m[2]] = true;
  }
  return ids;
}

// Column mapping chosen in Admin: the chosen column is given the standard heading the app understands.
var MAP_CANON = { name: 'Name', model: 'Internal Reference', price: 'Sales Price', cost: 'Cost', description: 'Sales Description', specs: 'Product Values', image: 'Machine Image', video: 'Working Videos', catalogue: 'Catalogue Pdf' };
function sheetMapping_(id) {
  var map = null;
  try {
    readTable_('SheetSources').rows.forEach(function (r) { if (String(r.sheet_id) === id && r.mapping) { try { map = JSON.parse(r.mapping); } catch (e) {} } });
  } catch (e2) {}
  return map;
}
function applyMapping_(values, map) {
  if (!map || !values.length) return;
  var norm = function (h) { return String(h || '').trim().toLowerCase(); }, head = values[0];
  Object.keys(MAP_CANON).forEach(function (field) {
    var chosen = norm(map[field]), canon = MAP_CANON[field];
    if (!chosen) return;
    var at = -1;
    for (var c = 0; c < head.length; c++) if (norm(head[c]) === chosen) { at = c; break; }
    if (at === -1) return;
    for (var c2 = 0; c2 < head.length; c2++) if (c2 !== at && norm(head[c2]) === norm(canon)) head[c2] = head[c2] + ' (not used)';
    head[at] = canon;
  });
}

function sheet_(req) {
  var user = requireUser_(req.token, true);
  var id = String(req.id || '');
  if (!/^[a-zA-Z0-9_-]{20,}$/.test(id)) throw new Error('Invalid sheet ID.');
  if (id === SpreadsheetApp.getActiveSpreadsheet().getId()) throw new Error('This spreadsheet cannot be used as a catalog.');
  if (!isAdmin_(user) && !allowedSheetIds_()[id]) throw new Error('This sheet is not in the approved catalog list.');
  var ss;
  try { ss = SpreadsheetApp.openById(id); }
  catch (err) { throw new Error('The script owner cannot open this sheet. Share it with the account that deployed the script.'); }
  var hideCost = !canSeeCost_(user);
  var mapping = sheetMapping_(id);
  var wantGid = req.gid === undefined || req.gid === null || req.gid === '' ? null : String(req.gid);
  var sheets = ss.getSheets();
  if (wantGid !== null) {
    var only = sheets.filter(function (s) { return String(s.getSheetId()) === wantGid; });
    if (only.length) sheets = only;
  } else if (req.first) {
    sheets = sheets.slice(0, 1);
  }
  var tabs = sheets.map(function (sh) {
    var range = sh.getDataRange();
    var values = range.getDisplayValues();
    var formulas = range.getFormulas();
    var rich = range.getRichTextValues();
    if (!(req.raw && isAdmin_(user))) applyMapping_(values, mapping);   // before the purchase-rate check, so a mapped cost column is hidden too
    var hidden = {};
    if (hideCost) {
      for (var r = 0; r < Math.min(values.length, 25); r++) {
        for (var c = 0; c < values[r].length; c++) if (COST_HEADER.test(values[r][c])) hidden[c] = true;
      }
    }
    var links = [], forms = [];
    for (var r2 = 0; r2 < values.length; r2++) {
      for (var c2 = 0; c2 < values[r2].length; c2++) {
        if (hidden[c2]) { values[r2][c2] = ''; continue; }
        var f = formulas[r2][c2];
        if (f && /^=\s*(HYPERLINK|IMAGE)\s*\(/i.test(f)) forms.push([r2, c2, f]);
        var rt = rich[r2][c2];
        if (rt) {
          var url = rt.getLinkUrl();
          if (!url) {
            var runs = rt.getRuns();
            for (var k = 0; k < runs.length && !url; k++) url = runs[k].getLinkUrl();
          }
          if (url) links.push([r2, c2, url]);
        }
      }
    }
    return { name: sh.getName(), gid: String(sh.getSheetId()), values: values, formulas: forms, links: links };
  });
  return { data: { tabs: tabs, cost_hidden: hideCost }, error: null };
}

// ---------- Team management (administrators) ----------
function userCreate_(req) {
  var admin = requireUser_(req.token, true);
  if (!isAdmin_(admin)) throw new Error('Administrator access required.');
  var email = String(req.email || '').trim().toLowerCase();
  var name = String(req.name || '').trim();
  var password = String(req.password || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');
  if (!name) throw new Error('Enter the name.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = readTable_('Users');
    if (findUserByEmail_(t, email)) throw new Error('This email is already registered.');
    var salt = Utilities.getUuid(), now = new Date().toISOString();
    var row = {
      id: Utilities.getUuid(), email: email, full_name: name, role: req.role === 'admin' ? 'admin' : 'sales',
      approved: true, can_view_cost: req.can_view_cost === true, can_edit_prices: req.can_edit_prices === true, dealer_id: '',
      created_at: now, updated_at: now, salt: salt, password_hash: hashPassword_(password, salt),
      company_id: String(req.company_id || ''), can_see_all_quotes: req.can_see_all_quotes === true
    };
    appendRow_(t, row);
    return { data: publicRow_(row), error: null };
  } finally {
    lock.releaseLock();
  }
}

function userPassword_(req) {
  var admin = requireUser_(req.token, true);
  if (!isAdmin_(admin)) throw new Error('Administrator access required.');
  var password = String(req.password || '');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');
  var t = readTable_('Users'), user = null;
  for (var i = 0; i < t.rows.length; i++) if (String(t.rows[i].id) === String(req.user_id)) user = t.rows[i];
  if (!user) throw new Error('User not found.');
  var salt = Utilities.getUuid();
  updateRow_(t, user, { salt: salt, password_hash: hashPassword_(password, salt), updated_at: new Date().toISOString() });
  return { data: { id: user.id }, error: null };
}

// ---------- Quotation register ----------
function getQuoteFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('QUOTE_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var folder = DriveApp.createFolder(QUOTE_FOLDER_NAME);
  props.setProperty('QUOTE_FOLDER_ID', folder.getId());
  return folder;
}

// Issues the next quotation number, e.g. TLPG/QT/26-27/1111 then -2, -3 for the same day. Never repeats.
function quoteNumber_(req) {
  requirePart_(requireUser_(req.token, true), 'quotes');
  var prefix = String(req.prefix || 'TLPG/QT/').replace(/[^A-Za-z0-9\/_-]/g, '').slice(0, 20) || 'TLPG/QT/';
  if (!/\/$/.test(prefix)) prefix += '/';
  var m = String(req.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error('Invalid quotation date.');
  var y = Number(m[1]), fy = Number(m[2]) >= 4 ? y : y - 1;
  var base = prefix + String(fy).slice(-2) + '-' + String(fy + 1).slice(-2) + '/' + m[2] + m[3];
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var props = PropertiesService.getScriptProperties();
    var n = Number(props.getProperty('seq_' + base) || 0) + 1;
    props.setProperty('seq_' + base, String(n));
    return { data: { quote_no: n === 1 ? base : base + '-' + n }, error: null };
  } finally {
    lock.releaseLock();
  }
}

function quoteSave_(req) {
  var user = requireUser_(req.token, true);
  requirePart_(user, 'quotes');
  var q = req.quote || {};
  if (!q.quote_no || !q.customer) throw new Error('Quotation number and customer are required.');
  var old = null;
  if (req.replace_id) {                                          // editing a saved quotation: same number, same row, new PDF
    readTable_('Quotes').rows.forEach(function (r) { if (String(r.id) === String(req.replace_id)) old = r; });
    if (!old) throw new Error('The quotation being edited was not found.');
    if (!isAdmin_(user) && String(old.created_by) !== String(user.id)) throw new Error('Only the person who made this quotation, or an administrator, can edit it.');
    q.quote_no = old.quote_no;
  }
  var url = '', fileId = '';
  if (req.pdf_base64) {
    var name = String(req.filename || ('Quotation_' + q.quote_no + '.pdf')).replace(/[\\\/:*?"<>|]+/g, '-');
    var blob = Utilities.newBlob(Utilities.base64Decode(req.pdf_base64), 'application/pdf', name);
    var file = getQuoteFolder_().createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    url = file.getUrl(); fileId = file.getId();
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = readTable_('Quotes'), now = new Date().toISOString(), row = { id: Utilities.getUuid() };
    var FIELDS = ['made_by_name', 'made_by_phone', 'made_by_email'];
    FIELDS.forEach(function (k) { row[k] = q[k] === undefined ? '' : String(q[k]); });
    if (old) {
      var live = null;
      t.rows.forEach(function (r) { if (String(r.id) === String(old.id)) live = r; });
      if (!live) throw new Error('The quotation being edited was not found.');
      var ch = { updated_at: now, revision: (Number(live.revision) || 0) + 1 };
      ['date', 'valid_until', 'company_id', 'company_name', 'customer', 'contact', 'customer_state', 'customer_gstin', 'machine', 'qty', 'amount', 'grand_total', 'design', 'customer_state_code', 'customer_address', 'customer_phone', 'customer_email', 'items_text', 'form_json'].concat(FIELDS).forEach(function (k) { ch[k] = q[k] === undefined ? '' : q[k]; });
      if (fileId) {
        ch.pdf_url = url; ch.pdf_file_id = fileId;
        if (live.pdf_file_id) { try { DriveApp.getFileById(String(live.pdf_file_id)).setTrashed(true); } catch (e0) {} }   // the older PDF goes to the Drive bin
      }
      updateRow_(t, live, ch);
      Object.keys(ch).forEach(function (k) { live[k] = ch[k]; });
      return { data: publicRow_(live), error: null };
    }
    ['quote_no', 'date', 'valid_until', 'company_id', 'company_name', 'customer', 'contact', 'customer_state', 'customer_gstin', 'machine', 'qty', 'amount', 'grand_total', 'design', 'customer_state_code', 'customer_address', 'customer_phone', 'customer_email', 'items_text', 'lead_id', 'form_json'].forEach(function (k) { row[k] = q[k] === undefined ? '' : q[k]; });
    row.status = 'Sent'; row.follow_up = ''; row.notes = ''; row.revision = 0;
    row.pdf_url = url; row.pdf_file_id = fileId;
    row.created_by = user.id; row.created_by_name = user.full_name || user.email;
    row.created_at = now; row.updated_at = now;
    appendRow_(t, row);
    try { rememberClient_({ name: q.customer, contact: q.contact, phone: q.customer_phone, email: q.customer_email, address: q.customer_address, state_code: q.customer_state_code, gstin: q.customer_gstin, source: 'Quotation' }, user); } catch (e) {}
    if (q.lead_id) { try { var tl = readTable_('Leads'); tl.rows.forEach(function (r) { if (String(r.id) === String(q.lead_id)) updateRow_(tl, r, { status: 'Quoted', quote_no: q.quote_no, updated_at: now }); }); } catch (e2) {} }
    return { data: row, error: null };
  } finally {
    lock.releaseLock();
  }
}

// ---------- Clients ----------
function clientKey_(c) {
  var g = String(c.gstin || '').replace(/\s+/g, '').toUpperCase();
  return g ? 'g:' + g : 'n:' + String(c.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '') + '|' + String(c.phone || '').replace(/\D+/g, '').slice(-10);
}
var CLIENT_FIELDS = ['name', 'contact', 'phone', 'email', 'address', 'city', 'state_code', 'gstin', 'notes', 'source'];

// Adds the customer to the client list, or fills the blanks of the existing entry. Caller holds the lock.
function rememberClient_(c, user) {
  if (!c || !String(c.name || '').trim()) return;
  var t = readTable_('Clients'), key = clientKey_(c), nameKey = String(c.name).toLowerCase().replace(/[^a-z0-9]+/g, ''), found = null;
  t.rows.forEach(function (r) { if (!found && (clientKey_(r) === key || String(r.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '') === nameKey)) found = r; });
  var now = new Date().toISOString();
  if (found) {
    var ch = {};
    CLIENT_FIELDS.forEach(function (k) { if (k !== 'source' && c[k] && !found[k]) ch[k] = String(c[k]); });
    if (Object.keys(ch).length) { ch.updated_at = now; updateRow_(t, found, ch); }
    return;
  }
  var row = { id: Utilities.getUuid(), created_by: user.id, created_by_name: user.full_name || user.email, created_at: now, updated_at: now };
  CLIENT_FIELDS.forEach(function (k) { row[k] = c[k] ? String(c[k]) : ''; });
  appendRow_(t, row);
}

// Bulk import of an old client list (Excel, CSV, Google Sheet, Odoo or Tally export). Skips clients already in the list.
function clientsImport_(req) {
  var user = requireUser_(req.token, true);
  if (!isAdmin_(user)) throw new Error('Administrator access required.');
  var list = Array.isArray(req.clients) ? req.clients : [];
  if (list.length > 5000) throw new Error('Import up to 5,000 clients at a time.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = readTable_('Clients'), seen = {}, now = new Date().toISOString(), lines = [], skipped = 0;
    t.rows.forEach(function (r) { seen[clientKey_(r)] = true; });
    ensureColumns_(t, { id: 1, created_by: 1, created_by_name: 1, created_at: 1, updated_at: 1, name: 1, contact: 1, phone: 1, email: 1, address: 1, city: 1, state_code: 1, gstin: 1, notes: 1, source: 1 });
    list.forEach(function (c) {
      if (!c || !String(c.name || '').trim()) { skipped++; return; }
      var k = clientKey_(c);
      if (seen[k]) { skipped++; return; }
      seen[k] = true;
      var row = { id: Utilities.getUuid(), created_by: user.id, created_by_name: user.full_name || user.email, created_at: now, updated_at: now };
      CLIENT_FIELDS.forEach(function (f) { row[f] = c[f] ? String(c[f]).slice(0, 2000) : ''; });
      if (!row.source) row.source = 'Import';
      lines.push(t.headers.map(function (h) { return cell_(row[h]); }));
    });
    if (lines.length) {
      var start = Math.max(t.sheet.getLastRow(), 1) + 1;
      t.sheet.getRange(start, 1, lines.length, t.headers.length).setNumberFormat('@').setValues(lines);
    }
    return { data: { added: lines.length, skipped: skipped }, error: null };
  } finally {
    lock.releaseLock();
  }
}

// Reads the first tab (or the tab in the link) of a Google Sheet the owner of this script can open, for the client import.
function sheetRows_(req) {
  var user = requireUser_(req.token, true);
  if (!isAdmin_(user)) throw new Error('Administrator access required.');
  var m = String(req.url || '').match(/\/d\/([A-Za-z0-9_-]{20,})/);
  if (!m) throw new Error('That does not look like a Google Sheet link.');
  var ss;
  try { ss = SpreadsheetApp.openById(m[1]); } catch (e) { throw new Error('This sheet cannot be opened. Share it with the Google account that owns the app, then try again.'); }
  var gid = (String(req.url).match(/[#&?]gid=(\d+)/) || [])[1], sh = ss.getSheets()[0];
  if (gid) ss.getSheets().forEach(function (x) { if (String(x.getSheetId()) === gid) sh = x; });
  var values = sh.getDataRange().getDisplayValues();
  if (values.length > 5001) values = values.slice(0, 5001);
  return { data: { name: ss.getName() + ' / ' + sh.getName(), rows: values }, error: null };
}

// ---------- Leads: visiting cards and handwritten notes ----------
function getLeadFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('LEAD_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var folder = DriveApp.createFolder(LEAD_FOLDER_NAME);
  props.setProperty('LEAD_FOLDER_ID', folder.getId());
  return folder;
}

function leadSave_(req) {
  var user = requireUser_(req.token, true);
  requirePart_(user, 'leads');
  var L = req.lead || {};
  if (!String(L.name || L.company || L.phone || L.requirement || L.raw_text || '').trim() && !req.image_base64) throw new Error('Nothing to save.');
  var url = '', fileId = '';
  if (req.image_base64) {
    var blob = Utilities.newBlob(Utilities.base64Decode(req.image_base64), 'image/jpeg', (L.kind === 'note' ? 'Note_' : 'Card_') + String(L.company || L.name || 'lead').replace(/[\\\/:*?"<>|]+/g, '-').slice(0, 50) + '_' + new Date().getTime() + '.jpg');
    var file = getLeadFolder_().createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    url = file.getUrl(); fileId = file.getId();
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = readTable_('Leads'), now = new Date().toISOString(), row = { id: Utilities.getUuid() };
    ['kind', 'name', 'company', 'designation', 'phone', 'email', 'website', 'address', 'gstin', 'requirement', 'items_text', 'raw_text', 'event'].forEach(function (k) { row[k] = L[k] === undefined || L[k] === null ? '' : String(L[k]).slice(0, 8000); });
    row.kind = row.kind === 'note' ? 'note' : 'card';
    row.image_url = url; row.image_file_id = fileId; row.status = 'New'; row.quote_no = '';
    row.created_by = user.id; row.created_by_name = user.full_name || user.email; row.created_at = now; row.updated_at = now;
    appendRow_(t, row);
    if (row.kind === 'card' && req.add_client !== false) { try { rememberClient_({ name: row.company || row.name, contact: row.name, phone: row.phone, email: row.email, address: row.address, gstin: row.gstin, source: 'Visiting card' + (row.event ? ' - ' + row.event : '') }, user); } catch (e) {} }
    return { data: row, error: null };
  } finally {
    lock.releaseLock();
  }
}


// ---------- Team list for the "quote made by" box, and a user's own phone number and saved settings ----------
function teamList_(req) {
  requireUser_(req.token, true);
  var rows = readTable_('Users').rows.filter(function (u) { return u.approved === true; }).map(function (u) {
    return { id: u.id, full_name: u.full_name || '', email: u.email || '', phone: u.phone === null || u.phone === undefined ? '' : String(u.phone) };
  });
  return { data: rows, error: null };
}

// ---------- The catalog list the stock app matches against ----------
// One machine = category + name, lower case. The catalog's own row numbers are handed out
// afresh every time it loads, so they can never be used to tie two apps together.
function catalogKey_(category, name) {
  return (String(category || '') + '|' + String(name || '')).trim().toLowerCase().replace(/\s+/g, ' ');
}

function catalogSnapshot_(req) {
  var user = requireUser_(req.token, true);
  var items = req.items || [];
  if (!items.length) throw new Error('Nothing to save.');
  if (items.length > 6000) items = items.slice(0, 6000);
  var t = readTable_('Catalog');
  var now = new Date().toISOString();
  var seen = {}, rows = [];
  items.forEach(function (p) {
    // The app sends the key, because only it knows which specs tell same-named rows apart.
    var key = String(p.key || '').trim().toLowerCase().replace(/\s+/g, ' ') || catalogKey_(p.category, p.name);
    if (!key || key === '|' || seen[key]) return;
    seen[key] = true;
    var o = { key: key, name: String(p.name || '').slice(0, 160), category: String(p.category || '').slice(0, 80),
      subcategory: String(p.subcategory || '').slice(0, 80), specs: JSON.stringify(p.specs || {}).slice(0, 2000), updated_at: now };
    rows.push(t.headers.map(function (h) { return o[h] === undefined ? '' : o[h]; }));
  });
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = t.sheet, last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, Math.max(sh.getLastColumn(), t.headers.length)).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, t.headers.length).setValues(rows);
  } finally { lock.releaseLock(); }
  PropertiesService.getScriptProperties().setProperty('CATALOG_AT', now);
  return { data: { ok: true, count: rows.length, at: now }, error: null };
}

// ---------- The price list ----------
// Selling price, cost, sub-category and photos for one machine. Only people with
// can_edit_prices may write; every change is kept in PriceLog so it can be read back.
function priceCanEdit_(user) { return isAdmin_(user) || user.can_edit_prices === true; }

function priceSave_(req) {
  var user = requireUser_(req.token, true);
  if (!priceCanEdit_(user)) throw new Error('You are not allowed to change prices.');
  var p = req.price || {};
  var key = String(p.product_key || '').trim();
  if (!key) throw new Error('Which machine is this price for?');
  var t = readTable_('Prices');
  var row = null;
  for (var i = 0; i < t.rows.length; i++) if (String(t.rows[i].product_key) === key) { row = t.rows[i]; break; }
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
  var now = new Date().toISOString();
  var fields = {
    product_key: key, name: String(p.name || ''), category: String(p.category || ''),
    subcategory: String(p.subcategory || ''), price: p.price === '' || p.price === null || p.price === undefined ? '' : Number(p.price),
    unit: String(p.unit || 'piece'), photos: String(p.photos || ''), details: String(p.details || ''),
    updated_at: now
  };
  if (isAdmin_(user) || user.can_view_cost === true) fields.cost = p.cost === '' || p.cost === null || p.cost === undefined ? '' : Number(p.cost);
  var changed = !row || String(row.price) !== String(fields.price) || (fields.cost !== undefined && String(row.cost) !== String(fields.cost));
    if (row) updateRow_(t, row, fields);
    else {
      fields.id = Utilities.getUuid(); fields.created_by = user.id;
      fields.created_by_name = user.full_name || user.email; fields.created_at = now;
      appendRow_(t, fields);
    }
    if (changed) {
      appendRow_(readTable_('PriceLog'), { id: Utilities.getUuid(), product_key: key, name: fields.name, price: fields.price,
        cost: fields.cost === undefined ? '' : fields.cost, changed_by: user.id,
        changed_by_name: user.full_name || user.email, note: String(p.note || ''), created_at: now });
    }
  } finally { lock.releaseLock(); }
  return { data: { ok: true }, error: null };
}

function priceLog_(req) {
  var user = requireUser_(req.token, true);
  var rows = readTable_('PriceLog').rows.filter(function (r) { return String(r.product_key) === String(req.product_key || ''); });
  if (!(isAdmin_(user) || user.can_view_cost === true)) rows = rows.map(function (r) { var o = {}; Object.keys(r).forEach(function (k) { if (k !== 'cost') o[k] = r[k]; }); return o; });
  return { data: rows.reverse().slice(0, 40), error: null };
}

function pricePhoto_(req) {
  var user = requireUser_(req.token, true);
  if (!priceCanEdit_(user)) throw new Error('You are not allowed to change prices.');
  if (!req.image_base64) throw new Error('No photo was sent.');
  var folder = getPriceFolder_();
  var blob = Utilities.newBlob(Utilities.base64Decode(req.image_base64), 'image/jpeg', (String(req.product_key || 'machine').replace(/[^A-Za-z0-9]+/g, '-') + '-' + Date.now() + '.jpg'));
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { data: { url: 'https://drive.google.com/uc?export=view&id=' + file.getId(), file_id: file.getId() }, error: null };
}

function getPriceFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PRICE_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var folder = DriveApp.createFolder(PRICE_FOLDER_NAME);
  props.setProperty('PRICE_FOLDER_ID', folder.getId());
  return folder;
}

// ---------- IndiaMART Lead Hub ----------
// The Hub is admin-only and never speaks to the browser. It trades with this backend over a
// shared secret kept in the script properties (HUB_URL, HUB_SECRET), so the page carries no
// key and nobody can read another person's leads by editing it. Who you are is the e-mail of
// the login, which this backend fills in itself.
function hubCfg_() {
  var p = PropertiesService.getScriptProperties();
  var url = String(p.getProperty('HUB_URL') || '').trim();
  var secret = String(p.getProperty('HUB_SECRET') || '').trim();
  if (!url || !secret) throw new Error('The Lead Hub is not connected yet. Add HUB_URL and HUB_SECRET in the script properties.');
  return { url: url, secret: secret };
}
var HUB_OPS = { salesLeads: 1, claimLead: 1, declineLead: 1, salesLeadUpdate: 1, assignLead: 1, salesLeadKit: 1, salesLeadShared: 1, salesLeadJunk: 1, salesProdSearch: 1 };
function hubSeeAll_(user) { return isAdmin_(user) || user.can_see_all_quotes === true; }

// Several requests answered in one go. Each one still goes through route_ with the
// same token, so a batch can never do anything the caller could not do on its own,
// and a secret cannot be smuggled in to raise the caller's rights. The point is only
// to pay the start-up cost once instead of once per request.
function batch_(req) {
  var list = req.calls;
  if (Object.prototype.toString.call(list) !== '[object Array]') throw new Error('batch needs a list of calls.');
  if (!list.length) return { data: [] };
  if (list.length > 12) throw new Error('Too many calls in one batch.');
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var c = list[i] || {};
    if (c.action === 'batch') { out.push({ error: { message: 'A batch cannot hold a batch.' } }); continue; }
    c.token = req.token;
    c.secret = '';
    try { out.push(route_(c)); }
    catch (err) { out.push({ error: { message: String(err && err.message ? err.message : err) } }); }
  }
  return { data: out };
}

function hub_(req) {
  var user = requireUser_(req.token, true);
  requirePart_(user, 'leads');
  var op = String(req.op || '');
  if (!HUB_OPS[op]) throw new Error('Unknown Lead Hub action.');
  if (op === 'assignLead' && !hubSeeAll_(user)) throw new Error('Only a manager can hand a lead to someone else.');
  var cfg = hubCfg_();
  var body = { action: op, secret: cfg.secret, byEmail: String(user.email || '').toLowerCase() };
  ['leadId', 'toEmail', 'reason', 'scope', 'days', 'fields', 'product', 'kind', 'q'].forEach(function (k) { if (req[k] !== undefined) body[k] = req[k]; });
  if (op === 'salesLeads' && body.scope !== 'mine' && !hubSeeAll_(user)) body.scope = 'mine';
  var r = UrlFetchApp.fetch(cfg.url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(body), muteHttpExceptions: true, followRedirects: true });
  var out;
  try { out = JSON.parse(r.getContentText()); } catch (e) { throw new Error('The Lead Hub did not answer properly.'); }
  if (out && out.ok === false) throw new Error(out.msg || 'The Lead Hub refused that.');
  return { data: out, error: null };
}

// The Hub asks for the team with the same secret, so there is one staff list for both apps.
function teamForHub_(req) {
  var cfg = hubCfg_();
  if (String(req.secret) !== cfg.secret) throw new Error('Wrong secret.');
  var branch = {};
  try { readTable_('Companies').rows.forEach(function (c) { branch[String(c.id)] = String(c.branch || c.name || ''); }); } catch (e) {}
  var team = readTable_('Users').rows.filter(function (u) { return u.approved === true; }).map(function (u) {
    var role = String(u.role || '');
    return {
      name: String(u.full_name || u.email || '').trim(),
      email: String(u.email || '').trim().toLowerCase(),
      whatsapp: u.phone === null || u.phone === undefined ? '' : String(u.phone),
      branch: branch[String(u.company_id)] || '',
      role: role,
      active: true,
      seeAll: role.toLowerCase() === 'admin' || u.can_see_all_quotes === true
    };
  });
  return { ok: true, team: team };
}

function meUpdate_(req) {
  var user = requireUser_(req.token, true);
  var ch = {};
  if (req.phone !== undefined) ch.phone = String(req.phone || '').slice(0, 40);
  if (req.prefs !== undefined) ch.prefs = String(req.prefs || '').slice(0, 20000);
  if (!Object.keys(ch).length) return { data: publicRow_(user), error: null };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = readTable_('Users'), me = null;
    t.rows.forEach(function (r) { if (String(r.id) === String(user.id)) me = r; });
    ch.updated_at = new Date().toISOString();
    updateRow_(t, me, ch);
    Object.keys(ch).forEach(function (k) { me[k] = ch[k]; });
    return { data: publicRow_(me), error: null };
  } finally {
    lock.releaseLock();
  }
}

// ---------- Reading text from a photo with Google's own reader (works for handwriting, no key needed) ----------
// Needs the "Drive API" service switched on in this script (Services > + > Drive API).
function ocr_(req) {
  var user = requireUser_(req.token, true);
  requirePart_(user, 'leads');
  if (!req.image_base64) throw new Error('No picture was sent.');
  if (typeof Drive === 'undefined' || !Drive.Files) throw new Error('OCR_NOT_ENABLED');
  var blob = Utilities.newBlob(Utilities.base64Decode(req.image_base64), 'image/jpeg', 'scan-' + new Date().getTime() + '.jpg');
  var docId = '';
  try {
    var made = Drive.Files.create
      ? Drive.Files.create({ name: 'TLP scan (temporary)', mimeType: 'application/vnd.google-apps.document' }, blob, { ocrLanguage: 'en' })
      : Drive.Files.insert({ title: 'TLP scan (temporary)', mimeType: 'application/vnd.google-apps.document' }, blob, { ocr: true, ocrLanguage: 'en' });
    docId = made.id;
    var text = DocumentApp.openById(docId).getBody().getText();
    return { data: { text: String(text || '').replace(/\u000b/g, '\n').trim() }, error: null };
  } finally {
    if (docId) { try { DriveApp.getFileById(docId).setTrashed(true); } catch (e) {} }
  }
}


// Run this once from the editor to give the text reader permission to read the temporary document it makes.
function authorizeReader() {
  var d = DocumentApp.create('TLP reader check (temporary)');
  DriveApp.getFileById(d.getId()).setTrashed(true);
}

// Run this once from the editor. Google then asks the owner for permission to call the
// Lead Hub, which the app needs before leads can be read or assigned.
function authorizeHub() {
  var cfg = hubCfg_();
  UrlFetchApp.fetch(cfg.url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify({ action: 'ping' }), muteHttpExceptions: true });
}
