'use strict';
/* Despatch Planner: the shared team list (jobs, trucks, machines).
   Works only inside the app home, when the Google script has the Despatch part. Otherwise the planner saves on this device as before.
   TEAM.q holds saves that have not reached the server yet, so nothing is lost without internet. */
const TEAM = { api: '', on: false, off: '', net: true, err: '', me: null, rules: null, jobs: [], trucks: [], machines: [], waiting: [], team: [], doneTotal: 0, at: '', q: { jobs: {}, lists: {} }, busy: false, loading: false, tab: 'planned', find: '', lt: 'truck' };
const TKEY = 'tlp_despatch_team_v1';
const STEPS = [['planned', 'Planned'], ['loaded', 'Loaded'], ['onway', 'On the way'], ['delivered', 'Delivered']];
const token = () => { try { return localStorage.getItem('tlp_session_token') || ''; } catch (e) { return ''; } };
const online = () => TEAM.net && navigator.onLine !== false;
const canDo = k => !TEAM.on || !!(TEAM.me && TEAM.me.can && TEAM.me.can[k]);
const isBoss = () => !!(TEAM.on && TEAM.me && TEAM.me.can && TEAM.me.can.admin);
const r3 = v => Math.round((+v || 0) * 1000) / 1000;
const when = iso => { const d = new Date(iso); if (isNaN(d)) return ''; const t = new Date(), day = x => x.toDateString(), hm = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); if (day(d) === day(t)) return hm + ' today'; t.setDate(t.getDate() - 1); return day(d) === day(t) ? 'yesterday' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };

/* ---------- what counts as the job itself ---------- */
function snapTruck(t) { const o = {}; ['id', 'name', 'make', 'cat', 'L', 'W', 'side', 'deck', 'pay', 'lim', 'closed', 'inH', 'rear', 'front', 'vis', 'low'].forEach(k => { if (t[k] !== undefined && t[k] !== null) o[k] = t[k]; }); return o; }
function jobCore(j) {
  return { id: j.id, status: j.status || 'planned', type: j.type, client: j.client || '', from: j.from || '', to: j.to || '', note: j.note || '', over: r3(j.over), load: j.load === 'forklift' ? 'forklift' : 'crane', truckId: j.truckId,
    items: j.items.map(i => ({ id: i.id, name: i.name, L: r3(i.L), W: r3(i.W), H: r3(i.H), kg: r3(i.kg), shape: i.shape || 'box', x: r3(i.x), y: r3(i.y), rot: !!i.rot, color: i.color })),
    vehicle: j.vehicle || '', phone: j.phone || '', transporter: j.transporter || '', freight: j.freight || '' };
}
const coreText = j => JSON.stringify(jobCore(j));
const fromTeam = j => { const c = clone(j); c.bc = coreText(c); return c; };
const changed = j => j.bc !== coreText(j);
function truckOf(j) { return allTrucks().find(t => t.id === j.truckId) || j.truck || TRUCKS.find(t => t.id === 't19'); }

/* ---------- lists the planner uses ---------- */
const unsent = id => !(store.sent && store.sent[id]);
function teamTrucks() {
  const by = {}; TEAM.trucks.forEach(t => { by[t.id] = t; });
  const listed = TRUCKS.map(t => by[t.id] ? Object.assign({}, t, by[t.id], { team: true }) : store.edits[t.id] && unsent(t.id) ? Object.assign({}, t, store.edits[t.id], { edited: true }) : t);
  const seen = {}, more = []; TRUCKS.forEach(t => { seen[t.id] = 1; });
  const put = (t, o) => { if (!seen[t.id]) { seen[t.id] = 1; more.push(Object.assign({}, t, o)); } };
  TEAM.trucks.forEach(t => put(t, { team: true, own: true }));
  TEAM.waiting.filter(w => w.kind === 'truck' && w.byId === TEAM.me.id).forEach(w => put(w.item, { wait: true, own: true }));
  Object.values(TEAM.q.lists).filter(q => q.kind === 'truck').forEach(q => put(q.item, { wait: true, own: true }));
  store.myTrucks.filter(t => unsent(t.id)).forEach(t => put(t, {}));
  return listed.concat(more);
}
function savedMachines() {
  if (!TEAM.on) return store.myMachines;
  const seen = {}, out = [], put = (m, o) => { if (!seen[m.id]) { seen[m.id] = 1; out.push(Object.assign({ cat: 'My machines' }, m, o)); } };
  TEAM.machines.forEach(m => put(m, { team: true })); TEAM.waiting.filter(w => w.kind === 'machine' && w.byId === TEAM.me.id).forEach(w => put(w.item, { wait: true })); Object.values(TEAM.q.lists).filter(q => q.kind === 'machine').forEach(q => put(q.item, { wait: true }));
  store.myMachines.filter(m => unsent(m.id)).forEach(m => put(m, {})); return out;
}
const markOf = x => !TEAM.on ? '' : x.wait ? 'Waiting for approval' : x.checked ? 'Real figures' : x.team ? 'Team figures' : x.mine || x.edited || !x.make && x.id ? 'Only on this phone' : '';
const markHtml = x => { const m = markOf(x); return m ? '<div class="mk ' + (x.checked && !x.wait ? 'g' : x.team && !x.wait ? '' : 'a') + '">' + m + '</div>' : ''; };

/* ---------- talking to the server ---------- */
async function call(op, body) {
  try {
    const r = await fetch(TEAM.api, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action: 'despatch', op }, body || {}, { token: token() })) });
    const o = await r.json(); TEAM.net = true; if (o.error) return { error: String(o.error.message || o.error) }; return { data: o.data };
  } catch (e) { TEAM.net = false; return { net: true, error: 'No internet, or the server did not answer.' }; }
}
function saveTeam() { try { localStorage.setItem(TKEY, JSON.stringify({ who: token().slice(-12), on: TEAM.on, me: TEAM.me, rules: TEAM.rules, jobs: TEAM.jobs, trucks: TEAM.trucks, machines: TEAM.machines, waiting: TEAM.waiting, team: TEAM.team, doneTotal: TEAM.doneTotal, at: TEAM.at, q: TEAM.q })); return true; } catch (e) { return false; } }
function loadTeam() {
  try {
    const d = JSON.parse(localStorage.getItem(TKEY) || 'null'); if (!d) return;
    if (d.q && d.q.jobs && d.q.lists) TEAM.q = d.q;                               /* unsent work is kept, whoever is signed in */
    if (d.who === token().slice(-12) && d.on) ['on', 'me', 'rules', 'jobs', 'trucks', 'machines', 'waiting', 'team', 'doneTotal', 'at'].forEach(k => { if (d[k] !== undefined) TEAM[k] = d[k]; });
  } catch (e) {}
}
async function teamStart() {
  try { const c = await (await fetch('../config.json', { cache: 'no-store' })).json(); TEAM.api = c.apiUrl || ''; if (TEAM.api) localStorage.setItem('tlp_despatch_api', TEAM.api); } catch (e) { try { TEAM.api = localStorage.getItem('tlp_despatch_api') || ''; } catch (x) {} }
  if (!TEAM.api) return;
  await syncNow();
  addEventListener('online', syncNow); document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  setInterval(() => { if (!document.hidden && (S.sheet === 'jobs' || S.sheet === 'team' || S.sheet === 'job' || pending())) syncNow(); }, 60000);
}
const pending = () => Object.keys(TEAM.q.jobs).length + Object.keys(TEAM.q.lists).length;
async function syncNow() {
  if (TEAM.loading || !TEAM.api) return; TEAM.loading = true;
  await flush();
  const r = await call('sync'); TEAM.loading = false;
  if (r.error) {
    if (/unknown action/i.test(r.error)) { TEAM.on = false; TEAM.off = 'The team list is not switched on in your Google script yet.'; }
    else if (!r.net) { TEAM.err = r.error; if (/not switched on for your login/i.test(r.error)) TEAM.on = false; }
    refresh(); return;
  }
  const d = r.data, first = !TEAM.on; TEAM.on = true; TEAM.off = TEAM.err = '';
  Object.assign(TEAM, { me: d.me, rules: d.rules || null, jobs: d.jobs || [], trucks: d.trucks || [], machines: d.machines || [], waiting: d.waiting || [], team: d.team || [], doneTotal: d.deliveredTotal || 0, at: d.at });
  saveTeam();
  const t = TEAM.jobs.find(j => j.id === S.job.id);
  if (t && !TEAM.q.jobs[t.id] && t.rev > (S.job.rev || 0) && !(S.job.bc && changed(S.job)) && S.job.rev) { S.job = fromTeam(t); S.sel = null; fillJobForm(); renderAll(true); toast('Job ' + noText(t) + ' was updated by ' + (t.last || 'your team')); }
  else renderAll(first);
  refresh(); if (pending()) flush();
}
function refresh() {                                       /* redraw an open list, but never under someone's typing */
  const a = document.activeElement, typing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && $('#sheet').contains(a); if (typing) return;
  const y = $('#shB').scrollTop, again = { jobs: sheetJobs, team: sheetTeam, job: () => sheetJob(TEAM.openId), rules: sheetRules }[S.sheet]; if (again) { again(); $('#shB').scrollTop = y; }
}

/* ---------- saving ---------- */
let flushT = 0;
const flushSoon = ms => { clearTimeout(flushT); flushT = setTimeout(async () => { await flush(); refresh(); }, ms || 50); };
function queueJob(j, quiet) {
  const c = jobCore(j); c.truck = snapTruck(truckOf(j)); const old = TEAM.q.jobs[j.id];
  TEAM.q.jobs[j.id] = { job: Object.assign(c, { sid: uid() }), base: old ? old.base : j.rev || 0, no: j.no && j.rev ? j.no : 0, by: j.by, at: new Date().toISOString(), hist: j.hist, done: j.done };
  if (S.job.id === j.id) { S.job.status = j.status; S.job.bc = coreText(S.job); }
  store.jobs = store.jobs.filter(x => x.id !== j.id); saveStore();
  if (!saveTeam()) toast('This phone is out of space. Keep the app open until the job is sent.');
  if (!quiet) flushSoon();
}
async function flush() {
  if (TEAM.busy || !TEAM.api || !TEAM.on) return; TEAM.busy = true;
  try {
    for (const id of Object.keys(TEAM.q.jobs)) {
      const q = TEAM.q.jobs[id], r = await call('job_save', { job: q.job, base: q.base }); if (r.net) return;
      if (r.error) { if (/sign in/i.test(r.error)) { TEAM.err = r.error; return; } delete TEAM.q.jobs[id]; keepCopy(q.job, id); toast(r.error + ' It is kept on this phone.'); saveTeam(); continue; }
      const j = r.data.job, i = TEAM.jobs.findIndex(x => x.id === id); if (i >= 0) TEAM.jobs[i] = j; else TEAM.jobs.push(j);
      const now = TEAM.q.jobs[id] || q;
      if (r.data.conflict) { delete TEAM.q.jobs[id]; keepCopy(now.job, ''); if (S.job.id === id) { S.job = fromTeam(j); S.sel = null; fillJobForm(); renderAll(true); } toast((j.last || 'Someone') + ' changed job ' + noText(j) + ' at the same time. The team copy is shown. Yours is kept on this phone.'); }
      else { if (now.job.sid === q.job.sid) delete TEAM.q.jobs[id]; else now.base = j.rev; if (S.job.id === id) { ['no', 'rev', 'by', 'made', 'done', 'hist', 'at', 'last'].forEach(k => { S.job[k] = j[k]; }); saveStore(); jobTitle(); } }
      saveTeam();
    }
    for (const k of Object.keys(TEAM.q.lists)) {
      const q = TEAM.q.lists[k], r = await call('list_save', { kind: q.kind, item: q.item }); if (r.net) return;
      if (r.error && /sign in/i.test(r.error)) { TEAM.err = r.error; return; }
      if (TEAM.q.lists[k] !== q) continue;
      delete TEAM.q.lists[k];
      if (r.error) toast(r.error);
      else if (r.data.state === 'saved') { const L = TEAM[q.kind + 's'], i = L.findIndex(x => x.id === q.item.id); if (i >= 0) L[i] = q.item; else L.push(q.item); }
      else TEAM.waiting = TEAM.waiting.filter(w => !(w.kind === q.kind && w.id === q.item.id)).concat({ kind: q.kind, id: q.item.id, item: q.item, by: TEAM.me.name, byId: TEAM.me.id, at: '' });
      saveTeam();
    }
  } finally { TEAM.busy = false; }
}
function keepCopy(j, id) { const c = clone(j); if (!id) { c.id = uid(); c.client = (c.client || 'Job') + ' (my copy)'; } ['rev', 'no', 'bc', 'sid', 'hist', 'done'].forEach(k => delete c[k]); store.jobs = store.jobs.filter(x => x.id !== c.id); store.jobs.push(c); saveStore(); }
function teamItem(kind, item) {
  TEAM.q.lists[kind + ':' + item.id] = { kind, item }; saveTeam(); flushSoon();
  toast(!online() ? 'No internet. It will be sent when you are back online.' : canDo('lists') ? 'Saved for the team' : 'Sent for approval' + (TEAM[kind + 's'].some(x => x.id === item.id) || TRUCKS.some(x => x.id === item.id) ? '. The old figures stay until then.' : ''));
}
/* From the planner: button = the person pressed Save job. Otherwise it is an automatic keep before leaving the job. */
function keepTeamJob(button) {
  const J = S.job, known = !!J.rev || !!TEAM.q.jobs[J.id];
  if (known) { if (changed(J)) queueJob(J); return true; }
  if (button) { queueJob(J); return true; }
  J.truck = snapTruck(truckOf(J)); keepLocal(); return false;
}
const noText = j => j.no ? String(j.no).padStart(3, '0') : 'new';
function teamJobs() {
  const out = TEAM.jobs.map(j => { const q = TEAM.q.jobs[j.id]; return q ? Object.assign({}, j, q.job, { waiting: true, at: q.at }) : j; });
  Object.keys(TEAM.q.jobs).forEach(id => { if (!TEAM.jobs.some(j => j.id === id)) { const q = TEAM.q.jobs[id]; out.push(Object.assign({}, q.job, { no: q.no, rev: q.base, waiting: true, by: q.by || (TEAM.me && TEAM.me.name), at: q.at, hist: q.hist, done: q.done })); } });
  return out.sort((a, b) => (b.no || 1e9) - (a.no || 1e9));
}

/* ---------- screens ---------- */
const kgOf = j => j.items.reduce((s, i) => s + i.kg, 0), count = n => n + (n === 1 ? ' machine' : ' machines');
const stTag = j => j.waiting ? '<span class="tag warn">Waiting to send</span>' : '<span class="tag ' + (j.status === 'delivered' ? 'ok' : j.status === 'planned' ? 'pl' : 'warn') + '">' + STEPS.find(s => s[0] === (j.status || 'planned'))[1] + '</span>';
function syncLine() {
  const n = pending(), sign = /sign in/i.test(TEAM.err); let t = 'Up to date with the team list', c = 'g';
  if (sign) { t = 'Please sign in again from the app home.'; c = 'a'; } else if (!TEAM.net) { t = 'No internet. Showing the list from ' + when(TEAM.at) + '.'; c = 'a'; } else if (TEAM.err) { t = TEAM.err; c = 'a'; } else if (TEAM.loading) t = 'Checking for changes…';
  return '<div class="sync"><i class="' + c + '"></i><span>' + esc(t) + (n ? ' ' + n + ' waiting to send.' : '') + '</span>' + (sign ? '<a class="lnk" href="../home/">App home</a>' : '<button class="lnk" data-act="t_sync">Refresh</button>') + '</div>';
}
function localJobs() { return store.jobs.filter(j => unsent(j.id) && !TEAM.jobs.some(t => t.id === j.id) && !TEAM.q.jobs[j.id]); }
function localOnly() {
  const tr = store.myTrucks.filter(t => unsent(t.id) && !TEAM.trucks.some(x => x.id === t.id)).concat(Object.keys(store.edits).filter(id => unsent(id) && !TEAM.trucks.some(x => x.id === id) && TRUCKS.some(x => x.id === id)).map(id => Object.assign({}, TRUCKS.find(x => x.id === id), store.edits[id])));
  return { jobs: localJobs(), trucks: tr, machines: store.myMachines.filter(m => unsent(m.id) && !TEAM.machines.some(x => x.id === m.id)) };
}
function moveCard() {
  const l = localOnly(), n = l.jobs.length + l.trucks.length + l.machines.length; if (!n) return '';
  const p = [l.jobs.length ? l.jobs.length + (l.jobs.length === 1 ? ' job' : ' jobs') : '', l.trucks.length ? l.trucks.length + (l.trucks.length === 1 ? ' truck' : ' trucks') : '', l.machines.length ? count(l.machines.length) : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1');
  return '<div class="card mv"><p>' + p + (n === 1 ? ' is' : ' are') + ' saved only on this phone.</p><button class="btn pri" data-act="t_move">Send to the team list</button><p class="note">Nothing is deleted from this phone.</p></div>';
}
function jobRow(j, local) {
  const t = truckOf(j);
  return '<div class="card rw" data-act="' + (local ? 'jopen' : 't_job') + '" data-id="' + j.id + '" role="button" tabindex="0">' + (allTrucks().some(x => x.id === t.id) ? pic('t:' + t.id) : '') + '<div class="tx"><div class="jh"><div class="n">' + (local ? '' : (j.no ? noText(j) + ' · ' : '')) + esc(j.client || (j.type === 'pickup' ? 'Pick-up' : 'Delivery')) + '</div>' + (local ? '' : stTag(j)) + '</div><div class="s2">' + esc(t.name) + ' · ' + ton(kgOf(j)) + (j.to ? ' · ' + esc(j.to) : '') + '</div><div class="s">' + (local ? 'Only on this phone' : esc([j.vehicle, j.by, when(j.at)].filter(Boolean).join(' · '))) + '</div></div>' +
    (local ? '<button class="ic" data-act="jdel" data-id="' + j.id + '" aria-label="Delete this job from the phone">' + ICO.del + '</button>' : '') + '</div>';
}
function jobRows() {
  const q = TEAM.find.toLowerCase(), all = teamJobs().filter(j => !q || [j.client, j.from, j.to, j.vehicle, j.transporter, noText(j), truckOf(j).name].join(' ').toLowerCase().includes(q));
  const tab = j => j.status === 'delivered' ? 'delivered' : j.status === 'onway' ? 'onway' : 'planned', L = q ? all : all.filter(j => tab(j) === TEAM.tab), part = (h, a) => a.length ? '<h2 class="h">' + h + '</h2>' + a.map(j => jobRow(j)).join('') : '';
  const loc = q || TEAM.tab !== 'planned' ? [] : localJobs();
  return (L.length ? part('Deliveries', L.filter(j => j.type !== 'pickup')) + part('Pick-ups', L.filter(j => j.type === 'pickup')) : '<div class="card empty">' + (q ? 'No job matches.' : TEAM.tab === 'planned' ? 'No planned job. Plan a load, then press Save job.' : 'Nothing here now.') + '</div>') +
    (TEAM.tab === 'delivered' && TEAM.doneTotal > 60 && !q ? '<p class="note">Showing the last 60 of ' + TEAM.doneTotal + '. All are in your Google Sheet.</p>' : '') + (loc.length ? '<h2 class="h">Only on this phone</h2>' + loc.slice().reverse().map(j => jobRow(j, true)).join('') : '');
}
function sheetTeamJobs() {
  const all = teamJobs(), n = s => all.filter(j => s.includes(j.status || 'planned')).length, w = isBoss() ? TEAM.waiting.length : 0, b = (v, l) => '<button data-act="t_tab" data-v="' + v + '" aria-pressed="' + (TEAM.tab === v) + '">' + l + '</button>', c = v => v ? ' ' + v : '';
  openSheet('jobs', 'Team jobs', '<div class="seg s3" role="group" aria-label="Which jobs">' + b('planned', 'Planned' + c(n(['planned', 'loaded']))) + b('onway', 'On the way' + c(n(['onway']))) + b('delivered', 'Delivered') + '</div>' +
    '<label class="sr" for="jq">Search jobs</label><input class="in" id="jq" type="search" placeholder="Search party, city or vehicle number" value="' + esc(TEAM.find) + '" autocomplete="off">' + syncLine() + '<div class="list" id="jRows">' + jobRows() + '</div>' + moveCard() +
    '<div class="row2"><button class="btn" data-act="t_team">Trucks and machines' + (w ? ' (' + w + ' to approve)' : '') + '</button>' + (isBoss() ? '<button class="btn" data-act="t_rules">Settings</button>' : '<button class="btn" data-act="newjob">New job</button>') + '</div>');
}
function sheetJob(id) {
  const j = teamJobs().find(x => x.id === id); if (!j) { S.sheet = 'jobs'; return sheetJobs(); }
  TEAM.openId = id; const t = truckOf(j), ev = evaluate(t, j.items, j.over || 0, j.load), k = STEPS.findIndex(s => s[0] === (j.status || 'planned')), next = STEPS[k + 1], ok = canDo('jobs'), dis = ok ? '' : ' disabled';
  const fld = (f, l, m, ph) => '<div class="f"><label for="d_' + f + '">' + l + '</label><input class="in" id="d_' + f + '" data-f="' + f + '" value="' + esc(j[f] || '') + '" ' + (m || '') + ' placeholder="' + (ph || '') + '" autocomplete="off"' + dis + '></div>';
  openSheet('job', (j.no ? 'Job ' + noText(j) : 'New job') + ' · ' + (j.type === 'pickup' ? 'Pick-up' : 'Delivery'),
    '<div class="card steps">' + STEPS.map((s, i) => '<button data-act="t_step" data-v="' + s[0] + '"' + dis + ' class="' + (i < k || k === 3 ? 'done' : i === k ? 'now' : '') + '"' + (i === k ? ' aria-current="step"' : '') + '><i>' + (i < k || k === 3 ? ICO.ok : '') + '</i><b>' + s[1] + '</b><span>' + (j.done && j.done[s[0]] ? when(j.done[s[0]]) : i === k && j.waiting ? 'now' : '&nbsp;') + '</span></button>').join('') + '</div>' + (j.waiting ? syncLine() : '') +
    '<div class="card jl">' + (G.ok ? '<img class="big" id="jImg" alt="The load on the ' + esc(t.name) + '">' : '') + '<div class="jt"><div class="tx"><div class="n">' + esc(j.client || 'No party name') + '</div><div class="s2">' + esc(t.name) + ' · ' + count(j.items.length) + ' · ' + ton(kgOf(j)) + '</div>' + (j.from || j.to ? '<div class="s">' + esc([j.from, j.to].filter(Boolean).join(' to ')) + '</div>' : '') + '</div>' + (j.items.length ? '<span class="tag ' + (!ev.fits ? 'bad' : ev.warn.length ? 'warn' : 'best') + '">' + (!ev.fits ? 'Does not fit' : ev.odc ? 'Needs ODC' : ev.warn.length ? 'See warning' : 'Fits') + '</span>' : '') + '</div></div>' +
    '<button class="btn" data-act="t_open" data-id="' + id + '">Open in the 3D planner</button>' +
    '<div class="card pad"><h2 class="hh">Truck and driver</h2><div class="g2">' + fld('vehicle', 'Vehicle number', 'autocapitalize="characters"', 'WB 11 …') + fld('phone', 'Driver phone', 'inputmode="tel"') + fld('transporter', 'Transporter') + (canDo('freight') ? fld('freight', 'Freight (₹)', 'inputmode="decimal"') : '') + '</div>' + (ok ? '<p class="note">Saved by itself when you leave a box.</p>' : '') + '</div>' +
    (j.hist && j.hist.length ? '<div class="card pad"><h2 class="hh">Who changed what</h2>' + j.hist.slice(0, 12).map(h => '<div class="hi">' + esc(h.what) + '<span> · ' + esc(h.by) + ', ' + when(h.t) + '</span></div>').join('') + '</div>' : '') +
    '<div class="row2">' + (next && ok ? '<button class="btn pri" data-act="t_step" data-v="' + next[0] + '">Mark ' + next[1].toLowerCase() + '</button>' : '') + '<a class="btn" href="https://wa.me/?text=' + encodeURIComponent(planText(j)) + '" target="_blank" rel="noopener">Send on WhatsApp</a></div>' +
    (canDo('del') && j.rev ? '<button class="lnk red" data-act="t_del" data-id="' + id + '">Delete this job</button>' : ''));
  setTimeout(() => { const im = $('#jImg'); if (im) try { im.src = shot('j', { t, items: j.items }); G.rnd.render(G.scene, G.cam); } catch (e) { im.hidden = true; } }, 40);
}
const sizeOf = (k, o) => fm(o.L) + ' × ' + fm(o.W) + (k === 'machine' ? ' × ' + fm(o.H) : '') + ' m', wtOf = (k, o) => ton(k === 'truck' ? o.pay : o.kg);
function sheetTeam() {
  const k = TEAM.lt, wait = TEAM.waiting.filter(w => w.kind === k), boss = isBoss(), b = (v, l) => { const n = boss ? TEAM.waiting.filter(w => w.kind === v).length : 0; return '<button data-act="t_lt" data-v="' + v + '" aria-pressed="' + (k === v) + '">' + l + (n ? ' (' + n + ')' : '') + '</button>'; };
  const old = w => k === 'truck' ? TEAM.trucks.find(x => x.id === w.id) || TRUCKS.find(x => x.id === w.id) : TEAM.machines.find(x => x.id === w.id), sw = (a, c) => a === c || a === undefined ? '<b>' + c + '</b>' : '<s>' + a + '</s> <b>' + c + '</b>';
  const wrow = w => { const o = old(w); return '<div class="card wt"><div class="tx"><div class="n">' + esc(w.item.name) + (o ? '' : ' <span class="tag pl">New</span>') + '</div><div class="s2">' + (k === 'truck' ? 'Body ' : 'Size ') + sw(o && sizeOf(k, o), sizeOf(k, w.item)) + '</div><div class="s2">' + (k === 'truck' ? 'Carries ' : 'Weight ') + sw(o && wtOf(k, o), wtOf(k, w.item)) + '</div>' +
    (k === 'truck' ? '<div class="s2">Deck height ' + sw(o && fm(o.deck) + ' m', fm(w.item.deck) + ' m') + (w.item.closed || o && o.closed ? ', inside ' + sw(o && (o.closed ? fm(o.inH) + ' m' : 'open'), w.item.closed ? fm(w.item.inH) + ' m' : 'open') : '') + '</div>' : '') + '<div class="s">' + (w.item.checked ? 'Marked as real figures. ' : '') + 'From ' + esc(w.by) + (w.at ? ', ' + when(w.at) : '') + '</div></div>' +
    (boss ? '<div class="row2"><button class="btn pri" data-act="t_ok" data-id="' + w.id + '" data-at="' + esc(w.at) + '">Approve</button><button class="btn" data-act="t_no" data-id="' + w.id + '" data-at="' + esc(w.at) + '">' + (o ? 'Keep old figure' : 'Do not add') + '</button></div>' : '') + '</div>'; };
  const rows = k === 'truck' ? allTrucks().filter(t => !t.wait).sort((a, c) => (c.own || c.team ? 1 : 0) - (a.own || a.team ? 1 : 0)) : savedMachines().filter(m => !m.wait);
  openSheet('team', 'Team list', '<div class="seg" role="group" aria-label="Which list">' + b('truck', 'Trucks') + b('machine', 'Machines') + '</div>' + syncLine() + (wait.length ? '<h2 class="h">Waiting for ' + (boss ? 'your approval' : 'approval') + ' · ' + wait.length + '</h2>' + wait.map(wrow).join('') : '') +
    '<h2 class="h">' + (k === 'truck' ? 'Trucks' : 'Team machines') + '</h2><div class="list">' + (rows.map(x => '<div class="card rw" data-act="' + (k === 'truck' ? 'tedit' : 'medit') + '" data-id="' + x.id + '" role="button" tabindex="0">' + pic(k === 'truck' ? 't:' + x.id : 'm:m' + x.id) + '<div class="tx"><div class="n">' + esc(x.name) + '</div><div class="s">' + sizeOf(k, x) + '</div>' + (k === 'truck' && !markOf(x) ? '<div class="mk a">Typical figures, not checked yet</div>' : markHtml(x)) + '</div><div class="p">' + wtOf(k, x) + '</div></div>').join('') || '<div class="card empty">No machine saved for the team yet.</div>') + '</div>' +
    '<button class="btn dash" data-act="' + (k === 'truck' ? 'tnew' : 'mnew') + '">+ Add a ' + k + ' for the team</button>');
}
function sheetMachForm(id) {
  const m = id ? savedMachines().find(x => x.id === id) : null, v = k => m ? String(r3(m[k])) : '';
  openSheet('mform', m ? 'Edit machine' : 'Add a machine for the team', '<div class="form" data-id="' + (id || '') + '"><div class="f"><label for="f_name">Machine name</label><input class="in" id="f_name" value="' + esc(m ? m.name : '') + '" autocomplete="off"></div><div class="g3">' + [['L', 'Length'], ['W', 'Width'], ['H', 'Height']].map(q => '<div class="f"><label for="f_' + q[0] + '">' + q[1] + '</label><input class="in" id="f_' + q[0] + '" inputmode="decimal" value="' + v(q[0]) + '" autocomplete="off"></div>').join('') + '</div>' +
    '<div class="g2"><div class="f"><label for="f_du">Size unit</label>' + unitSel('f_du', m ? 'm' : store.du, ['m', 'mm', 'ft', 'in']) + '</div><div class="f"><label for="f_shape">Looks like</label><select class="in" id="f_shape">' + SHAPES.map(s => '<option value="' + s[0] + '"' + (m && m.shape === s[0] ? ' selected' : '') + '>' + s[1] + '</option>').join('') + '</select></div></div>' +
    '<div class="g31"><div class="f"><label for="f_wt">Weight</label><input class="in" id="f_wt" inputmode="decimal" value="' + v('kg') + '" autocomplete="off"></div><div class="f"><label for="f_wu">Weight unit</label>' + unitSel('f_wu', m ? 'kg' : store.wu, ['kg', 't']) + '</div></div><label class="chk"><input type="checkbox" id="f_real"' + (m && m.checked ? ' checked' : '') + '> These are the real packed size and weight</label><p class="err" id="f_err" hidden></p>' +
    '<button class="btn pri" data-act="msave">' + (canDo('lists') ? 'Save for the team' : 'Send for approval') + '</button>' + (m && m.team && isBoss() ? '<button class="lnk red" data-act="t_ldel" data-k="machine" data-id="' + id + '">Delete from the team list</button>' : '') + '</div>');
}
function sheetRules() {
  const R = TEAM.rules || {}, sw = (k, t, on, off, v) => '<label class="card sw"><span><b>' + t + '</b><small>' + (v ? on : off) + '</small></span><input type="checkbox" role="switch" data-rule="' + k + '"' + (v ? ' checked' : '') + '></label>';
  openSheet('rules', 'Despatch settings', '<h2 class="h">What the team may do</h2>' + sw('jobs', 'Make and change jobs', 'On: everyone who has the Despatch tile', 'Off: only you can make or change jobs', R.jobs) + sw('lists', 'Change trucks and machines directly', 'On: changes count at once', 'Off: their change waits for your approval', R.lists) + sw('del', 'Delete jobs', 'On: the team can delete jobs', 'Off: only you can delete', R.del) +
    '<h2 class="h">Who sees freight amounts</h2><div class="card pad"><p class="note">You always see them. Tick others who may see and type freight.</p>' + (TEAM.team.length ? TEAM.team.map(u => '<label class="chk"><input type="checkbox" data-fr="' + esc(u.id) + '"' + ((R.freight || []).includes(u.id) ? ' checked' : '') + '> ' + esc(u.name) + '</label>').join('') : '<p class="note">No other approved login yet.</p>') + '</div>' + moveCard() + '<p class="note">Saved in your TL Pathak App Data Google Sheet, in the tabs Despatch Jobs, Despatch Trucks and Despatch Machines.</p>');
}

/* ---------- buttons ---------- */
function editJob(id, fn) {
  const own = S.job.id === id, j = own ? S.job : fromTeam(teamJobs().find(x => x.id === id)); const q = TEAM.q.jobs[id]; if (q && !own) j.rev = q.base;
  fn(j); queueJob(j, true); if (own) renderAll(false); flushSoon(700);
}
async function direct(op, body, done) { toast('Saving…'); const r = await call(op, body); if (r.error) toast(r.net ? 'No internet. Try again when you are online.' : r.error); else { toast(done); if (op === 'job_delete') { TEAM.jobs = TEAM.jobs.filter(j => j.id !== body.id); delete TEAM.q.jobs[body.id]; if (S.job.id === body.id) { S.job = newJob(); S.sel = null; fillJobForm(); renderAll(true); frame(true); } } } await syncNow(); return !r.error; }
async function moveLocal(btn) {
  btn.disabled = true; btn.textContent = 'Sending…'; const l = localOnly(), sent = store.sent = store.sent || {}, fail = [];
  const jobs = l.jobs.map(j => { const c = jobCore(j); c.truck = snapTruck(truckOf(j)); return c; });
  for (let i = 0; i === 0 || i < jobs.length; i += 20) {
    const r = await call('import', { jobs: jobs.slice(i, i + 20), trucks: i ? [] : l.trucks.map(snapTruck), machines: i ? [] : l.machines }); if (r.error) { toast(r.net ? 'No internet. Try again when you are online.' : r.error); break; }
    [].concat(r.data.jobs, r.data.trucks, r.data.machines).forEach(x => { sent[x] = 1; }); fail.push(...r.data.failed); saveStore(); if (i + 20 >= jobs.length) toast(fail.length ? fail.length + ' could not be sent. ' + fail[0] : canDo('lists') ? 'Sent to the team list' : 'Sent. Trucks and machines wait for approval.');
  }
  await syncNow(); refresh();
}
async function teamClick(a, el, id) {
  if (a === 't_sync') { TEAM.loading = false; toast('Checking…'); await syncNow(); if (TEAM.net) toast('Up to date'); }
  else if (a === 't_tab') { TEAM.tab = el.dataset.v; sheetJobs(); } else if (a === 't_lt') { TEAM.lt = el.dataset.v; sheetTeam(); }
  else if (a === 't_team') sheetTeam(); else if (a === 't_rules') sheetRules();
  else if (a === 't_job') { if (S.job.id === id && S.job.rev && changed(S.job)) queueJob(S.job); sheetJob(id); }
  else if (a === 't_step') { const v = el.dataset.v, jid = TEAM.openId; editJob(jid, j => { j.status = v; }); sheetJob(jid); toast(online() ? 'Marked ' + STEPS.find(s => s[0] === v)[1].toLowerCase() : 'Kept on this phone. It will be sent when you are online.'); }
  else if (a === 't_open') { const j = teamJobs().find(x => x.id === id); if (S.job.id !== id) { if (S.job.items.length) keepJob(); S.job = fromTeam(j); delete S.job.waiting; const q = TEAM.q.jobs[id]; if (q) S.job.rev = q.base; } S.sel = null; closeSheet(); fillJobForm(); renderAll(true); frame(true); }
  else if (a === 't_del') { if (sure(el) && await direct('job_delete', { id }, 'Job deleted')) { TEAM.openId = ''; sheetJobs(); } }
  else if (a === 't_ok' || a === 't_no') direct('list_decide', { kind: TEAM.lt, id, ok: a === 't_ok', at: el.dataset.at }, a === 't_ok' ? 'Approved for the team' : 'Not changed');
  else if (a === 't_ldel') { if (sure(el)) { closeSheet(); if (await direct('list_delete', { kind: el.dataset.k, id }, 'Removed from the team list')) sheetTeam(); } }
  else if (a === 't_move') moveLocal(el);
  else if (a === 'medit') sheetMachForm(id); else if (a === 'mnew') sheetMachForm();
  else if (a === 'msave') { const o = readItemForm(); if (!o) return; if (!$('#f_name').value.trim()) { $('#f_err').textContent = 'Give the machine a name.'; $('#f_err').hidden = false; return; } o.id = el.closest('.form').dataset.id || 'mm' + uid(); o.checked = $('#f_real').checked; TEAM.lt = 'machine'; closeSheet(); teamItem('machine', o); sheetTeam(); }
}
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.f && S.sheet === 'job') { const v = t.value.trim(), f = t.dataset.f; editJob(TEAM.openId, j => { j[f] = f === 'vehicle' ? v.toUpperCase() : v; }); }
  else if (t.dataset.rule || t.dataset.fr) {
    const R = Object.assign({ freight: [] }, TEAM.rules); if (t.dataset.rule) R[t.dataset.rule] = t.checked; else R.freight = R.freight.filter(x => x !== t.dataset.fr).concat(t.checked ? [t.dataset.fr] : []);
    const old = TEAM.rules; TEAM.rules = R; const r = await call('rules_set', { rules: R }); if (r.error) { TEAM.rules = old; toast(r.net ? 'No internet. Not changed.' : r.error); } else { TEAM.rules = r.data.rules; toast('Saved'); } saveTeam(); refresh();
  }
});
document.addEventListener('input', e => { if (e.target.id === 'jq') { TEAM.find = e.target.value; $('#jRows').innerHTML = jobRows(); fillShots(); } });
