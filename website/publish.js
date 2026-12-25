/* TL Pathak Group — Website builder: pictures, ZIP download and publishing to GitHub.
   The GitHub key is typed by the admin and stays in this browser only. It is never
   written into a website, a file or any server of ours. */
(function (root) {
'use strict';

/* ---------- pictures kept in this browser ---------- */
const DB = 'tlp_web', STORE = 'img';
let dbP = null;
function db() {
  if (!dbP) dbP = new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return dbP;
}
async function tx(mode, fn) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(STORE, mode), q = fn(t.objectStore(STORE)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); }
const imgPut = (id, blob) => tx('readwrite', s => s.put(blob, id));
const imgGet = id => tx('readonly', s => s.get(id)).catch(() => null);
const imgDel = id => tx('readwrite', s => s.delete(id)).catch(() => null);

/* Any photo in, a small web photo out (longest side 1400 px). */
async function compress(blob, max) {
  max = max || 1400;
  let bmp = null;
  try { bmp = await createImageBitmap(blob); } catch (e) {
    bmp = await new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(blob); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('This file is not a picture')); }; im.src = u; });
  }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
  const make = (type, q) => new Promise(res => cv.toBlob(res, type, q));
  let out = await make('image/webp', 0.82), ext = 'webp';
  if (!out || out.type !== 'image/webp') { out = await make('image/jpeg', 0.84); ext = 'jpg'; }
  if (!out) throw new Error('The picture could not be saved');
  return { blob: out, w, h, ext };
}
/* A catalogue picture link, fetched so it can be stored on the website itself. Drive links
   that refuse to be read by a web page simply stay as links. */
async function fetchRemote(url) {
  const tries = [url], id = (String(url).match(/(?:[?&]id=|\/d\/|\/file\/d\/)([\w-]{20,})/) || [])[1];
  if (id) tries.unshift('https://lh3.googleusercontent.com/d/' + id + '=w1400');
  for (const u of tries) {
    try { const r = await fetch(u, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) continue; const b = await r.blob(); if (/^image\//.test(b.type) && b.size > 500) return b; } catch (e) {}
  }
  return null;
}

/* ---------- ZIP (no compression needed: the files are small or already compressed) ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(list) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  list.forEach(f => {
    const name = enc.encode(f.path), crc = crc32(f.bytes), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, time, true); h.setUint16(12, date, true);
    h.setUint32(14, crc, true); h.setUint32(18, f.bytes.length, true); h.setUint32(22, f.bytes.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, f.bytes);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, time, true); c.setUint16(14, date, true);
    c.setUint32(16, crc, true); c.setUint32(20, f.bytes.length, true); c.setUint32(24, f.bytes.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + f.bytes.length;
  });
  const size = central.reduce((n, x) => n + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, list.length, true); e.setUint16(10, list.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: 'application/zip' });
}

/* Every file of a built site as bytes: pages as text, pictures from this browser. */
async function fileBytes(built) {
  const enc = new TextEncoder(), out = [], missing = [];
  Object.keys(built.files).forEach(p => out.push({ path: p, bytes: enc.encode(built.files[p]) }));
  for (const b of built.binaries) { const blob = await imgGet(b.id); if (blob) out.push({ path: b.path, bytes: new Uint8Array(await blob.arrayBuffer()) }); else missing.push(b.path); }
  for (const extra of built.extra || []) out.push(extra);
  return { list: out, missing };
}

/* ---------- GitHub ---------- */
const KEY = 'tlp_web_gh';
const token = {
  get() { try { return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || ''; } catch (e) { return ''; } },
  kept() { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } },
  set(v, keep) { try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); if (v) (keep ? localStorage : sessionStorage).setItem(KEY, v); } catch (e) {} }
};
function api(tok) {
  return async function (method, path, body) {
    let r;
    try {
      r = await fetch('https://api.github.com' + path, { method, headers: Object.assign({ Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    } catch (e) { const x = new Error('Could not reach GitHub. Check the internet connection.'); x.status = 0; throw x; }
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) { const x = new Error((j && j.message) || 'GitHub said no (' + r.status + ')'); x.status = r.status; throw x; }
    return j;
  };
}
async function whoAmI(tok) { const u = await api(tok)('GET', '/user'); return String(u.login || ''); }

const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
async function gitSha(bytes) {
  const head = new TextEncoder().encode('blob ' + bytes.length + '\0'), all = new Uint8Array(head.length + bytes.length); all.set(head); all.set(bytes, head.length);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', all))).map(x => x.toString(16).padStart(2, '0')).join('');
}
const wait = ms => new Promise(r => setTimeout(r, ms));

/* Puts a built site into its own GitHub repository and switches GitHub Pages on.
   Only files that changed are uploaded. */
async function publish(o) {
  const gh = api(o.token), say = o.log || (() => {}), owner = o.owner, repo = o.repo;
  say('Checking the website storage on GitHub…');
  let info = null, made = false;
  try { info = await gh('GET', '/repos/' + owner + '/' + repo); } catch (e) { if (e.status !== 404) throw e; }
  if (!info) {
    say('Making a new place for this website…');
    try { info = await gh('POST', '/user/repos', { name: repo, description: o.about || 'Website', homepage: o.base, private: false, auto_init: true, has_issues: false, has_wiki: false, has_projects: false }); made = true; }
    catch (e) { const x = new Error('need-repo'); x.code = 'need-repo'; x.detail = e.message; throw x; }
    await wait(1500);
  }
  if (info.private) { const x = new Error('This GitHub repository is private. A website must be public. Make it public in its GitHub settings, or choose another name.'); throw x; }
  if (info.permissions && info.permissions.push === false) throw new Error('Your GitHub key is not allowed to write to ' + owner + '/' + repo + '.');
  const branch = info.default_branch || 'main';
  let head = null;
  for (let i = 0; i < 4 && !head; i++) {
    try { head = (await gh('GET', '/repos/' + owner + '/' + repo + '/git/ref/heads/' + branch)).object.sha; }
    catch (e) {
      if (e.status !== 404 && e.status !== 409) throw e;
      if (i === 0 && !made) { try { await gh('PUT', '/repos/' + owner + '/' + repo + '/contents/.nojekyll', { message: 'Start website', content: '' }); } catch (e2) { if (e2.status !== 422 && e2.status !== 409) throw e2; } }
      await wait(1200);
    }
  }
  if (!head) throw new Error('GitHub has not finished making the storage. Wait a minute and press Publish again.');
  const commit = await gh('GET', '/repos/' + owner + '/' + repo + '/git/commits/' + head);
  const old = {};
  try { const t = await gh('GET', '/repos/' + owner + '/' + repo + '/git/trees/' + commit.tree.sha + '?recursive=1'); (t.tree || []).forEach(x => { if (x.type === 'blob') old[x.path] = x.sha; }); } catch (e) {}

  const { list, missing } = await fileBytes(o.built);
  const tree = []; let done = 0, sent = 0;
  const queue = list.slice();
  async function worker() {
    for (;;) {
      const f = queue.shift(); if (!f) return;
      const sha = await gitSha(f.bytes);
      if (old[f.path] !== sha) { await gh('POST', '/repos/' + owner + '/' + repo + '/git/blobs', { content: b64(f.bytes), encoding: 'base64' }); sent++; }
      tree.push({ path: f.path, mode: '100644', type: 'blob', sha });
      done++; if (done % 5 === 0 || done === list.length) say('Sending files… ' + done + ' of ' + list.length);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  missing.forEach(p => { if (old[p]) tree.push({ path: p, mode: '100644', type: 'blob', sha: old[p] }); });   // a picture not on this computer stays as it is on the live site
  if (old.CNAME && !tree.some(x => x.path === 'CNAME')) tree.push({ path: 'CNAME', mode: '100644', type: 'blob', sha: old.CNAME });   // an address set on GitHub itself is kept
  tree.sort((a, b) => a.path < b.path ? -1 : 1);
  const same = Object.keys(old).length === tree.length && tree.every(x => old[x.path] === x.sha);
  let commitUrl = '';
  if (same) say('Nothing has changed since the last publish.');
  else {
    say('Saving this version…');
    const nt = await gh('POST', '/repos/' + owner + '/' + repo + '/git/trees', { tree });
    const nc = await gh('POST', '/repos/' + owner + '/' + repo + '/git/commits', { message: 'Publish website (' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC)', tree: nt.sha, parents: [head] });
    await gh('PATCH', '/repos/' + owner + '/' + repo + '/git/refs/heads/' + branch, { sha: nc.sha });
    commitUrl = nc.html_url || '';
  }
  say('Switching the website on…');
  let pages = 'on';
  try { await gh('GET', '/repos/' + owner + '/' + repo + '/pages'); }
  catch (e) {
    if (e.status === 404) { try { await gh('POST', '/repos/' + owner + '/' + repo + '/pages', { source: { branch, path: '/' } }); } catch (e2) { pages = 'manual'; } }
    else pages = 'manual';
  }
  return { url: o.base + '/', owner, repo, sent, total: list.length, missing, pages, same, commitUrl, settingsUrl: 'https://github.com/' + owner + '/' + repo + '/settings/pages' };
}

/* A website published earlier can be opened on another computer from its own saved copy. */
async function loadPublished(owner, repo) {
  const r = await fetch('https://raw.githubusercontent.com/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/HEAD/_builder/site.json?v=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('No saved website was found at ' + owner + '/' + repo + '.');
  const s = await r.json(); if (!s || !s.type || !Array.isArray(s.products)) throw new Error('That file is not a website made here.');
  return s;
}

root.TLPPub = { imgPut, imgGet, imgDel, compress, fetchRemote, zip, fileBytes, token, whoAmI, publish, loadPublished, crc32, gitSha, b64 };
})(typeof self !== 'undefined' ? self : this);
