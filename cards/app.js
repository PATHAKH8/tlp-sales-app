'use strict';
/* TL Pathak Card Scan: visiting card > contact > WhatsApp follow-up > lead and quote in the Sales app.
   Cards are saved in the Sales app's own Leads list through the Google script (Cards.gs, private).
   Who sees which card is decided by that script, never by this page. */
const $ = s => document.querySelector(s);
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const wait = ms => new Promise(r => setTimeout(r, ms));
const LS = { get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
const DEMO = typeof window.CARDS_LOCAL === 'function';
const TOKEN = 'tlp_session_token', CKEY = 'tlp_cards_v1';
const token = () => DEMO ? 'u1' : LS.get(TOKEN);
const online = () => navigator.onLine !== false;
const A = { api: '', state: 'load', err: '', me: null, use: null, cards: [], rules: null, team: [], today: '', reader: '', drafts: [], out: [], q: '', flt: 'all', busy: 0, event: DEMO ? 'IMTEX BBSR' : LS.get('tlp_scan_event'),
  side: 'front', many: false, kind: 'card', cam: '', stream: null, rec: null, scope: 'event', last: '', E: null, pics: {}, flushing: false, mt: 0, h: '', ask: null };
const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Chandigarh', 'Puducherry', 'Ladakh'];
const I = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>', back: '<path d="M15 5l-7 7 7 7"/>', flag: '<path d="M4 21V4h11l1 3h4v9h-7l-1-3H4"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.500-3.500"/>',
  cards: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h5M7 14h8"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
  team: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c.6-3.600 3.200-5.500 6.500-5.500s5.900 1.900 6.500 5.500"/><path d="M16 4.800a3.500 3.500 0 010 6.400M18.500 14.800c1.700.8 2.700 2.500 3 5.200"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/>', many: '<rect x="7" y="8" width="14" height="10" rx="2"/><path d="M4 14V6a1 1 0 011-1h11"/>', wa: '<path d="M4 20l1.400-4.200A8 8 0 1112 20a8 8 0 01-3.800-1z"/>',
  note: '<path d="M5 4h14v16H5z"/><path d="M9 9h6M9 13h6M9 17h3"/>', pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', wifi: '<path d="M3 9a14 14 0 0118 0M6.500 12.500a9 9 0 0111 0M10 16a4 4 0 014 0"/><path d="M4 4l16 16"/>', ok: '<path d="M6 12.500l4 4 8-9"/>',
  okc: '<circle cx="12" cy="12" r="9"/><path d="M8 12.500l3 3 5-6"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>', phone: '<path d="M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A15 15 0 014 5a1 1 0 011-1z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.200 2 8 6"/>', link: '<path d="M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1"/><path d="M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

/* ---------- small helpers ---------- */
const digits = v => String(v || '').replace(/\D+/g, '');
const mobile = c => { const m = String(c.phone || '').split(/[,;\/]+/).map(digits).map(d => d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d[0] === '0' ? d.slice(1) : d).find(d => d.length === 10 && /^[6-9]/.test(d)); return m || ''; };
const initials = c => { const w = String(c.name || c.company || '?').replace(/^(mr|mrs|ms|dr|shri|smt)\.?\s+/i, '').trim().split(/\s+/); return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
const istDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(t));
const today = () => A.today || istDay(Date.now());
const D = s => new Date(String(s).slice(0, 10) + 'T00:00:00Z');
const dayName = s => D(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const when = t => { const d = new Date(t); if (isNaN(d)) return ''; const hm = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); return istDay(d) === today() ? hm + ' today' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + hm; };
const dueWord = s => { if (!s) return ''; const n = Math.round((D(s) - D(today())) / 864e5); return n < -1 ? (-n) + ' days late' : n === -1 ? '1 day late' : n === 0 ? 'due today' : n === 1 ? 'due tomorrow' : 'due ' + dayName(s); };
const quoted = c => c.status === 'Quoted' || !!c.quoteNo;
const isDue = c => !!c.fu && c.fu <= today() && c.step !== 9 && !quoted(c) && !c.waiting;
const stateOf = c => c.waiting ? ['Waiting to send', 'n'] : quoted(c) ? ['Quoted', 'r'] : isDue(c) ? ['Follow-up due', 'a'] : c.wa ? ['WhatsApp sent', 'g'] : ['New', ''];
const nextStep = c => c.step === 0 ? 'Send the thank-you message' : c.step === 1 ? 'Call the client' : c.step === 2 ? 'Send the second WhatsApp' : 'Follow up';
const b64 = dataUrl => String(dataUrl).split(',')[1] || '';
const nice = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '';
const draft = id => A.drafts.find(d => d.id === id);
// In the try-out copy the screens change in memory; the live app uses the address (#/card/..) so Back works.
const route = () => (DEMO ? A.h : location.hash).replace(/^#\/?/, '').split('/');
function go(h) { if (DEMO) { A.h = '#/' + h; dclose(); render(); scrollTo(0, 0); } else if (location.hash === '#/' + h) { render(); scrollTo(0, 0); } else location.hash = '#/' + h; }
function download(blob, name) {
  if (DEMO && !window.CARDS_TEST) return false;
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return true;
}
let toastT = 0;
function toast(t, bad) { const el = $('#toast'); el.textContent = t; el.className = bad ? 'bad' : ''; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, bad ? 5200 : 3200); }
function busy(n) { A.busy += n; let p = $('#prog'); if (A.busy > 0 && !p) { p = document.createElement('div'); p.id = 'prog'; document.body.append(p); } else if (A.busy <= 0 && p) p.remove(); }
function fileToJpeg(file, max) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.82)); };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This picture could not be opened.')); };
    im.src = url;
  });
}
const blobB64 = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(b64(r.result)); r.onerror = () => res(''); r.readAsDataURL(blob); });

/* ---------- cards kept on this phone until they are checked and sent ---------- */
const Store = {
  db: null, mem: { drafts: new Map(), out: new Map() }, key: s => s === 'out' ? 'sid' : 'id',
  open() { return new Promise(res => { if (DEMO || !window.indexedDB) return res(); try { const r = indexedDB.open('tlp_cards', 1); r.onupgradeneeded = () => { r.result.createObjectStore('drafts', { keyPath: 'id' }); r.result.createObjectStore('out', { keyPath: 'sid' }); }; r.onsuccess = () => { this.db = r.result; res(); }; r.onerror = r.onblocked = () => res(); } catch (e) { res(); } }); },
  all(s) { return new Promise(res => { if (!this.db) return res([...this.mem[s].values()]); try { const q = this.db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); } catch (e) { res([]); } }); },
  put(s, v) { this.mem[s].set(v[this.key(s)], v); return new Promise(res => { if (!this.db) return res(true); try { const tx = this.db.transaction(s, 'readwrite'); tx.objectStore(s).put(v); tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); } catch (e) { res(false); } }); },
  del(s, id) { this.mem[s].delete(id); return new Promise(res => { if (!this.db) return res(true); try { const tx = this.db.transaction(s, 'readwrite'); tx.objectStore(s).delete(id); tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); } catch (e) { res(false); } }); }
};

/* ---------- server ---------- */
async function server(op, body) {
  const req = Object.assign({ action: 'cards', op }, body || {}, { token: token() });
  try {
    let o;
    if (DEMO) { await wait(op === 'read' ? 900 : 220); try { o = window.CARDS_LOCAL(JSON.parse(JSON.stringify(req))); } catch (e) { o = { error: { message: e.message } }; } }
    else { const r = await fetch(A.api, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req) }); o = await r.json(); }
    return o.error ? { error: String(o.error.message || o.error) } : { data: o.data };
  } catch (e) { return { net: true, error: 'No internet, or the server did not answer.' }; }
}
function fill(d) { ['me', 'cards', 'rules', 'team', 'today', 'reader', 'use'].forEach(k => { if (d[k] !== undefined) A[k] = d[k]; }); A.state = 'ok'; }
function keep() { if (DEMO) return; LS.set(CKEY, JSON.stringify({ who: token().slice(-12), me: A.me, cards: A.cards.slice(0, 600), rules: A.rules, team: A.team, today: A.today, reader: A.reader })); }
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
async function sync(quiet) {
  if (!quiet) busy(1);
  const r = await server('sync');
  if (!quiet) busy(-1);
  if (r.data) {
    fill(r.data); keep();
    if (!quiet || (['', 'fu', 'team'].indexOf(route()[0] || '') !== -1 && !$('#dlg').open && !typing())) render();
    flushOut(); readWaiting(); return true;
  }
  if (/sign in/i.test(r.error)) { LS.set(CKEY, ''); A.state = 'login'; render(); }
  else if (/unknown action/i.test(r.error)) { A.state = 'off'; render(); }
  else if (/does not have access|awaiting/i.test(r.error)) { A.state = 'err'; A.err = r.error; render(); }
  else if (A.state !== 'ok') { A.state = 'err'; A.err = r.error; render(); }
  return false;
}
function put(card) { const i = A.cards.findIndex(c => c.id === card.id); if (i < 0) A.cards.unshift(card); else A.cards[i] = card; keep(); }
async function change(id, act, changes) {
  busy(1); const r = await server('update', { id, act, changes }); busy(-1);
  if (r.data) { put(r.data.card); return r.data.card; }
  toast(r.error, true); return null;
}
async function rulesSave(patch, done) {
  busy(1); const r = await server('rules_save', { rules: Object.assign({}, A.rules, patch) }); busy(-1);
  if (r.data) { A.rules = r.data.rules; keep(); if (done) toast(done); render(); return true; }
  toast(r.error, true); return false;
}

/* ---------- sending what is waiting on this phone ---------- */
async function flushOne(o) {
  const r = await server('save', { card: o.card, front: o.front, back: o.back, wa: o.wa });
  if (r.data) { A.out = A.out.filter(x => x.sid !== o.sid); await Store.del('out', o.sid); put(r.data.card); return r.data.card.id; }
  if (r.net) return '';
  // the server said no: give it back to the person to correct
  const d = { id: o.sid, at: o.at, front: o.front ? 'data:image/jpeg;base64,' + o.front : '', back: o.back ? 'data:image/jpeg;base64,' + o.back : '', event: o.card.event || '', state: 'fail', note: r.error, fields: {}, unsure: [], interest: o.card.interest || [], voice: o.card.voice || '', notes: '', heat: o.card.heat || 'Warm', kind: o.card.kind || 'card', text: o.card.raw_text || '' };
  ['name', 'designation', 'company', 'phone', 'email', 'website', 'address', 'city', 'state', 'pincode', 'gstin'].forEach(k => { d.fields[k] = o.card[k] || ''; });
  A.out = A.out.filter(x => x.sid !== o.sid); await Store.del('out', o.sid); A.drafts.unshift(d); await Store.put('drafts', d);
  toast(r.error, true); return '';
}
async function flushOut() {
  if (A.flushing || !A.out.length || !online()) return; A.flushing = true;
  try { for (const o of A.out.slice().reverse()) { const id = await flushOne(o); if (!id && !draft(o.sid)) break; } } finally { A.flushing = false; }
  if ((route()[0] || '') === '' && !typing()) render();
}
async function readWaiting() { for (const d of A.drafts.filter(x => x.state === 'wait' || x.state === 'new')) await readDraft(d); }
async function readDraft(d) {
  if (!draft(d.id)) return;
  if (d.kind === 'note' || !d.front) { d.state = 'ready'; await Store.put('drafts', d); return; }
  if (!online()) { d.state = 'wait'; await Store.put('drafts', d); return repaint(d); }
  d.state = 'reading'; repaint(d);
  const r = await server('read', { front: b64(d.front), back: d.back ? b64(d.back) : '' });
  if (!draft(d.id)) return;
  if (r.data) { const f = r.data.fields || {}; Object.keys(f).forEach(k => { if (!d.fields[k]) d.fields[k] = f[k]; }); d.unsure = r.data.unsure || []; d.reader = r.data.reader; d.text = r.data.text || ''; d.state = 'ready'; d.note = ''; }
  else if (r.net) d.state = 'wait';
  else { d.state = 'fail'; d.note = r.error; }
  if (!draft(d.id)) return;
  await Store.put('drafts', d); repaint(d); if (d.state === 'ready') checkMatch(d, 0);
}
// Redraw for this draft, but never wipe a box the person is typing in.
function repaint(d) {
  const r = route();
  if (r[0] === 'check' && r[1] === d.id) {
    if (!typing()) return render();
    document.querySelectorAll('[data-f]').forEach(el => { const k = el.dataset.f; if (!el.value && d.fields[k]) el.value = d.fields[k]; });
    const s = $('#rdnote'); if (s) s.outerHTML = readNote(d);
  } else if ((r[0] || '') === '' && !typing()) render();
}
function checkMatch(d, ms) {
  clearTimeout(A.mt);
  A.mt = setTimeout(async () => {
    const f = d.fields; if (!A.rules || !A.rules.dedupe || !(f.phone || f.email || f.gstin || f.company)) return;
    const key = [f.phone, f.email, f.gstin, f.company].join('|'); if (d.mkey === key) return;
    const r = await server('match', { card: { phone: f.phone, email: f.email, gstin: f.gstin, company: f.company } });
    if (!r.data) return; d.mkey = key; d.match = r.data;
    const el = $('#match'); if (el && route()[1] === d.id) el.innerHTML = matchNote(d);
  }, ms === undefined ? 900 : ms);
}

/* ---------- WhatsApp wording ---------- */
function caller(c) {
  if (c.id && !String(c.id).startsWith('out-') && c.owner) return { name: c.owner, branch: c.branch || A.rules.home };
  const rt = A.rules.byState ? A.rules.routes.find(r => r.state.toLowerCase() === String(c.state || '').trim().toLowerCase()) : null, u = rt && rt.owner ? A.team.find(t => t.id === rt.owner) : null;
  return { name: u ? u.name : A.me.name, branch: rt ? rt.branch : A.rules.home };
}
function msg(n, c) {
  const k = caller(c), list = c.interest || [];
  const lk = list.map(m => { const l = A.rules.links[m], u = l && (n === 1 ? l.cat : l.vid || l.cat); return u ? '\n' + m + (n === 1 || !l.vid ? ' catalogue: ' : ' video: ') + u : ''; }).join('');
  const map = { name: String(c.name || '').trim() || 'Sir/Madam', company: c.company || '', event: c.event && !/office|visit|no event/i.test(c.event) ? ' at ' + c.event : '',
    machines: list.length ? 'Sharing details of the ' + nice(list) + ' you asked about. ' : '', list: list.length ? nice(list) : 'machines you saw', me: String(k.name || '').trim().split(/\s+/)[0] || 'Our team', branch: k.branch, links: lk ? '\n' + lk : '' };
  return String(n === 1 ? A.rules.msg1 : A.rules.msg2).replace(/\{(\w+)\}/g, (m, t) => map[t] === undefined ? m : map[t]).replace(/[ \t]+\n/g, '\n').replace(/ {2,}/g, ' ').trim();
}
const waLink = (c, text) => { const m = mobile(c); return m ? 'https://wa.me/91' + m + (text ? '?text=' + encodeURIComponent(text) : '') : ''; };

/* ---------- screens ---------- */
function gate() {
  const box = (h, p, b) => `<div class="center"><h1>${h}</h1><p>${p}</p>${b || ''}</div>`;
  if (A.state === 'load') return box('Card Scan', 'Opening…');
  if (A.state === 'login') return box('Please sign in', 'Card Scan uses the same login as your other TL Pathak apps.', '<a class="btn b" href="../home/">Go to sign in</a>');
  if (A.state === 'off') return box('Not switched on yet', 'Card Scan is ready here, but its part is not in the Google script yet. Ask the administrator.', '<a class="btn" href="../home/">Back to apps</a>');
  return box('Could not open', esc(A.err || 'Check the internet connection.'), '<button class="btn b" data-act="retry">Try again</button> <a class="btn" href="../home/">Back to apps</a>');
}
const shown = () => A.out.map(o => Object.assign({}, o.card, { id: 'out-' + o.sid, waiting: true, at: o.at, by: A.me.name, owner: A.me.name, step: o.wa ? 1 : 0, wa: o.wa ? o.at : '', fu: '', status: 'New', interest: o.card.interest || [] })).concat(A.cards);
function rowHtml(c, sub) {
  const st = stateOf(c), l2 = [c.company, c.city].filter(Boolean).join(', '), l3 = sub || (c.interest || []).join(', ');
  const inner = `<span class="av">${esc(initials(c))}</span><span class="rg"><span class="t"><b>${esc(c.name || c.company || 'No name')}</b><span class="pill ${st[1]}">${st[0]}</span></span>${l2 ? `<small>${esc(l2)}</small>` : ''}<span class="l3"><span class="${esc(c.heat || '')}">${esc(c.heat || '')}</span>${c.heat && l3 ? ' · ' : ''}${esc(l3)}</span></span>`;
  return c.waiting ? `<button class="row" data-act="waitmsg">${inner}</button>` : `<a class="row" href="#/card/${esc(c.id)}">${inner}</a>`;
}
function draftRow(d) {
  const t = d.state === 'reading' ? 'Reading the card…' : d.state === 'wait' ? 'Will be read when the network is back' : d.state === 'fail' ? 'Needs your check' : 'Ready to check', f = d.fields || {};
  return `<a class="row" href="#/check/${esc(d.id)}"><span class="av">${d.front ? `<img src="${esc(d.front)}" alt="">` : ic('pen')}</span><span class="rg"><span class="t"><b>${esc(f.name || f.company || (d.kind === 'note' ? 'Note' : 'New card'))}</b><span class="pill a">To check</span></span><small>${t}</small></span></a>`;
}
function navHtml(on) {
  const due = A.cards.filter(isDue).length, a = (h, k, n, t, x) => `<a href="#/${h}" class="${on === k ? 'on' : ''}"${on === k ? ' aria-current="page"' : ''}>${ic(n)}${t}${x || ''}</a>`;
  return `<nav class="nav" aria-label="Card Scan">${a('', 'list', 'cards', 'Cards')}${a('fu', 'fu', 'clock', 'Follow-ups', due ? `<i>${due}</i>` : '')}<a href="#/scan" class="scan" aria-label="Scan a card">${ic('cam')}</a>${a('events', 'events', 'flag', 'Events')}${a('team', 'team', 'team', A.me.all ? 'Team' : 'My numbers')}</nav>`;
}
function vList() {
  const all = shown(), t = today(), q = A.q.toLowerCase().split(/\s+/).filter(Boolean);
  const n = { today: all.filter(c => istDay(c.at) === t).length, due: all.filter(isDue).length, quoted: all.filter(quoted).length, fresh: all.filter(c => stateOf(c)[0] === 'New').length, hot: all.filter(c => c.heat === 'Hot').length };
  let list = all.filter(c => A.flt === 'all' || (A.flt === 'today' && istDay(c.at) === t) || (A.flt === 'new' && stateOf(c)[0] === 'New') || (A.flt === 'due' && isDue(c)) || (A.flt === 'quoted' && quoted(c)) || (A.flt === 'hot' && c.heat === 'Hot'));
  if (q.length) list = list.filter(c => { const hay = [c.name, c.company, c.city, c.state, c.phone, (c.interest || []).join(' '), c.event, c.by].join(' ').toLowerCase(); return q.every(w => hay.indexOf(w) !== -1); });
  const chip = (k, label, cls) => `<button class="chip ${cls || ''}" data-act="flt" data-k="${k}" aria-pressed="${A.flt === k}">${label}</button>`;
  return `<header class="hd"><div class="r"><a class="sq" href="../home/" data-act="home" aria-label="Back to app home">${ic('home')}</a><div class="grow"><h1>Card Scan</h1><small>TL Pathak Group</small></div>
      <button class="evt" data-act="go" data-h="events">${ic('flag')}<span>${esc(A.event || 'No event')}</span></button></div>
    <div class="stats"><button data-act="flt" data-k="today"><b>${n.today}</b><span>Cards today</span></button><button data-act="flt" data-k="due"><b>${n.due}</b><span>Follow-up due</span></button><button data-act="flt" data-k="quoted"><b>${n.quoted}</b><span>Quotes made</span></button></div></header>
    <div class="pad grow"><label class="srch">${ic('search')}<input id="q" type="search" placeholder="Search name, company, city, machine" value="${esc(A.q)}" aria-label="Search cards"></label>
    <div class="chips">${chip('all', 'All ' + all.length)}${chip('new', 'New ' + n.fresh)}${chip('due', 'Due ' + n.due)}${chip('quoted', 'Quoted ' + n.quoted)}${chip('hot', 'Hot ' + n.hot, 'hot')}</div>
    ${!online() ? `<div class="note a">${ic('wifi')}<div>No network. You can keep scanning. Cards stay on this phone and go to the office sheet when the network is back.</div></div>` : ''}
    ${A.drafts.length ? `<div class="lbl">To check (${A.drafts.length})</div>${A.drafts.map(draftRow).join('')}<div class="lbl">Saved cards</div>` : ''}
    <div id="list" style="display:flex;flex-direction:column;gap:8px">${listHtml(list)}</div></div>${navHtml('list')}`;
}
const listHtml = list => list.length ? list.slice(0, 200).map(c => rowHtml(c)).join('') + (list.length > 200 ? `<p class="empty">Showing 200 of ${list.length}. Search to find older cards.</p>` : '') : `<p class="empty">${A.q || A.flt !== 'all' ? 'No card matches.' : 'No cards yet. Press the red button to scan the first one.'}</p>`;
function vFollow() {
  const mine = A.cards.filter(c => c.fu && c.step !== 9 && !quoted(c)), due = mine.filter(isDue).sort((a, b) => a.fu < b.fu ? -1 : 1), soon = mine.filter(c => !isDue(c)).sort((a, b) => a.fu < b.fu ? -1 : 1);
  const line = c => rowHtml(c, nextStep(c) + ' · ' + dueWord(c.fu));
  return `<header class="hw"><a class="sq" href="#/" aria-label="Back to cards">${ic('back')}</a><h1>Follow-ups</h1></header>
    <div class="pad grow"><div class="lbl">Due now (${due.length})</div>${due.length ? due.map(line).join('') : '<p class="empty">Nothing is due. Well done.</p>'}
    ${soon.length ? `<div class="lbl">Coming up</div>${soon.slice(0, 100).map(line).join('')}` : ''}</div>${navHtml('fu')}`;
}
function vScan(r) {
  const back = r[1] === 'back' && draft(r[2]), side = back ? 'back' : A.side;
  const vf = A.cam === 'on' ? '<video id="vid" autoplay playsinline muted></video>' : `<p>${A.cam === 'no' ? 'The live camera is not open here. Press the red button to take the photo with the phone camera.' : 'Opening the camera…'}</p>`;
  const way = (act, icon, bg, fg, b, s) => `<button class="way" data-act="${act}"><span class="i" style="background:${bg};color:${fg}">${ic(icon)}</span><span><b>${b}</b><span>${s}</span></span></button>`;
  return `<header class="hw"><a class="sq" href="${back ? '#/check/' + esc(r[2]) : '#/'}" aria-label="Back">${ic('back')}</a><h1>${back ? 'Back side of the card' : 'Scan a card'}</h1><button class="evt t" data-act="go" data-h="events"><span>${esc(A.event || 'No event')}</span></button></header>
    <div class="cam"><div>${side === 'back' ? 'Now the back side of the same card' : 'Keep the card inside the frame'}</div><div class="vf">${vf}</div>
      ${back ? '' : `<div class="seg"><button data-act="side" data-s="front" aria-pressed="${side === 'front'}">Front</button><button data-act="side" data-s="back" aria-pressed="${side === 'back'}">Back side</button></div>`}</div>
    <div class="shoot"><button class="s" data-act="gallery">${ic('img')}Gallery</button><button class="go" data-act="shoot" aria-label="Take photo"></button>
      ${back ? '<span class="s"></span>' : `<button class="s" data-act="many" aria-pressed="${A.many}">${ic('many')}${A.many ? 'Many cards: on' : 'Many cards'}</button>`}</div>
    ${back ? '' : `<div class="pad grow"><div class="lbl">Other ways to add a card</div>
      ${way('gallery', 'wa', 'var(--grnt)', 'var(--grn)', 'Card photo received on WhatsApp', 'Pick it from the gallery. It is read the same way.')}
      ${way('notepic', 'note', 'var(--bluet)', 'var(--blue)', 'Handwritten note or enquiry slip', 'Photo of a rough note. Kept with the contact for the quote.')}
      ${way('typed', 'pen', '#F0F2F6', 'var(--ink)', 'No card? Type it', 'Name and mobile are enough to start.')}
      <div class="note a">${ic('wifi')}<div>No network at the stall? Cards stay safe on this phone and go to the office sheet when the network is back.</div></div></div>`}`;
}
const readNote = d => {
  const n = (d.unsure || []).length, by = d.reader === 'gemini' ? 'Read by Google AI.' : d.reader === 'google' ? "Read by Google's text reader." : '';
  const t = d.state === 'reading' || d.state === 'new' ? ['b', 'clock', 'Reading the card… You can start typing, nothing you type is lost.'] : d.state === 'wait' ? ['a', 'wifi', 'No network. The card will be read when the network is back. You can type the name and mobile now and save.']
    : d.state === 'fail' ? ['r', 'warn', esc(d.note || 'The card could not be read. Please type the details.')] : d.front && d.kind !== 'note' ? [n ? 'a' : 'b', n ? 'warn' : 'okc', `${by} ${n ? n + (n === 1 ? ' box is' : ' boxes are') + ' marked. Please check ' + (n === 1 ? 'it' : 'them') + ' against the card.' : 'Have a quick look before saving.'}`] : null;
  return t ? `<div class="note ${t[0]}" id="rdnote">${ic(t[1])}<div>${t[2]}${DEMO && d.state === 'ready' && d.front ? ' <b>Try-out copy: this is a sample reading, not your photo.</b>' : ''}</div></div>` : '<div id="rdnote" hidden></div>';
};
function matchNote(d) {
  const m = d.match; if (!m) return '';
  let h = '';
  if (m.client) h += `<div class="note g">${ic('okc')}<div><b>Old client found.</b> ${esc(m.client.name)} is already in the client list${m.quotes ? ' with ' + m.quotes + (m.quotes === 1 ? ' quote' : ' quotes') : ''} (matched by ${esc(m.client.by)}). This person is added under the same company, no duplicate.</div></div>`;
  if (m.card) h += `<div class="note a">${ic('warn')}<div><b>This card may already be scanned.</b> ${esc(m.card.name)} was saved by ${esc(m.card.by || 'the team')} on ${esc(dayName(m.card.at))}${m.card.event ? ' at ' + esc(m.card.event) : ''}.</div></div>`;
  return h;
}
// One form for a new card (draft) and for editing a saved one.
function formHtml(d) {
  const f = d.fields, un = d.unsure || [];
  const box = (k, label, type, wide, extra) => `<label class="${wide ? 'w ' : ''}${un.indexOf(k) !== -1 ? 'chk' : ''}">${label}${un.indexOf(k) !== -1 ? ' · please check' : ''}<input class="in" data-f="${k}" type="${type || 'text'}" value="${esc(f[k] || '')}" autocomplete="off"${extra || ''}></label>`;
  const picks = (d.interest || []).concat(A.rules.machines.filter(m => (d.interest || []).indexOf(m) === -1).slice(0, Math.max(0, 6 - (d.interest || []).length)));
  const evs = [''].concat(A.rules.events.filter(e => e.on).map(e => e.name)); if (d.event && evs.indexOf(d.event) === -1) evs.push(d.event);
  return `<div class="fm">${box('name', 'Name')}${box('designation', 'Designation')}${box('company', 'Company', 'text', true)}${box('phone', 'Mobile', 'tel')}${box('email', 'Email', 'email')}
      ${box('city', 'City')}${box('state', 'State', 'text', false, ' list="states"')}${box('gstin', 'GSTIN', 'text', true)}${box('address', 'Address', 'text', true)}</div>
    <datalist id="states">${STATES.map(s => `<option value="${s}">`).join('')}</datalist>
    <div class="f1">Machines they asked about<div class="chips">${picks.map(m => `<button type="button" class="chip" data-act="mch" data-m="${esc(m)}" aria-pressed="${(d.interest || []).indexOf(m) !== -1}">${esc(m)}</button>`).join('')}<button type="button" class="chip add" data-act="mchmore">+ More machines</button></div></div>
    <div class="box"><div style="display:flex;gap:12px;align-items:flex-start"><button type="button" class="mic${A.rec ? ' on' : ''}" id="mic" data-act="mic" aria-label="${A.rec ? 'Stop recording' : 'Record a voice note'}">${ic('mic')}</button>
      <label class="f1 grow">Voice note or typed note<textarea class="in" rows="3" data-f="voice" placeholder="Press the red button and speak, or type here">${esc(d.voice || '')}</textarea></label></div>
      ${A.reader === 'gemini' ? '' : `<label class="f1">Language you speak in<select class="in" id="lang"><option value="hi-IN">Hindi</option><option value="bn-IN">Bengali</option><option value="or-IN">Odia</option><option value="en-IN">English</option></select></label>`}</div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><span class="f1">How serious?</span><div class="chips">${['Hot', 'Warm', 'Cold'].map(h => `<button type="button" class="chip${h === 'Hot' ? ' hot' : ''}" data-act="heat" data-h="${h}" aria-pressed="${d.heat === h}">${h}</button>`).join('')}</div></div>
    <label class="f1">Met at<select class="in" data-f="event">${evs.map(e => `<option value="${esc(e)}"${e === (d.event || '') ? ' selected' : ''}>${esc(e || 'No event (office or visit)')}</option>`).join('')}</select></label>`;
}
function vCheck(r) {
  const d = draft(r[1]);
  if (!d) return `<div class="center"><h1>Already saved</h1><p>This card is not waiting for a check any more.</p><a class="btn b" href="#/">Back to cards</a></div>`;
  return `<header class="hw"><a class="sq" href="#/" aria-label="Back to cards">${ic('back')}</a><h1>Check and save</h1><button class="lk d" data-act="discard">Discard</button></header>
    <div class="pad grow">${readNote(d)}<div id="match" style="display:flex;flex-direction:column;gap:8px">${matchNote(d)}</div>
    ${d.front ? `<div class="thumbs"><img src="${esc(d.front)}" alt="Front of the card">${d.back ? `<img src="${esc(d.back)}" alt="Back of the card">` : d.kind === 'note' ? '' : `<a class="ph" href="#/scan/back/${esc(d.id)}">+ Back side</a>`}<span>${d.kind === 'note' ? 'The note photo is kept with the contact.' : d.back ? 'Front and back kept.' : 'GSTIN or address on the back? Add it.'}</span></div>` : ''}
    ${formHtml(d)}</div>
    <div class="foot"><button class="btn${A.rules.autoWa ? '' : ' b x'}" data-act="save">${A.rules.autoWa ? 'Save only' : 'Save'}</button>${A.rules.autoWa ? `<button class="btn g x" data-act="savewa">${ic('wa')}Save and send WhatsApp</button>` : ''}</div>`;
}
function vEdit(r) {
  const c = A.cards.find(x => x.id === r[1]);
  if (!c) return vCard(r);
  if (!A.E || A.E.id !== c.id) { A.E = { id: c.id, fields: {}, unsure: [], interest: c.interest.slice(), voice: c.voice, heat: c.heat || 'Warm', event: c.event }; ['name', 'designation', 'company', 'phone', 'email', 'city', 'state', 'gstin', 'address'].forEach(k => { A.E.fields[k] = c[k] || ''; }); }
  return `<header class="hw"><a class="sq" href="#/card/${esc(c.id)}" aria-label="Back to the card">${ic('back')}</a><h1>Edit details</h1></header><div class="pad grow">${formHtml(A.E)}
    ${A.me.admin ? `<label class="f1">Given to<select class="in" id="owner">${A.team.map(u => `<option value="${esc(u.id)}"${u.id === c.ownerId ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>` : ''}</div>
    <div class="foot"><a class="btn" href="#/card/${esc(c.id)}">Cancel</a><button class="btn b x" data-act="editsave">Save changes</button></div>`;
}
function vCard(r) {
  const c = A.cards.find(x => x.id === r[1]);
  if (!c) return `<div class="center"><h1>Card not found</h1><p>It may have been deleted, or it belongs to someone else.</p><a class="btn b" href="#/">Back to cards</a></div>`;
  const m = mobile(c), k = caller(c), s = c.step, done = n => s >= n && s !== 9;
  const step = (n, title, body) => `<div class="step ${done(n) ? 'd' : s === n - 1 ? 'n' : ''}"><i>${done(n) ? ic('ok') : ''}</i><div class="g"><b>${title}</b>${body}</div></div>`;
  const plan = s === 9 ? `<div class="note g">${ic('okc')}<div>The client replied. Reminders are stopped.</div></div>`
    : step(1, 'Thank-you message', done(1) ? ` · opened in WhatsApp ${esc(when(c.wa))}` : ' · not sent yet')
    + step(2, 'Call the client', done(2) ? ' · done' : s === 1 ? ` · ${esc(dueWord(c.fu))}<div style="margin-top:6px"><button class="btn sm b" data-act="called">Call done</button></div>` : ' · 2 days after the message')
    + step(3, 'Second WhatsApp', done(3) ? ' · sent' : s === 2 ? ` · ${esc(dueWord(c.fu))}<div style="margin-top:6px"><button class="btn sm g" data-act="wa2"${m ? '' : ' disabled'}>${ic('wa')}Send second message</button></div>` : ' · after the call, if no order yet');
  return `<header class="hd"><div class="r"><a class="sq" href="#/" aria-label="Back to cards">${ic('back')}</a><div class="grow" style="min-width:0"><h1>${esc(c.name || c.company || 'No name')}</h1><small>${esc([c.designation, [c.company, c.city].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</small></div></div>
      <div class="tags">${c.heat ? `<span class="w">${esc(c.heat)}</span>` : ''}${c.event ? `<span>${esc(c.event)}</span>` : ''}${c.known ? `<span>Old client${esc(c.known.indexOf(' · ') !== -1 ? ' · ' + c.known.split(' · ')[1] : '')}</span>` : ''}${quoted(c) ? `<span>Quoted${c.quoteNo ? ' · ' + esc(c.quoteNo) : ''}</span>` : ''}<span>Scanned by ${esc(c.by)}</span></div></header>
    <div class="pad grow"><div class="acts"><a ${m ? `href="tel:+91${m}"` : 'class="off"'}>${ic('phone')}Call</a><a class="wa${m ? '' : ' off'}" ${m ? `href="${esc(waLink(c))}" target="_blank" rel="noopener"` : ''}>${ic('wa')}WhatsApp</a><button data-act="vcf">${ic('user')}Save to phone</button><button data-act="photo"${c.pic ? '' : ' disabled'}>${ic('cards')}See card</button></div>
      ${!m ? `<div class="note a">${ic('warn')}<div>No mobile number on this card, so WhatsApp and calling are off. Add it under Edit details.</div></div>` : ''}
      <div class="box"><h2>${c.wa ? 'WhatsApp opened for the client' : 'Thank-you message'}<small>${c.wa ? esc(when(c.wa)) : 'Not sent yet'}</small></h2><div class="bub">${esc(msg(1, c))}</div>
        ${c.wa || !m ? '' : `<button class="btn g" data-act="wa1">${ic('wa')}Send on WhatsApp</button>`}</div>
      <div class="box"><h2>Follow-up plan<small>Stops when the client replies</small></h2>${plan}
        ${s === 1 || s === 2 ? '<div style="display:flex;gap:4px;flex-wrap:wrap"><button class="lk" data-act="replied">Client replied, stop reminders</button><button class="lk" data-act="later">Remind me tomorrow</button></div>' : ''}</div>
      ${c.voice ? `<div class="box"><h2>Note</h2><div style="font-size:13.5px;line-height:1.45">${esc(c.voice)}</div></div>` : ''}
      ${(c.interest || []).length ? `<div class="f1">Machines asked about<div class="chips">${c.interest.map(x => `<span class="chip" style="display:inline-flex;align-items:center">${esc(x)}</span>`).join('')}</div></div>` : ''}
      <div class="note b">${ic('link')}<div><b>In the Sales app already.</b> This card is a lead there${c.company ? ' under ' + esc(c.company) : ''}, given to ${esc(c.owner || c.by)}${k.branch && c.state ? ' (' + esc(c.branch || k.branch) + ') because the card says ' + esc(c.state) : ''}.</div></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap"><a class="lk" href="#/edit/${esc(c.id)}" style="display:inline-flex;align-items:center;text-decoration:none">Edit details</a>${A.me.admin || c.byId === A.me.id ? '<button class="lk d" data-act="del">Delete this card</button>' : ''}</div></div>
    <div class="foot" style="flex-direction:column;gap:6px"><button class="btn r" data-act="quote">${ic('doc')}${quoted(c) ? 'Make another quote in Sales app' : 'Make quote in Sales app'}</button><div style="font-size:12px;color:var(--mute);text-align:center">Client${(c.interest || []).length ? ' and machines are' : ' details are'} filled in for you</div></div>`;
}
function vEvents() {
  const evs = A.rules.events.filter(e => e.on), row = (name, sub) => `<div class="row" style="align-items:center"><span class="rg"><b>${esc(name || 'No event')}</b><small>${sub}</small></span>${(A.event || '') === name ? '<span class="pill g">Using now</span>' : `<button class="btn sm" data-act="evuse" data-n="${esc(name)}">Use</button>`}${A.me.admin && name ? `<button class="lk d" data-act="evoff" data-n="${esc(name)}">Remove</button>` : ''}</div>`;
  const count = n => { const k = A.cards.filter(c => (c.event || '') === n).length; return k + (k === 1 ? ' card' : ' cards'); };
  return `<header class="hw"><a class="sq" href="#/" aria-label="Back to cards">${ic('back')}</a><h1>Events</h1></header>
    <div class="pad grow"><div class="note b">${ic('flag')}<div>Pick where you are today. Every card you scan is marked with it, on this phone only.</div></div>
    ${row('', 'Office, factory or client visit · ' + count(''))}${evs.map(e => row(e.name, count(e.name))).join('')}
    ${A.me.admin ? `<div class="box"><h2>Add an event</h2><label class="f1">Name of the exhibition or meet<input class="in" id="evname" maxlength="60" placeholder="e.g. IMTEX Bhubaneswar 2027"></label><button class="btn b" data-act="evadd">Add event</button></div>` : ''}</div>${navHtml('events')}`;
}
function vTeam() {
  const ev = A.scope === 'event' && A.event ? A.event : '', list = A.cards.filter(c => !ev || c.event === ev), n = list.length, cnt = f => list.filter(f).length;
  const calls = list.filter(c => c.step === 1 && isDue(c)), noMob = cnt(c => !mobile(c));
  const people = {}; list.forEach(c => { const p = people[c.by] = people[c.by] || { name: c.by, n: 0, hot: 0, wa: 0, calls: 0, q: 0 }; p.n++; if (c.heat === 'Hot') p.hot++; if (c.wa) p.wa++; if (quoted(c)) p.q++; });
  calls.forEach(c => { const p = Object.values(people).find(x => x.name === c.owner); if (p) p.calls++; });
  const mach = {}; list.forEach(c => (c.interest || []).forEach(m => { mach[m] = (mach[m] || 0) + 1; }));
  const top = Object.keys(mach).sort((a, b) => mach[b] - mach[a]).slice(0, 8), max = top.length ? mach[top[0]] : 1, R = A.rules;
  const tg = (k, on) => `<button class="tg${on ? ' on' : ''}" data-act="tog" data-k="${k}" aria-pressed="${on}">${on ? 'On' : 'Off'}</button>`, set = (b, s, ctl) => `<div class="set"><div><b>${b}</b><small>${s}</small></div>${ctl}</div>`;
  return `<header class="hd"><div class="r" style="flex-wrap:wrap"><a class="sq" href="#/" aria-label="Back to cards">${ic('back')}</a><div class="grow"><h1>${A.me.all ? 'Team' : 'My numbers'}</h1><small>Card Scan</small></div>
      ${A.event ? `<button class="evt" data-act="scope">${ic('flag')}<span>${ev ? esc(ev) : 'All cards'}</span></button>` : ''}<button class="evt" data-act="csv" style="color:var(--ink)"><span>Download Excel</span></button></div></header>
    <div class="pad grow"><div class="kpi"><div><small>Cards scanned</small><b>${n}</b><span>${cnt(c => c.heat === 'Hot')} hot · ${cnt(c => c.heat === 'Warm')} warm · ${cnt(c => c.heat === 'Cold')} cold</span></div>
      <div><small>WhatsApp sent</small><b>${cnt(c => !!c.wa)} <span style="font-size:14px;font-weight:600">of ${n}</span></b><span>${noMob} ${noMob === 1 ? 'card has' : 'cards have'} no mobile number</span></div>
      <div><small>Follow-up calls pending</small><b class="${calls.length ? 'bad' : ''}">${calls.length}</b><span>${calls.filter(c => c.heat === 'Hot').length} of them are hot leads</span></div>
      <div><small>Quotes made from cards</small><b>${cnt(quoted)}</b><span>Made in the Sales app</span></div></div>
    <div class="cols"><div class="m"><div class="box"><h2>${A.me.all ? 'Team' : 'You'}${ev ? ' at ' + esc(ev) : ''}</h2><div class="tw"><table><thead><tr><th scope="col">Person</th><th scope="col">Cards</th><th scope="col">Hot</th><th scope="col">WhatsApp sent</th><th scope="col">Calls pending</th><th scope="col">Quotes</th></tr></thead>
        <tbody>${Object.values(people).sort((a, b) => b.n - a.n).map(p => `<tr><th scope="row">${esc(p.name)}</th><td>${p.n}</td><td>${p.hot}</td><td>${p.wa}</td><td${p.calls ? ' style="color:var(--redd);font-weight:700"' : ''}>${p.calls}</td><td>${p.q}</td></tr>`).join('') || '<tr><th scope="row">No cards yet</th><td></td><td></td><td></td><td></td><td></td></tr>'}</tbody></table></div></div>
      <div class="box"><h2>Machines asked about most</h2>${top.length ? top.map(m => `<div class="bar"><span>${esc(m)}</span><div><i style="width:${Math.round(mach[m] / max * 100)}%"></i></div><b>${mach[m]}</b></div>`).join('') : '<p class="empty">Tick the machines on each card to see this.</p>'}</div></div>
    ${A.me.admin ? `<div class="s box"><h2>Settings</h2>
      ${set('WhatsApp on save', 'Shows the "Save and send WhatsApp" button', tg('autoWa', R.autoWa))}${set('Give lead by state', esc(R.routes.slice(0, 2).map(x => x.state + ' to ' + x.branch).join(', ')) + (R.routes.length > 2 ? ' and so on' : ''), tg('byState', R.byState))}
      ${set('Old client check', 'Matches mobile, email, GSTIN and company with the client list', tg('dedupe', R.dedupe))}
      ${set('State to branch and person', R.routes.length + ' states set. Others go to ' + esc(R.home), '<button class="tg" data-act="routes">Edit</button>')}
      ${set('Message wording', 'Thank-you message and second message', '<button class="tg" data-act="wording">Edit</button>')}
      ${set('Machines and links', R.machines.length + ' machines · ' + Object.keys(R.links).length + ' with a catalogue or video link', '<button class="tg" data-act="machines">Edit</button>')}
      ${set('Events', esc(A.rules.events.filter(e => e.on).map(e => e.name).join(', ') || 'None added yet'), '<a class="tg" href="#/events" style="display:inline-flex;align-items:center;text-decoration:none;color:var(--ink)">Open</a>')}
      ${set('Who sees all cards', 'Admin and people ticked "see all quotes". Others see cards they scanned or were given.', '<a class="tg" href="../home/#/settings/users" data-act="home" style="display:inline-flex;align-items:center;text-decoration:none;color:var(--ink)">Users</a>')}
      ${set('Card reader', A.reader === 'gemini' ? 'Google AI (Gemini) is on' : A.reader === 'google' ? "Google's text reader. Add the Gemini key in the script for better reading." : 'Not set up in the Google script yet', `<span class="pill ${A.reader === 'gemini' ? 'g' : 'a'}">${A.reader === 'gemini' ? 'AI on' : 'Basic'}</span>`)}
      ${A.use ? set('Google AI use this month', A.use.reads + (A.use.reads === 1 ? ' card read' : ' cards read') + ' · ' + A.use.voice + (A.use.voice === 1 ? ' voice note' : ' voice notes') + (A.use.people.length ? '. ' + esc(A.use.people.slice(0, 6).map(p => p.name + ' ' + (p.reads + p.voice)).join(', ')) : '') + '. Day by day in the "Card Usage" tab of the sheet.', `<span class="pill n">${Math.round((A.use.tokensIn + A.use.tokensOut) / 1000)}k tokens</span>`) : ''}</div>` : ''}</div></div>${navHtml('team')}`;
}
function render() {
  const app = $('#app'), r = route(), k = r[0] || '';
  if (k !== 'scan') camStop();
  if (k !== 'check' && k !== 'edit') voiceStop();
  if (k !== 'edit') A.E = null;
  app.className = k === 'team' && A.state === 'ok' ? 'wide' : '';
  if (A.state !== 'ok') { app.innerHTML = gate(); return; }
  const v = { '': vList, fu: vFollow, scan: vScan, check: vCheck, card: vCard, edit: vEdit, events: vEvents, team: vTeam }[k] || vList;
  const oldVid = k === 'scan' ? $('#vid') : null;      // keep the running camera picture when the scan screen is redrawn
  app.innerHTML = (DEMO ? '<div class="demo">Try-out copy with sample data. Nothing here is saved or sent.</div>' : '') + v(r);
  if (k === 'scan') {
    const nv = $('#vid');
    if (nv && oldVid && A.stream && oldVid.srcObject === A.stream) { nv.replaceWith(oldVid); oldVid.play().catch(() => {}); }
    else if (nv && A.stream) nv.srcObject = A.stream;
    else if (!A.cam) camStart();
  }
  const lang = $('#lang'); if (lang) lang.value = LS.get('tlp_cards_lang') || 'hi-IN';
}

/* ---------- camera ---------- */
async function camStart() {
  if (A.stream || A.cam === 'no') return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { A.cam = 'no'; return render(); }
  A.cam = 'wait';
  try { A.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); A.cam = 'on'; } catch (e) { A.cam = 'no'; }
  if (route()[0] === 'scan') render(); else camStop();
}
function camStop() { if (A.stream) { A.stream.getTracks().forEach(t => t.stop()); A.stream = null; } if (A.cam !== 'no') A.cam = ''; }
function pickFile(camera, many) { const p = $('#pick'); p.value = ''; if (camera) p.setAttribute('capture', 'environment'); else p.removeAttribute('capture'); p.multiple = !!many; p.click(); }
async function onPhoto(img) {
  const r = route(), backFor = r[0] === 'scan' && r[1] === 'back' ? r[2] : A.side === 'back' ? A.last : '';
  if (r[0] === 'scan' && r[1] === 'back' || A.side === 'back') {
    const d = draft(backFor);
    if (!d) { A.side = 'front'; toast('Take the front side first.'); return render(); }
    d.back = img; d.state = 'new'; d.mkey = ''; await Store.put('drafts', d); A.side = 'front';
    if (r[1] === 'back' || !A.many) { go('check/' + d.id); readDraft(d); } else { toast('Back side added. Take the next card.'); document.querySelectorAll('[data-act=side]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === 'front'))); readDraft(d); }
    return;
  }
  const d = { id: uid(), at: new Date().toISOString(), front: img, back: '', event: A.event, state: 'new', fields: {}, unsure: [], interest: [], voice: '', notes: '', heat: 'Warm', kind: A.kind };
  A.kind = 'card'; A.drafts.unshift(d); A.last = d.id;
  if (!(await Store.put('drafts', d))) toast('This phone is low on space. Check and save this card now.', true);
  if (A.many && d.kind === 'card' && r[0] === 'scan') { toast('Card kept (' + A.drafts.length + ' to check). Take the next one.'); readDraft(d); } else { go('check/' + d.id); readDraft(d); }
}
function shoot() {
  const v = $('#vid');
  if (A.cam === 'on' && v && v.videoWidth) { const k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return onPhoto(c.toDataURL('image/jpeg', 0.85)); }
  if (A.cam === 'on' || A.cam === 'wait') return toast('The camera is starting. Press again in a moment.');
  pickFile(true, false);
}

/* ---------- voice note ---------- */
function micPaint() { const b = $('#mic'); if (b) { b.classList.toggle('on', !!A.rec); b.setAttribute('aria-label', A.rec ? 'Stop recording' : 'Record a voice note'); } }
function voiceStop() { if (A.rec) { try { A.rec.stop(); } catch (e) {} clearTimeout(A.rec.t); A.rec = null; micPaint(); } }
function addVoice(d, text) { text = String(text || '').trim(); if (!text) return; d.voice = (d.voice ? d.voice.trim() + ' ' : '') + text; const el = document.querySelector('[data-f=voice]'); if (el) el.value = d.voice; if (d !== A.E) Store.put('drafts', d); }
async function voice(d) {
  if (A.rec) return voiceStop();
  if (DEMO) { busy(1); const r = await server('voice', { audio: 'QUJD', mime: 'audio/webm' }); busy(-1); if (r.data) { addVoice(d, r.data.text); toast('Try-out copy: a sample note was typed out.'); } return; }
  if (A.reader === 'gemini' && online() && navigator.mediaDevices && window.MediaRecorder) {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true }), mr = new MediaRecorder(st), chunks = [];
      mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      mr.onstop = async () => {
        st.getTracks().forEach(t => t.stop()); A.rec = null; micPaint();
        const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' }); if (blob.size < 800) return;
        busy(1); const r = await server('voice', { audio: await blobB64(blob), mime: (blob.type || 'audio/webm').split(';')[0] }); busy(-1);
        if (r.data && r.data.text) addVoice(d, r.data.text); else toast(r.net ? 'No network. Please type the note.' : 'The voice note could not be typed out. Please type it.', true);
      };
      mr.start(); A.rec = { stop: () => { if (mr.state !== 'inactive') mr.stop(); }, t: setTimeout(() => { if (mr.state !== 'inactive') mr.stop(); }, 45000) }; micPaint(); toast('Recording. Press the button again to stop.'); return;
    } catch (e) { /* no microphone permission: try the phone's own voice typing */ }
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    try {
      const sr = new SR(); sr.lang = LS.get('tlp_cards_lang') || 'hi-IN'; sr.continuous = true; sr.interimResults = false;
      sr.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) addVoice(d, e.results[i][0].transcript); };
      sr.onend = () => { A.rec = null; micPaint(); }; sr.onerror = () => { A.rec = null; micPaint(); };
      sr.start(); A.rec = { stop: () => sr.stop(), t: 0 }; micPaint(); toast('Listening. Press the button again to stop.'); return;
    } catch (e) {}
  }
  toast('Voice typing does not work on this phone. Please type the note.'); const el = document.querySelector('[data-f=voice]'); if (el) el.focus();
}

/* ---------- dialogs ---------- */
function dlg(title, body, foot) { const d = $('#dlg'); d.innerHTML = `<div class="dh"><h2>${title}</h2><button class="sq" style="background:var(--bg);color:var(--ink)" data-act="dclose" aria-label="Close">${ic('x')}</button></div><div class="db">${body}</div>${foot ? `<div class="df">${foot}</div>` : ''}`; if (!d.open) d.showModal(); }
const dclose = () => { const d = $('#dlg'); if (d.open) d.close(); d.innerHTML = ''; if (A.ask) { const f = A.ask; A.ask = null; f(false); } };
function ask(text, yes) { return new Promise(res => { dlg('Please confirm', `<p style="font-size:15px;line-height:1.5">${esc(text)}</p>`, `<button class="btn" data-act="dclose">Cancel</button><button class="btn r" data-act="askyes">${esc(yes)}</button>`); A.ask = res; }); }
const form = () => route()[0] === 'edit' ? A.E : draft(route()[1]);
function machinesDlg() {
  const d = form(); if (!d) return;
  const all = A.rules.machines.concat((d.interest || []).filter(m => A.rules.machines.indexOf(m) === -1));
  dlg('Machines they asked about', `<div class="chips">${all.map(m => `<button type="button" class="chip" data-act="mch" data-m="${esc(m)}" aria-pressed="${(d.interest || []).indexOf(m) !== -1}">${esc(m)}</button>`).join('')}</div>
    <label class="f1">Any other machine<input class="in" id="other" maxlength="40" placeholder="Type the machine and press Add"></label>`, '<button class="btn" data-act="mchadd">Add</button><button class="btn b" data-act="mchdone">Done</button>');
}
async function photoDlg(c) {
  dlg('Card of ' + esc(c.name || c.company || ''), '<p class="empty">Opening the picture…</p>');
  const get = async side => { const key = c.id + side; if (!A.pics[key]) { const r = await server('photo', { id: c.id, side }); if (!r.data) return r.error; A.pics[key] = 'data:' + (r.data.mime || 'image/jpeg') + ';base64,' + r.data.b64; } return ''; };
  const e1 = await get('front'), e2 = c.back ? await get('back') : 'none';
  if (!$('#dlg').open) return;
  dlg('Card of ' + esc(c.name || c.company || ''), e1 ? `<p class="empty">${esc(e1)}</p>` : `<img src="${esc(A.pics[c.id + 'front'])}" alt="Front of the card">${!e2 ? `<img src="${esc(A.pics[c.id + 'back'])}" alt="Back of the card">` : ''}`);
}
function wordingDlg() {
  dlg('Message wording', `<div class="note b">${ic('note')}<div>These words are filled in for each card: <b>{name}</b> person, <b>{event}</b> exhibition, <b>{machines}</b> machines line, <b>{list}</b> machine names, <b>{me}</b> who will call, <b>{branch}</b> branch, <b>{links}</b> catalogue or video links.</div></div>
    <label class="f1">Thank-you message (sent on saving)<textarea class="in" id="m1" rows="6" maxlength="900">${esc(A.rules.msg1)}</textarea></label><label class="f1">Second message (after the call)<textarea class="in" id="m2" rows="5" maxlength="900">${esc(A.rules.msg2)}</textarea></label>`,
    '<button class="btn" data-act="wordreset">Use the standard words</button><button class="btn b" data-act="wordsave">Save</button>');
}
function routesDlg() {
  const row = (x, i) => `<div class="fm" data-rt="${i}" style="grid-template-columns:1.2fr 1fr 1fr;align-items:end"><label>State<input class="in" data-r="state" list="states" value="${esc(x.state)}"></label><label>Branch<input class="in" data-r="branch" value="${esc(x.branch)}"></label><label>Person<select class="in" data-r="owner"><option value="">Who scanned it</option>${A.team.map(u => `<option value="${esc(u.id)}"${u.id === x.owner ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label></div>`;
  dlg('State to branch and person', `<div class="note b">${ic('flag')}<div>A card from the state goes to that branch and that person. Leave the state blank to remove a line.</div></div><datalist id="states">${STATES.map(s => `<option value="${s}">`).join('')}</datalist>
    <div id="rts" style="display:flex;flex-direction:column;gap:10px">${A.rules.routes.concat([{ state: '', branch: '', owner: '' }, { state: '', branch: '', owner: '' }]).map(row).join('')}</div>
    <label class="f1">Branch for every other state<input class="in" id="rhome" value="${esc(A.rules.home)}"></label>`, '<button class="btn b" data-act="routesave">Save</button>');
}
function machinesSetDlg() {
  const L = A.rules.links;
  dlg('Machines and links', `<label class="f1">Machine list, one per line (these are the buttons on every card)<textarea class="in" id="mlist" rows="7">${esc(A.rules.machines.join('\n'))}</textarea></label>
    <div class="note b">${ic('link')}<div>Paste a catalogue link and a video link for a machine. They go into the WhatsApp message by themselves. Links must start with https://</div></div>
    ${A.rules.machines.map((m, i) => `<div class="f1" data-ml="${esc(m)}"><b style="color:var(--ink);font-size:13.5px">${esc(m)}</b><input class="in" data-l="cat" type="url" placeholder="Catalogue link" value="${esc((L[m] || {}).cat || '')}" aria-label="Catalogue link for ${esc(m)}"><input class="in" data-l="vid" type="url" placeholder="Video link" value="${esc((L[m] || {}).vid || '')}" aria-label="Video link for ${esc(m)}"></div>`).join('')}`, '<button class="btn b" data-act="machsave">Save</button>');
}
function csv() {
  const ev = A.scope === 'event' && A.event ? A.event : '', list = A.cards.filter(c => !ev || c.event === ev);
  const head = ['Date', 'Event', 'Name', 'Designation', 'Company', 'Mobile', 'Email', 'City', 'State', 'GSTIN', 'Address', 'Machines', 'Heat', 'Note', 'Status', 'WhatsApp sent', 'Follow-up date', 'Scanned by', 'Given to', 'Branch', 'Quote no'];
  const cell = v => { let s = String(v === null || v === undefined ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = list.map(c => [istDay(c.at), c.event, c.name, c.designation, c.company, c.phone, c.email, c.city, c.state, c.gstin, c.address, (c.interest || []).join(', '), c.heat, c.voice, stateOf(c)[0], c.wa ? istDay(c.wa) : '', c.fu, c.by, c.owner, c.branch, c.quoteNo].map(cell).join(','));
  const ok = download(new Blob(['\ufeff' + head.map(cell).join(',') + '\r\n' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'Card Scan ' + (ev || 'all cards') + ' ' + today() + '.csv');
  toast(ok ? list.length + ' cards downloaded. The file opens in Excel.' : 'Try-out copy: in the live app an Excel file with these ' + list.length + ' cards is downloaded.');
}
function vcf(c) {
  const v = s => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\r?\n/g, ' '), tel = String(c.phone || '').split(/[,;\/]+/).map(digits).filter(d => d.length >= 8);
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + v(c.name || c.company) + ';;;;', 'FN:' + v(c.name || c.company), c.company ? 'ORG:' + v(c.company) : '', c.designation ? 'TITLE:' + v(c.designation) : ''].concat(tel.map(d => 'TEL;TYPE=' + (d.length === 10 && /^[6-9]/.test(d) ? 'CELL:+91' : 'WORK:') + d),
    [c.email ? 'EMAIL:' + v(c.email) : '', 'ADR;TYPE=WORK:;;' + v(c.address) + ';' + v(c.city) + ';' + v(c.state) + ';;India', 'NOTE:' + v(['TL Pathak Card Scan', c.event ? 'met at ' + c.event : '', (c.interest || []).length ? 'asked about ' + c.interest.join(', ') : ''].filter(Boolean).join(' - ')), 'END:VCARD']).filter(Boolean);
  const ok = download(new Blob([lines.join('\r\n')], { type: 'text/vcard' }), String(c.name || c.company || 'contact').replace(/[^\w .-]+/g, ' ').trim() + '.vcf');
  toast(ok ? 'Open the downloaded file to add the contact.' : 'Try-out copy: in the live app the contact file is downloaded to the phone.');
}

/* ---------- saving a checked card ---------- */
async function saveCard(d, wa) {
  const f = d.fields;
  if (!f.name && !f.company && !f.phone && !d.front) return toast('Enter at least a name, a company or a mobile number.', true);
  voiceStop(); clearTimeout(keepT); clearTimeout(A.mt);
  const card = Object.assign({}, f, { sid: d.id, kind: d.kind, interest: d.interest || [], voice: d.voice || '', notes: d.notes || '', heat: d.heat, event: d.event || '', raw_text: d.text || '' });
  let sent = false;
  if (wa) { const link = waLink(card, msg(1, card)); if (link) { if (DEMO) toast('Try-out copy: here WhatsApp opens with the message ready.'); else window.open(link, '_blank', 'noopener'); sent = true; } }
  const o = { sid: d.id, card, front: d.front ? b64(d.front) : '', back: d.back ? b64(d.back) : '', wa: sent, at: new Date().toISOString() };
  A.out.unshift(o); await Store.put('out', o); A.drafts = A.drafts.filter(x => x.id !== d.id); await Store.del('drafts', d.id);
  if (!online()) { toast('No network. The card is kept on this phone and will be sent later.'); return go(''); }
  busy(1); const id = await flushOne(o); busy(-1);
  if (id) { if (wa && !sent) toast('Saved. No mobile number on the card, so WhatsApp was not opened.'); else if (!DEMO || !wa) toast('Saved'); go(A.drafts.length ? '' : 'card/' + id); }
  else if (draft(o.sid)) go('check/' + o.sid);
  else { toast('The network is weak. The card is kept on this phone and will be sent later.'); go(''); }
}

/* ---------- what each button does ---------- */
const acts = {
  retry: () => { A.state = 'load'; render(); start(); },
  home: (el, e) => { if (DEMO) { e.preventDefault(); toast('Try-out copy: in the live app this opens the app home.'); } },
  go: el => go(el.dataset.h),
  flt: el => { A.flt = A.flt === el.dataset.k && el.dataset.k !== 'all' ? 'all' : el.dataset.k; render(); },
  waitmsg: () => toast(online() ? 'This card is being sent to the office sheet. It opens in a moment.' : 'Waiting for the network. It will be sent by itself.'),
  side: el => { if (el.dataset.s === 'back' && !draft(A.last)) return toast('Take the front side first.'); A.side = el.dataset.s; render(); },
  many: () => { A.many = !A.many; toast(A.many ? 'Many cards: keep taking photos, check them all afterwards.' : 'One card at a time.'); render(); },
  shoot, gallery: () => pickFile(false, A.many),
  notepic: () => { A.kind = 'note'; A.side = 'front'; pickFile(true, false); },
  typed: async () => { const d = { id: uid(), at: new Date().toISOString(), front: '', back: '', event: A.event, state: 'ready', fields: {}, unsure: [], interest: [], voice: '', notes: '', heat: 'Warm', kind: 'card' }; A.drafts.unshift(d); await Store.put('drafts', d); go('check/' + d.id); },
  discard: async () => { const d = draft(route()[1]); if (!d || !(await ask('Discard this card? The photo is removed from this phone.', 'Discard'))) return; clearTimeout(keepT); clearTimeout(A.mt); A.drafts = A.drafts.filter(x => x.id !== d.id); await Store.del('drafts', d.id); go(''); },
  mch: el => { const d = form(); if (!d) return; const m = el.dataset.m, i = d.interest.indexOf(m); if (i < 0) d.interest.push(m); else d.interest.splice(i, 1); document.querySelectorAll('[data-act=mch]').forEach(b => { if (b.dataset.m === m) b.setAttribute('aria-pressed', String(i < 0)); }); if (d !== A.E) Store.put('drafts', d); },
  mchmore: machinesDlg,
  mchadd: () => { const d = form(), v = $('#other').value.replace(/\|/g, ' ').trim().slice(0, 40); if (!d || !v) return; if (d.interest.indexOf(v) === -1) d.interest.push(v); if (d !== A.E) Store.put('drafts', d); machinesDlg(); },
  mchdone: () => { dclose(); render(); },
  heat: el => { const d = form(); if (!d) return; d.heat = el.dataset.h; document.querySelectorAll('[data-act=heat]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.h === d.heat))); if (d !== A.E) Store.put('drafts', d); },
  mic: () => { const d = form(); if (d) voice(d); },
  save: () => { const d = draft(route()[1]); if (d) saveCard(d, false); },
  savewa: () => { const d = draft(route()[1]); if (d) saveCard(d, true); },
  editsave: async () => { const E = A.E; if (!E) return; voiceStop(); const ch = Object.assign({}, E.fields, { interest: E.interest, voice: E.voice, heat: E.heat, event: E.event || '' }); const o = $('#owner'); if (o) ch.ownerId = o.value; if (await change(E.id, 'edit', ch)) { toast('Saved'); go('card/' + E.id); } },
  dclose: () => { dclose(); if (route()[0] === 'check' || route()[0] === 'edit') render(); },
  askyes: () => { const f = A.ask; A.ask = null; dclose(); if (f) f(true); },
  vcf: () => { const c = A.cards.find(x => x.id === route()[1]); if (c) vcf(c); },
  photo: () => { const c = A.cards.find(x => x.id === route()[1]); if (c) photoDlg(c); },
  wa1: async () => { const c = A.cards.find(x => x.id === route()[1]); if (!c) return; if (DEMO) toast('Try-out copy: here WhatsApp opens with the message ready.'); else window.open(waLink(c, msg(1, c)), '_blank', 'noopener'); if (await change(c.id, 'wa1')) render(); },
  wa2: async () => { const c = A.cards.find(x => x.id === route()[1]); if (!c) return; if (DEMO) toast('Try-out copy: here WhatsApp opens with the second message.'); else window.open(waLink(c, msg(2, c)), '_blank', 'noopener'); if (await change(c.id, 'wa2')) render(); },
  called: async () => { if (await change(route()[1], 'called')) { toast('Call marked done.'); render(); } },
  replied: async () => { if (await change(route()[1], 'replied')) render(); },
  later: async () => { if (await change(route()[1], 'later')) { toast('You will be reminded tomorrow.'); render(); } },
  del: async () => { const id = route()[1]; if (!(await ask('Delete this card? It is also removed from the leads in the Sales app.', 'Delete'))) return; busy(1); const r = await server('delete', { id }); busy(-1); if (r.data) { A.cards = A.cards.filter(c => c.id !== id); keep(); toast('Card deleted.'); go(''); } else toast(r.error, true); },
  quote: () => {
    const c = A.cards.find(x => x.id === route()[1]); if (!c) return;
    if (DEMO) return toast('Try-out copy: in the live app the Sales app opens a new quotation with this client and the machines filled in.');
    LS.set('tlp_card_to_quote', JSON.stringify({ at: Date.now(), lead: { id: c.id, name: c.name, company: c.company, phone: c.phone, email: c.email, address: c.address, gstin: c.gstin, items_text: (c.interest || []).join('\n'), requirement: [c.voice, c.event ? 'Met at ' + c.event : ''].filter(Boolean).join(' · ') } }));
    location.href = '../';
  },
  evuse: el => { A.event = el.dataset.n; LS.set('tlp_scan_event', A.event); toast(A.event ? 'Cards are now marked ' + A.event + '.' : 'Cards are not marked with an event.'); go(''); },
  evadd: async () => { const n = $('#evname').value.trim(); if (!n) return; if (A.rules.events.some(e => e.name.toLowerCase() === n.toLowerCase() && e.on)) return toast('This event is already in the list.'); if (await rulesSave({ events: A.rules.events.filter(e => e.name.toLowerCase() !== n.toLowerCase()).concat({ name: n, on: true }) })) { A.event = n; LS.set('tlp_scan_event', n); toast('Event added. Cards are now marked ' + n + '.'); render(); } },
  evoff: async el => { const n = el.dataset.n; if (!(await ask('Remove "' + n + '" from the list? Cards already scanned there keep the name.', 'Remove'))) return; if (await rulesSave({ events: A.rules.events.filter(e => e.name !== n) })) { if (A.event === n) { A.event = ''; LS.set('tlp_scan_event', ''); } render(); } },
  scope: () => { A.scope = A.scope === 'event' ? 'all' : 'event'; render(); },
  csv, tog: el => { const k = el.dataset.k; rulesSave({ [k]: !A.rules[k] }); },
  wording: wordingDlg, routes: routesDlg, machines: machinesSetDlg,
  wordreset: () => { $('#m1').value = ''; $('#m2').value = ''; toast('Press Save to go back to the standard words.'); },
  wordsave: async () => { if (await rulesSave({ msg1: $('#m1').value, msg2: $('#m2').value }, 'Message wording saved.')) dclose(); },
  routesave: async () => { const routes = [...document.querySelectorAll('[data-rt]')].map(r => ({ state: r.querySelector('[data-r=state]').value.trim(), branch: r.querySelector('[data-r=branch]').value.trim(), owner: r.querySelector('[data-r=owner]').value })).filter(x => x.state && x.branch); if (await rulesSave({ routes, home: $('#rhome').value.trim() || 'Howrah' }, 'Saved.')) dclose(); },
  machsave: async () => { const machines = $('#mlist').value.split('\n').map(s => s.trim()).filter(Boolean), links = {}; document.querySelectorAll('[data-ml]').forEach(r => { const cat = r.querySelector('[data-l=cat]').value.trim(), vid = r.querySelector('[data-l=vid]').value.trim(); if (cat || vid) links[r.dataset.ml] = { cat, vid }; }); if ([...document.querySelectorAll('[data-l]')].some(i => i.value.trim() && !/^https:\/\//i.test(i.value.trim()))) return toast('Links must start with https://', true); if (await rulesSave({ machines, links }, 'Saved.')) dclose(); }
};
document.addEventListener('click', e => {
  const a = DEMO ? e.target.closest('a[href^="#/"]') : null; if (a) { e.preventDefault(); return go(a.getAttribute('href').slice(2)); }
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return; const f = acts[el.dataset.act]; if (f) f(el, e); });
let keepT = 0;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { A.q = t.value; const all = shown(), q = A.q.toLowerCase().split(/\s+/).filter(Boolean); const el = $('#list'); if (el) { A.flt = 'all'; el.innerHTML = listHtml(q.length ? all.filter(c => { const hay = [c.name, c.company, c.city, c.state, c.phone, (c.interest || []).join(' '), c.event, c.by].join(' ').toLowerCase(); return q.every(w => hay.indexOf(w) !== -1); }) : all); } return; }
  if (t.id === 'lang') return LS.set('tlp_cards_lang', t.value);
  const k = t.dataset.f, d = k ? form() : null; if (!d) return;
  if (k === 'voice') d.voice = t.value; else if (k === 'event') d.event = t.value; else d.fields[k] = t.value;
  if (d !== A.E) { clearTimeout(keepT); keepT = setTimeout(() => { if (draft(d.id)) Store.put('drafts', d); }, 500); if (['phone', 'email', 'gstin', 'company'].indexOf(k) !== -1) checkMatch(d); }
});
$('#pick').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) { A.kind = 'card'; return; }
  for (const f of files.slice(0, 30)) { try { await onPhoto(await fileToJpeg(f, 1600)); } catch (err) { toast(err.message, true); } }
});
$('#dlg').addEventListener('cancel', () => setTimeout(() => { dclose(); if (route()[0] === 'check' || route()[0] === 'edit') render(); }, 0));
addEventListener('hashchange', () => { dclose(); render(); scrollTo(0, 0); });
addEventListener('online', () => sync(true));
addEventListener('offline', () => { if ((route()[0] || '') === '') render(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && A.state === 'ok') sync(true); else if (document.hidden) camStop(); });

/* ---------- start ---------- */
async function start() {
  if (!DEMO && !A.api) { try { A.api = String((await (await fetch('../config.json?v=' + Date.now(), { cache: 'no-store' })).json()).apiUrl || '').trim(); if (A.api) LS.set('tlp_cards_api', A.api); } catch (e) { A.api = LS.get('tlp_cards_api'); } }
  if (!DEMO && !token()) { A.state = 'login'; return render(); }
  if (!DEMO && !A.api) { A.state = 'err'; A.err = 'Could not find the server address. Check the internet connection and try again.'; return render(); }
  if (!DEMO && A.state !== 'ok') { try { const c = JSON.parse(LS.get(CKEY) || 'null'); if (c && c.who === token().slice(-12) && c.me && c.rules) fill(c); } catch (e) {} }
  render(); await sync(A.state === 'ok');
}
(async function boot() {
  await Store.open();
  A.drafts = (await Store.all('drafts')).sort((a, b) => a.at < b.at ? 1 : -1); A.out = (await Store.all('out')).sort((a, b) => a.at < b.at ? 1 : -1);
  A.drafts.forEach(d => { if (d.state === 'reading') d.state = 'new'; });
  if (DEMO && window.claude && window.claude.hot) { try { window.claude.hot.snapshot(() => ({ h: A.h })); const was = window.claude.hot.data; if (was && typeof was.h === 'string' && /^#\/(fu|scan|events|team)?$/.test(was.h)) A.h = was.h; } catch (e) {} }
  await start();
  setInterval(() => { if (!document.hidden && A.state === 'ok') sync(true); }, 90000);
  if (!DEMO && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
