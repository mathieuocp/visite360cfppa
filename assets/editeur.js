/* Éditeur de visite 360 — CFP Pavillon-de-l'Avenir */
{
const { D, esc, wrapA, geo, makeViewer, planHTML, setCone, groups } = V360;
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const byName = (a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true });
const store = {
  get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (_) {} },
};

/* ---------- état ---------- */
const S = { photos: [], links: [], planBlob: null, planURL: null, planA: 4 / 3, title: '', empties: [], ginfo: {}, site: {},
  sel: null, view: 'photos', mode: 'move', from: null, oSel: null, oTarget: null, vCur: null };
const G = geo(S);
const { P, placed, bearing, nbrs, offset } = G;
const sortPhotos = () => S.photos.sort((a, b) => (!!a.demo - !!b.demo) || a.order - b.order);   // les exemples restent à la fin
const renumber = () => S.photos.forEach((p, i) => p.order = i);
const nbrsSorted = p => nbrs(p).sort((m, n) => m.q.order - n.q.order);
/* infos d'un groupe : secteur de formation, description et lien vers le programme */
function gi(name) {
  if (!S.ginfo[name]) { const g = CFP.guess(name) || {}; S.ginfo[name] = { secteur: g.secteur || '', desc: '', url: g.url || '' }; }
  return S.ginfo[name];
}
const SECTEURS = CFP.secteurs.map(x => x.s);

/* ---------- stockage local (IndexedDB) ---------- */
let db = null;
const openDB = () => new Promise((res, rej) => {
  const r = indexedDB.open('visite360', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('photos', { keyPath: 'id' }); r.result.createObjectStore('meta'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = (name, mode, fn) => new Promise((res, rej) => {
  if (!db) return res(null);
  const t = db.transaction(name, mode), r = fn(t.objectStore(name));
  t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error);
});
let saveT = 0;
function saveMeta() {
  clearTimeout(saveT); $('#save').textContent = 'Enregistrement…';
  saveT = setTimeout(async () => {
    const info = {};
    for (const p of S.photos) info[p.id] = { x: p.x, y: p.y, sector: p.sector, name: p.name, order: p.order, demo: p.demo || undefined };
    try {
      await tx('meta', 'readwrite', s => s.put({ links: S.links, planA: S.planA, title: S.title, info, ginfo: S.ginfo, site: S.site }, 'state'));
      $('#save').textContent = db ? 'Enregistré sur cet ordinateur' : 'Non enregistré (stockage indisponible)';
    } catch (e) { $('#save').textContent = 'Échec de l’enregistrement'; }
  }, 300);
}

/* ---------- visionneuse ---------- */
const V = makeViewer(p => p.blob);

/* ---------- import ---------- */
function sectorOf(name) {
  const s = name.replace(/\.[^.]+$/, '').replace(/[_\-.]+/g, ' ').replace(/[\s(#]*\d+\)?\s*$/, '').replace(/\s+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : 'Sans groupe';
}
async function thumbOf(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight, c = document.createElement('canvas'); c.width = 360; c.height = 180;
    c.getContext('2d').drawImage(img, w * .25, h * .25, w * .5, h * .5, 0, 0, 360, 180);
    return { thumb: await new Promise(r => c.toBlob(r, 'image/jpeg', .82)), ratio: w / h };
  } finally { URL.revokeObjectURL(url); }
}
async function addPhoto({ id = uid(), name, sector, blob, x = null, y = null, order, demo }) {
  const { thumb, ratio } = await thumbOf(blob);
  const p = { id, name, sector, blob, thumb, thumbURL: URL.createObjectURL(thumb), x, y, order, demo: !!demo };
  S.photos.push(p);
  await tx('photos', 'readwrite', s => s.put({ id: p.id, name: p.name, blob: p.blob, thumb: p.thumb, demo: p.demo }));
  return { p, ratio };
}
async function importFiles(files) {
  files = [...files].filter(f => f.type.startsWith('image/')).sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
  if (!files.length) return;
  let n = 0; const bad = [];
  // les nouvelles photos se rangent à la fin de leur groupe
  for (const f of files) {
    $('#imp').textContent = `Import ${++n} / ${files.length}…`;
    try {
      const sector = sectorOf(f.name), same = S.photos.filter(p => p.sector === sector);
      const order = same.length ? Math.max(...same.map(p => p.order)) + .001 * n : 1e6 + n;
      const { ratio } = await addPhoto({ name: f.name.replace(/\.[^.]+$/, ''), sector, blob: f, order });
      if (Math.abs(ratio - 2) > .08) bad.push(f.name);
    } catch (e) { bad.push(f.name); }
  }
  sortPhotos(); renumber();
  $('#imp').textContent = `${files.length - bad.length} photo(s) importée(s).` + (bad.length ? ` À vérifier (pas au format 360 2:1, ou illisible) : ${bad.join(', ')}` : '');
  if (!S.sel && S.photos[0]) S.sel = S.photos[0].id;
  S.empties = S.empties.filter(g => !S.photos.some(p => p.sector === g));
  saveMeta(); render();
}
$('#file').addEventListener('change', e => { importFiles(e.target.files); e.target.value = ''; });
const drop = $('#drop');
['dragover', 'dragenter'].forEach(t => drop.addEventListener(t, e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); drop.classList.add('over'); } }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, () => drop.classList.remove('over')));
drop.addEventListener('drop', e => { e.preventDefault(); importFiles(e.dataTransfer.files); });

/* ---------- photos d'exemple : pour pratiquer, jamais publiées ---------- */
const pub = () => S.photos.filter(p => !p.demo);
const EXG = { 'Atelier 01': 'Exemple · Atelier', 'Atelier 02': 'Exemple · Atelier', 'Atelier 03': 'Exemple · À classer', 'Corridor B': 'Exemple · Corridor' };
$('#demo-load').addEventListener('click', async () => {
  if (S.photos.some(p => p.demo)) { $('#imp').textContent = 'Les photos d’exemple sont déjà là, en bas de la liste.'; return; }
  $('#imp').textContent = 'Préparation des photos d’exemple…';
  try {
    const ex = await Demo.examplePhotos();
    let n = 0;
    for (const e of ex) {
      const name = e.f.replace('.jpg', '');
      await addPhoto({ name, sector: EXG[e.n], blob: e.blob, order: 2e6 + n++, demo: true });
    }
    for (const g of new Set(Object.values(EXG))) S.ginfo[g] = { secteur: 'Autres lieux', desc: 'Groupe d’exemple pour pratiquer : il n’est jamais publié.', url: '' };
    sortPhotos(); renumber(); if (!S.sel) S.sel = S.photos[0].id;
    $('#imp').textContent = '4 photos d’exemple ajoutées en bas de la liste. Elles servent à pratiquer et ne seront jamais publiées.';
    saveMeta(); render();
  } catch (e) { $('#imp').textContent = 'Impossible de préparer les photos d’exemple.'; }
});
$('#demo-del').addEventListener('click', async () => {
  for (const p of S.photos.filter(p => p.demo)) { URL.revokeObjectURL(p.thumbURL); V.forget(p.id); try { await tx('photos', 'readwrite', s => s.delete(p.id)); } catch (_) {} }
  const ids = new Set(S.photos.filter(p => p.demo).map(p => p.id));
  S.photos = S.photos.filter(p => !p.demo); S.links = S.links.filter(l => !ids.has(l.a) && !ids.has(l.b)); renumber();
  for (const g of Object.values(EXG)) delete S.ginfo[g];
  if (ids.has(S.sel)) S.sel = S.photos[0]?.id || null;
  $('#imp').textContent = 'Photos d’exemple retirées.'; saveMeta(); render();
});

/* ---------- reprendre la visite publiée ---------- */
let armLoad = 0;
$('#loadpub').addEventListener('click', async e => {
  const b = e.currentTarget;
  if (S.photos.length && !b.classList.contains('arm')) {
    b.classList.add('arm', 'danger'); b.textContent = 'Remplacer le travail sur cet ordinateur ?';
    clearTimeout(armLoad); armLoad = setTimeout(() => { b.classList.remove('arm', 'danger'); b.textContent = 'Reprendre la visite publiée'; }, 4000); return;
  }
  b.classList.remove('arm', 'danger'); b.textContent = 'Reprendre la visite publiée';
  let T;
  try { const r = await fetch('visite/tour.json', { cache: 'no-store' }); if (!r.ok) throw 0; T = await r.json(); }
  catch (_) { $('#imp').textContent = 'Aucune visite publiée trouvée sur ce site.'; return; }
  await wipeAll();
  let n = 0;
  for (const [i, q] of T.photos.entries()) {
    $('#imp').textContent = `Téléchargement ${++n} / ${T.photos.length}…`;
    try {
      const blob = await (await fetch('visite/' + q.file, { cache: 'no-store' })).blob();
      await addPhoto({ id: q.id, name: q.name, sector: q.sector, blob, x: q.x, y: q.y, order: i });
    } catch (_) {}
  }
  S.links = (T.links || []).filter(l => P(l.a) && P(l.b)); S.planA = T.planA || 4 / 3; S.title = T.title || '';
  S.ginfo = {}; for (const g of T.groups || []) S.ginfo[g.name] = { secteur: g.secteur || '', desc: g.desc || '', url: g.url || '' };
  S.site = T.site || {};
  if (T.plan) try {
    const pb = await (await fetch('visite/' + T.plan, { cache: 'no-store' })).blob();
    S.planBlob = pb; S.planURL = URL.createObjectURL(pb); await tx('meta', 'readwrite', s => s.put(pb, 'plan'));
  } catch (_) {}
  sortPhotos(); renumber(); S.sel = S.photos[0]?.id || null;
  $('#imp').textContent = `Visite reprise : ${S.photos.length} photo(s).`;
  saveMeta(); render();
});

/* ---------- étape Photos ---------- */
let gList = [];
function renderPhotos() {
  V.mount($('#slot-photos')); V.st.onPick = null; V.st.onSpot = null; V.setSpots([]);
  V.show(P(S.sel) || null);
  if (!S.photos.length) V.el.querySelector('.vmsg').textContent = 'Importez des photos 360 pour commencer.';
  const inf = g => gi(g);
  gList = groups(S.photos).concat(S.empties.filter(g => !S.photos.some(p => p.sector === g)).map(g => [g, []]));
  const names = gList.map(g => g[0]);
  $('#ptools').style.display = S.photos.length ? '' : 'none';
  $('#demo-del').hidden = !S.photos.some(p => p.demo);
  $('#sections').innerHTML = (S.photos.length ? '' : '<p class="empty">Aucune photo pour l’instant.</p>') +
    `<datalist id="secl">${names.map(s => `<option value="${esc(s)}">`).join('')}</datalist>` +
    gList.map(([g, ps], gi) => `<div class="sec" data-gi="${gi}">
      <div class="sech2"><input class="gname" value="${esc(g)}" data-gi="${gi}" aria-label="Nom du groupe ${esc(g)}" title="Cliquez pour renommer le groupe">
        <small>${ps.length} photo${ps.length > 1 ? 's' : ''}</small>
        <button class="btn sm" data-gmove="-1" data-gi="${gi}" aria-label="Monter le groupe"${gi === 0 ? ' disabled' : ''}>↑</button>
        <button class="btn sm" data-gmove="1" data-gi="${gi}" aria-label="Descendre le groupe"${gi === gList.length - 1 ? ' disabled' : ''}>↓</button></div>
      <div class="ginfo">
        <label>Secteur de formation <select data-gsec="${gi}">${['', ...SECTEURS, 'Autres lieux'].map(o => `<option value="${esc(o)}"${o === inf(g).secteur ? ' selected' : ''}>${o ? esc(o) : '— à choisir —'}</option>`).join('')}</select></label>
        <details${inf(g).desc || inf(g).url ? ' open' : ''}><summary>Texte pour les visiteurs (facultatif)</summary>
          <textarea data-gdesc="${gi}" rows="2" placeholder="Ex. : Atelier de 600 m² équipé de ponts élévateurs ; DEP de 1800 heures.">${esc(inf(g).desc)}</textarea>
          <input data-gurl="${gi}" value="${esc(inf(g).url)}" placeholder="Lien vers la page du programme (https://…)"></details>
      </div>
      <div class="grid">${ps.length ? ps.map((p, i) => `
        <div class="card${p.id === S.sel ? ' sel' : ''}" draggable="true" data-id="${p.id}">
          <div class="badges">${p.demo ? '<span class="ex">exemple</span>' : ''}${placed(p) ? '<span>placée</span>' : ''}${offset(p) != null ? '<span class="ok">orientée</span>' : ''}</div>
          <img src="${p.thumbURL}" alt="Aperçu de ${esc(p.name)}" draggable="false">
          <input class="fld nm" value="${esc(p.name)}" data-name="${p.id}" aria-label="Nom de la photo">
          <input class="fld" list="secl" value="${esc(p.sector)}" data-sec="${p.id}" aria-label="Groupe de ${esc(p.name)}">
          <div class="ctr"><button data-mv="-1" data-id="${p.id}" aria-label="Avancer dans l'ordre"${i === 0 ? ' disabled' : ''}>◀</button>
            <button data-mv="1" data-id="${p.id}" aria-label="Reculer dans l'ordre"${i === ps.length - 1 ? ' disabled' : ''}>▶</button>
            <button class="del" data-del="${p.id}" aria-label="Supprimer ${esc(p.name)}">✕</button></div>
        </div>`).join('') : '<p class="hint" style="grid-column:1/-1">Groupe vide : glissez des photos ici, ou changez le groupe d’une photo.</p>'}</div></div>`).join('');
}
function flatten(gs) { S.photos = gs.flatMap(g => g[1]); renumber(); }
function movePhoto(id, sector, beforeId) {
  const p = P(id); if (!p || id === beforeId) return;
  const rest = S.photos.filter(q => q !== p); p.sector = sector;
  let i = beforeId ? rest.findIndex(q => q.id === beforeId) : -1;
  if (i < 0) { const last = rest.map(q => q.sector).lastIndexOf(sector); i = last < 0 ? rest.length : last + 1; }
  rest.splice(i, 0, p); S.photos = rest; renumber();
  S.empties = S.empties.filter(g => g !== sector);
  saveMeta(); render();
}
const sections = $('#sections');
sections.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('input')) return;
  const del = t.closest('[data-del]');
  if (del) { removePhoto(del.dataset.del, del); return; }
  const mv = t.closest('[data-mv]');
  if (mv) {
    const p = P(mv.dataset.id), same = S.photos.filter(q => q.sector === p.sector), i = same.indexOf(p), j = i + +mv.dataset.mv;
    if (j < 0 || j >= same.length) return;
    const o = same[j].order; same[j].order = p.order; p.order = o; sortPhotos(); renumber(); saveMeta(); render(); return;
  }
  const gm = t.closest('[data-gmove]');
  if (gm) {
    const i = +gm.dataset.gi, j = i + +gm.dataset.gmove; if (j < 0 || j >= gList.length) return;
    const gs = gList.slice(); [gs[i], gs[j]] = [gs[j], gs[i]];
    S.empties = gs.filter(g => !g[1].length).map(g => g[0]); flatten(gs); saveMeta(); render(); return;
  }
  const c = t.closest('.card');
  if (c) { S.sel = c.dataset.id; renderPhotos(); }
});
sections.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.name) { const p = P(t.dataset.name); p.name = t.value.trim() || p.name; saveMeta(); render(); return; }
  if (t.dataset.sec) { movePhoto(t.dataset.sec, t.value.trim() || 'Sans groupe', null); return; }
  if (t.dataset.gsec) { gi(gList[+t.dataset.gsec][0]).secteur = t.value; saveMeta(); return; }
  if (t.dataset.gdesc) { gi(gList[+t.dataset.gdesc][0]).desc = t.value.trim(); saveMeta(); return; }
  if (t.dataset.gurl) { const v = t.value.trim(); gi(gList[+t.dataset.gurl][0]).url = /^https?:\/\//.test(v) || !v ? v : 'https://' + v; saveMeta(); return; }
  if (t.classList.contains('gname')) {
    const old = gList[+t.dataset.gi][0], nw = t.value.trim();
    if (!nw || nw === old) { t.value = old; return; }
    S.photos.forEach(p => { if (p.sector === old) p.sector = nw; });
    if (!S.ginfo[nw] && S.ginfo[old]) { const o = S.ginfo[old], g = CFP.guess(nw) || {}; S.ginfo[nw] = { ...o, secteur: o.secteur || g.secteur || '', url: o.url || g.url || '' }; }
    delete S.ginfo[old];
    S.empties = S.empties.map(g => g === old ? nw : g).filter(g => !S.photos.some(p => p.sector === g));
    // si le nom existait déjà, les deux groupes fusionnent à la place du premier
    flatten(groups(S.photos)); saveMeta(); render();
  }
});
sections.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
sections.addEventListener('focusout', e => { if (e.target.matches('textarea[data-gdesc]')) e.target.dispatchEvent(new Event('change', { bubbles: true })); });
// glisser-déposer des cartes
let dragId = null;
sections.addEventListener('dragstart', e => {
  const c = e.target.closest?.('.card'); if (!c || e.target.matches('input')) return;
  dragId = c.dataset.id; c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId);
});
sections.addEventListener('dragend', () => { dragId = null; sections.querySelectorAll('.drag,.over,.ins').forEach(x => x.classList.remove('drag', 'over', 'ins')); });
sections.addEventListener('dragover', e => {
  if (!dragId) return; const sec = e.target.closest('.sec'); if (!sec) return;
  e.preventDefault();
  sections.querySelectorAll('.over,.ins').forEach(x => x.classList.remove('over', 'ins'));
  sec.classList.add('over'); const c = e.target.closest('.card'); if (c && c.dataset.id !== dragId) c.classList.add('ins');
});
sections.addEventListener('drop', e => {
  if (!dragId) return; const sec = e.target.closest('.sec'); if (!sec) return;
  e.preventDefault(); const c = e.target.closest('.card');
  movePhoto(dragId, gList[+sec.dataset.gi][0], c ? c.dataset.id : null);
});
$('#sortname').addEventListener('click', () => { flatten(groups(S.photos).map(([g, ps]) => [g, ps.slice().sort(byName)])); saveMeta(); render(); });
$('#sortgaz').addEventListener('click', () => { flatten(groups(S.photos).sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true }))); saveMeta(); render(); });
$('#sortgsec').addEventListener('click', () => {
  const gs = groups(S.photos), rank = g => { const s = gi(g[0]).secteur; return s ? (s === 'Autres lieux' ? 98 : CFP.order(s)) : 99; };
  flatten(gs.map((g, i) => [g, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0])); saveMeta(); render();
});
$('#newgroup').addEventListener('click', () => {
  let n = 1, name = 'Nouveau groupe'; const all = new Set([...S.photos.map(p => p.sector), ...S.empties]);
  while (all.has(name)) name = `Nouveau groupe ${++n}`;
  S.empties.push(name); renderPhotos();
  const inp = [...sections.querySelectorAll('.gname')].pop(); inp?.focus(); inp?.select();
});
async function removePhoto(id, btn) {
  if (!btn.classList.contains('arm')) {
    btn.classList.add('arm'); btn.textContent = '?'; btn.title = 'Cliquer encore pour supprimer';
    setTimeout(() => { btn.classList.remove('arm'); btn.textContent = '✕'; }, 3000); return;
  }
  const p = P(id); if (!p) return;
  S.photos = S.photos.filter(q => q !== p); S.links = S.links.filter(l => l.a !== id && l.b !== id); renumber();
  if (S.sel === id) S.sel = S.photos[0]?.id || null;
  URL.revokeObjectURL(p.thumbURL); V.forget(id);
  try { await tx('photos', 'readwrite', s => s.delete(id)); } catch (_) {}
  saveMeta(); render();
}
async function wipeAll() {
  S.photos.forEach(p => { URL.revokeObjectURL(p.thumbURL); V.forget(p.id); });
  if (S.planURL) URL.revokeObjectURL(S.planURL);
  Object.assign(S, { photos: [], links: [], planBlob: null, planURL: null, sel: null, oSel: null, vCur: null, planA: 4 / 3, title: '', empties: [], ginfo: {}, site: {} });
  try { await tx('photos', 'readwrite', s => s.clear()); await tx('meta', 'readwrite', s => s.clear()); } catch (_) {}
}
let armT = 0;
$('#wipe').addEventListener('click', async e => {
  const b = e.currentTarget;
  if (!b.classList.contains('arm')) {
    b.classList.add('arm'); b.textContent = 'Confirmer : tout effacer ?';
    clearTimeout(armT); armT = setTimeout(() => { b.classList.remove('arm'); b.textContent = 'Tout effacer de cet ordinateur'; }, 4000); return;
  }
  b.classList.remove('arm'); b.textContent = 'Tout effacer de cet ordinateur';
  await wipeAll(); saveMeta(); render();
});

/* ---------- étape Plan ---------- */
const planBox = $('#plan');
function renderPlan() {
  V.mount($('#slot-plan')); V.st.onPick = null; V.st.onSpot = null; V.setSpots([]);
  const sp = P(S.sel); V.show(sp || null);
  const o = sp ? offset(sp) : null;
  V.st.onView = o != null ? (y => setCone(planBox, y + o)) : null;
  planHTML(planBox, S, S.planURL, { sel: S.sel, from: S.from, cone: o != null ? V.st.yaw + o : null });
  const unplaced = S.photos.filter(p => !placed(p)).length;
  $('#plan-hint').textContent = !S.photos.length ? 'Importez d’abord des photos à l’étape Photos.' :
    unplaced ? `${unplaced} photo(s) pas encore sur le plan. Choisissez-en une, reconnaissez l’endroit dans la photo, puis cliquez sur le plan.` : 'Toutes les photos sont sur le plan. Reliez maintenant les voisines.';
  $('#plan-list').innerHTML = groups(S.photos).map(([g, ps]) => `<p class="sech">${esc(g)}</p><div class="chips">${ps.map(p => `<button class="chip${p.id === S.sel ? ' sel' : ''}${placed(p) ? ' placed done' : ''}" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>`).join('');
  $('#m-move').classList.toggle('on', S.mode === 'move'); $('#m-link').classList.toggle('on', S.mode === 'link');
  $('#mode-hint').textContent = S.mode === 'move'
    ? 'Cliquez sur le plan pour y poser la photo choisie. Glissez un point pour le déplacer. Cliquez un point pour revoir sa photo.'
    : (S.from ? `Cliquez maintenant la photo voisine de « ${P(S.from)?.name} ». (Cliquer deux points déjà reliés retire le lien.)` : 'Cliquez une photo, puis sa voisine : le lien se crée. Cliquez ailleurs pour annuler.');
}
$('#plan-list').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c) { S.sel = c.dataset.id; renderPlan(); } });
$('#m-move').addEventListener('click', () => { S.mode = 'move'; S.from = null; renderPlan(); });
$('#m-link').addEventListener('click', () => { S.mode = 'link'; S.from = null; renderPlan(); });
$('#unplace').addEventListener('click', () => { const p = P(S.sel); if (!p) return; p.x = p.y = null; saveMeta(); renderPlan(); renderNav(); });
$('#chain').addEventListener('click', () => {
  for (const [, ps] of groups(S.photos.filter(placed))) for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1].id, b = ps[i].id;
    if (!S.links.some(l => (l.a === a && l.b === b) || (l.a === b && l.b === a))) S.links.push({ a, b, ya: null, yb: null });
  }
  saveMeta(); renderPlan(); renderNav();
});
$('#planfile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const url = URL.createObjectURL(f), img = new Image(); img.src = url;
  try { await img.decode(); } catch (_) { URL.revokeObjectURL(url); return; }
  if (S.planURL) URL.revokeObjectURL(S.planURL);
  S.planURL = url; S.planBlob = f; S.planA = img.naturalWidth / img.naturalHeight;
  try { await tx('meta', 'readwrite', s => s.put(f, 'plan')); } catch (_) {}
  saveMeta(); renderPlan();
});
function toggleLink(a, b) {
  if (a === b) return;
  const i = S.links.findIndex(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  if (i >= 0) S.links.splice(i, 1); else S.links.push({ a, b, ya: null, yb: null });
  saveMeta();
}
let pdrag = null;
planBox.addEventListener('pointerdown', e => {
  const r = planBox.getBoundingClientRect(), d = e.target.closest('.dot');
  if (d) { pdrag = { id: d.dataset.id, el: d, sx: e.clientX, sy: e.clientY, moved: false }; planBox.setPointerCapture(e.pointerId); return; }
  if (S.mode === 'link') { S.from = null; renderPlan(); return; }
  const p = P(S.sel); if (!p) return;
  p.x = (e.clientX - r.left) / r.width; p.y = (e.clientY - r.top) / r.height; saveMeta();
  const next = S.photos.find(q => !placed(q) && q.sector === p.sector) || S.photos.find(q => !placed(q));
  if (next) S.sel = next.id;
  renderPlan(); renderNav();
});
planBox.addEventListener('pointermove', e => {
  if (!pdrag) return;
  if (Math.hypot(e.clientX - pdrag.sx, e.clientY - pdrag.sy) > 4) pdrag.moved = true;
  if (!pdrag.moved || S.mode !== 'move') return;
  const r = planBox.getBoundingClientRect(), p = P(pdrag.id);
  p.x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); p.y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  pdrag.el.style.left = p.x * 100 + '%'; pdrag.el.style.top = p.y * 100 + '%';
  planBox.querySelector('svg').innerHTML = S.links.map(l => { const a = P(l.a), b = P(l.b); return placed(a) && placed(b) ? `<line x1="${a.x * 100}" y1="${a.y * 100}" x2="${b.x * 100}" y2="${b.y * 100}" vector-effect="non-scaling-stroke"/>` : ''; }).join('');
});
planBox.addEventListener('pointerup', () => {
  if (!pdrag) return; const { id, moved } = pdrag; pdrag = null;
  if (moved && S.mode === 'move') { saveMeta(); renderPlan(); return; }
  if (S.mode === 'link') { if (!S.from) S.from = id; else { toggleLink(S.from, id); S.from = null; } }
  S.sel = id; renderPlan(); renderNav();
});

/* ---------- étape Orienter ---------- */
const oList = () => S.photos.filter(p => placed(p) && nbrs(p).some(n => placed(n.q)));
const isDone = p => offset(p) != null;
function renderOrient() {
  V.mount($('#slot-orient')); const list = oList();
  if (!list.find(p => p.id === S.oSel)) S.oSel = (list.find(p => !isDone(p)) || list[0])?.id || null;
  const p = P(S.oSel), done = list.filter(isDone).length;
  $('#obar').style.width = (list.length ? done / list.length * 100 : 0) + '%';
  $('#otxt').textContent = `${done} / ${list.length} photos orientées`;
  $('#olist').innerHTML = groups(list).map(([g, ps]) => `<p class="sech">${esc(g)}</p>` + ps.map(q => `<button class="${q.id === S.oSel ? 'sel' : ''}${isDone(q) ? ' done' : ''}" data-id="${q.id}">${esc(q.name)}</button>`).join('')).join('') ||
    '<p class="hint">Placez des photos sur le plan et reliez-les d’abord.</p>';
  if (!p) {
    $('#prompt').innerHTML = 'Rien à orienter pour l’instant : placez et reliez des photos à l’étape Plan.';
    V.show(null); V.setSpots([]); V.st.onPick = null; planHTML($('#omini'), S, S.planURL, {}); return;
  }
  const ns = nbrsSorted(p).filter(n => placed(n.q));
  if (!ns.find(n => n.q.id === S.oTarget)) S.oTarget = (ns.find(n => n.l[n.side] == null) || ns[0]).q.id;
  const t = P(S.oTarget);
  $('#prompt').innerHTML = `Dans cette photo, cliquez à l’endroit où se trouve <b>${esc(t.name)}</b> (là où le trépied était placé).` +
    (isDone(p) ? '<br><span style="opacity:.85">Photo orientée ✓ Les flèches doivent pointer vers les bonnes photos ; sinon, recliquez ou corrigez le plan.</span>' : '') +
    `<div class="chips">${ns.map(n => `<button class="chip${n.q.id === S.oTarget ? ' sel' : ''}${n.l[n.side] != null ? ' done' : ''}" data-t="${n.q.id}">${esc(n.q.name)}</button>`).join('')}</div>`;
  const o = offset(p); V.show(p);
  V.setSpots(o == null ? [] : ns.map(n => ({ lon: bearing(p, n.q) - o, lat: -.28, label: n.q.name, ghost: true })));
  V.st.onSpot = null;
  V.st.onPick = ({ lon }) => {
    const n = ns.find(n => n.q.id === S.oTarget); if (!n) return;
    n.l[n.side] = lon; saveMeta();
    const nx = ns.find(m => m.l[m.side] == null); if (nx) S.oTarget = nx.q.id;
    renderOrient(); renderNav();
  };
  planHTML($('#omini'), S, S.planURL, { sel: p.id, nb: ns.map(n => n.q.id), cone: o != null ? V.st.yaw + o : null });
  V.st.onView = o != null ? (y => setCone($('#omini'), y + o)) : null;
  ns.forEach(n => V.prefetch(n.q));
}
$('#prompt').addEventListener('click', e => { const c = e.target.closest('[data-t]'); if (c) { S.oTarget = c.dataset.t; renderOrient(); } });
$('#olist').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c) { S.oSel = c.dataset.id; S.oTarget = null; renderOrient(); } });
$('#omini').addEventListener('click', e => { const c = e.target.closest('.dot'); if (c && oList().some(p => p.id === c.dataset.id)) { S.oSel = c.dataset.id; S.oTarget = null; renderOrient(); } });
const ostep = d => { const l = oList(); if (!l.length) return; const i = l.findIndex(p => p.id === S.oSel); S.oSel = l[(i + d + l.length) % l.length].id; S.oTarget = null; renderOrient(); };
$('#oprev').addEventListener('click', () => ostep(-1));
$('#onext').addEventListener('click', () => {
  const l = oList(), i = l.findIndex(p => p.id === S.oSel);
  const nx = l.slice(i + 1).concat(l.slice(0, i)).find(p => !isDone(p));
  if (nx) { S.oSel = nx.id; S.oTarget = null; renderOrient(); } else ostep(1);
});
$('#oclear').addEventListener('click', () => { const p = P(S.oSel); if (!p) return; for (const n of nbrs(p)) n.l[n.side] = null; saveMeta(); renderOrient(); renderNav(); });

/* ---------- étape Aperçu ---------- */
function renderApercu() {
  V.mount($('#slot-apercu'));
  const ps = S.photos.filter(placed), pool = ps.length ? ps : S.photos;
  if (!pool.includes(P(S.vCur))) S.vCur = pool[0]?.id || null;
  $('#jump').innerHTML = groups(pool).map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(p => `<option value="${p.id}"${p.id === S.vCur ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('');
  const missing = ps.filter(p => nbrs(p).length && !isDone(p)).length;
  $('#vwarn').textContent = !S.photos.length ? 'Aucune photo.' : missing ? `${missing} photo(s) pas encore orientée(s) : leurs flèches peuvent pointer au mauvais endroit.` : 'Voici ce que les visiteurs verront.';
  goTo(S.vCur, null);
}
function goTo(id, yaw) {
  const p = P(id); S.vCur = id; $('#jump').value = id || ''; V.show(p || null, yaw); V.st.onPick = null;
  const mm = $('#vmini');
  if (!p) { V.setSpots([]); mm.style.display = 'none'; return; }
  const o = offset(p) ?? 0, ns = placed(p) ? nbrsSorted(p).filter(n => placed(n.q)) : [];
  V.setSpots(ns.map(n => ({ lon: bearing(p, n.q) - o, lat: -.28, label: n.q.name, id: n.q.id })));
  V.st.onSpot = s => { const q = P(s.id); goTo(q.id, wrapA(bearing(p, q) - (offset(q) ?? 0))); };
  mm.style.display = placed(p) ? '' : 'none';
  planHTML(mm, S, S.planURL, { sel: p.id, nb: ns.map(n => n.q.id), cone: V.st.yaw + o });
  V.st.onView = y => setCone(mm, y + o);
  ns.forEach(n => V.prefetch(n.q));
}
$('#jump').addEventListener('change', e => goTo(e.target.value, null));
$('#vmini').addEventListener('click', e => { const c = e.target.closest('.dot'); if (c) goTo(c.dataset.id, null); });

/* ---------- étape Publier ---------- */
const ghRepoDefault = () => {
  if (/\.github\.io$/.test(location.hostname)) { const seg = location.pathname.split('/').filter(Boolean)[0]; return `${location.hostname.split('.')[0]}/${seg || location.hostname}`; }
  return 'mathieuocp/visite360cfppa';
};
function renderPublier() {
  V.st.onView = null;
  $('#title').value = S.title;
  for (const k of ['intro', 'photosDate', 'adresse', 'tel', 'web']) { const el = $('#site-' + k); if (el) el.value = S.site[k] ?? (k === 'photosDate' ? '' : CFP.infos[k]); }
  if (!$('#repo').value) $('#repo').value = store.get('v360-repo') || ghRepoDefault();
  if (!$('#token').value) { let t = store.get('v360-token') || ''; if (!t) try { t = sessionStorage.getItem('v360-token') || ''; } catch (_) {} $('#token').value = t; $('#remember').checked = !!store.get('v360-token'); }
  const ps = pub(), nEx = S.photos.length - ps.length, pl = ps.filter(placed), ol = oList().filter(p => !p.demo), notOr = ol.filter(p => !isDone(p)), lonely = pl.filter(p => !nbrs(p).length), nLinks = tourJSON().links.length;
  const items = [
    [ps.length > 0, ps.length ? `${ps.length} photo(s) dans ${groups(ps).length} groupe(s)` : 'Aucune photo importée'],
    [pl.length === ps.length && ps.length > 0, `${pl.length} / ${ps.length} photo(s) placée(s) sur le plan`],
    [nLinks > 0, `${nLinks} lien(s) entre les photos`],
    [!notOr.length && ol.length > 0, notOr.length ? `${notOr.length} photo(s) pas encore orientée(s) : ${notOr.slice(0, 4).map(p => p.name).join(', ')}${notOr.length > 4 ? '…' : ''}` : 'Toutes les photos reliées sont orientées'],
    [!lonely.length, lonely.length ? `${lonely.length} photo(s) sans lien (on ne peut pas s’y rendre avec une flèche) : ${lonely.slice(0, 4).map(p => p.name).join(', ')}` : 'Chaque photo placée a au moins un lien'],
    [!groups(ps).some(([g]) => !gi(g).secteur), (() => { const m = groups(ps).filter(([g]) => !gi(g).secteur).map(([g]) => g); return m.length ? `Groupe(s) sans secteur de formation : ${m.join(', ')}` : 'Chaque groupe a son secteur de formation'; })()],
    [true, ps[0] ? `La visite commence par « ${ps[0].name} » (la première photo du premier groupe)` : 'Point de départ : la première photo'],
    ...(nEx ? [[true, `${nEx} photo(s) d’exemple : elles ne seront pas publiées`]] : []),
    [true, `Date de publication affichée aux visiteurs : ${new Date().toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' })}`],
  ];
  $('#check').innerHTML = items.map(([ok, t]) => `<li class="${ok ? '' : 'warn'}">${esc(t)}</li>`).join('');
}
$('#title').addEventListener('change', e => { S.title = e.target.value.trim(); saveMeta(); });
for (const k of ['intro', 'photosDate', 'adresse', 'tel', 'web']) $('#site-' + k).addEventListener('change', e => { S.site[k] = e.target.value.trim(); saveMeta(); });
$('#repo').addEventListener('change', e => store.set('v360-repo', e.target.value.trim()));
$('#remember').addEventListener('change', e => store.set('v360-token', e.target.checked ? $('#token').value.trim() : null));
$('#token').addEventListener('change', e => { const v = e.target.value.trim(); try { sessionStorage.setItem('v360-token', v); } catch (_) {} if ($('#remember').checked) store.set('v360-token', v); });

const log = (t, strong) => { const el = $('#log'); el.innerHTML += (strong ? `<b>${esc(t)}</b>` : esc(t)) + '\n'; };
const extOf = b => ({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[b.type] || 'jpg');
async function webPhoto(p) {
  // allège pour le web : 6144 px de large au maximum, JPEG
  const url = URL.createObjectURL(p.blob);
  try {
    const img = new Image(); img.src = url; await img.decode();
    if (img.naturalWidth <= 6144 && p.blob.type === 'image/jpeg' && p.blob.size < 9e6) return p.blob;
    const w = Math.min(img.naturalWidth, 6144), h = Math.round(w / 2), c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return await new Promise(r => c.toBlob(r, 'image/jpeg', .86));
  } finally { URL.revokeObjectURL(url); }
}
function tourJSON() {
  return {
    version: 2, title: S.title || '', published: new Date().toISOString(), updated: new Date().toISOString(), planA: S.planA,
    site: Object.fromEntries(Object.entries(S.site).filter(([, v]) => v)),
    groups: groups(pub()).map(([name]) => ({ name, secteur: gi(name).secteur || 'Autres lieux', desc: gi(name).desc, url: gi(name).url })),
    plan: S.planBlob ? `plan.${extOf(S.planBlob)}` : null,
    photos: pub().map(p => ({ id: p.id, name: p.name, sector: p.sector, file: `photos/${p.id}.jpg`, x: p.x, y: p.y })),
    links: S.links.filter(l => P(l.a) && P(l.b) && !P(l.a).demo && !P(l.b).demo).map(({ a, b, ya, yb }) => ({ a, b, ya, yb })),
  };
}
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

$('#publish').addEventListener('click', async e => {
  const btn = e.currentTarget, repo = $('#repo').value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, ''), tok = $('#token').value.trim();
  $('#log').innerHTML = '';
  const PUB = pub();
  if (!PUB.length) { log(S.photos.length ? 'Il n’y a que des photos d’exemple : elles ne sont jamais publiées.' : 'Aucune photo à publier.', 1); return; }
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { log('Le dépôt doit avoir la forme propriétaire/nom.', 1); return; }
  if (!tok) { log('Collez d’abord votre jeton GitHub (voir « Obtenir un jeton »).', 1); return; }
  store.set('v360-repo', repo); if ($('#remember').checked) store.set('v360-token', tok);
  const api = async (path, opt = {}) => {
    const r = await fetch(`https://api.github.com/repos/${repo}${path}`, { ...opt, headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (!r.ok) { const m = (await r.json().catch(() => ({}))).message || ''; const err = new Error(m); err.status = r.status; throw err; }
    return r.json();
  };
  const blobUp = async (content, encoding = 'base64') => (await api('/git/blobs', { method: 'POST', body: JSON.stringify({ content, encoding }) })).sha;
  btn.disabled = true;
  try {
    log('Connexion à GitHub…');
    const info = await api(''), branch = info.default_branch;
    const ref = await api(`/git/ref/heads/${branch}`);
    const commit = await api(`/git/commits/${ref.object.sha}`);
    const tree = await api(`/git/trees/${commit.tree.sha}?recursive=1`);
    const have = new Set(tree.truncated ? [] : tree.tree.map(t => t.path));
    const T = tourJSON(), entries = [], keep = new Set(['visite/tour.json']);
    let n = 0;
    for (const p of PUB) {
      const path = `visite/photos/${p.id}.jpg`; keep.add(path); n++;
      if (have.has(path)) { log(`Photo ${n}/${PUB.length} déjà en ligne : ${p.name}`); continue; }
      log(`Envoi de la photo ${n}/${PUB.length} : ${p.name}…`);
      entries.push({ path, mode: '100644', type: 'blob', sha: await blobUp(await b64(await webPhoto(p))) });
    }
    if (S.planBlob) { const path = `visite/${T.plan}`; keep.add(path); log('Envoi du plan…'); entries.push({ path, mode: '100644', type: 'blob', sha: await blobUp(await b64(S.planBlob)) }); }
    entries.push({ path: 'visite/tour.json', mode: '100644', type: 'blob', sha: await blobUp(JSON.stringify(T, null, 1), 'utf-8') });
    for (const t of tree.tree || []) if (t.type === 'blob' && t.path.startsWith('visite/') && !keep.has(t.path) && !t.path.endsWith('.gitkeep')) entries.push({ path: t.path, mode: '100644', type: 'blob', sha: null });
    log('Enregistrement de la publication…');
    const nt = await api('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: commit.tree.sha, tree: entries }) });
    const nc = await api('/git/commits', { method: 'POST', body: JSON.stringify({ message: `Publication de la visite 360 (${PUB.length} photos)`, tree: nt.sha, parents: [ref.object.sha] }) });
    await api(`/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: nc.sha }) });
    const site = /\.github\.io$/.test(location.hostname) ? new URL('./', location.href).href : `https://${repo.split('/')[0]}.github.io/${repo.split('/')[1]}/`;
    $('#log').innerHTML += `<div class="okmsg"><b>Publié !</b> La visite sera en ligne dans une à deux minutes :<br><a href="${esc(site)}" target="_blank" rel="noopener">${esc(site)}</a></div>`;
  } catch (err) {
    const s = err.status;
    log(s === 401 ? 'Jeton refusé : il est invalide ou expiré.' : s === 403 || s === 404 ? 'Accès refusé : vérifiez le nom du dépôt, que l’invitation de collaboratrice ou collaborateur a été acceptée, et que le jeton peut écrire dans ce dépôt (voir « Obtenir un jeton »).' : s === 409 ? 'Le dépôt est vide : il lui faut au moins un premier fichier.' : `Échec de la publication${err.message ? ' : ' + err.message : ''}.`, 1);
  } finally { btn.disabled = false; }
});

$('#zip-btn').addEventListener('click', async e => {
  const btn = e.currentTarget, PUB = pub(); if (!PUB.length) return;
  btn.disabled = true; const label = btn.textContent;
  try {
    if (!window.JSZip) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    const z = new JSZip(), f = z.folder('visite'), T = tourJSON();
    let n = 0;
    for (const p of PUB) { btn.textContent = `Préparation ${++n}/${PUB.length}…`; f.file(`photos/${p.id}.jpg`, await webPhoto(p)); }
    if (S.planBlob) f.file(T.plan, S.planBlob);
    f.file('tour.json', JSON.stringify(T, null, 1));
    btn.textContent = 'Compression…';
    const blob = await z.generateAsync({ type: 'blob' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'visite360.zip'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (_) { log('Impossible de préparer le paquet.', 1); }
  finally { btn.disabled = false; btn.textContent = label; }
});

/* ---------- visite guidée ---------- */
const TOURS = {
  intro: [
    { t: 'Bienvenue !', x: '<p>Une visite 360, c’est simple : des photos prises à plusieurs endroits, reliées entre elles comme des points sur un plan.</p><p>Le visiteur clique sur une flèche et « marche » vers la photo suivante.</p>' },
    { el: '#steps', t: 'Cinq étapes', x: '<p>Le travail se fait de gauche à droite : <b>Photos</b>, <b>Plan</b>, <b>Orienter</b>, <b>Aperçu</b>, <b>Publier</b>.</p><p>Les pastilles montrent votre progression. Tout est enregistré automatiquement sur cet ordinateur.</p>' },
    { el: '#help', t: 'Besoin d’aide ?', x: '<p>Ce bouton relance le guide de l’étape où vous êtes, quand vous voulez.</p>' },
  ],
  photos: [
    { el: '#drop', demo: 'importer', t: '1. Importer', x: '<p>Choisissez vos photos 360 (le format large 2:1 que produit la caméra). Vous pouvez aussi les glisser dans ce cadre.</p><p>Le groupe est deviné d’après le nom du fichier.</p>' },
    { el: '#demo-load', t: 'Pour pratiquer', x: '<p>Ce bouton ajoute 4 photos 360 d’exemple : un atelier photographié à 4 endroits, en L.</p><p>Elles servent à essayer chaque étape : classer, placer sur le plan, orienter. Elles ne sont <b>jamais publiées</b>, et un bouton les retire.</p>' },
    { el: '#loadpub', t: 'Reprendre une visite', x: '<p>Si une visite est déjà en ligne, ce bouton la ramène ici pour la modifier — pratique sur un autre ordinateur.</p>' },
    { el: '#sections', demo: 'classer', t: '2. Classer', x: '<p>Les photos sont rangées par groupe (un secteur : Électricité, Charpenterie…). Tout se modifie :</p><ul><li><b>Renommer</b> : cliquez le nom de la photo.</li><li><b>Changer de groupe</b> : modifiez le champ du dessous, ou glissez la carte dans un autre groupe.</li><li><b>Réordonner</b> : glissez la carte, ou ◀ ▶.</li><li><b>Renommer un groupe</b> : cliquez son titre.</li></ul>' },
    { el: '.ginfo', t: 'Le secteur de formation', x: '<p>Chaque groupe appartient à un secteur (Bâtiment et travaux publics, Santé…). Il est souvent deviné d’après le nom ; vérifiez-le.</p><p>Les visiteurs choisissent d’abord un secteur, puis un programme. Vous pouvez aussi écrire un court texte et le lien vers la page du programme.</p>' },
    { el: '#ptools', t: 'L’ordre de la visite', x: '<p>L’ordre compte : c’est la séquence des boutons Précédent et Suivant, et la première photo est le point de départ.</p><ul><li><b>Groupes par secteur</b> : range les groupes dans l’ordre des secteurs du centre.</li><li><b>Groupes A → Z</b> : ordre alphabétique.</li><li><b>Photos A → Z</b> : chaque groupe dans l’ordre des noms de fichiers.</li></ul><p>Ou placez-les à la main, dans l’ordre que vous préférez, avec ↑ ↓ et ◀ ▶.</p>' },
    { el: '#slot-photos', t: '3. Reconnaître', x: '<p>Cliquez une photo pour la voir ici. Glissez dedans pour regarder autour.</p><p>C’est ainsi qu’on reconnaît l’endroit et qu’on devine quelle photo vient <b>à côté</b>, <b>en avant</b> ou <b>en arrière</b>.</p>' },
    { el: '#steps [data-v=plan]', t: 'Ensuite : le plan', x: '<p>Quand vos photos sont prêtes, passez à l’étape <b>Plan</b>.</p>' },
  ],
  plan: [
    { t: 'Le principe du plan', x: '<p>Chaque photo a été prise à un endroit précis. Sur le plan, vous mettez un point à cet endroit.</p><p>Pas besoin d’être précis au centimètre : il faut surtout que les directions soient à peu près justes.</p>' },
    { el: '#planfile-btn', t: 'Le fond du plan (facultatif)', x: '<p>Importez une image du plan de l’école (une capture d’écran suffit). Sans image, un quadrillé fait l’affaire.</p>' },
    { el: '#plan-panel', t: '1. Choisir une photo', x: '<p>Choisissez une photo dans la liste et regardez-la au-dessus pour reconnaître l’endroit.</p>' },
    { el: '#plan', demo: 'plan', t: '2. Placer et relier', x: '<p>Cliquez là où la photo a été prise. La photo suivante est choisie automatiquement.</p><p>Glissez un point pour le déplacer.</p>' },
    { el: '#m-link', t: '3. Relier les voisines', x: '<p>Reliez les photos où l’on peut marcher de l’une à l’autre (à côté, en avant, en arrière). Cliquez <b>Relier</b>, puis deux points.</p><p>Chaque lien deviendra une flèche dans la visite.</p>' },
    { demo: 'formes', t: 'En L, en ligne ou en carré', x: '<p>Les photos n’ont pas besoin d’être prises en carré ou en rang. Une photo peut être derrière l’autre, à côté, ou au bout d’un corridor qui tourne.</p><p>Placez simplement chaque point là où la photo a été prise : les flèches pointeront du bon côté.</p>' },
    { el: '#chain', t: 'Raccourci', x: '<p>Relie d’un coup les photos de chaque groupe, dans l’ordre de l’étape Photos. Ajoutez ensuite les liens entre les groupes (ex. corridor → atelier).</p>' },
  ],
  orient: [
    { t: 'Pourquoi orienter ?', x: '<p>La caméra n’était pas toujours tournée du même côté. Pour que les flèches pointent au bon endroit, il suffit d’<b>un clic par photo</b>.</p>' },
    { el: '#prompt', t: 'La consigne', x: '<p>Elle indique quelle photo voisine chercher. Les pastilles permettent d’en choisir une autre.</p>' },
    { el: '#slot-orient', demo: 'orienter', t: 'Régler la boussole', x: '<p>Tournez dans la photo jusqu’à voir l’endroit où était le trépied de la photo voisine (une porte, un passage, un poste de travail), puis cliquez dessus.</p><p>Les flèches de toutes les voisines apparaissent aussitôt.</p><p>Avec les photos d’exemple, essayez : avant le clic, la boussole est fausse. Cliquez le trépied jaune de la photo voisine pour la replacer.</p>' },
    { el: '#omini', t: 'Vérifier', x: '<p>Le cône orange doit suivre la direction où vous regardez. Si une flèche est mal placée, recliquez, ou déplacez le point sur le plan.</p>' },
    { el: '#onext', t: 'Photo suivante', x: '<p>Passez à la prochaine photo à orienter. La barre de progression montre ce qui reste.</p>' },
  ],
  apercu: [
    { el: '#slot-apercu', t: 'Essayer la visite', x: '<p>Visitez comme un visiteur : cliquez les flèches orange pour avancer. La mini-carte montre où vous êtes ; on peut aussi y cliquer un point.</p>' },
  ],
  publier: [
    { t: 'Publier', x: '<p>Publier envoie la visite sur le site web. Les photos sont allégées automatiquement ; vos originaux ne changent pas.</p>' },
    { el: '#pub-title', t: 'L’accueil de la visite', x: '<p>Le titre, le texte d’accueil et la saison des photos s’affichent sur la page d’accueil. La date de publication s’ajoute toute seule : elle dit aux visiteurs si les photos sont récentes.</p>' },
    { el: '#check', t: 'La vérification', x: '<p>Les points d’exclamation signalent ce qui manque. Rien n’est bloquant : vous pouvez publier et revenir corriger plus tard.</p>' },
    { el: '#gh-box', t: 'Publier directement', x: '<p>Il faut un jeton GitHub (une clé personnelle). Il se colle une seule fois ; la marche à suivre est dans « Obtenir un jeton ».</p>' },
    { el: '#zip-box', t: 'Sans jeton', x: '<p>Téléchargez le paquet et remettez-le à l’administrateur du site.</p>' },
  ],
};
let tour = null, tourDemo = null;
const tourEl = $('#tour'), hole = $('#tour-hole'), box = $('#tour-box');
function runTour(steps) { tour = { steps, i: 0 }; tourEl.classList.add('on'); showStep(); }
function endTour() { tourDemo && tourDemo.stop(); tourDemo = null; tourEl.classList.remove('on'); const then = tour?.then; tour = null; then && then(); }
function showStep() {
  const s = tour.steps[tour.i], el = s.el && $(s.el), vis = el && el.offsetParent !== null && el.getBoundingClientRect().width > 0;
  $('#tour-t').textContent = s.t;
  tourDemo && tourDemo.stop(); tourDemo = null;
  const demo = s.demo && window.Demo;
  box.classList.toggle('wide', !!demo);
  if (demo) {
    $('#tour-x').innerHTML = `<div class="tdemo"></div><details class="tx"${Demo.texte() ? ' open' : ''}><summary>Lire l’explication</summary>${s.x}</details>`;
    tourDemo = Demo.mount($('#tour-x .tdemo'), s.demo, { texte: Demo.texte() });
    $('#tour-x details').addEventListener('toggle', e => { Demo.setTexte(e.target.open); $('#tour-x .tdemo').classList.toggle('dm-text', e.target.open); requestAnimationFrame(() => place(vis ? el : null)); });
  } else $('#tour-x').innerHTML = s.x;
  $('#tour-c').textContent = `${tour.i + 1} / ${tour.steps.length}`;
  $('#tour-p').disabled = tour.i === 0; $('#tour-n').textContent = tour.i === tour.steps.length - 1 ? 'Terminer' : 'Suivant';
  if (vis) el.scrollIntoView({ block: 'center', behavior: 'instant' });
  requestAnimationFrame(() => place(vis ? el : null));
  $('#tour-n').focus();
}
function place(el) {
  const W = innerWidth, H = innerHeight, bw = box.offsetWidth, bh = box.offsetHeight, m = 12;
  if (!el) {
    Object.assign(hole.style, { left: W / 2 + 'px', top: H / 2 + 'px', width: '0px', height: '0px' });
    box.style.left = (W - bw) / 2 + 'px'; box.style.top = Math.max(m, (H - bh) / 2) + 'px'; return;
  }
  const r = el.getBoundingClientRect(), pad = 6;
  const top = Math.max(4, r.top - pad), bottom = Math.min(H - 4, r.bottom + pad);
  Object.assign(hole.style, { left: r.left - pad + 'px', top: top + 'px', width: r.width + pad * 2 + 'px', height: Math.max(0, bottom - top) + 'px' });
  let y = bottom + m;
  if (y + bh > H - m) y = top - m - bh;
  if (y < m) y = Math.max(m, H - bh - m);
  box.style.top = y + 'px';
  box.style.left = Math.max(m, Math.min(W - bw - m, r.left + r.width / 2 - bw / 2)) + 'px';
}
$('#tour-n').addEventListener('click', () => { if (tour.i < tour.steps.length - 1) { tour.i++; showStep(); } else endTour(); });
$('#tour-p').addEventListener('click', () => { if (tour.i > 0) { tour.i--; showStep(); } });
$('#tour-q').addEventListener('click', endTour);
addEventListener('keydown', e => { if (!tour) return; if (e.key === 'Escape') endTour(); if (e.key === 'ArrowRight') $('#tour-n').click(); if (e.key === 'ArrowLeft') $('#tour-p').click(); });
addEventListener('resize', () => { if (tour) showStep(); });
$('#help').addEventListener('click', () => runTour(TOURS[S.view]));
function autoTour() {
  if (tour) return;
  const k = 'v360-guide-' + S.view;
  if (store.get(k)) return;
  store.set(k, '1');
  if (S.view === 'photos' && !store.get('v360-guide-intro')) { store.set('v360-guide-intro', '1'); runTour(TOURS.intro.concat(TOURS.photos)); return; }
  runTour(TOURS[S.view]);
}

/* ---------- navigation ---------- */
function renderNav() {
  const l = oList();
  $('#c-photos').textContent = S.photos.length;
  $('#c-plan').textContent = `${S.photos.filter(placed).length}/${S.photos.length}`;
  $('#c-orient').textContent = `${l.filter(isDone).length}/${l.length}`;
  document.querySelectorAll('#steps button').forEach(b => b.classList.toggle('on', b.dataset.v === S.view));
}
const views = ['photos', 'plan', 'orient', 'apercu', 'publier'];
function render() {
  renderNav();
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + S.view));
  V.st.onView = null;
  ({ photos: renderPhotos, plan: renderPlan, orient: renderOrient, apercu: renderApercu, publier: renderPublier })[S.view]();
}
function go(v) { S.view = views.includes(v) ? v : 'photos'; render(); setTimeout(autoTour, 300); }
$('#steps').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; try { history.replaceState(null, '', '#' + b.dataset.v); } catch (_) {} go(b.dataset.v); });
addEventListener('hashchange', () => go(location.hash.slice(1)));

/* ---------- chargement ---------- */
(async () => {
  try {
    db = await openDB();
    const [recs, meta, plan] = await Promise.all([tx('photos', 'readonly', s => s.getAll()), tx('meta', 'readonly', s => s.get('state')), tx('meta', 'readonly', s => s.get('plan'))]);
    const info = meta?.info || {};
    S.photos = (recs || []).sort(byName).map((r, i) => ({ ...r, thumbURL: URL.createObjectURL(r.thumb),
      x: info[r.id]?.x ?? null, y: info[r.id]?.y ?? null, sector: info[r.id]?.sector || sectorOf(r.name),
      name: info[r.id]?.name || r.name, order: info[r.id]?.order ?? i, demo: !!(r.demo || info[r.id]?.demo) }));
    sortPhotos(); renumber();
    S.links = (meta?.links || []).filter(l => P(l.a) && P(l.b)); S.planA = meta?.planA || 4 / 3; S.title = meta?.title || '';
    S.ginfo = meta?.ginfo || {}; S.site = meta?.site || {};
    if (plan) { S.planBlob = plan; S.planURL = URL.createObjectURL(plan); }
    $('#save').textContent = S.photos.length ? 'Repris là où vous étiez' : '';
  } catch (e) { db = null; $('#save').textContent = 'Stockage local indisponible : le travail ne sera pas conservé'; }
  S.sel = S.photos[0]?.id || null;
  go(location.hash.slice(1));
})();
}
