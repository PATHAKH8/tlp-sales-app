/* ================= THE TIE TO THE QUOTE MAKER CATALOGUE =================
   A machine on the floor is tied to a machine in the catalogue by one key:
   category + name, in lower case. The catalogue's own row numbers change every
   time it loads, so they can never be used. Everything below hangs on that key. */

const CATL = { list: [], variants: [], rules: {}, at: '', loaded: false, err: '' };

function catCacheRead() {
  try { const o = JSON.parse(lsGet('tlp_catalogue') || 'null'); if (o && o.list) Object.assign(CATL, o, { loaded: true }); } catch (e) {}
}
async function loadCatalogue(force) {
  if (MODE !== 'sheet') return;
  if (CATL.loaded && !force) return;
  try {
    const j = await SB.get({ action: 'catalogue' });
    const d = j.data || {};
    CATL.list = d.catalog || []; CATL.variants = d.variants || []; CATL.rules = d.rules || {};
    CATL.at = d.at || ''; CATL.loaded = true; CATL.err = '';
    lsSet('tlp_catalogue', JSON.stringify({ list: CATL.list, variants: CATL.variants, rules: CATL.rules, at: CATL.at }));
  } catch (e) {
    CATL.err = String(e && e.message || e);
    if (!CATL.loaded) catCacheRead();
  }
}

const catNorm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
const CAT_STOP = { the: 1, and: 1, for: 1, with: 1, machine: 1, machines: 1, type: 1, new: 1, used: 1, model: 1, nos: 1 };
function catWords(s) { return catNorm(s).split(' ').filter(w => w.length > 1 && !CAT_STOP[w]); }

/* How close is this machine to that catalogue entry? Words shared, size numbers count double. */
function catScore(words, entry) {
  if (!words.length) return 0;
  const hay = catWords(entry.name + ' ' + entry.category + ' ' + entry.subcategory);
  if (!hay.length) return 0;
  let hit = 0;
  words.forEach(w => { if (hay.indexOf(w) >= 0) hit += /^\d/.test(w) ? 2 : 1; });
  return hit / (words.length + 1);
}
function catSuggest(f, limit) {
  const words = catWords([f.name, f.group, f.type, f.size, f.brand, f.model].join(' '));
  return CATL.list.map(c => ({ c: c, score: catScore(words, c) }))
    .filter(x => x.score > 0.15).sort((a, b) => b.score - a.score).slice(0, limit || 3);
}
function catByKey(key) { return CATL.list.find(c => c.key === String(key || '').toLowerCase()) || null; }
function catDeciding(category) { return CATL.rules[category] || CATL.rules[String(category || '').trim()] || []; }

/* The one spec that makes it a different machine to sell. Returns [{label, mine, theirs}] */
function catSpecDiff(entry, specs) {
  if (!entry) return [];
  const mine = {}; (specs || []).forEach(s => { if (s && s.label) mine[catNorm(s.label)] = String(s.value || '').trim(); });
  const theirs = {}; Object.keys(entry.specs || {}).forEach(k => { theirs[catNorm(k)] = String(entry.specs[k] || '').trim(); });
  return catDeciding(entry.category).map(label => {
    const k = catNorm(label);
    return { label: label, mine: mine[k] || '', theirs: theirs[k] || '' };
  }).filter(d => d.mine && d.theirs && catNorm(d.mine) !== catNorm(d.theirs));
}
function catKnownVariant(key, label, value) {
  return CATL.variants.some(v => v.familyKey === String(key || '').toLowerCase()
    && catNorm(v.label) === catNorm(label) && catNorm(v.value) === catNorm(value));
}
function catVariantChip(item) {
  const entry = catByKey(item.catalogKey);
  if (!entry) return '';
  const diff = catSpecDiff(entry, item.specs);
  if (!diff.length) return '';
  const d = diff[0];
  return `<span class="vchip${catKnownVariant(item.catalogKey, d.label, d.mine) ? '' : ' nw'}">${esc(d.label.toLowerCase())} ${esc(d.mine)}</span>`;
}
function catNeedsCheck(i) { return live(i) && (i.matchStatus || (i.catalogKey ? 'ok' : 'check')) !== 'ok'; }
// An admin sees every machine waiting. A branch in-charge sees their own branch's.
function catMyBranch() { return (CFG.user && CFG.user.location) || ''; }
function catCanConfirm() { return isAdmin() || !!catMyBranch(); }
function catCanConfirmItem(i) { return isAdmin() || (!!catMyBranch() && String(i.locationId || '') === String(catMyBranch())); }
function catToConfirm() { return S.items.filter(i => catNeedsCheck(i) && catCanConfirmItem(i)); }

/* ---- the step while adding: which machine is this? ---- */
function catPickHTML() {
  if (MODE !== 'sheet') return '';
  const f = snap.form;
  if (f.catalogKey) {
    const e = catByKey(f.catalogKey), diff = e ? catSpecDiff(e, f.specs) : [];
    return `<div class="catbox ok">
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div><b>${esc(f.catalogName || (e && e.name) || 'Catalogue machine')}</b>
        <div class="muted" style="font-size:12.5px;margin-top:2px">Tied to the catalogue${e ? ' · ' + esc(e.category) : ''}</div></div>
        <button class="btn soft" data-catclear="1" style="padding:6px 10px;font-size:12.5px">Change</button>
      </div>
      ${diff.length ? `<div class="catdiff">${esc(diff[0].label)} <b>${esc(diff[0].mine)}</b> — catalogue has <b>${esc(diff[0].theirs)}</b>${
        catKnownVariant(f.catalogKey, diff[0].label, diff[0].mine) ? ' · known variant' : `<button class="btn soft" data-catvar="1" style="margin-left:8px;padding:5px 9px;font-size:12px">Save as new variant</button>`}</div>` : ''}
    </div>`;
  }
  if (!CATL.loaded) return `<div class="catbox"><div class="muted">Catalogue not loaded yet. The machine can still be saved — you can tie it later.</div></div>`;
  const hits = catSuggest(f, 3);
  if (!hits.length) return `<div class="catbox"><b>Which machine is this?</b>
    <div class="muted" style="font-size:13px;margin:4px 0 8px">Nothing in the catalogue looks like it yet. Save it anyway — it still counts in stock and waits in “to confirm”.</div></div>`;
  return `<div class="catbox"><b>Which machine is this?</b>
    <div class="muted" style="font-size:12.5px;margin:3px 0 8px">Pick the catalogue machine so quotes and prices line up.</div>
    ${hits.map((h, ix) => {
      const diff = catSpecDiff(h.c, f.specs);
      return `<div class="catrow${ix === 0 ? ' pick' : ''}">
        <div style="flex:1;min-width:0">
          <div style="font-weight:700">${esc(h.c.name)}</div>
          <div class="muted" style="font-size:12px">${esc(h.c.category)}${h.c.subcategory ? ' · ' + esc(h.c.subcategory) : ''}</div>
          ${diff.length ? `<div class="catdiff">${esc(diff[0].label)} <b>${esc(diff[0].mine)}</b> vs <b>${esc(diff[0].theirs)}</b></div>` : ''}
        </div>
        <button class="btn${ix === 0 ? '' : ' soft'}" data-catpick="${esc(h.c.key)}" style="padding:8px 12px;font-size:13px">${diff.length ? 'This, new variant' : 'This one'}</button>
      </div>`;
    }).join('')}
    <button class="btn ghost block" data-catnone="1" style="margin-top:8px">Not sure — save it for checking</button></div>`;
}

/* ---- the confirm queue (admin) ---- */
function confirmV(v) {
  const list = catToConfirm();
  v.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:10px">
      <button class="btn soft" data-go="home" style="padding:7px 11px">← Back</button>
      <div class="muted">${list.length} waiting</div>
    </div>
    <h2 style="margin:0 0 4px">Machines to confirm</h2>
    <p class="muted" style="margin:0 0 12px;font-size:13.5px">Every one of these already counts in stock. Confirming only ties it to the catalogue, so quotes can trust it.${isAdmin()?'':' You are seeing the machines at your own branch.'}</p>
    ${list.length ? list.map(i => confirmCard(i)).join('') : `<div class="empty">Nothing waiting. Every machine is tied to the catalogue.</div>`}`;
}
function confirmCard(i) {
  const hits = catSuggest({ name: i.name, group: groupOf(i), type: i.type, size: i.size, brand: i.brand, model: i.model }, 3);
  const dup = S.items.find(x => x.id !== i.id && live(x) && x.locationId === i.locationId && x.serial && i.serial && catNorm(x.serial) === catNorm(i.serial));
  return `<div class="card" style="padding:13px">
    <div class="row" style="align-items:flex-start;gap:11px">
      ${i.photos && i.photos.length ? `<div class="th" style="${cssUrl(i.photos[0])};width:76px;height:62px;border-radius:11px;flex:none"></div>` : ''}
      <div style="flex:1;min-width:0">
        <div style="font-weight:800">${esc(i.name || groupOf(i))}</div>
        <div class="muted" style="font-size:12.5px;margin-top:2px">${esc(locNm(i.locationId))} · ${q(i)} nos · added by ${esc(who(i.addedBy))} ${esc(ago(i.createdAt))}</div>
        ${i.specsText || (i.specs || []).length ? `<div class="muted" style="font-size:12.5px;margin-top:3px">${esc(i.specsText || (i.specs || []).map(s => s.label + ': ' + s.value).join(' · '))}</div>` : ''}
        ${i.serial ? `<div class="muted" style="font-size:12.5px">Serial ${esc(i.serial)}</div>` : ''}
      </div>
    </div>
    ${dup ? `<div class="catdup">Possible double entry — same serial at the same branch, added by ${esc(who(dup.addedBy))}.
      <button class="btn soft" data-catmerge="${esc(dup.id)}" data-catdrop="${esc(i.id)}" style="margin-left:8px;padding:5px 10px;font-size:12px">Merge</button></div>` : ''}
    ${hits.length ? hits.map((h, ix) => {
      const diff = catSpecDiff(h.c, i.specs);
      return `<div class="catrow${ix === 0 ? ' pick' : ''}" style="margin-top:8px">
        <div style="flex:1;min-width:0">
          <div style="font-weight:700">${esc(h.c.name)}</div>
          <div class="muted" style="font-size:12px">${esc(h.c.category)}${h.c.subcategory ? ' · ' + esc(h.c.subcategory) : ''}</div>
          ${diff.length ? `<div class="catdiff">${esc(diff[0].label)} <b>${esc(diff[0].mine)}</b> vs <b>${esc(diff[0].theirs)}</b></div>` : ''}
        </div>
        <button class="btn${ix === 0 ? '' : ' soft'}" data-catfix="${esc(i.id)}" data-catkey="${esc(h.c.key)}" style="padding:8px 12px;font-size:13px">${diff.length ? 'New variant' : 'This one'}</button>
      </div>`;
    }).join('') : `<div class="muted" style="margin-top:8px;font-size:13px">Nothing in the catalogue looks like this machine. Add it to the catalogue sheet first, then come back — or leave it here, it still counts in stock.</div>`}
    ${hits.length ? `<div class="muted" style="font-size:12px;margin-top:8px">Choosing a machine whose spec differs adds that variant to the catalogue once — the next one like it matches by itself.</div>` : ''}
  </div>`;
}

/* ---- what happens when the buttons are tapped ---- */
async function catPick(key, fromItemId) {
  const e = catByKey(key);
  if (!e) { toast('That machine is no longer in the catalogue'); return; }
  const item = fromItemId ? S.items.find(x => x.id === fromItemId) : null;
  const specs = item ? item.specs : snap.form.specs;
  const diff = catSpecDiff(e, specs);
  if (diff.length) {
    const d = diff[0];
    if (!catKnownVariant(key, d.label, d.mine) && catCanConfirm()) {
      await act('saveVariant', { variant: { familyKey: key, label: d.label, value: d.mine, name: e.name, category: e.category } }, 'Variant saved: ' + d.label + ' ' + d.mine);
      CATL.variants.push({ familyKey: key, label: d.label, value: d.mine, name: e.name, category: e.category });
      lsSet('tlp_catalogue', JSON.stringify({ list: CATL.list, variants: CATL.variants, rules: CATL.rules, at: CATL.at }));
    }
  }
  if (item) {
    if (await act('matchItem', { id: item.id, catalogKey: key, catalogName: e.name }, 'Confirmed: ' + e.name)) renderView();
  } else {
    snap.form.catalogKey = key; snap.form.catalogName = e.name;
    if (!snap.form.category && e.category) snap.form.category = e.category;
    renderView();
  }
}
async function catSaveVariantNow() {
  const f = snap.form, e = catByKey(f.catalogKey), diff = e ? catSpecDiff(e, f.specs) : [];
  if (!diff.length) return;
  const d = diff[0];
  if (await act('saveVariant', { variant: { familyKey: f.catalogKey, label: d.label, value: d.mine, name: e.name, category: e.category } }, 'Variant saved')) {
    CATL.variants.push({ familyKey: f.catalogKey, label: d.label, value: d.mine, name: e.name, category: e.category });
    renderView();
  }
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  if (d.catpick) { catPick(d.catpick, ''); return; }
  if (d.catclear) { snap.form.catalogKey = ''; snap.form.catalogName = ''; renderView(); return; }
  if (d.catnone) { snap.form.catalogKey = ''; snap.form.catalogName = ''; snap.form.catSkipped = true; toast('Saved for checking — it still counts in stock'); renderView(); return; }
  if (d.catvar) { catSaveVariantNow(); return; }
  if (d.catfix && d.catkey) { catPick(d.catkey, d.catfix); return; }
  if (d.catmerge && d.catdrop) { if (await act('mergeItems', { keepId: d.catmerge, dropId: d.catdrop }, 'Merged')) renderView(); return; }
});
