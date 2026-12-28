'use strict';
/* TL Pathak Purchase app: requirement > RFQ > compare > PO > approval > tracking > receive and close.
   Who may see rates and who may approve is decided by the Google script (Purchase.gs, private), never by this page. */
const $ = s => document.querySelector(s);
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const copy = o => JSON.parse(JSON.stringify(o));
const LS = { get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
const CKEY = 'tlp_purchase_v1', TOKEN = 'tlp_session_token';
const A = { api: '', state: 'load', err: '', me: null, can: {}, reqs: [], pos: [], sups: [], companies: [], orders: [], pays: [], terms: '', rules: null, team: [], today: '', at: '', busy: 0, q: '', flt: 'open', mode: LS.get('tlp_purchase_mode') || (innerWidth > 760 ? 'board' : 'list'), tab: {}, F: null, pics: {}, D: null };
const STEPS = [['confirmed', 'Confirmed'], ['advance', 'Advance paid'], ['production', 'In production'], ['ready', 'Ready'], ['inspected', 'Inspected'], ['dispatched', 'Dispatched'], ['received', 'Received']];
const COLS = [['new', 'New'], ['rfq', 'RFQ sent'], ['appr', 'Approval'], ['order', 'Ordered'], ['make', 'In production'], ['ready', 'Ready'], ['way', 'On the way'], ['got', 'Received']];
const KIND = { client: 'Client order', stock: 'Stock', plant: 'Turnkey plant' };
const WHEN = { po: 'With the PO', ready: 'When ready, before dispatch', received: 'When received', running: 'After commissioning' };
const RIGHTS = [['raise', 'Raise requirement'], ['rfq', 'RFQ, quotes and PO'], ['sup', 'See suppliers'], ['rates', 'See buying rates'], ['progress', 'Update progress'], ['receive', 'Receive machines'], ['pay', 'Record payments']];
const I = {
  apps: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>', today: '<path d="M4 11l8-7 8 7v9H4z"/>', orders: '<path d="M4 6h16M4 12h16M4 18h10"/>', sup: '<path d="M3 20V9l6 4V9l6 4V5h6v15z"/>', set: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  board: '<path d="M4 4h5v16H4zM10.500 4h5v10h-5zM17 4h4v13h-4z"/>', list: '<path d="M4 6h16M4 12h16M4 18h16"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', ref: '<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>', bin: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

/* ---------- numbers and dates ---------- */
const num = n => (Math.round(n * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const inr = n => '₹' + num(n || 0);
const D = s => new Date(String(s).slice(0, 10) + 'T00:00:00Z');
const day = (s, full) => { if (!s) return ''; const far = full || Math.abs(D(s) - D(A.today)) > 200 * 864e5; return D(s).toLocaleDateString('en-IN', Object.assign({ day: 'numeric', month: 'short', timeZone: 'UTC' }, far ? { year: 'numeric' } : {})); };
const gap = (a, b) => Math.round((D(b) - D(a)) / 864e5);
const add = (s, n) => new Date(D(s).getTime() + n * 864e5).toISOString().slice(0, 10);
const when = t => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); };
const istDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(t));
const localDay = () => istDay(Date.now());
const dueWord = (d, done) => { if (!d) return ''; if (done) return day(d); const n = gap(A.today, d); return n < 0 ? (-n) + (n === -1 ? ' day late' : ' days late') : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : 'Due ' + day(d); };

/* ---------- server ---------- */
async function server(op, body, again) {
  const req = Object.assign({ action: 'purchase', op }, body || {}, { token: LS.get(TOKEN) });
  try {
    let o;
    if (window.PU_LOCAL) { await new Promise(r => setTimeout(r, 120)); o = window.PU_LOCAL(req); }
    else { const r = await fetch(A.api, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req) }); o = await r.json(); }
    return o.error ? { error: String(o.error.message || o.error) } : { data: o.data };
  } catch (e) {
    // Google now and then loses a reply. Reading again is safe; a save is never repeated by itself.
    if ((op === 'sync' || op === 'photo_get' || op === 'find') && !again) { await new Promise(r => setTimeout(r, 1200)); return server(op, body, true); }
    return { net: true, error: op === 'sync' || op === 'find' ? 'No internet, or the server did not answer.' : 'The server\'s reply did not come. Check here if it was saved before you try again.' };
  }
}
function take(d) {
  const put = (list, x) => { const i = list.findIndex(y => y.id === x.id); if (i < 0) list.unshift(x); else list[i] = x; };
  if (d.req) put(A.reqs, d.req);
  if (d.po) put(A.pos, d.po);
  if (d.sup) { const o = A.sups.find(s => s.id === d.sup.id); put(A.sups, Object.assign({ score: (o && o.score) || { n: 0, ok: 0, bad: 0 } }, d.sup)); }
  if (d.gone) A.sups = A.sups.filter(s => s.id !== d.gone);
  if (d.rules) { A.rules = d.rules; A.pays = d.rules.pays; A.terms = d.rules.terms; }
  keep();
}
function keep() { if (window.PU_LOCAL) return; const o = { who: LS.get(TOKEN).slice(-12) }; ['me', 'reqs', 'pos', 'sups', 'companies', 'orders', 'pays', 'terms', 'rules', 'team', 'today', 'at'].forEach(k => { o[k] = A[k]; }); LS.set(CKEY, JSON.stringify(o)); }
function fill(d) { ['me', 'reqs', 'pos', 'sups', 'companies', 'orders', 'pays', 'terms', 'rules', 'team', 'today', 'at'].forEach(k => { if (d[k] !== undefined) A[k] = d[k]; }); A.can = (A.me && A.me.can) || {}; A.state = 'ok'; }
function busy(n) { A.busy += n; let p = $('#prog'); if (A.busy > 0 && !p) { p = document.createElement('div'); p.id = 'prog'; document.body.append(p); } else if (A.busy <= 0 && p) p.remove(); document.querySelectorAll('[data-go]').forEach(b => { b.disabled = A.busy > 0; }); }
async function sync(quiet) {
  if (!quiet) busy(1);
  const r = await server('sync');
  if (!quiet) busy(-1);
  if (r.data) { fill(r.data); keep(); if (!quiet || (!A.F && !$('#dlg').open && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || ''))) render(); return true; }
  if (/sign in/i.test(r.error)) { LS.set(CKEY, ''); A.state = 'login'; render(); }
  else if (/Unknown action/i.test(r.error)) { A.state = 'off'; render(); }
  else if (A.state !== 'ok') { A.state = 'err'; A.err = r.error; render(); }
  else if (!quiet) toast(r.error, true);
  return false;
}
/* Every change goes through here. The page is updated only with what the server has saved. */
async function send(op, body, msg) {
  if (A.busy > 0) return null;
  busy(1); const r = await server(op, body); busy(-1);
  if (r.error) { if (A.F && A.F._t !== 'set') formErr([r.error]); toast(r.error, true); if (r.net || /just now/.test(r.error)) sync(true).then(ok => { if (ok && !A.F) { shut(); render(); } }); return null; }
  take(r.data); if (msg) toast(msg); return r.data;
}
let tt; function toast(t, bad) { const e = $('#toast'); e.textContent = t; e.className = 'on' + (bad ? ' e' : ''); clearTimeout(tt); tt = setTimeout(() => { e.className = ''; }, bad ? 6500 : 2600); }

/* ---------- what a record means ---------- */
const reqNo = r => 'RFQ-' + String(r.no).padStart(4, '0');
const nameOf = list => (list || []).map(i => (i.qty !== 1 ? num(i.qty) + ' x ' : '') + i.name);
const title = list => { const n = nameOf(list); return n.length > 1 ? n[0] + ' and ' + (n.length - 1) + ' more' : n[0] || 'Machine'; };
const stepNow = p => { let n = -1; STEPS.forEach((s, i) => { if (p.steps[s[0]]) n = i; }); return n; };
const nextStep = p => { const n = stepNow(p) + 1; return n < STEPS.length ? STEPS[n] : null; };
const poLate = p => p.status === 'running' && !p.steps.received && (p.expect || p.deliverBy) < A.today;
const amounts = p => { let left = p.t.total; return p.pays.map((y, i) => { const a = i === p.pays.length - 1 ? Math.round(left * 100) / 100 : Math.round(p.t.total * y.p) / 100; left -= a; return a; }); };
const payDue = (p, y) => !y.paid && p.status === 'running' && (y.w === 'po' || (y.w === 'ready' && (p.steps.ready || p.steps.inspected || p.steps.dispatched || p.steps.received)) || (y.w === 'received' && p.steps.received) || (y.w === 'running' && p.commOn));
const duePays = p => p.pays ? p.pays.filter(y => payDue(p, y)) : [];
function colOf(p) { if (p.status === 'draft' || p.status === 'wait' || p.status === 'back') return 'appr'; const n = stepNow(p); return n < 0 || n === 0 ? 'order' : n < 3 ? 'make' : n < 5 ? 'ready' : n === 5 ? 'way' : 'got'; }
const PST = { draft: 'Draft', wait: 'Waiting approval', back: 'Sent back', closed: 'Closed', cancelled: 'Cancelled' };
const stageWord = p => PST[p.status] || (stepNow(p) < 0 ? (p.sentAt ? 'PO sent' : 'Approved, send it') : STEPS[stepNow(p)][1]);
function rows() {
  const a = A.reqs.map(r => ({ t: 'r', id: r.id, no: reqNo(r), name: title(r.items), who: r.client || r.place || KIND[r.kind], sup: r.status === 'new' ? '' : r.got + ' of ' + r.asked + ' quotes in', col: r.status === 'new' ? 'new' : 'rfq', st: { 'new': 'New', rfq: r.got ? 'Compare quotes' : 'RFQ sent', ordered: 'Ordered', cancelled: 'Cancelled' }[r.status], due: r.needBy, open: r.status === 'new' || r.status === 'rfq', late: (r.status === 'new' || r.status === 'rfq') && r.needBy && r.needBy < A.today, r, words: [reqNo(r), r.client, r.orderNo, r.quoteNo, r.place, r.by].concat(nameOf(r.items), r.quotes.map(q => q.name)).join(' ') }));
  const b = A.pos.map(p => ({ t: 'p', id: p.id, no: p.no, name: title(p.lines), who: p.client || p.deliverTo || KIND[p.kind], sup: p.sup ? p.sup.name : '', col: colOf(p), st: stageWord(p), due: p.expect || p.deliverBy, open: p.status !== 'closed' && p.status !== 'cancelled', late: poLate(p), done: !!p.steps.received, p, words: [p.no, p.client, p.orderNo, p.quoteNo, p.coName, p.sup && p.sup.name, p.deliverTo, p.by, p.bill && p.bill.no].concat(nameOf(p.lines)).join(' ') }));
  return a.filter(r => r.r.status !== 'ordered').concat(b);
}
const FLT = {
  open: ['All open', r => r.open], rfq: ['RFQ', r => r.open && r.t === 'r'], appr: ['Approval', r => r.open && r.t === 'p' && r.col === 'appr'], run: ['Running PO', r => r.t === 'p' && r.p.status === 'running'],
  late: ['Late', r => r.late], week: ['Due in 7 days', r => r.open && r.t === 'p' && !r.done && r.due >= A.today && r.due <= add(A.today, 7)], pay: ['Payment due', r => r.t === 'p' && duePays(r.p).length > 0], done: ['Closed', r => !r.open]
};
const pick = (f, q) => { q = (q || '').trim().toLowerCase(); return rows().filter(r => FLT[f][1](r) && (!q || r.words.toLowerCase().includes(q))).sort((a, b) => (b.late ? 1 : 0) - (a.late ? 1 : 0) || String(a.due || '9').localeCompare(String(b.due || '9'))); };
const href = r => '#' + r.t + '/' + r.id;

/* The to-do list: what this person can move forward now. */
function todos() {
  const c = A.can, o = [], put = (go, name, small, act, bad) => o.push({ go, name, small, act, bad });
  A.pos.forEach(p => {
    const n = title(p.lines), who = [p.no, p.sup && p.sup.name].filter(Boolean).join(', ');
    if (p.status === 'wait' && c.admin) put('#p/' + p.id, n, who, 'Approve', p.t && inr(p.t.total));
    if ((p.status === 'back' || p.status === 'draft') && c.rfq) put('#p/' + p.id, n, p.status === 'back' ? 'Sent back' + (p.why ? ': ' + p.why : '') : who, p.status === 'back' ? 'Correct PO' : 'Finish PO');
    if (p.status !== 'running') return;
    if (p.hold && c.admin) put('#p/' + p.id + '/money', n, 'Bill is ' + inr(p.bill.amt - p.t.total) + ' more than the PO', 'Check bill');
    if (!p.sentAt && c.rfq) put('#p/' + p.id, n, who, 'Send PO');
    if (poLate(p) && c.progress) put('#p/' + p.id, n, dueWord(p.expect) + (p.sup ? ', ' + p.sup.name : ''), 'Ask status', 1);
    if (p.steps.dispatched && !p.steps.received && c.receive) put('#p/' + p.id + '/recv', n, 'On the way to ' + (p.deliverTo || 'you'), 'Receive');
    if (c.pay && !p.hold) duePays(p).forEach(y => put('#p/' + p.id + '/money', n, y.l + ', ' + inr(amounts(p)[p.pays.indexOf(y)]), 'Pay'));
  });
  if (c.rfq) A.reqs.forEach(r => {
    const n = title(r.items), silent = r.quotes.filter(q => !q.got).length;
    if (r.status === 'new') put('#r/' + r.id, n, (r.client || KIND[r.kind]) + ', raised by ' + r.by, 'Send RFQ');
    if (r.status !== 'rfq') return;
    if (r.got && !silent) put('#r/' + r.id, n, 'All ' + r.got + ' quotes are in', 'Pick supplier');
    else if (r.replyBy && r.replyBy < A.today && silent) put('#r/' + r.id, n, silent + ' not replied, ' + r.got + ' in', r.got ? 'Compare' : 'Remind', 1);
  });
  return o;
}

/* ---------- pages ---------- */
const route = () => { const h = (location.hash || '#today').slice(1).split('/'); return { v: h[0] || 'today', a: h[1] || '', b: h[2] || '', c: h[3] || '' }; };
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const tagOf = r => r.late ? 'r' : r.t === 'r' ? (r.r.got ? 'b' : '') : r.p.status === 'wait' || r.p.status === 'back' ? 'a' : r.p.status === 'closed' || r.done ? 'g' : r.p.status === 'running' ? 'b' : '';
const bars = r => r.t === 'p' && (r.p.status === 'running' || r.p.status === 'closed') ? `<span class="bars${r.late ? ' l' : ''}">${STEPS.map((s, i) => `<i class="${i <= stepNow(r.p) ? 'd' : ''}"></i>`).join('')}</span>` : '';
const btn = (act, text, cls, more) => `<button type="button" class="btn ${cls || ''}" data-act="${act}" ${more || ''}>${text}</button>`;
const saveBtn = (act, text, more) => `<button type="button" class="btn pri" data-go data-act="${act}" ${more || ''}>${text}</button>`;
const link = (h, text, cls) => `<a class="btn ${cls || ''}" href="${h}">${text}</a>`;

function frame(on, cp, body) {
  const m = [['today', 'Today', 'today'], ['orders', 'Orders', 'orders']].concat(A.can.sup ? [['sup', 'Suppliers', 'sup']] : [], A.can.admin ? [['set', 'Settings', 'set']] : []);
  const a = x => `<a href="#${x[0]}" class="${on === x[0] ? 'on' : ''}"${on === x[0] ? ' aria-current="page"' : ''}>`;
  return `<header class="top"><a class="hm" href="../home/" aria-label="All TL Pathak apps">${ic('apps')}</a><b>Purchase</b><nav aria-label="Main">${m.map(x => a(x) + x[1] + '</a>').join('')}</nav><button class="hm" style="border:0;background:none;margin-left:auto" data-act="refresh" aria-label="Refresh">${ic('ref')}</button><span class="av" title="${esc(A.me.name)}" style="margin-left:4px">${esc(A.me.name.charAt(0).toUpperCase())}</span></header>
  ${cp}${body}<nav class="btm" aria-label="Main">${m.map(x => a(x) + ic(x[2]) + x[1] + '</a>').join('')}</nav>`;
}
const cp = (back, h1, acts, home) => `<div class="cp${home ? ' home' : ''}"><div class="bc">${back ? `<a href="${back[0]}">${esc(back[1])}</a>` : ''}<h1>${esc(h1)}</h1></div><span class="sp"></span>${acts ? `<div class="${home ? 'row' : 'acts row'}">${acts}</div>` : ''}</div>`;
const newBtn = () => A.can.rfq ? btn('newpo', ic('plus') + 'New PO', 'pri') : A.can.raise ? link('#new', ic('plus') + 'New', 'pri') : '';
const rfqBtn = () => A.can.rfq ? link('#new', 'Ask rates') : '';

function pgToday() {
  const t = todos(), run = pick('run').slice(0, 7), n = f => pick(f).length;
  const st = (f, l, bad) => { const k = n(f); return `<button class="st${bad && k ? ' bad' : ''}" data-act="flt" data-f="${f}"><b>${k}</b><span>${l}</span></button>`; };
  const none = !A.reqs.length && !A.pos.length;
  return frame('today', cp(null, 'Today', rfqBtn() + newBtn(), true), `<main>${none ? `<div class="emp"><b>No purchases yet</b><span>${A.can.rfq ? 'Place a PO straight to a manufacturer, or ask a few suppliers for rates first.' : 'Raise a requirement when you need a machine. The purchase team will ask for rates.'}</span><div class="row" style="justify-content:center">${rfqBtn()}${newBtn()}</div></div>` : `
  <div class="stats">${st('late', 'Late', 1)}${st('week', 'Due in 7 days')}${st('appr', 'In approval')}${A.can.rates ? st('pay', 'Payments due') : st('rfq', 'Asking rates')}</div>
  <div class="two"><section><h2 class="hd">To do${t.length ? ' (' + t.length + ')' : ''}</h2>${t.length ? `<div class="box">${t.map(x => `<a class="li" href="${x.go}"><span class="g"><b>${esc(x.name)}</b><small class="${x.bad === 1 ? 'late' : ''}">${esc(x.small)}</small></span><span class="rt"><span class="act">${x.act}</span>${x.bad && x.bad !== 1 ? `<small>${x.bad}</small>` : ''}</span></a>`).join('')}</div>` : '<div class="emp">Nothing is waiting for you.</div>'}</section>
  <section><h2 class="hd">Running orders</h2>${run.length ? `<div class="box">${run.map(card).join('')}</div>` : '<div class="emp">No running orders.</div>'}</section></div>`}</main>`);
}
const card = r => `<a class="li" href="${href(r)}"><span class="g"><b>${esc(r.name)}</b><small>${esc([r.sup, r.who].filter(Boolean).join(', '))}</small>${bars(r)}</span><span class="rt"><span class="tag ${tagOf(r)}">${esc(r.st)}</span><small class="${r.late ? 'late' : ''}">${esc(dueWord(r.due, r.done || !r.open))}</small></span></a>`;

function pgOrders() {
  const seg = `<div class="seg ico" role="group" aria-label="View">${[['board', 'Board'], ['list', 'List']].map(m => `<button data-act="mode" data-m="${m[0]}" aria-pressed="${A.mode === m[0]}">${ic(m[0])}<span>${m[1]}</span></button>`).join('')}</div>`;
  return frame('orders', cp(null, 'Orders', rfqBtn() + newBtn(), true).replace('<span class="sp"></span>', `<input class="srch" id="srch" type="search" placeholder="Search machine, client, supplier or PO" aria-label="Search orders" value="${esc(A.q)}"><span class="sp"></span>${seg}`),
    `<div class="chips" role="group" aria-label="Filter">${Object.keys(FLT).filter(f => f !== 'pay' || A.can.rates).map(f => `<button data-act="flt" data-f="${f}" aria-pressed="${A.flt === f}">${FLT[f][0]}<b>${pick(f).length}</b></button>`).join('')}</div><main id="res">${orderRows()}</main>`);
}
function orderRows() {
  const l = pick(A.flt, A.q);
  if (!l.length) return `<div class="emp"><b>Nothing here</b><span>${A.q ? 'No order matches this search.' : 'No orders in "' + FLT[A.flt][0] + '".'}</span></div>`;
  if (A.mode === 'board' && A.flt !== 'done') return `<div class="board">${COLS.map(c => { const k = l.filter(r => r.col === c[0]); return `<section class="col ${k.length ? 'has' : 'no'}"><h2>${c[1]}<span>${k.length}</span></h2>${k.map(r => `<a class="kc" href="${href(r)}"><b>${esc(r.name)}</b><small>${esc(r.who)}</small>${r.sup ? `<small>${esc(r.sup)}</small>` : ''}${bars(r)}<span class="kf"><span class="tag ${tagOf(r)}">${esc(r.st)}</span><span class="${r.late ? 'late' : ''}">${esc(dueWord(r.due, r.done))}</span></span></a>`).join('')}</section>`; }).join('')}</div>`;
  if (innerWidth <= 760) return `<div class="box">${l.map(card).join('')}</div>`;
  const m = A.can.rates;
  return `<div class="x"><table class="lst"><thead><tr><th scope="col">No.</th><th scope="col">Machine</th><th scope="col">Supplier</th><th scope="col">For</th><th scope="col">Stage</th><th scope="col">Due</th>${m ? '<th scope="col" class="num">Total</th><th scope="col" class="num">Paid</th>' : ''}</tr></thead><tbody>${l.map(r => `<tr data-act="open" data-h="${href(r)}"><td><a href="${href(r)}">${esc(r.no)}</a></td><td>${esc(r.name)}</td><td>${esc(r.sup)}</td><td>${esc(r.who)}</td><td><span class="tag ${tagOf(r)}">${esc(r.st)}</span></td><td class="${r.late ? 'late' : ''}">${esc(dueWord(r.due, r.done || !r.open))}</td>${m ? `<td class="num">${r.t === 'p' ? inr(r.p.t.total) : ''}</td><td class="num">${r.t === 'p' ? inr(r.p.paid) : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}

/* ---------- requirement page ---------- */
const logBox = (kind, o) => `<aside class="log"><h2 class="hd">Activity</h2><div class="nt"><input class="in" id="note" maxlength="400" placeholder="Write a note" aria-label="Write a note">${saveBtn('note', 'Add', `data-k="${kind}" data-id="${o.id}"`)}</div><ol>${o.hist.map(h => `<li>${esc(h.w)}<small>${esc(h.by)}, ${when(h.t)}</small></li>`).join('')}</ol></aside>`;
const qTotal = (r, q) => { let s = 0, all = true; r.items.forEach(m => { const v = q.rates && q.rates[m.id]; if (v) s += v * m.qty; else all = false; }); return { goods: s, total: s + (q.freight || 0), all }; };
const qLate = (r, q) => r.needBy && q.days !== null && q.days !== undefined && add(A.today, q.days) > r.needBy;
function best(r) {
  const q = r.quotes.filter(x => x.got).map(x => Object.assign({ x, late: qLate(r, x) }, qTotal(r, x))); if (!q.length) return null;
  const by = l => l.sort((a, b) => a.total - b.total)[0], full = q.filter(y => y.all), fit = full.filter(y => !y.x.miss && !y.late), low = by((full.length ? full : q).slice()), b = fit.length ? by(fit) : low; let why;
  if (!fit.length) why = full.length ? 'Lowest total, but no quote meets every requirement and date.' : 'No supplier quoted every machine. You can make one PO per supplier.';
  else if (b.x === low.x) why = 'Lowest total, meets every spec' + (r.needBy ? ' and can arrive by ' + day(r.needBy) : '') + '.';
  else why = inr(b.total - low.total) + ' more than ' + low.x.name + ', but meets every spec' + (r.needBy ? ' and can arrive by ' + day(r.needBy) : '') + '.';
  return { q: b.x, why, fit: fit.length > 0, total: b.total };
}
const scoreOf = sid => { const s = A.sups.find(y => y.id === sid); return s && s.score && s.score.n ? s.score.ok + ' of ' + s.score.n + ' on time' : 'New'; };
function compare(r) {
  const q = r.quotes.filter(x => x.got); if (!q.length) return '';
  const b = best(r), c = x => x === b.q ? 'bst' : '', cell = (x, v, bad) => `<td class="${c(x)}${bad ? ' late' : ''}">${v}</td>`, row = (n, f) => `<tr><th scope="row">${n}</th>${q.map(f).join('')}</tr>`;
  return `<h2 class="hd" style="margin-top:22px">Compare quotes</h2><div class="x"><table class="cmp"><thead><tr><th scope="col"><span class="sr"></span></th>${q.map(x => `<th scope="col" class="${c(x)}">${esc(x.name)}</th>`).join('')}</tr></thead><tbody>
  ${r.items.map(m => row(esc(r.items.length > 1 ? m.name : 'Rate') + (m.qty !== 1 ? ' x ' + num(m.qty) : ''), x => cell(x, x.rates[m.id] ? num(x.rates[m.id]) : 'Not quoted', !x.rates[m.id]))).join('')}
  ${row('Freight', x => cell(x, num(x.freight || 0)))}${row('<b style="color:var(--ink)">Total</b>', x => cell(x, '<b>' + num(qTotal(r, x).total) + '</b>'))}${row('Ready in', x => cell(x, x.days === null || x.days === undefined ? 'Not told' : num(x.days) + ' days', qLate(r, x)))}${row('Advance', x => cell(x, x.adv === null || x.adv === undefined ? 'Not told' : num(x.adv) + '%'))}${row('Warranty', x => cell(x, x.war === null || x.war === undefined ? 'Not told' : num(x.war) + ' months'))}${row('Specs', x => cell(x, x.miss ? esc(x.miss) : 'All met', !!x.miss))}${row('Past orders', x => cell(x, scoreOf(x.sid)))}
  </tbody></table></div><p style="color:var(--mute);font-size:13.5px;margin-top:8px">Totals are before GST. Red misses your requirement.</p>
  <div class="ban b" style="margin:14px 0 0"><div><b>${b.fit ? 'Best fit' : 'Lowest'}: ${esc(b.q.name)}</b><br>${esc(b.why)}${A.can.admin && r.sell ? `<br>Client price ${inr(r.sell)}, margin ${inr(r.sell - b.total)} before GST` : ''}</div></div>
  <div class="row" style="margin-top:14px">${q.slice().sort((x, y) => (y === b.q) - (x === b.q)).map(x => r.status === 'rfq' ? link('#pe/new/' + r.id + '/' + x.sid, 'Make PO with ' + esc(x.name), x === b.q ? 'pri' : '') : '').join('')}</div>`;
}
function pgReq(r) {
  if (!r) return missing();
  const c = A.can, open = r.status === 'new' || r.status === 'rfq', mine = c.rfq || r.byId === A.me.id, at = { 'new': 0, rfq: r.got ? 2 : 1, ordered: 3 }[r.status], pos = A.pos.filter(p => p.reqId === r.id);
  const acts = !open ? '' : (c.rfq ? btn('rfq', r.quotes.length ? 'Ask more suppliers' : 'Send RFQ', r.got ? '' : 'pri', `data-id="${r.id}"`) + (r.quotes.length || A.sups.length ? btn('quote', 'Enter a quote', '', `data-id="${r.id}"`) : '') : '') + (mine ? link('#re/' + r.id, 'Edit') + btn('reqcancel', 'Cancel', 'lk', `data-id="${r.id}"`) : '');
  return frame('orders', cp(['#orders', 'Orders'], reqNo(r), acts), `<main><div class="rec"><div>
  <div class="sbar">${['New', 'RFQ sent', 'Compare', 'Ordered'].map((s, i) => `<span class="${i === at ? 'c' : i < at ? 'd' : ''}">${s}</span>`).join('')}</div><div class="sheet">
  ${r.status === 'cancelled' ? '<div class="ban r"><div>This requirement was cancelled.</div></div>' : ''}
  <p class="ttl">${esc(title(r.items))}</p><div class="kv">${kv('For', KIND[r.kind])}${kv('Client', r.client)}${kv('Client order', r.orderNo)}${kv('Client quote', r.quoteNo)}${kv('Deliver to', r.place)}${kv('Needed by', r.needBy && day(r.needBy) + (open ? (gap(A.today, r.needBy) < 0 ? ', ' + dueWord(r.needBy) : ', ' + gap(A.today, r.needBy) + ' days left') : ''))}${kv('Raised by', r.by)}${kv('Reply by', r.replyBy && day(r.replyBy))}${c.admin && r.sell ? kv('Client price', inr(r.sell)) : ''}${kv('Note', r.note)}</div>
  <h2 class="hd" style="margin-top:22px">Machines</h2><table class="it"><thead><tr><th scope="col">Machine</th><th scope="col" class="num">Qty</th></tr></thead><tbody>${r.items.map(m => `<tr><td><b>${esc(m.name)}</b>${m.spec ? `<small>${esc(m.spec)}</small>` : ''}</td><td class="num">${num(m.qty)}</td></tr>`).join('')}</tbody></table>
  ${pos.length ? `<h2 class="hd" style="margin-top:22px">Purchase orders</h2><div class="box">${pos.map(p => card(rows().find(y => y.id === p.id))).join('')}</div>` : ''}
  ${c.rfq && r.quotes.length ? `<h2 class="hd" style="margin-top:22px">Suppliers asked</h2><div class="box">${r.quotes.map(q => { const late = !q.got && r.replyBy && r.replyBy < A.today; return `<div class="li"><span class="g"><b>${esc(q.name)}</b><small class="${late ? 'late' : ''}">${q.got ? 'Quote entered ' + when(q.got) : q.asked ? (late ? 'No reply yet, asked ' : 'Asked ') + when(q.asked) + (q.n > 1 ? ', ' + q.n + ' times' : '') : 'Not asked'}</small></span>${open ? (q.got ? '' : btn('ask', 'Remind', 'lk', `data-id="${r.id}" data-sid="${q.sid}"`)) + btn('quote', q.got ? 'Change' : 'Enter quote', 'lk', `data-id="${r.id}" data-sid="${q.sid}"`) : ''}</div>`; }).join('')}</div>` : ''}
  ${c.rfq ? compare(r) : r.asked ? `<div class="ban b" style="margin:18px 0 0"><div>${r.got} of ${r.asked} suppliers have replied.</div></div>` : ''}
  </div></div>${logBox('req', r)}</div></main>`);
}
const kv = (k, v) => v ? `<div><span>${k}</span><b>${esc(v)}</b></div>` : '';
const missing = () => frame('orders', cp(['#orders', 'Orders'], 'Not found'), '<main><div class="emp"><b>This record is not in the list</b><span>It may be removed, or old and closed. The Google Sheet keeps all of them.</span></div></main>');

/* ---------- purchase order page ---------- */
function mainAct(p) {
  const c = A.can, d = `data-id="${p.id}"`, o = [];
  if (p.status === 'draft' || p.status === 'back') { if (c.admin) o.push(saveBtn('approve', 'Approve PO', d)); else if (c.rfq) o.push(saveBtn('submit', 'Send for approval', d)); }
  else if (p.status === 'wait') { if (c.admin) o.push(saveBtn('approve', 'Approve PO', d), btn('back', 'Send back', 'red', d)); }
  else if (p.status === 'running') {
    const n = nextStep(p);
    if (!p.sentAt && c.rfq) o.push(btn('sendpo', 'Send PO to supplier', 'pri', d));
    else if (n && (c.progress || (n[0] === 'received' && c.receive))) o.push(btn('step', n[0] === 'received' ? 'Receive machine' : n[0] === 'advance' && c.pay ? 'Record advance' : 'Mark: ' + n[1], 'pri', `${d} data-s="${n[0]}"`));
    else if (!n && !p.commOn && (c.progress || c.receive)) o.push(btn('comm', 'Installed and running', 'pri', d));
    else if (!n && (c.pay || c.rfq) && p.pays.every(y => y.paid)) o.push(btn('close', 'Close order', 'pri', d));
    if (c.sup && n) o.push(btn('status', poLate(p) ? 'Ask why late' : 'Ask status', '', d));
  }
  if (c.rfq && !(p.status === 'closed' || p.status === 'cancelled')) o.push(link('#pe/' + p.id, 'Edit'));
  if (c.rfq) o.push(btn('seepo', 'See PO', '', d));
  if (p.status !== 'closed' && p.status !== 'cancelled' && (c.admin || (c.rfq && !p.okAt))) o.push(btn('pocancel', 'Cancel PO', 'lk', d));
  return o.join('');
}
function pgPo(p, tab) {
  if (!p) return missing();
  const c = A.can, n = stepNow(p), live = p.status === 'running' || p.status === 'closed', t = tab || A.tab[p.id] || 'prog', due = p.pays ? duePays(p) : [];
  const chev = live ? ['PO sent'].concat(STEPS.map(s => s[1])) : ['Draft', 'Waiting approval', 'Approved'], cur = live ? (n < 0 ? 0 : n + 1) : p.status === 'wait' ? 1 : p.status === 'cancelled' ? -1 : 0;
  const tabs = [['prog', 'Progress'], ['items', 'Machines']].concat(c.rates ? [['money', 'Payments']] : [], [['recv', 'Receive'], ['pics', 'Photos']]);
  const body = { prog: tProg, items: tItems, money: c.rates ? tMoney : tProg, recv: tRecv, pics: tPics }[t] || tProg;
  const sm = (id, b, s) => `<button data-act="tab" data-id="${p.id}" data-t="${id}"><b>${b}</b><small>${s}</small></button>`;
  return frame('orders', cp(['#orders', 'Orders'], p.no, mainAct(p)), `<main>
  ${p.status === 'wait' ? `<div class="ban a"><div>${p.okAt ? 'This PO was changed after approval and needs approval again.' : 'Waiting for approval.'}${c.admin ? '' : ' The administrator will check it.'}</div></div>` : ''}${p.status === 'back' ? `<div class="ban r"><div>Sent back for correction${p.why ? ': ' + esc(p.why) : ''}.</div></div>` : ''}${p.status === 'cancelled' ? '<div class="ban r"><div>This PO was cancelled.</div></div>' : ''}${p.status === 'closed' ? '<div class="ban g"><div>This order is complete and closed.</div></div>' : ''}
  ${p.hold ? `<div class="ban r"><div><b>Payment on hold.</b> The bill is ${inr(p.bill.amt - p.t.total)} more than the PO.</div>${c.admin ? saveBtn('billok', 'Accept bill and release', `data-id="${p.id}"`) : ''}</div>` : ''}
  ${poLate(p) ? `<div class="ban r"><div><b>${dueWord(p.expect || p.deliverBy)}.</b> Expected ${day(p.expect || p.deliverBy)}${p.needBy ? ', needed by ' + day(p.needBy) : ''}.</div></div>` : ''}
  <div class="rec"><div><div class="sbar">${chev.map((s, i) => `<span class="${i === cur ? 'c' : i < cur ? 'd' : ''}">${s}</span>`).join('')}</div><div class="sheet">
  <div class="smart">${sm('prog', day(p.expect || p.deliverBy), p.steps.received ? 'Was expected' : 'Expected')}${c.rates ? sm('money', p.t.total ? Math.round(p.paid / p.t.total * 100) + '% paid' : '0% paid', due.length ? 'Payment due' : 'of ' + inr(p.t.total)) + sm('recv', p.bill ? inr(p.bill.amt) : 'No bill', 'Supplier bill') : ''}${sm('pics', (p.photos || []).length, 'Photos')}</div>
  <p class="ttl">${esc(title(p.lines))}</p><div class="kv">${p.sup ? kv('Supplier', p.sup.name + (p.sup.city ? ', ' + p.sup.city : '')) : ''}${kv('Our company', p.coName)}${kv('For', p.client || KIND[p.kind])}${kv('Client order', p.orderNo)}${kv('Client quote', p.quoteNo)}${kv('Deliver to', p.deliverTo)}${kv('Promised by', day(p.deliverBy))}${kv('Client needs', p.needBy && day(p.needBy))}${kv('Approved by', p.okBy && p.okBy + ', ' + when(p.okAt))}${kv('Made by', p.by)}</div>
  <div class="tabs" role="tablist">${tabs.map(x => `<button role="tab" aria-selected="${t === x[0]}" data-act="tab" data-id="${p.id}" data-t="${x[0]}">${x[1]}</button>`).join('')}</div>${body(p)}</div></div>${logBox('po', p)}</div></main>`);
}
function tProg(p) {
  const n = stepNow(p), c = A.can, run = p.status === 'running';
  return STEPS.map((s, i) => `<div class="step ${i <= n ? 'd' : i === n + 1 && run ? 'n' : ''}"><div class="r"><i></i>${i < STEPS.length - 1 ? '<u></u>' : ''}</div><div><b>${s[1]}</b>${i < n && !p.steps[s[0]] ? '<br><span>Skipped</span>' : ''}</div><span>${p.steps[s[0]] ? day(p.steps[s[0]]) : i > n && s[0] === 'received' ? 'by ' + day(p.expect || p.deliverBy) : ''}</span></div>`).join('') +
    (p.commOn ? `<p class="tag g" style="margin-top:6px">Installed and running since ${day(p.commOn)}</p>` : '') +
    (run && c.progress ? `<div class="row" style="margin-top:14px">${n < STEPS.length - 1 ? btn('step', 'Mark another step', '', `data-id="${p.id}" data-s=""`) + btn('expect', 'Change expected date', '', `data-id="${p.id}"`) : ''}${n >= 0 ? btn('undo', 'Take back last step', 'lk', `data-id="${p.id}"`) : ''}</div>` : '');
}
function tItems(p) {
  const m = A.can.rates;
  return `<div class="x"><table class="it"><thead><tr><th scope="col">Machine</th><th scope="col" class="num">Qty</th>${m ? '<th scope="col" class="num">Rate</th><th scope="col" class="num">Amount</th>' : ''}</tr></thead><tbody>${p.lines.map(l => `<tr><td><b>${esc(l.name)}</b>${l.hsn ? `<small>HSN ${esc(l.hsn)}</small>` : ''}${l.spec ? `<small>${esc(l.spec)}</small>` : ''}</td><td class="num">${num(l.qty)}</td>${m ? `<td class="num">${num(l.rate)}</td><td class="num">${num(l.qty * l.rate)}</td>` : ''}</tr>`).join('')}</tbody></table></div>${m ? totals(p) : ''}${p.warranty ? `<p style="margin-top:12px"><b>Warranty:</b> ${esc(p.warranty)}</p>` : ''}${p.terms ? `<h2 class="hd" style="margin-top:18px">Terms</h2><p style="white-space:pre-line">${esc(p.terms)}</p>` : ''}`;
}
const stCode = g => /^[0-9]{2}/.test(g || '') ? g.slice(0, 2) : '';
const taxName = p => { const a = stCode(p.co && p.co.gstin) || String((p.co && p.co.state_code) || '').padStart(2, '0'), b = stCode(p.sup && p.sup.gstin); return !b || a === '00' ? 'GST' : a === b ? 'CGST + SGST' : 'IGST'; };
const totals = p => `<div class="tot"><span>Machines</span><span>${num(p.t.goods)}</span><span>Freight</span><span>${num(p.freight)}</span><span>${taxName(p)} ${num(p.gst)}%</span><span>${num(p.t.tax)}</span><b>Total</b><b>${inr(p.t.total)}</b></div>`;
function tMoney(p) {
  const a = amounts(p), c = A.can;
  return `<div class="row" style="justify-content:space-between"><span>Paid <b>${inr(p.paid)}</b> of ${inr(p.t.total)}</span><span>Balance <b>${inr(p.t.total - p.paid)}</b></span></div>${p.pays.map((y, i) => { const due = payDue(p, y); return `<div class="pr"><b>${num(y.p)}%</b><span>${esc(y.l)}<small>${y.paid ? 'Paid ' + inr(y.paid.amt) + ' on ' + day(y.paid.on) + (y.paid.ref ? ', ' + esc(y.paid.ref) : '') : inr(a[i]) + ', ' + WHEN[y.w].toLowerCase()}</small></span>${y.paid ? `<span class="row"><span class="tag g">Paid</span>${c.admin && p.status === 'running' ? btn('payundo', 'Take back', 'lk', `data-id="${p.id}" data-i="${i}"`) : ''}</span>` : p.status === 'running' && c.pay ? btn('pay', due ? 'Pay now' : 'Record', due ? 'pri' : '', `data-id="${p.id}" data-i="${i}"`) : due ? '<span class="tag a">Due</span>' : '<span class="tag">Later</span>'}</div>`; }).join('')}${billBox(p)}`;
}
function billBox(p) {
  const c = A.can, can = p.status === 'running' && c.rates && (c.receive || c.pay || c.rfq), b = p.bill;
  if (!c.rates) return '';
  return `<h2 class="hd" style="margin-top:22px">Supplier bill</h2>${b ? `<table class="it"><thead><tr><th scope="col">Bill ${esc(b.no)}${b.on ? ', ' + day(b.on) : ''}</th><th scope="col" class="num">PO</th><th scope="col" class="num">Bill</th></tr></thead><tbody><tr><td>Total with GST</td><td class="num">${num(p.t.total)}</td><td class="num ${b.amt > p.t.total + 1 ? 'late' : ''}">${num(b.amt)}</td></tr></tbody></table><p style="margin-top:8px" class="${p.hold ? 'late' : ''}">${p.hold ? 'More than the PO by ' + inr(b.amt - p.t.total) + '. Payment is on hold.' : b.okBy ? 'Accepted by ' + esc(b.okBy) + '.' : b.amt < p.t.total - 1 ? 'Less than the PO by ' + inr(p.t.total - b.amt) + '.' : 'Matches the PO.'}</p>` : '<p style="color:var(--mute)">Not entered yet.</p>'}${can ? `<div class="row" style="margin-top:10px">${btn('bill', b ? 'Change bill' : 'Enter bill', '', `data-id="${p.id}"`)}</div>` : ''}`;
}
function tRecv(p) {
  const run = p.status === 'running', can = run && (A.can.receive || A.can.progress), left = p.checks.filter(k => k.ok === null).length;
  if (!p.checks.length) return '<p style="color:var(--mute)">The check list is made from the specifications when the PO is approved.</p>' + billBox(p);
  return `<p style="color:var(--mute);margin-bottom:6px">Check each point when the machine arrives.</p>${p.checks.map((k, i) => `<div class="ck"><span>${esc(k.t)}</span>${can ? `<span class="seg"><button class="y" data-act="ck" data-id="${p.id}" data-i="${i}" data-v="1" aria-pressed="${k.ok === true}">OK</button><button class="x1" data-act="ck" data-id="${p.id}" data-i="${i}" data-v="0" aria-pressed="${k.ok === false}">Not OK</button></span>` : `<span class="tag ${k.ok ? 'g' : k.ok === false ? 'r' : ''}">${k.ok ? 'OK' : k.ok === false ? 'Not OK' : 'Not checked'}</span>`}</div>`).join('')}
  <p style="margin:12px 0" class="${p.missing ? 'late' : ''}">${p.missing ? p.missing + ' not OK. The last payment is held until it is solved.' : left ? left + ' still to check.' : 'All OK.'}</p>${can ? `<div class="row">${p._ck ? saveBtn('cksave', 'Save checks', `data-id="${p.id}"`) : ''}${btn('ckadd', 'Add a point', '', `data-id="${p.id}"`)}${p.steps.received ? link('../stock/', 'Add in Stock app') : ''}</div>` : ''}${billBox(p)}`;
}
const PK = { machine: 'Machine', bill: 'Bill', lr: 'Transport paper' };
function tPics(p) {
  const c = A.can, can = p.status === 'running' && (c.progress || c.receive || c.rfq || c.pay), l = p.photos || [];
  setTimeout(() => loadPics(p), 0);
  return `${can ? `<div class="row" style="margin-bottom:14px">${Object.keys(PK).filter(k => k !== 'bill' || c.rates || c.receive).map(k => btn('photo', '+ ' + PK[k], '', `data-id="${p.id}" data-k="${k}"`)).join('')}</div>` : ''}${l.length ? `<div class="ph">${l.map(f => `<button data-act="pic" data-id="${p.id}" data-f="${esc(f.id)}" aria-label="${PK[f.k]} photo, ${when(f.at)}">${A.pics[f.id] ? `<img alt="" src="data:image/jpeg;base64,${A.pics[f.id]}">` : PK[f.k]}</button>`).join('')}</div>` : '<p style="color:var(--mute)">No photos yet.</p>'}`;
}
async function loadPics(p) {
  for (const f of (p.photos || [])) { if (A.pics[f.id] !== undefined) continue; A.pics[f.id] = ''; const r = await server('photo_get', { id: p.id, fid: f.id }); if (r.data) { A.pics[f.id] = r.data.jpeg; const b = document.querySelector(`.ph [data-f="${CSS.escape(f.id)}"]`); if (b) b.innerHTML = `<img alt="" src="data:image/jpeg;base64,${r.data.jpeg}">`; } }
}

/* ---------- requirement form ---------- */
const fld = (k, label, o) => { o = o || {}; const v = A.F[k] === undefined || A.F[k] === null ? '' : A.F[k]; return `<label class="f ${o.c || ''}">${label}${o.area ? `<textarea class="in" data-f="${k}" rows="${o.area}">${esc(v)}</textarea>` : `<input class="in" data-f="${k}" value="${esc(v)}" type="${o.t || 'text'}" ${o.m ? `inputmode="${o.m}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.list ? `list="${o.list}"` : ''} autocomplete="off">`}${o.h ? `<small>${o.h}</small>` : ''}</label>`; };
const sel = (k, label, opts, c) => `<label class="f ${c || ''}">${label}<select class="in" data-f="${k}">${opts.map(o => `<option value="${esc(o[0])}"${String(A.F[k]) === String(o[0]) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select></label>`;
function startReq(id) {
  const r = id && A.reqs.find(x => x.id === id);
  A.F = r ? Object.assign(copy(r), { _t: 'req', _k: 're/' + id, base: r.rev }) : { _t: 'req', _k: 'new', id: uid(), base: 0, kind: 'client', client: '', orderNo: '', quoteNo: '', needBy: '', note: '', place: '', items: [{ id: uid(), name: '', qty: 1, spec: '' }] };
}
function pgReqForm() {
  const f = A.F, old = f.base > 0;
  return frame('orders', cp(old ? ['#r/' + f.id, reqNo(f)] : ['#orders', 'Orders'], old ? 'Change requirement' : 'New requirement'), `<main style="max-width:860px"><div class="sheet solo">
  <div class="seg" role="group" aria-label="What is it for" style="margin-bottom:18px">${Object.keys(KIND).map(k => `<button style="flex:1;justify-content:center" data-act="kind" data-k="${k}" aria-pressed="${f.kind === k}">${{ client: 'Client order', stock: 'Stock', plant: 'Plant' }[k]}</button>`).join('')}</div>
  ${linkBar()}<div class="frm">${f.kind !== 'stock' ? fld('client', 'Client', { c: 'p1', list: 'ords', h: A.orders.length ? 'Pick from open client orders, or type a name.' : '' }) + fld('orderNo', 'Client order no.') + fld('quoteNo', 'Quote no.') : ''}${fld('needBy', 'Needed by', { t: 'date' })}${fld('place', 'Deliver to', { ph: 'Branch or site' })}</div>
  <datalist id="ords">${A.orders.map(o => `<option value="${esc(o.client)}">${esc([o.no, o.machine].filter(Boolean).join(', '))}</option>`).join('')}</datalist>
  <h2 class="hd" style="margin-top:22px">Machines</h2>${f.items.map((m, i) => `<div class="ln two2"><label class="f nm">Machine<input class="in" data-l="items.${i}.name" value="${esc(m.name)}" placeholder="All geared lathe, 10 ft"></label><label class="f">Quantity<input class="in" data-l="items.${i}.qty" inputmode="decimal" value="${esc(m.qty)}"></label><label class="f w">Must-have specs<textarea class="in" rows="3" data-l="items.${i}.spec" placeholder="Spindle bore 80 mm, 5 HP motor, coolant pump">${esc(m.spec)}</textarea><small>Separate with commas. Each one becomes a check point when the machine arrives.</small></label>${f.items.length > 1 ? `<div class="w">${btn('lndel', 'Remove', 'lk', `data-l="items" data-i="${i}"`)}</div>` : ''}</div>`).join('')}${btn('lnadd', ic('plus') + 'Type another', '', 'data-l="items"')}
  <div class="frm" style="margin-top:20px">${A.can.admin && f.kind !== 'stock' ? fld('sell', 'Client price before GST', { m: 'decimal', h: 'Only you can see this. Used to show the margin.' }) : ''}${fld('note', 'Note', { area: 2, c: 'w' })}</div>
  <div id="ferr"></div><div class="row" style="margin-top:20px">${saveBtn('reqsave', old ? 'Save' : 'Save requirement')}${link(old ? '#r/' + f.id : '#orders', 'Discard', 'lk')}</div></div></main>`);
}

/* ---------- PO form ---------- */
function poPayload(p) { return { id: p.id, reqId: p.reqId, kind: p.kind, client: p.client || '', orderNo: p.orderNo || '', quoteNo: p.quoteNo || '', coId: p.coId, sid: p.sid, lines: p.lines, freight: p.freight, gst: p.gst, deliverBy: p.deliverBy, deliverTo: p.deliverTo, warranty: p.warranty, terms: p.terms, pays: p.pays.map(y => ({ l: y.l, p: y.p, w: y.w })) }; }
function startPo(a, reqId, sid) {
  if (a !== 'new') { const p = A.pos.find(x => x.id === a); if (!p || !p.pays) return false; A.F = Object.assign(copy(poPayload(p)), { _t: 'po', _k: ['pe', a, reqId, sid].join('/'), base: p.rev, no: p.no, ok: !!p.okAt, paidAny: p.pays.some(y => y.paid) }); return true; }
  const r = A.reqs.find(x => x.id === reqId), q = r && r.quotes.find(x => x.sid === sid), co = mainCo(), pays = copy(A.pays);
  const onPo = {}; A.pos.forEach(p => { if (r && p.reqId === r.id && p.status !== 'cancelled') p.lines.forEach(l => { onPo[l.iid] = 1; }); });
  let lines = r ? r.items.filter(m => !onPo[m.id] && (!q || !q.got || q.rates[m.id])).map(m => ({ iid: m.id, name: m.name, spec: m.spec, hsn: m.hsn || '', qty: m.qty, rate: q && q.rates && q.rates[m.id] || '' })) : [];
    const days = q && q.days !== null && q.days !== undefined ? q.days : 0;
  const old = !r && draft();
  if (old) { A.F = Object.assign(old, { _k: ['pe', a, reqId, sid].join('/'), back: true }); return true; }
  A.F = { _t: 'po', _k: ['pe', a, reqId, sid].join('/'), id: uid(), base: 0, reqId: r ? r.id : '', kind: r ? r.kind : 'client', client: r ? r.client : '', orderNo: r ? r.orderNo : '', quoteNo: r ? r.quoteNo || '' : '', coId: co ? co.id : '', sid: sid || '', lines, freight: q ? q.freight || 0 : 0, gst: q && q.gst !== undefined ? q.gst : 18, deliverBy: days ? add(A.today, days) : (r && r.needBy) || add(A.today, 30), deliverTo: (r && r.place) || '', warranty: q && q.war ? q.war + ' months' : '', terms: A.terms, pays };
  return true;
}
function formTotals(f) { const g = f.lines.reduce((s, l) => s + (+l.qty || 0) * (+l.rate || 0), 0), sub = g + (+f.freight || 0), tax = Math.round(sub * (+f.gst || 0)) / 100; return { goods: g, tax, total: sub + tax }; }
const ftot = f => { const t = formTotals(f), s = f.pays.reduce((a, y) => a + (+y.p || 0), 0); return `<div class="tot"><span>Machines</span><span>${num(t.goods)}</span><span>Freight</span><span>${num(+f.freight || 0)}</span><span>GST ${num(+f.gst || 0)}%</span><span>${num(t.tax)}</span><b>Total</b><b>${inr(t.total)}</b></div>${Math.abs(s - 100) > .01 ? `<p class="late" style="margin-top:10px;text-align:right">Payment stages add up to ${num(s)}%. They must be 100%.</p>` : ''}`; };
function payEdit(list, key, lock) { return `${list.map((y, i) => `<div class="pl"><input class="in" data-l="${key}.${i}.l" value="${esc(y.l)}" aria-label="Payment name" ${lock ? 'disabled' : ''}><input class="in" data-l="${key}.${i}.p" value="${esc(y.p)}" inputmode="decimal" aria-label="Percent" ${lock ? 'disabled' : ''}><select class="in" data-l="${key}.${i}.w" aria-label="When" ${lock ? 'disabled' : ''}>${Object.keys(WHEN).map(w => `<option value="${w}"${y.w === w ? ' selected' : ''}>${WHEN[w]}</option>`).join('')}</select><button class="ib" data-act="lndel" data-l="${key}" data-i="${i}" aria-label="Remove payment stage" ${lock || list.length < 2 ? 'disabled' : ''}>${ic('bin')}</button></div>`).join('')}${lock ? '<p style="color:var(--mute)">A payment is made, so the stages are fixed.</p>' : btn('lnadd', ic('plus') + 'Add stage', '', `data-l="${key}"`)}`; }
/* An unfinished new PO is kept on this device, so a phone call or a refresh does not lose it. */
const DKEY = 'tlp_purchase_draft';
const who12 = () => window.PU_LOCAL ? 'demo' : LS.get(TOKEN).slice(-12);
function draft() { try { const d = JSON.parse(LS.get(DKEY) || 'null'); return d && d.who === who12() && d.f && d.f._t === 'po' && (d.f.lines.some(l => l.name) || d.f.sid) && !A.pos.some(p => p.id === d.f.id) ? d.f : null; } catch (e) { return null; } }
const keepDraft = () => { const f = A.F; if (f && f._t === 'po' && !f.base && !f.reqId) LS.set(DKEY, f.lines.some(l => l.name) || f.sid ? JSON.stringify({ who: who12(), f }) : ''); };
const linkBar = () => `<p class="mut" style="margin-bottom:8px">Bring in the products with their specifications from:</p><div class="lb">${btn('pickq', 'Client quote', A.F._t === 'po' && !A.F.lines.length ? 'pri' : '')}${btn('pickp', 'Product list')}</div>`;
const lastBuy = name => { const k = String(name).trim().toLowerCase(); if (!k) return null; const h = A.pos.filter(p => p.okAt && p.status !== 'cancelled' && p.t).map(p => ({ p, l: p.lines.find(l => l.name.trim().toLowerCase() === k) })).filter(x => x.l && x.l.rate).sort((a, b) => a.p.okAt < b.p.okAt ? 1 : -1)[0]; return h ? { rate: h.l.rate, from: 'Last bought from ' + h.p.sup.name + ', ' + day(istDay(h.p.okAt)) } : null; };
function hint(l, i) { const h = lastBuy(l.name) || (l.cost ? { rate: l.cost, from: 'Cost in your price list' } : null); return h && String(h.rate) !== clean(l.rate) ? `<div class="w hint">${esc(h.from)}: ${inr(h.rate)} ${btn('userate', 'Use this', 'lk', `data-i="${i}" data-v="${h.rate}"`)}</div>` : ''; }
function formErr(list) { const e = $('#ferr'); if (!e) return; e.innerHTML = list.length ? `<div class="ban r" role="alert" style="margin:18px 0 0"><div><b>Please correct:</b>${list.map(x => '<br>' + esc(x)).join('')}</div></div>` : ''; if (list.length) e.scrollIntoView({ block: 'center' }); }
function pgPoForm() {
  const f = A.F, old = f.base > 0, sup = A.sups.find(s => s.id === f.sid);
  if (!A.companies.length) return frame('orders', cp(['#orders', 'Orders'], 'New PO'), '<main><div class="emp"><b>No company details found</b><span>Add your companies in the Sales app, under Admin. The PO uses the same name, address and GSTIN.</span><a class="btn" href="../">Open the Sales app</a></div></main>');
  return frame('orders', cp(old ? ['#p/' + f.id, f.no] : f.reqId ? ['#r/' + f.reqId, 'Requirement'] : ['#orders', 'Orders'], old ? 'Change PO' : 'New PO'), `<main style="max-width:940px">${f.ok ? `<div class="ban a"><div>This PO is already approved. ${A.can.admin ? 'Your change is approved when you save. Send the new PO to the supplier again.' : 'A change needs approval again.'}</div></div>` : ''}${f.back ? `<div class="ban b"><div>Your unfinished PO is back.</div>${btn('fresh', 'Start a new one')}</div>` : ''}<div class="sheet solo">
  <h2 class="hd">1. Manufacturer</h2>${sup ? `<div class="pickd"><span class="g"><b>${esc(sup.name)}</b><small>${esc([sup.city, sup.phone, sup.gstin && 'GSTIN ' + sup.gstin].filter(Boolean).join(', '))}</small></span>${btn('picks', 'Change', 'lk')}</div>` : btn('picks', 'Choose or add a manufacturer', 'pri', 'style="width:100%"')}
  <h2 class="hd" style="margin-top:24px">2. Products</h2>${linkBar()}${f.quoteNo ? `<div class="ban b" style="margin:0 0 12px"><div>From quote <b>${esc(f.quoteNo)}</b>${f.client ? ', ' + esc(f.client) : ''}. The supplier does not see this.</div></div>` : ''}
  ${f.lines.map((l, i) => `<div class="ln"><label class="f nm">Product<input class="in" data-l="lines.${i}.name" value="${esc(l.name)}"></label><label class="f">Quantity<input class="in" data-l="lines.${i}.qty" inputmode="decimal" value="${esc(l.qty)}"></label><label class="f">Buying rate each<input class="in" data-l="lines.${i}.rate" inputmode="decimal" placeholder="Before GST" value="${esc(l.rate)}"></label>${hint(l, i)}<label class="f w">Specifications<textarea class="in" rows="${Math.min(8, Math.max(3, String(l.spec).split('\n').length))}" data-l="lines.${i}.spec">${esc(l.spec)}</textarea></label><div class="w row" style="justify-content:space-between"><label class="hs">HSN <input class="in" data-l="lines.${i}.hsn" inputmode="numeric" value="${esc(l.hsn || '')}"></label>${btn('lndel', 'Remove', 'lk', `data-l="lines" data-i="${i}"`)}</div></div>`).join('')}${btn('lnadd', ic('plus') + (f.lines.length ? 'Type another product' : 'Type a product'), '', 'data-l="lines"')}
  <h2 class="hd" style="margin-top:24px">3. Delivery and price</h2><div class="frm">${sel('coId', 'PO from which company', A.companies.map(c => [c.id, c.name + (c.branch || c.city ? ', ' + (c.branch || c.city) : '')]), 'p1')}${fld('deliverTo', 'Deliver to', { ph: 'Branch or site address', list: 'plcs', c: 'p1' })}${fld('deliverBy', 'Deliver by', { t: 'date', c: 'p1' })}${fld('freight', 'Freight', { m: 'decimal' })}${fld('gst', 'GST %', { m: 'decimal' })}</div><datalist id="plcs">${A.companies.map(c => `<option value="${esc([c.name, c.address, c.city, c.pincode].filter(Boolean).join(', '))}"></option>`).join('')}</datalist><p class="late" id="nogst"${(A.companies.find(c => c.id === f.coId) || {}).gstin ? ' hidden' : ''}>This company has no GSTIN saved. Add it in the Sales app, under Admin.</p><div id="ftot">${ftot(f)}</div>
  <details class="more"${f._pay ? ' open' : ''} data-more="_pay"><summary>Payment stages <span>${f.pays.map(y => num(+clean(y.p) || 0) + '%').join(' / ')}</span></summary>${payEdit(f.pays, 'pays', f.paidAny)}</details>
  ${f.reqId ? '' : `<details class="more"${f._cl ? ' open' : ''} data-more="_cl"><summary>Bought for <span>${esc(f.kind === 'stock' ? 'Stock' : f.client || 'client not given')}</span></summary><div class="frm">${sel('kind', 'For', Object.keys(KIND).map(k => [k, KIND[k]]))}${fld('client', 'Client')}${fld('orderNo', 'Client order no.')}${fld('quoteNo', 'Quote no.')}</div><p class="mut">Only your team sees this. It is not printed on the PO.</p></details>`}
  <details class="more"${f._tr ? ' open' : ''} data-more="_tr"><summary>Warranty and terms <span>${esc(f.warranty || 'usual terms')}</span></summary><div class="frm">${fld('warranty', 'Warranty', { c: 'w', ph: '12 months from commissioning' })}${fld('terms', 'Terms printed on the PO', { area: 6, c: 'w' })}</div></details>
  <div id="ferr"></div>
  <div class="row" style="margin-top:20px">${f.ok ? saveBtn('posave', 'Save change') : A.can.admin ? saveBtn('posave', 'Approve and send PO', 'data-m="ok"') : saveBtn('posave', 'Send for approval', 'data-m="submit"')}${f.ok ? '' : '<button class="btn" data-go data-act="posave">Save as draft</button>'}${btn('discard', 'Discard', 'lk', `data-h="${old ? '#p/' + f.id : f.reqId ? '#r/' + f.reqId : '#orders'}"`)}</div></div></main>`);
}
/* What is still missing, in words, before anything is sent to the server. */
function poCheck(f, full) {
  const e = [], n = v => +clean(v), t = f.lines.filter(l => String(l.name).trim());
  if (!A.sups.some(s => s.id === f.sid)) e.push('Choose the manufacturer.');
  if (!t.length) e.push('Add at least one product.');
  t.forEach(l => { if (!(n(l.qty) > 0)) e.push('Quantity for ' + l.name + '.'); if (!(n(l.rate) > 0)) e.push('Buying rate for ' + l.name + '.'); });
  if (!f.deliverBy) e.push('Deliver by date.');
  const p = f.pays.reduce((a, y) => a + (n(y.p) || 0), 0); if (Math.abs(p - 100) > .01) e.push('Payment stages must add up to 100%. Now ' + num(p) + '%.');
  return e;
}

/* ---------- pickers: quotes, products, manufacturers ---------- */
const PICK = { quote: ['Pick from a client quote', 'Client, machine or quote no.'], product: ['Pick from the product list', 'Machine, size or model'], sup: ['Choose manufacturer', 'Name, city or machine'] };
function dPick(what) { A.D = { k: 'pick', what, list: null, n: 0 }; dlg(PICK[what][0], `<input class="in" id="pkq" type="search" placeholder="${PICK[what][1]}" aria-label="${PICK[what][1]}" autocomplete="off"><div id="pkl"></div>`, what === 'sup' ? btn('sup', ic('plus') + 'Add new manufacturer', A.sups.length ? '' : 'pri') : ''); if (what === 'sup') pkSup(''); else pkFind(''); if (innerWidth > 760) $('#pkq').focus(); }
function pkSup(q) {
  q = q.trim().toLowerCase(); const l = A.sups.filter(s => !q || [s.name, s.city, s.makes, s.contact, s.phone].join(' ').toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  $('#pkl').innerHTML = l.length ? `<div class="box">${l.map(s => `<button class="li" data-act="pks" data-id="${s.id}"><span class="g"><b>${esc(s.name)}</b><small>${esc([s.city, s.makes].filter(Boolean).join(', '))}</small></span>${s.score.n ? `<span class="tag">${s.score.ok} of ${s.score.n} on time</span>` : ''}</button>`).join('')}</div>` : `<p class="mut">${A.sups.length ? 'No match. Add it as new.' : 'No manufacturer saved yet. Add the first one; only the name is a must.'}</p>`;
}
async function pkFind(q) {
  const d = A.D, n = ++d.n; $('#pkl').innerHTML = '<p class="mut">Searching…</p>';
  const r = await server('find', { what: d.what, q }); if (A.D !== d || n !== d.n || !$('#pkl')) return;
  if (r.error) { $('#pkl').innerHTML = `<p class="late">${esc(/Unknown purchase/.test(r.error) ? 'This search is not switched on in the Google script yet.' : r.error)}</p>`; return; }
  d.list = r.data.list;
  $('#pkl').innerHTML = d.list.length ? `<div class="box">${d.list.map((x, i) => d.what === 'quote' ? `<button class="li" data-act="pkquote" data-i="${i}"><span class="g"><b>${esc(x.client || 'No client name')}</b><small>${esc(nameOf(x.items.filter(m => !m.more)).join(', '))}</small><small>${esc([x.no, day(x.date), x.order && 'order ' + x.order].filter(Boolean).join(', '))}</small></span><span class="tag ${x.status === 'Won' ? 'g' : ''}">${esc(x.status)}</span></button>` : `<button class="li" data-act="pkprod" data-i="${i}"><span class="g"><b>${esc(x.name)}</b><small>${esc(x.spec.split('\n').slice(0, 4).join(', '))}</small></span><span class="rt">${x.cost ? `<b>${inr(x.cost)}</b><small>your cost</small>` : ''}<span class="act">${d.got && d.got[x.key] ? 'Added' : 'Add'}</span></span></button>`).join('')}</div>${r.data.more ? '<p class="mut" style="margin-top:8px">Showing the first ' + d.list.length + '. Type more to narrow down.</p>' : ''}` : `<p class="mut">${q ? 'Nothing matches.' : d.what === 'quote' ? 'No quotations found.' : 'The product list is empty. Open the Sales app once as admin to fill it.'}</p>`;
}
function dQuoteItems(x) { A.D = { k: 'qi', x }; dlg(x.client || x.no, `<p class="mut">${esc([x.no, day(x.date), x.order && 'order ' + x.order].filter(Boolean).join(', '))}</p><div class="box">${x.items.map((m, i) => `<label class="li"><input type="checkbox" class="qi" data-i="${i}"${m.more ? '' : ' checked'}><span class="g"><b>${esc(m.name)}</b><small>${esc(m.spec.split('\n').slice(0, 3).join(', '))}</small></span><span>${num(m.qty)} no.</span></label>`).join('')}</div>`, btn(A.D.direct ? 'x' : 'pickq', 'Back') + btn('qiadd', 'Add ticked products', 'pri')); }
function addItems(list) {
  const f = A.F, k = f._t === 'po' ? 'lines' : 'items'; f[k] = f[k].filter(l => String(l.name).trim());
  list.forEach(m => f[k].push(k === 'lines' ? { iid: '', name: m.name, spec: m.spec, hsn: m.hsn || '', qty: m.qty || 1, rate: '', cost: m.cost || 0 } : { id: uid(), name: m.name, spec: m.spec, hsn: m.hsn || '', qty: m.qty || 1 }));
}
function useQuote(x, items) {
  const f = A.F; addItems(items); f.quoteNo = f.quoteNo && f.quoteNo !== x.no && !f.quoteNo.includes(x.no) ? f.quoteNo + ', ' + x.no : x.no; if (!f.client) f.client = x.client; if (!f.orderNo) f.orderNo = x.order; if (f.kind === 'stock') f.kind = 'client';
  if (f._t === 'po' && !f.base && A.companies.some(c => c.id === x.coId)) f.coId = x.coId;
}
/* Opened from a quotation in the Sales app: purchase/#fq/<quote id> */
async function fromQuote(id) {
  const r = await server('find', { what: 'quote', id }), x = r.data && r.data.list[0];
  if (!x) { toast(r.error || 'This quotation was not found.', true); return location.replace('#orders'); }
  LS.set(DKEY, ''); A.F = null; if (A.can.rfq) startPo('new', '', ''); else startReq('');
  useQuote(x, x.items.filter(m => !m.more)); keepDraft(); location.replace(A.can.rfq ? '#pe/new' : '#new');
}

/* ---------- suppliers and settings ---------- */
function pgSup() {
  const q = A.q.trim().toLowerCase(), l = A.sups.filter(s => !q || [s.name, s.city, s.makes, s.contact, s.phone].join(' ').toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  return frame('sup', cp(null, 'Suppliers', A.can.rfq ? btn('sup', ic('plus') + 'New', 'pri') : '', true).replace('<span class="sp"></span>', `<input class="srch" id="srch" type="search" placeholder="Search supplier, city or machine" aria-label="Search suppliers" value="${esc(A.q)}"><span class="sp"></span>`), `<main id="res">${supRows(l)}</main>`);
}
const supRows = l => l.length ? `<div class="box">${l.map(s => `<button class="li" data-act="sup" data-id="${s.id}"><span class="g"><b>${esc(s.name)}</b><small>${esc([s.city, s.contact, s.phone].filter(Boolean).join(', '))}</small>${s.makes ? `<small>${esc(s.makes)}</small>` : ''}</span><span class="rt"><span class="tag ${s.score.n ? (s.score.ok === s.score.n ? 'g' : s.score.ok * 2 < s.score.n ? 'r' : 'a') : ''}">${s.score.n ? s.score.ok + ' of ' + s.score.n + ' on time' : 'No past order'}</span>${s.score.bad ? `<small>${s.score.bad} with missing items</small>` : ''}</span></button>`).join('')}</div>` : `<div class="emp"><b>${A.sups.length ? 'No supplier matches' : 'No suppliers yet'}</b><span>${A.sups.length ? 'Try another word.' : 'Add the factories you buy from. Their phone and email are used for RFQs and POs.'}</span></div>`;
function startSet() { A.F = { _t: 'set', _k: 'set', pays: copy(A.rules.pays), terms: A.rules.terms, users: copy(A.rules.users) }; }
function pgSet() {
  const f = A.F;
  return frame('set', cp(null, 'Settings', saveBtn('setsave', 'Save'), true), `<main style="max-width:1060px"><div class="sheet solo"><h2 class="hd">Who can do what</h2><p style="color:var(--mute);margin-bottom:10px">You can do everything. Only you can approve POs and see client price and margin. A new person can only raise requirements.</p>
  ${A.team.length ? `<div class="x"><table class="rt2"><thead><tr><th scope="col">Person</th>${RIGHTS.map(r => `<th scope="col">${r[1]}</th>`).join('')}</tr></thead><tbody>${A.team.map(u => { const h = f.users[u.id] || ['raise'], auto = k => (k === 'sup' || k === 'rates') && (h.includes('rfq') || h.includes('pay')); return `<tr><th scope="row">${esc(u.name)}</th>${RIGHTS.map(r => `<td><input type="checkbox" data-act="right" data-u="${esc(u.id)}" data-r="${r[0]}" aria-label="${esc(u.name)}: ${r[1]}"${h.includes(r[0]) || auto(r[0]) ? ' checked' : ''}${auto(r[0]) ? ' disabled' : ''}></td>`).join('')}</tr>`; }).join('')}</tbody></table></div>` : '<p>No other approved person yet.</p>'}
  <h2 class="hd" style="margin-top:26px">Usual payment stages</h2>${payEdit(f.pays, 'pays')}
  <div class="frm" style="margin-top:24px">${fld('terms', 'Usual terms on the PO', { area: 8, c: 'w' })}</div></div></main>`);
}

/* ---------- dialogs ---------- */
function dlg(t, body, foot, wide) { const d = $('#dlg'); d.className = wide ? 'wide' : ''; d.innerHTML = `<div class="dh"><h2 id="dlgt">${esc(t)}</h2><button class="ib" style="border:0" data-act="x" aria-label="Close">${ic('x')}</button></div><div class="db">${body}</div>${foot ? `<div class="df">${foot}</div>` : ''}`; if (!d.open) d.showModal(); }
const shut = () => { const d = $('#dlg'); if (d.open) d.close(); A.D = null; };
const di = (id, label, v, o) => { o = o || {}; return `<label class="f ${o.c || ''}">${label}<input class="in" id="${id}" type="${o.t || 'text'}" value="${esc(v)}" ${o.m ? `inputmode="${o.m}"` : ''} ${o.max ? `max="${o.max}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>${o.h ? `<small>${o.h}</small>` : ''}</label>`; };
const val = id => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };
const waNo = p => { let n = String(p || '').replace(/[^0-9+]/g, ''); const plus = n[0] === '+'; n = n.replace(/\D/g, ''); if (!plus) { n = n.replace(/^0+/, ''); if (n.length === 10) n = '91' + n; } return n.length >= 10 ? n : ''; };
const waUrl = (p, t) => `https://wa.me/${waNo(p)}?text=${encodeURIComponent(t)}`;
const mailUrl = (to, s, b) => `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(s)}&body=${encodeURIComponent(b)}`;
const mainCo = () => A.companies.find(c => c.def && c.gstin) || A.companies.find(c => c.gstin) || A.companies[0];
const ours = () => { const c = mainCo(); return c ? c.name : 'TL Pathak Group'; };
/* The client's name is never put in a message to a supplier. */
function rfqText(r, s, again) {
  return `${s.contact ? 'Dear ' + s.contact : 'Dear Sir'},\n\n${again ? 'We are still waiting for your quotation for our enquiry ' + reqNo(r) + ':' : 'Please send your best quotation for our enquiry ' + reqNo(r) + ':'}\n\n${r.items.map((m, i) => `${i + 1}. ${m.name}, ${num(m.qty)} no.${m.spec ? '\n   ' + m.spec.replace(/\n/g, '\n   ') : ''}`).join('\n')}\n\nPlease include:\n- Rate and GST\n- Delivery days\n- Payment terms and warranty\n- Freight and loading\n- Photos and running video${r.replyBy ? '\n\nKindly reply by ' + day(r.replyBy) + '.' : ''}\n\nThank you,\n${A.me.name}\n${ours()}`;
}
function dRfq(r) {
  A.D = { k: 'rfq', id: r.id };
  dlg('Ask for rates, ' + reqNo(r), `${di('rby', 'Reply by', r.replyBy || add(A.today, 3), { t: 'date', h: 'After this date the app puts the supplier in your To do list for a reminder.' })}<p style="color:var(--mute)">Your message opens ready to send. The client's name is not in it.</p><div class="box">${A.sups.length ? A.sups.slice().sort((a, b) => a.name.localeCompare(b.name)).map(s => { const q = r.quotes.find(x => x.sid === s.id); return `<div class="li" style="flex-wrap:wrap"><span class="g" style="flex:1 1 150px"><b>${esc(s.name)}</b><small>${esc([s.city, s.makes].filter(Boolean).join(', '))}</small>${q && q.asked ? `<small class="act">Asked ${when(q.asked)}</small>` : ''}</span><span class="row">${waNo(s.phone) ? btn('askwa', 'WhatsApp', q ? '' : 'pri', `data-id="${r.id}" data-sid="${s.id}"`) : ''}${s.email ? btn('askmail', 'Email', '', `data-id="${r.id}" data-sid="${s.id}"`) : ''}${!waNo(s.phone) && !s.email ? btn('sup', 'Add phone', '', `data-id="${s.id}"`) : ''}</span></div>`; }).join('') : '<div class="li">No suppliers yet. Add one first.</div>'}</div>`, btn('sup', ic('plus') + 'New supplier') + btn('x', 'Done', 'pri'));
}
async function ask(r, sid, how) {
  const s = A.sups.find(x => x.id === sid); if (!s) return toast('This supplier is no longer in the list.', true);
  const by = val('rby') || r.replyBy || add(A.today, 3), again = r.quotes.some(q => q.sid === sid && q.asked), t = rfqText(Object.assign({}, r, { replyBy: by }), s, again);
  openUrl(how === 'mail' ? mailUrl(s.email, 'Enquiry ' + reqNo(r) + ', ' + title(r.items), t) : waUrl(s.phone, t));
  const o = await send('rfq_send', { id: r.id, sids: [sid], replyBy: by }, again ? 'Reminder noted' : 'Noted as asked'); if (o) { render(); if (A.D && A.D.k === 'rfq') dRfq(o.req); }
}
function openUrl(u) { if (window.PU_LOCAL) { toast('In the live app this opens WhatsApp or email with the message ready.'); return; } if (/^mailto:/.test(u)) location.href = u; else window.open(u, '_blank', 'noopener'); }
function dQuote(r, sid) {
  const q = sid && r.quotes.find(x => x.sid === sid) || {}; A.D = { k: 'quote', id: r.id, sid };
  const g = (v, d) => v === undefined || v === null ? d : v;
  dlg(sid ? 'Quote from ' + q.name : 'Enter a quote', `${sid ? '' : `<label class="f">Supplier<select class="in" id="qs"><option value="">Choose supplier</option>${A.sups.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>`}<div class="frm">${r.items.map((m, i) => di('qr' + i, esc(r.items.length > 1 ? m.name : 'Rate each, before GST'), g(q.rates && q.rates[m.id], ''), { m: 'decimal', c: 'w', h: r.items.length > 1 ? 'Rate each, before GST. Leave empty if not quoted.' : '' })).join('')}${di('qf', 'Freight', g(q.freight, ''), { m: 'decimal', ph: '0' })}${di('qg', 'GST %', g(q.gst, 18), { m: 'decimal' })}${di('qd', 'Ready in, days', g(q.days, ''), { m: 'numeric' })}${di('qa', 'Advance %', g(q.adv, ''), { m: 'decimal' })}${di('qw', 'Warranty, months', g(q.war, ''), { m: 'numeric' })}${di('qm', 'Specs not met', g(q.miss, ''), { ph: 'Empty means all met' })}${di('qn', 'Note', g(q.note, ''), { c: 'w' })}</div>`, (sid && !q.got ? btn('qdrop', 'Remove supplier', 'lk', `data-id="${r.id}" data-sid="${sid}"`) : '') + saveBtn('qsave', 'Save quote'));
}
function dSup(id) {
  const s = id && A.sups.find(x => x.id === id) || {}, from = A.D && A.D.k === 'rfq' ? A.D.id : '', pick = !id && A.D && A.D.k === 'pick' && A.F && A.F._t === 'po', typed = pick ? val('pkq') : ''; A.D = { k: 'sup', id: id || uid(), base: id ? s.rev : 0, from, pick };
  if (id && !A.can.rfq) return dlg(s.name, `<div class="kv" style="grid-template-columns:1fr;margin:0">${kv('City', s.city)}${kv('Contact', s.contact)}${kv('Phone', s.phone)}${kv('Email', s.email)}${kv('Makes', s.makes)}</div>`);
  dlg(id ? s.name : 'New manufacturer or supplier', `<div class="frm">${di('sn', 'Company name', s.name || typed, { c: 'w' })}${di('sc', 'Contact person', s.contact || '')}${di('sp', 'WhatsApp number', s.phone || '', { t: 'tel', h: 'For other countries start with + and the code.' })}${di('se', 'Email', s.email || '', { t: 'email', c: 'p1' })}${di('sy', 'City', s.city || '', { c: 'p1' })}${di('sm', 'Machines they make', s.makes || '', { c: 'w', ph: 'Lathe, shaper, drill' })}${di('sg', 'GSTIN', s.gstin || '', { c: 'w' })}${di('sa', 'Address', s.address || '', { c: 'w' })}${di('so', 'Note', s.note || '', { c: 'w' })}</div>`, (id && A.can.admin ? btn('supdel', 'Delete', 'lk', `data-id="${id}"`) : '') + saveBtn('supsave', 'Save'));
}
function dStep(p, s) {
  const n = stepNow(p), left = STEPS.slice(n + 1); s = s || left[0][0];
  if (s === 'advance' && A.can.pay && p.pays && p.pays[0].w === 'po' && !p.pays[0].paid) return dPay(p, 0);
  A.D = { k: 'step', id: p.id };
  dlg('Update progress', `<label class="f">Step<select class="in" id="ps">${left.map(x => `<option value="${x[0]}"${x[0] === s ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></label>${di('pd', 'Date', A.today, { t: 'date', max: A.today })}${di('pn', 'Note', '', { ph: s === 'dispatched' ? 'Vehicle or LR number' : '' })}`, saveBtn('stepsave', 'Mark done'));
}
function dPay(p, i) {
  const y = p.pays[i], hold = i === p.pays.length - 1 && p.missing; A.D = { k: 'pay', id: p.id, i };
  if (p.hold) return dlg('Payment on hold', `<p>The supplier bill is ${inr(p.bill.amt - p.t.total)} more than the PO. ${A.can.admin ? 'Accept the bill first, or ask for a corrected bill.' : 'The administrator must accept the bill first.'}</p>`);
  if (hold && !A.can.admin) return dlg('Last payment is held', `<p>${p.missing} point(s) are marked Not OK. Mark them OK when the supplier solves them.</p>`);
  dlg(y.l, `${hold ? `<div class="ban r" style="margin:0"><div>${p.missing} point(s) are still Not OK. Recording this payment releases the last amount anyway.</div></div>` : ''}<p style="color:var(--mute)">This only records a payment you have made. It does not send money.</p>${di('ya', 'Amount paid', amounts(p)[i], { m: 'decimal' })}${di('yd', 'Date', A.today, { t: 'date', max: A.today })}${di('yr', 'Bank reference', '', { ph: 'UTR or cheque number' })}`, saveBtn('paysave', 'Record payment'));
}
const sure = (t, text, act, label, more, why) => dlg(t, `<p>${esc(text)}</p>${why ? di('why', why, '') : ''}`, btn('x', 'Go back') + `<button class="btn red" data-go data-act="${act}" ${more}>${label}</button>`);

/* ---------- PO paper ---------- */
const addr = c => [c.address, [c.city, c.pincode].filter(Boolean).join(' ')].filter(Boolean).join('\n');
function poDoc(p) {
  return `<div class="doc"><div class="h"><div><strong>${esc(p.co.name)}</strong><p>${esc(addr(p.co))}</p>${p.co.gstin ? 'GSTIN ' + esc(p.co.gstin) : ''}</div><div style="text-align:right"><b>PURCHASE ORDER</b><br>${esc(p.no)}${p.ver ? '<br>Change ' + p.ver : ''}<br>${day(istDay(p.okAt || p.made), 1)}</div></div>
  <div><b>To: ${esc(p.sup.name)}</b><p>${esc([p.sup.address, p.sup.city].filter(Boolean).join('\n'))}</p>${p.sup.gstin ? 'GSTIN ' + esc(p.sup.gstin) : ''}</div>${tItems(Object.assign({}, p, { terms: '' }))}
  <div><b>Deliver by ${day(p.deliverBy, 1)}</b>${p.deliverTo ? ' to ' + esc(p.deliverTo) : ''}</div><div><b>Payment</b>${p.pays.map((y, i) => `<br>${num(y.p)}% ${esc(y.l)}, ${inr(amounts(p)[i])}`).join('')}</div>${p.terms ? `<div><b>Terms</b><p>${esc(p.terms)}</p></div>` : ''}<div style="text-align:right">For ${esc(p.co.name)}<br><br>Authorised signatory</div></div>`;
}
const approved = p => p.status === 'running' || p.status === 'closed';
function dPo(p, sendIt) {
  A.D = { k: 'po', id: p.id };
  const ok = approved(p), d = `data-id="${p.id}"`;
  dlg(sendIt ? 'PO approved, now send it' : 'Purchase order', (ok ? '' : '<div class="ban a" style="margin:0"><div>Not approved yet. It can be sent after approval.</div></div>') + poDoc(p), btn('popdf', 'Share PDF', ok && !p.sentAt ? 'pri' : '', d) + (ok ? (waNo(p.sup.phone) ? btn('powa', 'WhatsApp message', '', d) : '') + (p.sup.email ? btn('pomail', 'Email', '', d) : '') + (p.status === 'running' && !p.sentAt ? btn('posent', 'Mark as sent', '', d) : '') : ''), true);
}
const poText = p => `${p.sup.contact ? 'Dear ' + p.sup.contact : 'Dear Sir'},\n\nPlease find our purchase order ${p.no}${p.ver ? ' (change ' + p.ver + ')' : ''}.\n\n${p.lines.map((l, i) => `${i + 1}. ${l.name}, ${num(l.qty)} no., Rs ${num(l.rate)} each`).join('\n')}\n\nTotal with GST: Rs ${num(p.t.total)}\nDeliver by: ${day(p.deliverBy)}${p.deliverTo ? '\nDeliver to: ' + p.deliverTo : ''}\n\nKindly confirm this order.\n\n${A.me.name}\n${p.coName}`;
const loadJs = src => new Promise((ok, no) => { if (window.jspdf) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('x')); document.head.append(s); });
const plain = s => String(s || '').replace(/₹/g, 'Rs ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[ØøΦφ⌀]/g, 'dia ').replace(/×/g, 'x').replace(/[^\x20-\x7E\n\u00A0-\u00FF]/g, '');
let logo; async function getLogo() { if (logo !== undefined) return logo; try { const b = await (await fetch('../home/logo.png')).blob(); if (!/image/.test(b.type)) throw 0; logo = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); const im = new Image(); im.src = logo; await im.decode(); logo = { d: logo, r: im.width / im.height }; } catch (e) { logo = null; } return logo; }
async function poPdf(p) {
  await loadJs('jspdf.umd.min.js'); const lg = await getLogo(), d = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), L = 15, R = 195; let y = 14;
  const f = (sz, b, c) => { d.setFont('helvetica', b ? 'bold' : 'normal'); d.setFontSize(sz); d.setTextColor(c || '#1F2937'); };
  const need = h => { if (y + h > 280) { d.addPage(); y = 18; } };
  const para = (t, x, w, lh) => { d.splitTextToSize(plain(t), w).forEach(s => { need(lh); d.text(s, x, y); y += lh; }); };
  if (lg) { const h = 17; d.addImage(lg.d, 'PNG', L, y - 3, h * lg.r, h, undefined, 'FAST'); }
  f(15, 1, '#0E5683'); d.text('PURCHASE ORDER', R, y + 2, { align: 'right' }); f(10, 0); d.text(plain(p.no), R, y + 8, { align: 'right' }); d.text('Date: ' + day(istDay(p.okAt || p.made), 1) + (p.ver ? '   Change ' + p.ver : ''), R, y + 13, { align: 'right' });
  y += 17; d.setDrawColor('#C4161C'); d.setLineWidth(.8); d.line(L, y, R, y); y += 7;
  const top = y, half = 86; f(9, 0, '#566072'); d.text('From', L, y); y += 5; f(11, 1); para(p.co.name, L, half, 5); f(9.5, 0); para([addr(p.co), p.co.gstin && 'GSTIN: ' + p.co.gstin, [p.co.phone, p.co.email].filter(Boolean).join(', ')].filter(Boolean).join('\n'), L, half, 4.6); const y1 = y;
  y = top; f(9, 0, '#566072'); d.text('To', 108, y); y += 5; f(11, 1); para(p.sup.name, 108, half, 5); f(9.5, 0); para([p.sup.address, p.sup.city, p.sup.gstin && 'GSTIN: ' + p.sup.gstin, p.sup.contact, p.sup.phone].filter(Boolean).join('\n'), 108, half, 4.6);
  y = Math.max(y, y1) + 4;
  const head = () => { d.setFillColor('#E4F1FA'); d.rect(L, y - 5, R - L, 8, 'F'); f(9.5, 1); d.text('No.', L + 2, y); d.text('Machine and specifications', L + 12, y); d.text('Qty', 136, y, { align: 'right' }); d.text('Rate (Rs)', 164, y, { align: 'right' }); d.text('Amount (Rs)', R - 2, y, { align: 'right' }); y += 8; };
  need(24); head();
  p.lines.forEach((l, i) => { need(16); f(10, 1); d.text(String(i + 1), L + 2, y); d.text(num(l.qty), 136, y, { align: 'right' }); d.text(num(l.rate), 164, y, { align: 'right' }); d.text(num(l.qty * l.rate), R - 2, y, { align: 'right' }); para(l.name, L + 12, 100, 5); if (l.hsn) { f(9, 0, '#566072'); para('HSN ' + l.hsn, L + 12, 100, 4.3); } if (l.spec) { f(9, 0, '#566072'); para(l.spec, L + 12, 100, 4.3); } y += 2; d.setDrawColor('#D9DFE8'); d.setLineWidth(.2); d.line(L, y - 2, R, y - 2); y += 4; });
  need(32); [['Machines', p.t.goods], ['Freight', p.freight], [taxName(p) + ' ' + num(p.gst) + '%', p.t.tax]].forEach(r => { f(10, 0); d.text(r[0], 130, y); d.text(num(r[1]), R - 2, y, { align: 'right' }); y += 5.5; }); f(12.5, 1, '#0E5683'); y += 1; d.text('Total', 130, y); d.text('Rs ' + num(p.t.total), R - 2, y, { align: 'right' }); y += 10;
  const sec = (h, t) => { need(14); f(10.5, 1); d.text(h, L, y); y += 5; f(9.5, 0); para(t, L, R - L, 4.7); y += 3; };
  sec('Delivery', 'By ' + day(p.deliverBy, 1) + (p.deliverTo ? ', to ' + p.deliverTo : '')); sec('Payment', p.pays.map((x, i) => num(x.p) + '%  ' + x.l + ', Rs ' + num(amounts(p)[i])).join('\n')); if (p.warranty) sec('Warranty', p.warranty); if (p.terms) sec('Terms', p.terms);
  need(30); y += 4; f(10, 1); d.text('For ' + plain(p.co.name), R, y, { align: 'right' }); y += 18; f(9.5, 0); d.text('Authorised signatory', R, y, { align: 'right' }); if (p.okBy) d.text('Approved in the app by ' + plain(p.okBy), L, y);
  if (!approved(p)) { const n = d.getNumberOfPages(); for (let k = 1; k <= n; k++) { d.setPage(k); f(9, 1, '#B3121A'); d.text('DRAFT, NOT APPROVED', 105, 290, { align: 'center' }); } }
  return { blob: d.output('blob'), name: plain(p.no).replace(/[^A-Za-z0-9]+/g, '-') + '.pdf' };
}
async function sharePdf(p) {
  busy(1);
  try {
    const o = await poPdf(p), file = new File([o.blob], o.name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ files: [file], title: o.name }); } catch (e) { if (e.name !== 'AbortError') save(o); else return; } } else save(o);
  } catch (e) { toast('The PDF could not be made. Check the internet and try again.', true); } finally { busy(-1); }
}
function save(o) { const a = document.createElement('a'); a.href = URL.createObjectURL(o.blob); a.download = o.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); toast('PDF ready: ' + o.name); }

/* ---------- photos ---------- */
function addPhoto(p, k) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return; let j;
    try { const b = await createImageBitmap(f), s = Math.min(1, 1500 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * s); c.height = Math.round(b.height * s); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); j = c.toDataURL('image/jpeg', .78).split(',')[1]; } catch (e) { return toast('This picture could not be read. Take a photo or choose a JPG.', true); }
    const o = await send('photo_add', { id: p.id, k, jpeg: j }, 'Photo added'); if (o) { A.pics[o.fid] = j; render(); }
  }; i.click();
}

/* ---------- drawing the page ---------- */
let last = '';
function render() {
  const r = route(), app = $('#app');
  if (A.state !== 'ok') { app.innerHTML = { load: '<div class="mid"><p>Opening Purchase…</p></div>', login: '<div class="mid"><h1>Please sign in</h1><p>Sign in on the app home first. Purchase uses the same login.</p><a class="btn pri" href="../home/">Open the app home</a></div>', off: '<div class="mid"><h1>Purchase is not switched on yet</h1><p>The administrator has to add the Purchase part to the Google script once.</p><a class="btn" href="../home/">Back to apps</a></div>', err: `<div class="mid"><h1>Could not open</h1><p>${esc(A.err)}</p><button class="btn pri" data-act="refresh">Try again</button><a class="btn lk" href="../home/">Back to apps</a></div>` }[A.state]; return; }
  const form = { 'new': 1, re: 1, pe: 1, set: 1, fq: 1 }[r.v];
  if (!form) A.F = null;
  if (r.v === 'new' && (!A.F || A.F._k !== 'new')) startReq('');
  if (r.v === 're' && (!A.F || A.F._k !== 're/' + r.a)) { if (A.reqs.some(x => x.id === r.a)) startReq(r.a); else return go('#orders'); }
  if (r.v === 'pe' && (!A.F || A.F._k !== ['pe', r.a, r.b, r.c].join('/'))) { if (!A.can.rfq || !startPo(r.a, r.b, r.c)) return go('#orders'); }
  if (r.v === 'set') { if (!A.can.admin) return go('#today'); if (!A.F || A.F._t !== 'set') startSet(); }
  if (r.v === 'fq') { app.innerHTML = '<div class="mid"><p>Bringing in the quotation…</p></div>'; if (!A.fq) { A.fq = true; fromQuote(r.a).finally(() => { A.fq = false; }); } return; }
  if (r.v === 'sup' && !A.can.sup) return go('#today');
  const y = scrollY, sb = document.querySelector('.board'), sx = sb ? sb.scrollLeft : 0;
  if (r.v === 'p' && r.b) A.tab[r.a] = r.b;
  app.innerHTML = r.v === 'orders' ? pgOrders() : r.v === 'r' ? pgReq(A.reqs.find(x => x.id === r.a)) : r.v === 'p' ? pgPo(A.pos.find(x => x.id === r.a), A.tab[r.a]) : r.v === 'sup' ? pgSup() : r.v === 'set' ? pgSet() : r.v === 'new' || r.v === 're' ? pgReqForm() : r.v === 'pe' ? pgPoForm() : pgToday();
  const now = r.v + '/' + r.a; if (now !== last) scrollTo(0, 0); else { scrollTo(0, y); const b2 = document.querySelector('.board'); if (b2) b2.scrollLeft = sx; } last = now;
  const c = document.querySelector('.sbar .c'); if (c) c.parentNode.scrollLeft = c.offsetLeft - c.parentNode.offsetLeft - 60;
  document.querySelectorAll('.chips [aria-pressed=true],.tabs [aria-selected=true]').forEach(e => { e.parentNode.scrollLeft = e.offsetLeft - e.parentNode.offsetLeft - 40; });
  document.title = 'Purchase'; busy(0);
}
addEventListener('hashchange', () => { shut(); A.q = ''; render(); });

const NEWLINE = { items: () => ({ id: uid(), name: '', qty: 1, spec: '' }), lines: () => ({ iid: '', name: '', spec: '', hsn: '', qty: 1, rate: '' }), pays: () => ({ l: '', p: '', w: 'received' }) };
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'srch') { A.q = t.value; $('#res').innerHTML = route().v === 'sup' ? supRows(A.sups.filter(s => [s.name, s.city, s.makes, s.contact, s.phone].join(' ').toLowerCase().includes(A.q.trim().toLowerCase()))) : orderRows(); return; }
  if (t.id === 'pkq') { if (A.D.what === 'sup') return pkSup(t.value); clearTimeout(A.D.tm); A.D.tm = setTimeout(() => pkFind(t.value), 350); return; }
  if (!A.F) return;
  if (t.dataset.f) { A.F[t.dataset.f] = t.value; if (t.dataset.f === 'client') { const o = A.orders.find(x => x.client === t.value); if (o) { ['orderNo', 'quoteNo'].forEach(k => { const v = k === 'orderNo' ? o.no : o.quote; if (!A.F[k] && v) { A.F[k] = v; const n = $('[data-f=' + k + ']'); if (n) n.value = v; } }); const m = A.F.items[0]; if (m && !m.name && o.machine) { m.name = o.machine; const i = $('[data-l="items.0.name"]'); if (i) i.value = o.machine; } } } }
  if (t.dataset.l && t.dataset.l.includes('.')) { const k = t.dataset.l.split('.'); A.F[k[0]][+k[1]][k[2]] = t.value; }
  const tot = $('#ftot'); if (tot && A.F._t === 'po') tot.innerHTML = ftot(A.F);
  if (t.dataset.f === 'coId' && $('#nogst')) $('#nogst').hidden = !!(A.companies.find(c => c.id === t.value) || {}).gstin;
  keepDraft();
});
document.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.more; if (k && A.F) A.F[k] = e.target.open; }, true);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'note') { const b = document.querySelector('[data-act=note]'); if (b) b.click(); } });
const clean = s => String(s === null || s === undefined ? '' : s).replace(/[,₹\s]/g, '');

const DO = {
  x: shut, refresh: () => { if (A.state === 'err') { A.state = 'load'; render(); } sync(); },
  flt: d => { A.flt = d.f; go('#orders'); }, mode: d => { A.mode = d.m; LS.set('tlp_purchase_mode', d.m); render(); }, open: d => go(d.h),
  tab: d => { A.tab[d.id] = d.t; const r = route(); if (r.b) { history.replaceState(null, '', '#p/' + d.id); } render(); },
  kind: d => { A.F.kind = d.k; render(); }, lnadd: d => { A.F[d.l].push(NEWLINE[d.l]()); render(); }, lndel: d => { A.F[d.l].splice(+d.i, 1); if (d.l === 'pays') A.F._pay = true; keepDraft(); render(); },
  newpo: () => go('#pe/new'), fresh: () => { LS.set(DKEY, ''); A.F = null; render(); }, discard: d => { LS.set(DKEY, ''); A.F = null; go(d.h); },
  pickq: () => dPick('quote'), pickp: () => dPick('product'), picks: () => dPick('sup'), pks: d => { A.F.sid = d.id; keepDraft(); shut(); render(); },
  pkquote: d => dQuoteItems(A.D.list[+d.i]), qiadd: () => { const x = A.D.x, l = [...document.querySelectorAll('.qi:checked')].map(e => x.items[+e.dataset.i]); if (!l.length) return toast('Tick at least one product.', true); useQuote(x, l); keepDraft(); shut(); render(); toast(l.length + (l.length === 1 ? ' product added' : ' products added')); },
  pkprod: (d, r, p, t) => { const x = A.D.list[+d.i]; addItems([x]); (A.D.got = A.D.got || {})[x.key] = 1; t.querySelector('.act').textContent = 'Added'; keepDraft(); render(); toast(x.name + ' added'); },
  userate: d => { A.F.lines[+d.i].rate = d.v; keepDraft(); render(); },
  right: d => { const u = A.F.users, l = u[d.u] || ['raise']; u[d.u] = l.includes(d.r) ? l.filter(x => x !== d.r) : l.concat(d.r); render(); },
  note: async d => { const t = val('note'); if (!t) return toast('Type the note first.', true); if (await send('note', { kind: d.k, id: d.id, text: t }, 'Note added')) render(); },
  reqsave: async () => { const f = copy(A.F); f.items.forEach(m => { m.qty = clean(m.qty); }); if (f.sell !== undefined) f.sell = clean(f.sell); if (f.kind === 'stock') { f.client = ''; f.orderNo = ''; } const o = await send('req_save', { req: f, base: f.base }, 'Saved'); if (o) { A.F = null; location.replace('#r/' + o.req.id); } },
  reqcancel: (d, r) => sure('Cancel this requirement?', reqNo(r) + ', ' + title(r.items) + '.', 'reqcancel2', 'Cancel requirement', `data-id="${r.id}"`, 'Reason'), reqcancel2: async d => { if (await send('req_cancel', { id: d.id, why: val('why') }, 'Cancelled')) { shut(); render(); } },
  rfq: (d, r) => dRfq(r), ask: (d, r) => { const s = A.sups.find(x => x.id === d.sid); if (s && !waNo(s.phone) && !s.email) return dSup(d.sid); ask(r, d.sid, s && waNo(s.phone) ? 'wa' : 'mail'); }, askwa: (d, r) => ask(r, d.sid, 'wa'), askmail: (d, r) => ask(r, d.sid, 'mail'),
  quote: (d, r) => dQuote(r, d.sid), qdrop: async d => { if (await send('quote_drop', { id: d.id, sid: d.sid }, 'Removed')) { shut(); render(); } },
  qsave: async () => { const r = A.reqs.find(x => x.id === A.D.id), sid = A.D.sid || val('qs'); if (!sid) return toast('Choose the supplier.', true); const rates = {}; r.items.forEach((m, i) => { rates[m.id] = clean(val('qr' + i)); }); if (await send('quote_save', { id: r.id, quote: { sid, rates, freight: clean(val('qf')), gst: clean(val('qg')), days: clean(val('qd')), adv: clean(val('qa')), war: clean(val('qw')), miss: val('qm'), note: val('qn') } }, 'Quote saved')) { shut(); render(); } },
  sup: d => dSup(d.id), supsave: async () => { const D0 = A.D, o = await send('sup_save', { base: D0.base, sup: { id: D0.id, name: val('sn'), contact: val('sc'), phone: val('sp'), email: val('se'), city: val('sy'), makes: val('sm'), gstin: val('sg'), address: val('sa'), note: val('so') } }, 'Supplier saved'); if (o) { if (D0.pick && A.F) { A.F.sid = o.sup.id; keepDraft(); } shut(); render(); const r = D0.from && A.reqs.find(x => x.id === D0.from); if (r) dRfq(r); } },
  supdel: d => sure('Delete this supplier?', 'Old orders keep the supplier\'s name.', 'supdel2', 'Delete', `data-id="${d.id}"`), supdel2: async d => { if (await send('sup_delete', { id: d.id }, 'Deleted')) { shut(); render(); } },
  posave: async d => {
    const f = copy(A.F), e = poCheck(f); if (e.length) return formErr(e); formErr([]);
    f.lines = f.lines.filter(l => String(l.name).trim()); f.lines.forEach(l => { l.qty = clean(l.qty); l.rate = clean(l.rate); }); f.freight = clean(f.freight) || 0; f.gst = clean(f.gst); f.pays.forEach(y => { y.p = clean(y.p); });
    const o = await send('po_save', { po: f, base: f.base, submit: d.m === 'submit' || d.m === 'ok', approve: d.m === 'ok' }, d.m === 'submit' ? 'Sent for approval' : d.m === 'ok' ? 'PO approved' : 'Saved'); if (!o) return;
    if (!f.reqId && !f.base) LS.set(DKEY, ''); A.F = null; location.replace('#p/' + o.po.id);
    if (d.m === 'ok' && o.po.status === 'running') setTimeout(() => dPo(o.po, true), 150);
  },
  submit: async (d, r, p) => { if (await send('po_save', { po: poPayload(p), base: p.rev, submit: true }, 'Sent for approval')) render(); },
  approve: async (d, r, p) => { if (await send('po_decide', { id: p.id, ok: true, base: p.rev }, 'PO approved')) render(); },
  back: (d, r, p) => sure('Send back for correction?', p.no + ', ' + title(p.lines) + '.', 'back2', 'Send back', `data-id="${p.id}"`, 'What should change'), back2: async (d, r, p) => { if (await send('po_decide', { id: p.id, ok: false, why: val('why'), base: p.rev }, 'Sent back')) { shut(); render(); } },
  seepo: (d, r, p) => dPo(p), sendpo: (d, r, p) => dPo(p, true), popdf: (d, r, p) => sharePdf(p),
  powa: (d, r, p) => { openUrl(waUrl(p.sup.phone, poText(p))); if (p.status === 'running' && !p.sentAt) DO.posent(d, r, p); }, pomail: (d, r, p) => { openUrl(mailUrl(p.sup.email, 'Purchase order ' + p.no, poText(p))); if (p.status === 'running' && !p.sentAt) DO.posent(d, r, p); },
  posent: async (d, r, p) => { const o = await send('po_sent', { id: p.id }, 'Marked as sent'); if (o) { render(); if ($('#dlg').open) dPo(o.po); } },
  status: (d, r, p) => { const n = nextStep(p), t = `${p.sup.contact ? 'Dear ' + p.sup.contact : 'Dear Sir'},\n\nPlease share the present status of our PO ${p.no}, ${title(p.lines)}.${poLate(p) ? '\nIt was expected on ' + day(p.expect || p.deliverBy) + '. Please tell us the reason and the new date.' : '\nExpected date: ' + day(p.expect || p.deliverBy) + '.'}\nKindly send photos${n && n[0] === 'ready' ? ' and a running video' : ''}.\n\n${A.me.name}\n${p.coName}`; if (waNo(p.sup.phone)) openUrl(waUrl(p.sup.phone, t)); else if (p.sup.email) openUrl(mailUrl(p.sup.email, 'Status of PO ' + p.no, t)); else toast('This supplier has no phone or email on the PO.', true); },
  step: (d, r, p) => dStep(p, d.s), stepsave: async () => { const s = val('ps'), o = await send('po_step', { id: A.D.id, step: s, on: val('pd'), note: val('pn') }, 'Updated'); if (o) { shut(); if (s === 'received') A.tab[o.po.id] = 'recv'; render(); } },
  undo: (d, r, p) => sure('Take back the last step?', STEPS[stepNow(p)][1] + ', ' + day(p.steps[STEPS[stepNow(p)][0]]) + '.', 'undo2', 'Take back', `data-id="${p.id}"`), undo2: async d => { if (await send('po_undo', { id: d.id }, 'Taken back')) { shut(); render(); } },
  expect: (d, r, p) => { A.D = { k: 'expect', id: p.id }; dlg('Change expected date', di('xd', 'New date', p.expect || p.deliverBy, { t: 'date' }) + di('xw', 'Reason', ''), saveBtn('expsave', 'Save')); }, expsave: async () => { if (await send('po_expect', { id: A.D.id, date: val('xd'), why: val('xw') }, 'Date changed')) { shut(); render(); } },
  comm: (d, r, p) => { A.D = { k: 'comm', id: p.id }; dlg('Installed and running', di('cd', 'Since', A.today, { t: 'date', max: A.today, h: 'This makes the "after commissioning" payment due.' }), saveBtn('commsave', 'Save')); }, commsave: async () => { if (await send('po_running', { id: A.D.id, on: val('cd') }, 'Saved')) { shut(); render(); } },
  pay: (d, r, p) => dPay(p, +d.i), paysave: async () => { const o = await send('pay', { id: A.D.id, i: A.D.i, amt: clean(val('ya')), on: val('yd'), ref: val('yr'), force: true }, 'Payment recorded'); if (o) { shut(); render(); } },
  payundo: (d, r, p) => sure('Take back this payment entry?', p.pays[+d.i].l + ', ' + inr(p.pays[+d.i].paid.amt) + '.', 'payundo2', 'Take back', `data-id="${p.id}" data-i="${d.i}"`), payundo2: async d => { if (await send('pay_undo', { id: d.id, i: +d.i }, 'Taken back')) { shut(); render(); } },
  bill: (d, r, p) => { const b = p.bill || {}; A.D = { k: 'bill', id: p.id }; dlg('Supplier bill', di('bn', 'Bill number', b.no || '') + di('bd', 'Bill date', b.on || A.today, { t: 'date' }) + di('ba', 'Bill total with GST', b.amt || '', { m: 'decimal', h: 'PO total is ' + inr(p.t.total) }), saveBtn('billsave', 'Save bill')); }, billsave: async () => { const o = await send('bill', { id: A.D.id, no: val('bn'), on: val('bd'), amt: clean(val('ba')) }, 'Bill saved'); if (o) { shut(); render(); } },
  billok: async d => { if (await send('bill_ok', { id: d.id }, 'Bill accepted')) render(); },
  ck: (d, r, p) => { const k = p.checks[+d.i], v = d.v === '1'; k.ok = k.ok === v ? null : v; p.missing = p.checks.filter(x => x.ok === false).length; p._ck = true; render(); }, cksave: async (d, r, p) => { if (await send('checks', { id: p.id, checks: p.checks }, 'Checks saved')) render(); },
  ckadd: (d, r, p) => { A.D = { k: 'ck', id: p.id }; dlg('Add a point to check', di('ckt', 'What to check', ''), btn('ckadd2', 'Add', 'pri', `data-id="${p.id}"`)); }, ckadd2: (d, r, p) => { const t = val('ckt'); if (!t) return; p.checks.push({ t, ok: null }); p._ck = true; shut(); render(); },
  photo: (d, r, p) => addPhoto(p, d.k), pic: d => { if (A.pics[d.f]) dlg('Photo', `<img alt="Order photo" style="width:100%;border-radius:6px" src="data:image/jpeg;base64,${A.pics[d.f]}">`, '', true); },
  close: async d => { if (await send('po_close', { id: d.id }, 'Order closed')) render(); },
  pocancel: (d, r, p) => sure('Cancel this PO?', p.no + ', ' + title(p.lines) + (p.paid ? '. ' + inr(p.paid) + ' is already paid.' : '.') + ' Tell the supplier yourself.', 'pocancel2', 'Cancel PO', `data-id="${p.id}"`, 'Reason'), pocancel2: async d => { if (await send('po_cancel', { id: d.id, why: val('why') }, 'PO cancelled')) { shut(); render(); } },
  setsave: async () => { const f = copy(A.F); f.pays.forEach(y => { y.p = clean(y.p); }); if (await send('rules_set', { rules: { users: f.users, pays: f.pays, terms: f.terms } }, 'Settings saved')) { A.F = null; render(); } }
};
document.addEventListener('click', e => {
  if (e.target.id === 'dlg') { const b = e.target.getBoundingClientRect(); if (e.clientY < b.top || e.clientY > b.bottom || e.clientX < b.left || e.clientX > b.right) shut(); return; }
  const t = e.target.closest('[data-act]'); if (!t || t.disabled) return; if (t.tagName === 'TR' && e.target.closest('a')) return;
  const d = t.dataset, f = DO[d.act]; if (f) f(d, A.reqs.find(x => x.id === d.id), A.pos.find(x => x.id === d.id), t);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && A.state === 'ok' && !A.pos.some(p => p._ck)) sync(true); });
setInterval(() => { if (!document.hidden && A.state === 'ok' && !A.busy && !A.pos.some(p => p._ck)) sync(true); }, 120000);

(async function start() {
  A.today = localDay(); render();
  if (!window.PU_LOCAL) {
    if (!LS.get(TOKEN)) { A.state = 'login'; return render(); }
    try { const d = JSON.parse(LS.get(CKEY) || 'null'); if (d && d.who === LS.get(TOKEN).slice(-12)) { fill(d); A.today = localDay(); render(); } } catch (e) {}
    try { A.api = String((await (await fetch('../config.json?v=' + Date.now(), { cache: 'no-store' })).json()).apiUrl || ''); } catch (e) {}
    if (!A.api) { if (A.state !== 'ok') { A.state = 'err'; A.err = 'No internet connection.'; render(); } return; }
  }
  sync(A.state === 'ok');
})();
