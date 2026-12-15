/* Éditeur de visite 360 — CFP Pavillon-de-l'Avenir */
{
const { D, TAU, esc, wrapA, geo, makeViewer, planHTML, setCone, groups } = V360;
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const byName = (a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true });
const store = {
  get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (_) {} },
};

/* ---------- état ---------- */
const S = { north: 0, pz: 1, photos: [], links: [], sketch: [], draft: null, planBlob: null, planURL: null, planA: 4 / 3, title: '', empties: [], ginfo: {}, site: {},
  sel: null, view: 'photos', mode: 'move', from: null, oSel: null, oBack: null, oYaw: null, oMsg: '', vCur: null };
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
    for (const p of S.photos) info[p.id] = { ld: p.ld ?? undefined, hm: p.hm || undefined, x: p.x, y: p.y, sector: p.sector, name: p.name, order: p.order, demo: p.demo || undefined, h: p.h ?? undefined, k: p.k ?? undefined };
    try {
      await tx('meta', 'readwrite', s => s.put({ north: S.north, links: S.links, sketch: S.sketch, planA: S.planA, title: S.title, info, ginfo: S.ginfo, site: S.site }, 'state'));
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
// cap de la boussole écrit par la caméra (XMP GPano:PoseHeadingDegrees), en radians ; null si absent
async function headingOf(blob) {
  try {
    const t = new TextDecoder('latin1').decode(await blob.slice(0, 262144).arrayBuffer());
    const m = t.match(/PoseHeadingDegrees(?:="|>)\s*(-?[\d.]+)/);
    const d = m ? parseFloat(m[1]) : NaN;
    return Number.isFinite(d) && d !== 0 ? d * Math.PI / 180 : null;   // 0 pile : souvent une caméra sans boussole
  } catch (_) { return null; }
}
async function addPhoto({ id = uid(), name, sector, blob, x = null, y = null, order, demo, head }) {
  const { thumb, ratio } = await thumbOf(blob);
  if (head === undefined) head = await headingOf(blob);
  const p = { id, name, sector, blob, thumb, thumbURL: URL.createObjectURL(thumb), x, y, order, demo: !!demo, head };
  if (head != null) p.h = wrapA(head - S.north);
  S.photos.push(p);
  await tx('photos', 'readwrite', s => s.put({ id: p.id, name: p.name, blob: p.blob, thumb: p.thumb, demo: p.demo, head: p.head }));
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
  const nb = S.photos.slice(-files.length).filter(p => p.head != null && !p.demo).length;
  $('#imp').textContent = `${files.length - bad.length} photo(s) importée(s).` + (nb ? ` Boussole lue dans ${nb} photo(s).` : '') + (bad.length ? ` À vérifier (pas au format 360 2:1, ou illisible) : ${bad.join(', ')}` : '');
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
      await addPhoto({ name, sector: EXG[e.n], blob: e.blob, order: 2e6 + n++, demo: true, head: e.f === 'IMG_0457.jpg' ? null : e.h });   // une sans boussole, pour pratiquer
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
      const np = (await addPhoto({ id: q.id, name: q.name, sector: q.sector, blob, x: q.x, y: q.y, order: i })).p; np.h = q.h ?? null;
    } catch (_) {}
  }
  S.sketch = T.sketch || [];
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
  coachSoon();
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
          <div class="badges">${p.demo ? '<span class="ex">exemple</span>' : ''}${placed(p) ? '<span>placée</span>' : ''}${isDone(p) ? '<span class="ok">reliée</span>' : ''}</div>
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
  Object.assign(S, { photos: [], links: [], sketch: [], draft: null, planBlob: null, planURL: null, sel: null, oSel: null, vCur: null, planA: 4 / 3, title: '', empties: [], ginfo: {}, site: {} });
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
/* 1. Placer : choisir une vignette (ou la glisser) puis cliquer sur le plan ; la vignette quitte la liste.
   2. Relier : cliquer deux points voisins. Un point se glisse dans les deux modes.
   Suppr retire le point choisi ; Annuler (Ctrl+Z) défait la dernière modification. */
const planBox = $('#plan');
const undoStack = [];
function snap() {                     // mémorise l'état avant une modification
  undoStack.push({ pos: S.photos.map(p => [p.id, p.x, p.y]), links: S.links.map(l => ({ ...l })), sketch: S.sketch.map(st => st.map(q => ({ ...q }))) });
  if (undoStack.length > 60) undoStack.shift();
}
function undo() {
  const u = undoStack.pop(); if (!u) return;
  for (const [id, x, y] of u.pos) { const p = P(id); if (p) { p.x = x; p.y = y; } }
  S.links = u.links.filter(l => P(l.a) && P(l.b)); S.from = null; S.sketch = u.sketch || S.sketch; S.draft = null;
  saveMeta(); render();
}
function unplace(id) {
  const p = P(id); if (!placed(p)) return;
  snap();
  const lost = S.links.filter(l => l.a === id || l.b === id).map(l => P(l.a === id ? l.b : l.a)?.name).filter(Boolean);
  const nb = S.links.filter(l => l.a === id || l.b === id).map(l => l.a === id ? l.b : l.a);
  p.x = p.y = null; S.links = S.links.filter(l => l.a !== id && l.b !== id);
  // point au milieu d'une chaîne : ses deux voisins sont reliés ensemble, la chaîne reste entière
  let joined = '';
  if (nb.length === 2 && !S.links.some(l => (l.a === nb[0] && l.b === nb[1]) || (l.a === nb[1] && l.b === nb[0]))) {
    S.links.push({ a: nb[0], b: nb[1], ya: null, yb: null }); joined = ` « ${P(nb[0]).name} » et « ${P(nb[1]).name} » sont maintenant reliés.`;
  }
  S.flash = `« ${p.name} » est retiré du plan` + (lost.length ? `, avec ses liens vers ${lost.map(n => `« ${n} »`).join(', ')}.` : '.') + joined + ' Le bouton Annuler remet tout.';
  if (S.from === id) S.from = null;
  saveMeta(); renderPlan(); renderNav();
}
const nextUnplaced = p => S.photos.find(q => !placed(q) && q.sector === p?.sector) || S.photos.find(q => !placed(q));
function renderPlan() {
  coachSoon();
  V.st.onView = null;
  const sp = P(S.sel);
  sizePlan();
  planHTML(planBox, S, S.planURL, { sel: S.sel, from: S.from });
  drawHits(); drawCards(); drawEyes();
  const un = S.photos.filter(p => !placed(p));
  $('#plan-h').textContent = un.length ? `Photos à placer (${un.length})` : 'Toutes les photos sont sur le plan ✓';
  $('#plan-hint').textContent = !S.photos.length ? 'Importez d’abord des photos à l’étape Photos.' :
    un.length ? 'Choisissez une photo, puis cliquez sur le plan là où elle a été prise. Vous pouvez aussi la glisser sur le plan.' :
    'Sur le plan, cliquez une miniature pour l’agrandir, puis tournez-la pour qu’elle montre ce qui se trouve du côté de sa flèche.';
  $('#plan-list').innerHTML = un.length ? `<div class="plist">${un.map(p => `<button class="pth${p.id === S.sel ? ' sel' : ''}" draggable="true" data-id="${p.id}" title="${esc(p.sector)}"><img src="${p.thumbURL}" alt=""><span>${esc(p.name)}</span></button>`).join('')}</div>` : '';
  $('#m-move').classList.toggle('on', S.mode === 'move'); $('#m-link').classList.toggle('on', S.mode === 'link'); $('#m-draw').classList.toggle('on', S.mode === 'draw');
  $('#sk-clear').hidden = S.mode !== 'draw' || !S.sketch.length; planBox.classList.toggle('drawing', S.mode === 'draw');
  drawDraft();
  $('#undo').disabled = !undoStack.length;
  const sel = sp && !placed(sp) ? sp : null;
  // points sans aucun lien : encerclés de jaune (on ne pourra pas s'y rendre par une flèche)
  const seuls = S.links.length ? S.photos.filter(p => placed(p) && !S.links.some(l => l.a === p.id || l.b === p.id)) : [];
  seuls.forEach(p => planBox.querySelector(`.dot[data-id="${p.id}"]`)?.classList.add('seul'));
  if (S.flash) { $('#mode-hint').textContent = S.flash; S.flash = ''; return; }
  if (S.selLink) { const [a, b] = S.selLink.split('|'); $('#mode-hint').textContent = `Lien choisi entre « ${P(a)?.name} » et « ${P(b)?.name} » : appuyez sur la touche Suppr (Delete) pour l’effacer.`; return; }
  if (S.mode === 'draw') { $('#mode-hint').textContent = S.draft ? 'Cliquez le coin suivant. Double-clic, Entrée ou un clic sur le dernier point : le trait est fini.' : 'Dessinez le lieu sur le quadrillé : cliquez un coin, puis le suivant, puis le suivant (murs, passage, escalier). Double-clic pour finir un trait.'; return; }
  if (seuls.length && S.mode === 'link' && !S.from) { $('#mode-hint').textContent = `Les points encerclés de jaune n’ont aucun lien : ${seuls.map(p => `« ${p.name} »`).join(', ')}. Cliquez-en un, puis son voisin.`; return; }
  $('#mode-hint').textContent = S.mode === 'move'
    ? (sel ? `Cliquez sur le plan pour poser « ${sel.name} ». Glissez un point pour le déplacer.` :
      S.big ? 'Les quatre yeux autour du point choisissent de quel côté la miniature regarde. Glissez dans la grande miniature pour la tourner jusqu’à voir ce qui est vraiment de ce côté (par exemple la photo voisine). Cliquez-la pour la rapetisser.' : placed(sp) ? `Point « ${sp.name} » choisi : touche Suppr (Delete) pour le retirer, ou glissez-le pour le déplacer.` : un.length ? 'Choisissez une photo à gauche. Glissez un point pour le déplacer.' : 'Cliquez une miniature pour l’agrandir et la tourner. Maintenez et glissez pour la déplacer.')
    : (S.from ? `Cliquez maintenant le point voisin de « ${P(S.from)?.name} ». (Deux points déjà reliés : le lien est retiré.)` : 'Cliquez un point, puis son voisin : le lien se crée. Glisser un point le déplace toujours.');
}
$('#plan-list').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c) { S.sel = c.dataset.id; S.mode = 'move'; S.from = null; renderPlan(); } });
// glisser une vignette sur le plan
$('#plan-list').addEventListener('dragstart', e => { const c = e.target.closest('[data-id]'); if (!c) return; e.dataTransfer.setData('text/v360-photo', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; });
planBox.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/v360-photo')) { e.preventDefault(); planBox.classList.add('dropok'); } });
planBox.addEventListener('dragleave', () => planBox.classList.remove('dropok'));
planBox.addEventListener('drop', e => {
  planBox.classList.remove('dropok');
  const p = P(e.dataTransfer.getData('text/v360-photo')); if (!p) return; e.preventDefault();
  const r = planBox.getBoundingClientRect(); snap();
  p.x = (e.clientX - r.left) / r.width; p.y = (e.clientY - r.top) / r.height;
  S.sel = (nextUnplaced(p) || p).id; S.mode = 'move'; saveMeta(); renderPlan(); renderNav();
});
$('#m-move').addEventListener('click', () => { endDraft(); S.mode = 'move'; S.from = null; renderPlan(); });
$('#m-draw').addEventListener('click', () => { endDraft(); S.mode = 'draw'; S.from = null; renderPlan(); });
$('#sk-clear').addEventListener('click', e => {
  const b = e.currentTarget;
  if (!b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = 'Confirmer : effacer le dessin ?'; setTimeout(() => { b.classList.remove('arm'); b.textContent = 'Effacer le dessin'; }, 4000); return; }
  b.classList.remove('arm'); b.textContent = 'Effacer le dessin';
  snap(); S.sketch = []; S.draft = null; saveMeta(); renderPlan();
});
$('#m-link').addEventListener('click', () => { endDraft(); S.mode = 'link'; S.from = null; if (!placed(P(S.sel))) S.sel = S.photos.find(placed)?.id || S.sel; renderPlan(); });
$('#undo').addEventListener('click', undo);
let armRe = 0;
$('#replan').addEventListener('click', e => {
  const b = e.currentTarget;
  if (!b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = 'Confirmer : retirer tous les points ?';
    clearTimeout(armRe); armRe = setTimeout(() => { b.classList.remove('arm'); b.textContent = 'Tout recommencer'; }, 4000); return; }
  b.classList.remove('arm'); b.textContent = 'Tout recommencer';
  snap(); S.photos.forEach(p => { p.x = p.y = null; }); S.links = []; S.from = null; S.mode = 'move'; S.sel = S.photos[0]?.id || null;
  saveMeta(); renderPlan(); renderNav();
});
// Suppr / Retour arrière : retirer le point choisi ; Ctrl+Z : annuler
addEventListener('keydown', e => {
  if (S.view === 'orient' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.closest('input, textarea')) { e.preventDefault(); undo(); return; }
  if (S.view !== 'plan' || e.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && S.selLink) { e.preventDefault(); delLink(S.selLink); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && placed(P(S.sel))) { e.preventDefault(); unplace(S.sel); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  else if (e.key === 'Escape' && S.from) { S.from = null; renderPlan(); }
  else if ((e.key === 'Enter' || e.key === 'Escape') && S.draft) { e.preventDefault(); endDraft(); renderPlan(); }
});
$('#chain').addEventListener('click', () => {
  snap();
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
  snap();
  const i = S.links.findIndex(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  if (i >= 0) S.links.splice(i, 1); else S.links.push({ a, b, ya: null, yb: null });
  saveMeta();
}
/* croquis : chaque clic pose un coin, aimanté au quadrillé ; reprendre le dernier coin termine le trait */
const GRID = 24;
function gridPt(e) {
  const r = planBox.getBoundingClientRect();
  const g = GRID * S.pz, gx = Math.round((e.clientX - r.left) / g) * g, gy = Math.round((e.clientY - r.top) / g) * g;
  return { x: Math.max(0, Math.min(1, gx / r.width)), y: Math.max(0, Math.min(1, gy / r.height)) };
}
function drawClick(e) {
  const q = gridPt(e);
  if (!S.draft) { S.draft = [q]; renderPlan(); return; }
  const last = S.draft[S.draft.length - 1];
  if (Math.abs(last.x - q.x) < 1e-6 && Math.abs(last.y - q.y) < 1e-6) { endDraft(); renderPlan(); return; }
  S.draft.push(q); drawDraft(q); $('#mode-hint').textContent = 'Cliquez le coin suivant. Double-clic, Entrée ou un clic sur le dernier point : le trait est fini.';
}
function endDraft() {
  if (S.draft && S.draft.length > 1) { snap(); S.sketch.push(S.draft); saveMeta(); }
  S.draft = null;
}
function drawDraft(mouse) {                 // le trait en cours, avec un élastique jusqu'à la souris
  const svg = planBox.querySelector('svg'); if (!svg) return;
  let pl = svg.querySelector('.sk.cur');
  if (!S.draft) { pl && pl.remove(); return; }
  if (!pl) { pl = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); pl.setAttribute('class', 'sk cur'); pl.setAttribute('vector-effect', 'non-scaling-stroke'); svg.append(pl); }
  pl.setAttribute('points', S.draft.concat(mouse ? [mouse] : []).map(q => `${q.x * 100},${q.y * 100}`).join(' '));
}
/* miniatures sur le plan : chaque photo placée montre ce qu'elle voit dans la direction de sa flèche.
   On la tourne (glisser dedans) et on zoome (molette) ; ce qu'elle montre doit être ce qui se trouve vers la flèche.
   Tourner la miniature oriente la photo : p.h = direction de la flèche − angle montré. */
const CW = 128, CH = 64, BW = 320, BH = 160;
const cz = () => Math.min(2, Math.max(1, S.pz));               // les miniatures grossissent un peu avec le zoom
const dims = p => S.big === p.id ? [BW, BH] : [CW * cz(), CH * cz()];   // miniature agrandie ou non
const smallPano = p => p._pano || (p._pano = new Promise(async ok => {
  try {
    const bmp = await createImageBitmap(p.blob), c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    c.getContext('2d').drawImage(bmp, 0, 0, 1024, 512); bmp.close && bmp.close();
    c.toBlob(b => ok(URL.createObjectURL(b)), 'image/jpeg', .8);
  } catch (_) { ok(p.thumbURL); }
}));
function cardDir(p) {                       // la direction choisie avec les petits yeux ; sinon la première voisine, sinon le haut du plan
  if (p.ld != null) return p.ld;
  const n = nbrsSorted(p).find(n => placed(n.q));
  return n ? bearing(p, n.q) : 0;
}
// liens cliquables : un clic choisit le lien, la touche Suppr l'efface
const linkKey = l => l.a + '|' + l.b;
function drawHits() {
  if (S.selLink && !S.links.some(l => linkKey(l) === S.selLink)) S.selLink = null;
  planBox.insertAdjacentHTML('beforeend', `<svg class="hits" viewBox="0 0 100 100" preserveAspectRatio="none">${S.links.map(l => {
    const a = P(l.a), b = P(l.b); if (!placed(a) || !placed(b)) return '';
    return `<line data-k="${linkKey(l)}" class="${linkKey(l) === S.selLink ? 'on' : ''}" x1="${a.x * 100}" y1="${a.y * 100}" x2="${b.x * 100}" y2="${b.y * 100}" vector-effect="non-scaling-stroke"><title>Lien ${esc(a.name)} – ${esc(b.name)} : cliquez pour le choisir</title></line>`;
  }).join('')}</svg>`);
}
function delLink(k) {
  const i = S.links.findIndex(l => linkKey(l) === k); if (i < 0) return;
  snap(); const l = S.links.splice(i, 1)[0]; S.selLink = null;
  S.flash = `Le lien entre « ${P(l.a).name} » et « ${P(l.b).name} » est effacé. Le bouton Annuler le remet.`;
  saveMeta(); renderPlan(); renderNav();
}
// les quatre yeux autour de la photo choisie : un clic fait regarder la miniature de ce côté du plan
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>';
const SIDES = [[0, 'en haut'], [Math.PI / 2, 'à droite'], [Math.PI, 'en bas'], [-Math.PI / 2, 'à gauche']];
function drawEyes() {
  const p = P(S.big || S.sel); if (!p || !placed(p) || S.mode === 'draw') return;
  const bw = planBox.clientWidth, bh = planBox.clientHeight, R = 34, cur = cardDir(p);
  planBox.insertAdjacentHTML('beforeend', SIDES.map(([a, t]) => {
    const x = p.x * bw + Math.sin(a) * R, y = p.y * bh - Math.cos(a) * R, on = Math.abs(wrapA(cur - a)) < .05;
    return `<button class="eye${on ? ' on' : ''}" data-a="${a}" style="left:${x}px;top:${y}px" title="Regarder ${t}" aria-label="Regarder ${t}">${EYE}</button>`;
  }).join(''));
}
const cardLon = p => p.h != null ? wrapA(cardDir(p) - p.h) : (p.look || 0);
function paintCard(p) {
  const mv = planBox.querySelector(`.pcard[data-id="${p.id}"] .mv`); if (!mv) return;
  const [w, h] = dims(p), k = p.k || 3, W = w * k;
  mv.style.backgroundSize = `${W}px ${W / 2}px`;
  mv.style.backgroundPosition = `${w / 2 - (cardLon(p) / TAU + .5) * W}px ${h / 2 - W / 4}px`;
}
function placeCard(p) {
  const c = planBox.querySelector(`.pcard[data-id="${p.id}"]`), cone = planBox.querySelector(`.pcone[data-id="${p.id}"]`);
  if (!c || !placed(p)) return;
  const [w, h] = dims(p), dir = cardDir(p), R = Math.abs(Math.sin(dir)) * w / 2 + Math.abs(Math.cos(dir)) * (h + 20) / 2 + (p.id === S.big || p.id === S.sel ? 64 : 16);   // assez loin pour laisser voir le point et ses yeux               // la carte se met derrière le point, la flèche devant
  c.style.width = w + 'px'; const mv = c.querySelector('.mv'); mv.style.width = w + 'px'; mv.style.height = h + 'px';
  c.style.left = cone.style.left = p.x * 100 + '%'; c.style.top = cone.style.top = p.y * 100 + '%';
  // reste dans le cadre du plan
  const bw = planBox.clientWidth, bh = planBox.clientHeight, px = p.x * bw, py = p.y * bh, hw = w / 2 + 2, hh = h / 2 + 12;
  const cx = Math.max(hw, Math.min(bw - hw, px - Math.sin(dir) * R)), cy = Math.max(hh, Math.min(bh - hh, py + Math.cos(dir) * R));
  c.style.transform = `translate(calc(-50% + ${cx - px}px), calc(-50% + ${cy - py}px))`;
  cone.style.transform = `rotate(${dir * D}deg)`;
  paintCard(p);
}
function drawCards() {
  const ps = S.photos.filter(placed);
  planBox.insertAdjacentHTML('beforeend', ps.map(p => `<div class="pcone${p.h != null ? ' ok' : ''}" data-id="${p.id}"></div>
    <div class="pcard${p.id === S.sel ? ' sel' : ''}${p.id === S.big ? ' big' : ''}${p.h != null ? ' ok' : ''}" data-id="${p.id}">
      <div class="nb" data-id="${p.id}" title="Maintenir et glisser : déplacer · cliquer : agrandir ou rapetisser">${esc(p.name)}<i>${p.h != null ? '✓' : ''}</i></div>
      <div class="mv" title="${p.id === S.big ? 'Glissez pour tourner · cliquez pour rapetisser · molette : zoom' : 'Cliquez pour agrandir et tourner · maintenez et glissez pour déplacer'}"></div>
      <div class="zz"><button data-z="-1" aria-label="Dézoomer">−</button><button data-z="1" aria-label="Zoomer">+</button></div></div>`).join(''));
  for (const p of ps) { placeCard(p); smallPano(p).then(u => { const mv = planBox.querySelector(`.pcard[data-id="${p.id}"] .mv`); if (mv) mv.style.backgroundImage = `url("${u}")`; }); }
}
let turn = null;
planBox.addEventListener('pointerdown', e => {
  const eb = e.target.closest('.eye'); if (!eb) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const p = P(S.big || S.sel); if (!p) return;
  p.ld = +eb.dataset.a; S.big = p.id; S.sel = p.id; saveMeta(); renderPlan();
}, true);
planBox.addEventListener('pointerdown', e => {
  const z = e.target.closest('.pcard .zz button');
  if (z) { e.stopImmediatePropagation(); const p = P(z.closest('.pcard').dataset.id); p.k = Math.max(1.5, Math.min(7, (p.k || 3) * (z.dataset.z > 0 ? 1.25 : .8))); paintCard(p); saveMeta(); return; }
  const mv = S.mode !== 'draw' && e.target.closest('.pcard.big .mv'); if (!mv) return;   // seule la grande se tourne
  const p = P(mv.closest('.pcard').dataset.id);
  turn = { p, x: e.clientX, lon: cardLon(p), moved: false }; mv.setPointerCapture(e.pointerId);
}, true);
planBox.addEventListener('pointermove', e => {
  if (!turn) return;
  const dx = e.clientX - turn.x; if (Math.abs(dx) > 3 && !turn.moved) { turn.moved = true; snap(); }
  if (!turn.moved) return;
  const p = turn.p, lon = wrapA(turn.lon - dx / (dims(p)[0] * (p.k || 3)) * TAU);
  p.h = wrapA(cardDir(p) - lon); p.hm = true; paintCard(p);
  const c = planBox.querySelector(`.pcard[data-id="${p.id}"]`); c.classList.add('ok'); c.querySelector('.nb i').textContent = '✓';
  planBox.querySelector(`.pcone[data-id="${p.id}"]`).classList.add('ok');
}, true);
planBox.addEventListener('pointerup', () => {
  if (!turn) return; const { p, moved } = turn; turn = null;
  if (moved) { saveMeta(); renderNav(); } else { S.big = null; S.sel = p.id; renderPlan(); }   // un clic la rapetisse
}, true);
planBox.addEventListener('wheel', e => {
  const mv = e.target.closest('.pcard.big .mv'); e.preventDefault();
  if (!mv) { zoomPlan(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); return; }
  const p = P(mv.closest('.pcard').dataset.id); p.k = Math.max(1.5, Math.min(7, (p.k || 3) * (e.deltaY < 0 ? 1.12 : .9))); paintCard(p); saveMeta();
}, { passive: false });
let pdrag = null, pan = null;
/* ---------- taille et zoom du plan ---------- */
function sizePlan() {
  // le cadre prend toute la place libre de l'écran et garde sa taille ; le zoom change seulement la densité du quadrillé
  const sc = $('#plan-scroll'), aw = $('#plan-col').clientWidth || 800;
  const ah = Math.max(420, innerHeight - (sc.getBoundingClientRect().top + scrollY) - 12);
  sc.style.width = $('#plan-stage').style.width = aw + 'px'; sc.style.height = ah + 'px';
  const fw = sc.clientWidth, fh = sc.clientHeight;
  if (!S.planURL && fw / fh > S.planA + .01) growPlan(fw / fh);   // plan quadrillé : il s'élargit au cadre, sans rien déformer
  const base = Math.max(fw, fh * S.planA);                          // à 100 %, le plan couvre tout le cadre
  planBox.style.width = Math.floor(base * S.pz) + 'px';
  if (!S.planURL) planBox.style.backgroundSize = `${GRID * S.pz}px ${GRID * S.pz}px`;
  $('#pz-fit').textContent = Math.round(S.pz * 100) + ' %';
  $('#north svg').style.transform = `rotate(${-S.north * D}deg)`;
}
// élargit le plan (rapport largeur/hauteur A) en gardant les distances et les angles : on ajoute de l'espace des deux côtés
function growPlan(A) {
  const A0 = S.planA, fx = x => (x * A0 + (A - A0) / 2) / A;
  for (const p of S.photos) if (p.x != null) p.x = fx(p.x);
  for (const line of S.sketch) for (const q of line) q.x = fx(q.x);
  if (S.draft) for (const q of S.draft) q.x = fx(q.x);
  S.planA = A; saveMeta();
}
function zoomPlan(f, cx, cy) {
  const sc = $('#plan-scroll'), z = Math.max(1, Math.min(4, S.pz * f)); if (z === S.pz) return;
  const r = planBox.getBoundingClientRect(), sr = sc.getBoundingClientRect();
  if (cx == null) { cx = sr.left + sr.width / 2; cy = sr.top + sr.height / 2; }
  const u = (cx - r.left) / r.width, v = (cy - r.top) / r.height;
  S.pz = z; renderPlan();
  const r2 = planBox.getBoundingClientRect();
  sc.scrollLeft += r2.left + u * r2.width - cx; sc.scrollTop += r2.top + v * r2.height - cy;
}
$('#pz-in').addEventListener('click', () => zoomPlan(1.25));
$('#pz-out').addEventListener('click', () => zoomPlan(.8));
$('#pz-fit').addEventListener('click', () => { S.pz = 1; renderPlan(); });
/* ---------- boussole : le nord du plan ---------- */
function setNorth(n) {
  S.north = wrapA(n);
  for (const p of S.photos) if (p.head != null && !p.hm) { p.h = wrapA(p.head - S.north); placeCard(p); }
  $('#north svg').style.transform = `rotate(${-S.north * D}deg)`;
}
let nturn = null;
$('#north').addEventListener('pointerdown', e => { nturn = true; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); });
$('#north').addEventListener('pointermove', e => {
  if (!nturn) return; const r = e.currentTarget.getBoundingClientRect();
  setNorth(-Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)));
});
$('#north').addEventListener('pointerup', () => { if (!nturn) return; nturn = null; saveMeta(); renderNav(); });
$('#north').addEventListener('dblclick', () => { setNorth(0); saveMeta(); });
planBox.addEventListener('pointerdown', e => {
  const r = planBox.getBoundingClientRect(), d = e.target.closest('.dot, .pcard');
  planBox.focus({ preventScroll: true });
  if (S.mode === 'draw') { drawClick(e); return; }
  if (e.target.closest('.pcard.big .mv')) return;           // tourner la grande miniature : géré plus haut
  const hit = e.target.closest('.hits line');
  if (hit) { S.selLink = hit.dataset.k; S.big = null; S.from = null; renderPlan(); return; }
  if (S.selLink && !d) { S.selLink = null; renderPlan(); return; }
  if (d) S.selLink = null;
  if (d) { pdrag = { id: d.dataset.id, el: d, card: d.classList.contains('pcard'), sx: e.clientX, sy: e.clientY, moved: false, snapped: false }; planBox.setPointerCapture(e.pointerId); return; }
  const sc = $('#plan-scroll');                              // glisser dans le vide : on promène le plan
  pan = { sx: e.clientX, sy: e.clientY, l: sc.scrollLeft, t: sc.scrollTop, moved: false }; planBox.setPointerCapture(e.pointerId);
});
function emptyClick(e) {
  const r = planBox.getBoundingClientRect();
  if (S.big) { S.big = null; renderPlan(); return; }        // un clic à côté rapetisse la miniature
  if (S.mode === 'link') { S.from = null; renderPlan(); return; }
  const p = P(S.sel); if (!p || placed(p)) return;          // un point déjà placé se déplace en le glissant
  snap();
  p.x = (e.clientX - r.left) / r.width; p.y = (e.clientY - r.top) / r.height; saveMeta();
  const next = nextUnplaced(p);
  S.sel = next ? next.id : p.id;
  renderPlan(); renderNav();
}
planBox.addEventListener('pointermove', e => {
  if (S.mode === 'draw') { if (S.draft) drawDraft(gridPt(e)); return; }
  if (pan) {
    const dx = e.clientX - pan.sx, dy = e.clientY - pan.sy; if (Math.hypot(dx, dy) > 5) pan.moved = true;
    if (pan.moved) { const sc = $('#plan-scroll'); sc.scrollLeft = pan.l - dx; sc.scrollTop = pan.t - dy; } return;
  }
  if (!pdrag) return;
  if (Math.hypot(e.clientX - pdrag.sx, e.clientY - pdrag.sy) > 5) pdrag.moved = true;
  if (!pdrag.moved) return;                                   // glisser déplace le point, dans les deux modes
  if (!pdrag.snapped) { snap(); pdrag.snapped = true; }
  const r = planBox.getBoundingClientRect(), p = P(pdrag.id);
  planBox.querySelectorAll('.eye, .hits').forEach(x => x.remove());
  p.x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); p.y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  const dot = planBox.querySelector(`.dot[data-id="${pdrag.id}"]`); if (dot) { dot.style.left = p.x * 100 + '%'; dot.style.top = p.y * 100 + '%'; }
  for (const q of [p, ...nbrs(p).map(n => n.q)]) placeCard(q);
  const svg = planBox.querySelector('svg'); svg.querySelectorAll('line').forEach(l => l.remove());
  svg.insertAdjacentHTML('beforeend', S.links.map(l => { const a = P(l.a), b = P(l.b); return placed(a) && placed(b) ? `<line x1="${a.x * 100}" y1="${a.y * 100}" x2="${b.x * 100}" y2="${b.y * 100}" vector-effect="non-scaling-stroke"/>` : ''; }).join(''));
});
planBox.addEventListener('pointerup', e => {
  if (pan) { const m = pan.moved; pan = null; if (!m) emptyClick(e); return; }
  if (!pdrag) return; const { id, moved, card } = pdrag; pdrag = null;
  if (moved) { S.sel = id; saveMeta(); renderPlan(); return; }
  if (card && S.mode === 'move') { S.big = S.big === id ? null : id; S.sel = id; renderPlan(); renderNav(); return; }   // un clic agrandit ou rapetisse
  if (S.mode === 'link') { if (!S.from) S.from = id; else { toggleLink(S.from, id); S.from = null; } }
  S.sel = id; renderPlan(); renderNav();
});

/* ---------- étape Relier ---------- */
/* étape Relier : on relie les photos directement dans la photo.
   Dans la photo p, un clic là où l'on voit l'endroit de la photo q pose la flèche p → q (link.ya ou link.yb).
   L'éditeur va ensuite dans q et demande où est p (S.oBack), pour la flèche du retour. */
const oList = () => S.photos;
const linkOf = (a, b) => S.links.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
const sideOf = (l, id) => l.a === id ? 'ya' : 'yb';
const isDone = p => { const ns = nbrs(p); return ns.length > 0 && ns.every(n => G.spotLon(p, n) != null); };
const latOf = (l, id) => l.a === id ? 'la' : 'lb';
function setArrow(p, q, lon, lat = null) {
  snap();
  let l = linkOf(p.id, q.id); if (!l) { l = { a: p.id, b: q.id, ya: null, yb: null }; S.links.push(l); }
  l[sideOf(l, p.id)] = lon;
  if (lat == null) delete l[latOf(l, p.id)]; else l[latOf(l, p.id)] = lat;
  saveMeta();
  return l;
}
/* Retour : les photos visitées pendant l'édition (photo et regard), pour revenir d'où l'on vient */
const oHist = [];
function leave(id) { S.oCame = S.oAsk = S.oVer = S.oMove = null; if (S.oSel && S.oSel !== id) { oHist.push({ id: S.oSel, yaw: V.st.yaw }); if (oHist.length > 50) oHist.shift(); } }
function goBack() {
  let h; while ((h = oHist.pop()) && !P(h.id));
  if (!h) return;
  S.oSel = h.id; S.oYaw = h.yaw; S.oBack = S.oCame = S.oAsk = S.oVer = null; renderOrient();
}
// après une flèche p → q : on va dans q pour la flèche du retour, si elle manque
function afterArrow(p, q) {
  const l = linkOf(p.id, q.id);
  if (l[sideOf(l, q.id)] == null) { leave(q.id); S.oSel = q.id; S.oBack = p.id; S.oCame = p.id; S.oYaw = null; S.oMsg = `Flèche vers « ${q.name} » posée. Vous voici dans « ${q.name} ».`; }
  else { S.oMsg = `Flèche vers « ${q.name} » posée.`; S.oYaw = V.st.yaw; }
  renderOrient(); renderNav();
}
// la vignette montre le centre de la photo ; au survol, elle tourne pour montrer tout le tour (voir le survol plus bas)
const thumb = (q, extra = '', why = '') => { const n = nbrs(q).length;
  return `<button class="th${extra}" data-id="${q.id}" draggable="true" title="${esc(q.sector)}"><i class="im" style="background-image:url('${q.thumbURL}')"></i><span><i class="dt${n ? ' on' : ''}"></i>${esc(q.name)}${n ? `<small>${n} ➜</small>` : ''}</span>${why ? `<em>${esc(why)}</em>` : ''}</button>`; };
/* sens de la photo sur le plan (radians) : tournée sur le plan, lue par la boussole, ou déduite de ses flèches */
const headOf = p => p.h != null ? p.h : offset(p);
/* où devrait se trouver q dans la photo p, d'après les flèches et les orientations déjà connues ; null si on ne peut pas le savoir */
function guessLon(p, q) {
  const hp = headOf(p); if (hp == null) return null;
  const l = linkOf(p.id, q.id), yq = l ? l[sideOf(l, q.id)] : null, hq = headOf(q);
  if (yq != null && hq != null) {                         // q voit p : on fait demi-tour
    const compass = p.head != null && q.head != null && !p.hm && !q.hm;
    return { lon: wrapA(yq + hq + Math.PI - hp), why: compass ? 'la boussole des deux photos' : 'l’orientation des deux photos' };
  }
  if (placed(p) && placed(q)) return { lon: wrapA(bearing(p, q) - hp), why: 'le plan' };
  return null;
}
function candidates(p) {
  const others = S.photos.filter(q => q.id !== p.id && !!q.demo === !!p.demo);
  const same = others.filter(q => q.sector === p.sector), rest = others.filter(q => q.sector !== p.sector);
  return { same, rest };
}
/* les photos les plus probables en premier : celle qui voit déjà p, celle qui devrait être là où l'on a cliqué,
   la précédente et la suivante du groupe, les plus proches sur le plan */
function ranked(p, lon) {
  const ord = S.photos.filter(q => !!q.demo === !!p.demo), i = ord.indexOf(p);
  const near = placed(p) ? ord.filter(q => q !== p && placed(q)).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 3) : [];
  return ord.filter(q => q !== p).map(q => {
    const l = linkOf(p.id, q.id), why = [];
    let s = 0;
    if (l && l[sideOf(l, p.id)] != null) return { q, s: -9, why: '' };          // flèche déjà posée vers q
    if (l && l[sideOf(l, q.id)] != null) { s += 5; why.push('elle vous voit déjà'); }
    else if (l) { s += 4; why.push('reliée sur le plan'); }
    if (lon != null) {
      const g = guessLon(p, q);
      if (g) { const d = Math.abs(wrapA(g.lon - lon)); if (d < .45) { s += 6; why.unshift('dans cette direction'); } else if (d > 1.2) s -= 3; }
    }
    const j = ord.indexOf(q);
    if (q.sector === p.sector) { s += 1; if (Math.abs(i - j) === 1) { s += 3; why.push(j > i ? 'la suivante' : 'la précédente'); } }
    if (near.includes(q)) { s += 2; why.push('proche sur le plan'); }
    if (!nbrs(q).length) s += .5;                                                // pas encore reliée
    return { q, s, why: why[0] || '' };
  }).sort((a, b) => b.s - a.s);
}
function candHTML(p, lon = null) {
  const r = ranked(p, lon), top = r.filter(x => x.s >= 3).slice(0, 4), seen = new Set(top.map(x => x.q.id));
  const { same, rest } = candidates(p), mk = q => thumb(q, linkOf(p.id, q.id) ? ' lk' : '');
  const left = same.concat(rest).filter(q => !seen.has(q.id)), fresh = left.filter(q => !nbrs(q).length), used = left.filter(q => nbrs(q).length);
  return (top.length ? `<p class="sech">Les plus probables</p>` + top.map(x => thumb(x.q, ' sug' + (linkOf(p.id, x.q.id) ? ' lk' : ''), x.why)).join('') : '') +
    (fresh.length ? `<p class="sech"><i class="dt"></i>Pas encore reliées · ${fresh.length}</p>` + fresh.map(mk).join('') : '') +
    (used.length ? `<p class="sech"><i class="dt on"></i>Déjà reliées · ${used.length}</p>` + used.map(mk).join('') : '');
}
// survol d'une vignette : elle tourne sur elle-même pour montrer tout le tour de la photo
document.addEventListener('pointerover', e => {
  const b = e.target.closest('#pickmenu .th, #ostrip .th'); if (!b || b.dataset.pan) return;
  const q = P(b.dataset.id); if (!q || !q.blob) return;
  b.dataset.pan = '1'; smallPano(q).then(u => { b.style.setProperty('--pano', `url("${u}")`); b.classList.add('pano'); });
});
function renderOrient() {
  coachSoon(); closePick(); hideCard(true);
  V.mount($('#slot-orient'));
  if (!P(S.oSel)) S.oSel = (S.photos.find(p => !nbrs(p).length) || S.photos[0])?.id || null;
  const p = P(S.oSel);
  const list = S.photos, done = list.filter(isDone).length;
  $('#obar').style.width = (list.length ? done / list.length * 100 : 0) + '%';
  $('#otxt').textContent = `${done} / ${list.length} photos reliées`;
  // deux catégories : ce qui reste à faire, puis ce qui est fait ; dans chacune, les groupes
  const oBtn = q => { const n = nbrs(q).length;
    return `<button class="${q.id === S.oSel ? 'sel' : ''}${isDone(q) ? ' done' : n ? '' : ' none'}" data-id="${q.id}" title="${isDone(q) ? 'Reliée' : n ? 'Une flèche reste à poser' : 'Aucune flèche'}">${esc(q.name)}<span class="nl">${n ? n + ' ➜' : ''}</span></button>`; };
  const oSec = (title, cls, ps) => ps.length ? `<p class="ocat ${cls}"><i class="dt${cls === 'fait' ? ' on' : ''}"></i>${title} · ${ps.length}</p>` +
    groups(ps).map(([g, l]) => `<p class="ogrp">${esc(g)}</p>` + l.map(oBtn).join('')).join('') : '';
  $('#olist').innerHTML = (oSec('À relier', 'afaire', list.filter(q => !isDone(q))) + oSec('Reliées', 'fait', list.filter(isDone))) ||
    '<p class="hint">Importez d’abord des photos à l’étape 1.</p>';
  $('#oundo').disabled = !undoStack.length;
  if (!p) { prop = null; $('#oaccept').hidden = true; $('#prompt').innerHTML = 'Importez d’abord des photos à l’étape 1.'; V.show(null); V.setSpots([]); V.st.onPick = null; $('#olinks').innerHTML = ''; $('#ostrip').innerHTML = ''; return; }
  if (S.oBack && !P(S.oBack)) S.oBack = null;
  const back = P(S.oBack), msg = S.oMsg ? esc(S.oMsg) + '<br>' : ''; S.oMsg = '';
  if (S.oVer && (S.oVer.a !== p.id || !P(S.oVer.b) || !linkOf(p.id, S.oVer.b))) S.oVer = null;
  if (S.oAsk && (S.oAsk.b !== p.id || !P(S.oAsk.a))) S.oAsk = null;
  if (S.oMove && (!P(S.oMove) || !linkOf(p.id, S.oMove))) S.oMove = null;
  const ver = S.oVer && P(S.oVer.b), ask = S.oAsk && P(S.oAsk.a), mv = S.oMove && P(S.oMove);
  $('#prompt').innerHTML = back
    ? `${msg}Tournez dans la photo et <b>cliquez où se trouve « ${esc(back.name)} »</b>, l’endroit d’où vous venez.`
    : `${msg}Vous êtes dans <b>« ${esc(p.name)} »</b>. Quand vous voyez l’endroit d’une autre photo (porte, corridor, trépied), <b>cliquez dessus</b>, puis choisissez la photo.`;
  // flèche du retour proposée : si l'on sait déjà où devrait être « back », on la montre ; un clic sur Accepter la pose
  prop = back ? guessLon(p, back) : null;
  if (prop) { prop.p = p; prop.q = back;
    $('#prompt').innerHTML = `${msg}Flèche vers « ${esc(back.name)} » proposée d’après ${prop.why}. <b>Si elle pointe au bon endroit, cliquez Accepter</b> (ou la touche Entrée). Sinon, cliquez où se trouve « ${esc(back.name)} ».`; }
  if (ask) $('#prompt').innerHTML = `${msg}<span class="q">Vérifier le point vers « <b>${esc(p.name)}</b> » dans « <b>${esc(ask.name)}</b> » ?</span>` +
    `<span class="qb"><button class="btn pri" data-q="yes">✓ Oui, vérifier</button><button class="btn" data-q="no">Non, rester ici</button></span>`;
  if (ver) $('#prompt').innerHTML = `${msg}<span class="q">Le point vers « <b>${esc(ver.name)}</b> » est-il bien placé ?</span>` +
    `<span class="qb"><button class="btn pri" data-q="ok">✓ Oui, retourner dans « ${esc(ver.name)} »</button><button class="btn trash" data-q="del" title="Supprimer ce lien" aria-label="Supprimer">${TRASH}</button></span>` +
    `<span class="qh">Sinon : glissez le point, ou cliquez à la bonne place.</span>`;
  if (mv) $('#prompt').innerHTML = `<span class="q">✥ Cliquez à la nouvelle place du point « <b>${esc(mv.name)}</b> ».</span><span class="qb"><button class="btn" data-q="nomove">Annuler le déplacement</button></span>`;
  $('#prompt').classList.toggle('ask', !!(ask || ver || mv));
  $('#oskip').hidden = !back; $('#oaccept').hidden = !prop;
  const hb = [...oHist].reverse().find(h => P(h.id));
  $('#oback').disabled = !hb; $('#oback').innerHTML = hb ? `◀ Retour : <b>${esc(P(hb.id).name)}</b>` : '◀ Retour';
  V.show(p, prop ? prop.lon : S.oYaw ?? undefined); S.oYaw = null;
  const sp = G.spots(p).filter(s => !prop || s.q.id !== back.id);
  V.setSpots(sp.map(s => ({ lon: s.lon, lat: s.lat, label: s.q.name, id: s.q.id, ghost: !s.direct, cls: (ver && s.q.id === ver.id) || (mv && s.q.id === mv.id) ? 'ver' : '' }))
    .concat(prop ? [{ lon: prop.lon, lat: -.28, label: `${back.name} ? Accepter`, id: '__prop', cls: 'prop', fixed: true }] : []));
  V.st.onSpot = (s, b, onName) => { if (s.id === '__prop') return acceptProp(); if (onName) showCard(s, b, true); else walkTo(p, P(s.id)); };
  V.st.onSpotDrag = () => hideCard(true);
  V.st.onSpotMove = (s, { lon, lat }) => { const q = P(s.id); if (!q) return; setArrow(p, q, lon, lat); S.oYaw = V.st.yaw; S.oMsg = `Point « ${q.name} » déplacé.`; renderOrient(); renderNav(); };
  V.st.onPick = ({ lon, lat, cx, cy }) => {
    if (back) { setArrow(p, back, lon, lat); S.oBack = null; S.oYaw = V.st.yaw; backDone(p, back, `Flèche vers « ${back.name} » posée.`); return; }
    const mv = S.oMove && P(S.oMove);
    if (mv) { S.oMove = null; setArrow(p, mv, lon, lat); S.oYaw = V.st.yaw; S.oMsg = `Point « ${mv.name} » déplacé.`; renderOrient(); renderNav(); return; }
    if (ver) { setArrow(p, ver, lon, lat); S.oYaw = V.st.yaw; S.oMsg = 'Point déplacé.'; renderOrient(); renderNav(); return; }
    openPick(p, lon, lat, cx, cy);
  };
  // flèches de cette photo
  const ns = nbrsSorted(p);
  $('#olinks').innerHTML = ns.length ? ns.map(n => {
    const has = n.l[n.side] != null;
    return `<div class="lk" data-id="${n.q.id}"><b title="${esc(n.q.name)}">${esc(n.q.name)}</b><span class="st${has ? ' ok' : ''}">${has ? 'posée ✓' : 'à poser'}</span>` +
      `<button data-act="go" title="Aller dans cette photo">➜ Aller</button>${has ? '' : '<button data-act="re" title="Cliquer dans la vue où on la voit">Poser</button>'}<button data-act="del" class="trash" title="Supprimer ce lien (dans les deux sens)" aria-label="Supprimer">${TRASH}</button></div>`;
  }).join('') : '<p class="hint">Aucune flèche pour l’instant.</p>';
  $('#ostrip').innerHTML = candHTML(p);
  sp.forEach(s => V.prefetch(s.q));
}
let prop = null;                              // flèche du retour proposée { p, q, lon, why }
/* fiche d'un point de la vue : au survol (après un court délai) ou au clic (elle reste).
   Elle montre la photo où mène le point, pour vérifier que c'est la bonne. */
const TRASH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
const card = Object.assign(document.createElement('div'), { id: 'spotcard', hidden: true });
document.body.append(card);
let cardFor = null, cardPinned = false, cardT = 0;
function showCard(s, b, pin) {
  const p = P(S.oSel), q = P(s.id); if (!p || !q || !b) return;
  clearTimeout(cardT); cardFor = s.id; cardPinned = !!pin;
  card.classList.toggle('pin', cardPinned);
  card.innerHTML = `<div class="im" style="background-image:url('${q.thumbURL}')"></div>` +
    `<div class="nm"><b>➜ ${esc(q.name)}</b><small>${esc(q.sector)}</small></div>` +
    (pin ? `<div class="bt"><button class="btn" data-act="move">✥ Déplacer</button><button class="btn trash" data-act="del">${TRASH} Supprimer</button></div>` +
      `<button class="btn go" data-act="go">➜ Aller dans « ${esc(q.name)} »</button>`
    : `<p class="hn">Rond : aller · Nom : déplacer ou supprimer</p>`);
  smallPano(q).then(u => { if (cardFor === q.id) { const im = card.querySelector('.im'); im.style.setProperty('--pano', `url("${u}")`); im.classList.add('pano'); } });
  card.hidden = false;
  const r = b.querySelector('.c').getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
  let top = r.top - h - 10; if (top < 8) top = r.bottom + 10;
  card.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  card.style.top = Math.max(8, Math.min(innerHeight - h - 8, top)) + 'px';
}
function hideCard(force) { clearTimeout(cardT); if (!force && cardPinned) return; card.hidden = true; cardFor = null; cardPinned = false; }
card.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const p = P(S.oSel), q = P(cardFor); hideCard(true); if (!p || !q) return;
  if (b.dataset.act === 'go') return walkTo(p, q);
  if (b.dataset.act === 'move') { S.oVer = S.oAsk = null; S.oMove = q.id; S.oYaw = V.st.yaw; return renderOrient(); }
  const l = linkOf(p.id, q.id); if (!l) return;
  snap(); S.links.splice(S.links.indexOf(l), 1); saveMeta();
  S.oYaw = V.st.yaw; S.oMsg = `Point vers « ${q.name} » supprimé (et le retour). Annuler le remet.`; renderOrient(); renderNav();
});
card.addEventListener('pointerenter', () => clearTimeout(cardT));
card.addEventListener('pointerleave', () => { if (!cardPinned) cardT = setTimeout(() => hideCard(), 250); });
$('#slot-orient').addEventListener('pointerover', e => {
  const b = e.target.closest('.spot'); if (!b || b.classList.contains('prop') || b.classList.contains('drag') || e.buttons) return;
  const s = V.st.spots[+b.dataset.i]; if (!s || (cardPinned && cardFor === s.id)) return;
  clearTimeout(cardT); cardT = setTimeout(() => showCard(s, b, false), 350);
});
$('#slot-orient').addEventListener('pointerout', e => {
  const b = e.target.closest('.spot'); if (!b || b.contains(e.relatedTarget)) return;
  clearTimeout(cardT); if (!cardPinned) cardT = setTimeout(() => hideCard(), 250);
});
document.addEventListener('pointerdown', e => { if (cardPinned && !e.target.closest('#spotcard, #slot-orient .spot')) hideCard(true); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden) hideCard(true); });
function acceptProp() {
  if (!prop) return; const { p, q, lon } = prop; prop = null;
  setArrow(p, q, lon); S.oBack = null; backDone(p, q, `Flèche vers « ${q.name} » acceptée.`);
}
$('#oaccept').addEventListener('click', acceptProp);
addEventListener('keydown', e => {
  if (S.view === 'orient' && prop && e.key === 'Enter' && !pick && !e.target.closest('input, textarea, select, button, [contenteditable]') && !document.querySelector('dialog[open]')) { e.preventDefault(); acceptProp(); }
});
function walkTo(p, q) {
  const l = linkOf(p.id, q.id);
  leave(q.id); S.oSel = q.id; S.oYaw = G.arrive(p, q);
  if (l && l[sideOf(l, q.id)] == null) S.oBack = p.id; else S.oBack = null;
  renderOrient();
}
/* petite fenêtre « Quelle photo voyez-vous là ? » */
let pick = null;
function openPick(p, lon, lat, cx, cy) {
  pick = { p, lon, lat };
  const m = $('#pickmenu');
  m.innerHTML = `<button class="x" aria-label="Fermer">✕</button><h4>Quelle photo voyez-vous là ?</h4><div class="grid">${candHTML(p, lon)}</div>`;
  m.hidden = false;
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, cx + 14)) + 'px';
  m.style.top = Math.max(8, Math.min(innerHeight - h - 8, cy - 40)) + 'px';
}
function closePick() { pick = null; const m = $('#pickmenu'); if (m) m.hidden = true; }
$('#pickmenu').addEventListener('click', e => {
  if (e.target.closest('.x')) return closePick();
  const b = e.target.closest('.th'); if (!b || !pick) return;
  const { p, lon, lat } = pick, q = P(b.dataset.id); closePick();
  setArrow(p, q, lon, lat); afterArrow(p, q);
});
document.addEventListener('pointerdown', e => { if (pick && !e.target.closest('#pickmenu') && !e.target.closest('#slot-orient canvas')) closePick(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && pick) closePick(); });
// glisser une photo dans la vue
$('#ostrip').addEventListener('dragstart', e => { const b = e.target.closest('.th'); if (b) e.dataTransfer.setData('text/v360-photo', b.dataset.id); });
$('#ostrip').addEventListener('click', e => {
  const b = e.target.closest('.th'); if (!b) return;
  S.oMsg = 'Pour poser une flèche : glissez la photo dans la vue, là où on la voit. Ou cliquez dans la vue, puis choisissez-la.'; renderOrient();
});
const oslot = $('#slot-orient');
oslot.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/v360-photo')) { e.preventDefault(); oslot.classList.add('dropok'); } });
oslot.addEventListener('dragleave', () => oslot.classList.remove('dropok'));
oslot.addEventListener('drop', e => {
  oslot.classList.remove('dropok');
  const id = e.dataTransfer.getData('text/v360-photo'), p = P(S.oSel), q = P(id); if (!p || !q || p.id === q.id) return;
  e.preventDefault(); const at = V.pickAt(e.clientX, e.clientY); setArrow(p, q, at.lon, at.lat); afterArrow(p, q);
});
$('#olinks').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const p = P(S.oSel), q = P(b.closest('.lk').dataset.id), l = linkOf(p.id, q.id);
  if (b.dataset.act === 'go') walkTo(p, q);
  else if (b.dataset.act === 're') { S.oBack = q.id; S.oMsg = `On replace la flèche vers « ${q.name} ».`; renderOrient(); }
  else if (b.dataset.act === 'del') { snap(); S.links.splice(S.links.indexOf(l), 1); saveMeta(); S.oMsg = `Le lien entre « ${p.name} » et « ${q.name} » est effacé (dans les deux sens). Annuler le remet.`; renderOrient(); renderNav(); }
});
$('#olist').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c) { leave(c.dataset.id); S.oSel = c.dataset.id; S.oBack = null; renderOrient(); } });
$('#oskip').addEventListener('click', () => { const p = P(S.oSel), a = P(S.oBack); S.oBack = null; S.oYaw = V.st.yaw; if (p && a) backDone(p, a, 'Pas de flèche de retour ici.'); else renderOrient(); });
/* dans b, la flèche du retour vers a est faite : si l'on vient de a, on propose d'aller vérifier le point a → b */
function backDone(b, a, msg) {
  S.oMsg = msg;
  if (S.oCame === a.id && linkOf(a.id, b.id)) S.oAsk = { a: a.id, b: b.id };
  S.oCame = null; renderOrient(); renderNav();
}
function askYes() {                       // aller dans a, regarder le point vers b
  const k = S.oAsk; if (!k) return; const a = P(k.a), b = P(k.b); if (!a || !b) return;
  const n = nbrs(a).find(n => n.q.id === b.id), y = n && G.spotLon(a, n);
  leave(a.id); S.oSel = a.id; S.oVer = { a: a.id, b: b.id }; S.oYaw = y ?? null; renderOrient();
}
function askNo() { S.oAsk = null; S.oYaw = V.st.yaw; S.oMsg = 'Cherchez la prochaine photo.'; renderOrient(); }
function verOk() {                        // le point est bon : on retourne dans b, dos à a
  const k = S.oVer; if (!k) return; const a = P(k.a), b = P(k.b); if (!a || !b) return;
  leave(b.id); S.oSel = b.id; S.oYaw = G.arrive(a, b); S.oMsg = `Point vers « ${b.name} » vérifié ✓`; renderOrient();
}
function verDel() {
  const k = S.oVer; if (!k) return; const a = P(k.a), b = P(k.b), l = a && b && linkOf(a.id, b.id); S.oVer = null;
  if (l) { snap(); S.links.splice(S.links.indexOf(l), 1); saveMeta(); }
  S.oYaw = V.st.yaw; S.oMsg = `Lien entre « ${a?.name} » et « ${b?.name} » supprimé. Annuler le remet.`; renderOrient(); renderNav();
}
$('#prompt').addEventListener('click', e => {
  const b = e.target.closest('[data-q]'); if (!b) return;
  ({ yes: askYes, no: askNo, ok: verOk, del: verDel, nomove: () => { S.oMove = null; S.oYaw = V.st.yaw; renderOrient(); } })[b.dataset.q]();
});
addEventListener('keydown', e => {
  if (S.view !== 'orient' || e.key !== 'Enter' || pick || e.target.closest('input, textarea, select, button, [contenteditable]') || document.querySelector('dialog[open]')) return;
  if (S.oAsk) { e.preventDefault(); askYes(); } else if (S.oVer) { e.preventDefault(); verOk(); }
});
$('#oundo').addEventListener('click', () => undo());
$('#oback').addEventListener('click', goBack);
addEventListener('keydown', e => {
  if (S.view === 'orient' && e.key === 'Backspace' && !e.target.closest('input, textarea, select, [contenteditable]') && !document.querySelector('dialog[open]')) { e.preventDefault(); goBack(); }
});

/* ---------- étape Aperçu ---------- */
function renderApercu() {
  coachSoon();
  V.mount($('#slot-apercu'));
  const ps = S.photos.filter(placed), pool = ps.length ? ps : S.photos;
  if (!pool.includes(P(S.vCur))) S.vCur = pool[0]?.id || null;
  $('#jump').innerHTML = groups(pool).map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(p => `<option value="${p.id}"${p.id === S.vCur ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('');
  const missing = ps.filter(p => nbrs(p).length && !isDone(p)).length;
  $('#vwarn').textContent = !S.photos.length ? 'Aucune photo.' : missing ? `${missing} photo(s) avec une flèche pas encore posée : retournez à l’étape 2, Relier.` : 'Voici ce que les visiteurs verront.';
  goTo(S.vCur, null);
}
function goTo(id, yaw) {
  const p = P(id); S.vCur = id; $('#jump').value = id || ''; V.show(p || null, yaw); V.st.onPick = null;
  const mm = $('#vmini');
  if (!p) { V.setSpots([]); mm.style.display = 'none'; return; }
  const o = offset(p), sp = G.spots(p);
  V.setSpots(sp.map(s => ({ lon: s.lon, lat: s.lat, label: s.q.name, id: s.q.id })));
  V.st.onSpot = s => { const q = P(s.id); C.tried = true; goTo(q.id, G.arrive(p, q)); coachSoon(); };
  mm.style.display = placed(p) ? '' : 'none';
  planHTML(mm, S, S.planURL, { sel: p.id, nb: sp.map(s => s.q.id), cone: o != null ? V.st.yaw + o : null });
  V.st.onView = o != null ? (y => setCone(mm, y + o)) : null;
  sp.forEach(s => V.prefetch(s.q));
}
$('#jump').addEventListener('change', e => goTo(e.target.value, null));
$('#vmini').addEventListener('click', e => { const c = e.target.closest('.dot'); if (c) goTo(c.dataset.id, null); });

/* ---------- étape Publier ---------- */
const ghRepoDefault = () => {
  if (/\.github\.io$/.test(location.hostname)) { const seg = location.pathname.split('/').filter(Boolean)[0]; return `${location.hostname.split('.')[0]}/${seg || location.hostname}`; }
  return 'mathieuocp/visite360cfppa';
};
function renderPublier() {
  coachSoon();
  V.st.onView = null;
  $('#title').value = S.title;
  for (const k of ['intro', 'photosDate', 'adresse', 'tel', 'web']) { const el = $('#site-' + k); if (el) el.value = S.site[k] ?? (k === 'photosDate' ? '' : CFP.infos[k]); }
  if (!$('#repo').value) $('#repo').value = store.get('v360-repo') || ghRepoDefault();
  if (!$('#token').value) { let t = store.get('v360-token') || ''; if (!t) try { t = sessionStorage.getItem('v360-token') || ''; } catch (_) {} $('#token').value = t; $('#remember').checked = !!store.get('v360-token'); }
  const ps = pub(), nEx = S.photos.length - ps.length, pl = ps.filter(placed), ol = ps.filter(p => nbrs(p).length), notOr = ol.filter(p => !isDone(p)), lonely = ps.filter(p => !nbrs(p).length), nLinks = tourJSON().links.length;
  const items = [
    [ps.length > 0, ps.length ? `${ps.length} photo(s) dans ${groups(ps).length} groupe(s)` : 'Aucune photo importée'],
    [nLinks > 0, `${nLinks} lien(s) entre les photos`],
    [true, pl.length ? `${pl.length} / ${ps.length} photo(s) sur le plan (facultatif : il sert à la petite carte)` : 'Pas de plan : la visite n’aura pas de petite carte (facultatif)'],
    [!notOr.length && ol.length > 0, notOr.length ? `${notOr.length} photo(s) avec une flèche à poser : ${notOr.slice(0, 4).map(p => p.name).join(', ')}${notOr.length > 4 ? '…' : ''}` : 'Toutes les flèches sont posées'],
    [!lonely.length, lonely.length ? `${lonely.length} photo(s) sans lien (on ne peut pas s’y rendre avec une flèche) : ${lonely.slice(0, 4).map(p => p.name).join(', ')}` : 'Chaque photo a au moins un lien'],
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
  // allège pour le web : 6144 px de large au maximum, JPEG. La taille en pixels est gardée ;
  // seule la compression s'ajuste pour que toute la visite tienne sous la limite de 1 Go de GitHub Pages.
  const cap = Math.min(4.5e6, 9e8 / Math.max(1, pub().length));
  const url = URL.createObjectURL(p.blob);
  try {
    const img = new Image(); img.src = url; await img.decode();
    if (img.naturalWidth <= 6144 && p.blob.type === 'image/jpeg' && p.blob.size <= cap) return p.blob;
    const w = Math.min(img.naturalWidth, 6144), h = Math.round(w / 2), c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    let out;
    for (const q of [.86, .8, .74, .68]) { out = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (out.size <= cap) break; }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
function tourJSON() {
  return {
    version: 2, title: S.title || '', published: new Date().toISOString(), updated: new Date().toISOString(), planA: S.planA,
    site: Object.fromEntries(Object.entries(S.site).filter(([, v]) => v)),
    groups: groups(pub()).map(([name]) => ({ name, secteur: gi(name).secteur || 'Autres lieux', desc: gi(name).desc, url: gi(name).url })),
    plan: S.planBlob ? `plan.${extOf(S.planBlob)}` : null,
    sketch: S.sketch.length ? S.sketch : undefined,
    photos: pub().map(p => ({ id: p.id, name: p.name, sector: p.sector, file: `photos/${p.id}.jpg`, x: p.x, y: p.y, h: p.h ?? undefined })),
    links: S.links.filter(l => P(l.a) && P(l.b) && !P(l.a).demo && !P(l.b).demo).map(({ a, b, ya, yb, la, lb }) => ({ a, b, ya, yb, ...(la != null && { la }), ...(lb != null && { lb }) })),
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
    C.published = true; coachSoon();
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

/* ---------- guide pas à pas ----------
   Un mot de bienvenue présente le menu 1 à 5. Ensuite, dans chaque étape, une seule chose clignote :
   l'action à faire maintenant, avec une courte consigne. Le guide avance tout seul quand l'action est faite.
   « Je n'ai plus besoin d'aide pour cette étape » l'éteint pour l'étape ; « ? Aide » le rallume. */
const STEPS = { photos: [1, 'Photos'], orient: [2, 'Relier'], plan: [3, 'Plan'], apercu: [4, 'Aperçu'], publier: [5, 'Publier'] };
const jget = k => { try { return JSON.parse(store.get(k)) || []; } catch (_) { return []; } };
const C = { off: new Set(jget('v360-aide-off')), ok: new Set(jget('v360-aide-ok')), tried: false, published: false, id: '', el: null, welcome: false };
const saveC = () => { store.set('v360-aide-off', JSON.stringify([...C.off])); store.set('v360-aide-ok', JSON.stringify([...C.ok])); };
const done = id => C.ok.has(S.view + ':' + id);
const next = (v, x) => ({ id: 'vers-' + v, el: `#steps [data-v=${v}]`, x });
// toutes les photos placées d'un même genre (vraies ou exemples) forment-elles un seul réseau ?
function linkedUp(ps) {
  if (ps.length < 2) return true;
  const ids = new Set(ps.map(p => p.id)), seen = new Set([ps[0].id]), todo = [ps[0].id];
  while (todo.length) { const a = todo.pop(); for (const l of S.links) { const b = l.a === a ? l.b : l.b === a ? l.a : null; if (b && ids.has(b) && !seen.has(b)) { seen.add(b); todo.push(b); } } }
  return seen.size === ids.size;
}
const TASKS = {
  photos() {
    if (!S.photos.length) return { id: 'importer', el: '#pick', ok: 'Pratiquer avec des exemples', run: () => $('#demo-load').click(),
      x: 'Commencez ici : <b>choisissez vos photos 360</b>.<br>Pas encore de photos ? Pratiquez avec 4 photos d’exemple : elles ne sont jamais publiées.' };
    const g = groups(S.photos).find(([g]) => !gi(g).secteur);
    if (g) return { id: 'secteur', el: `[data-gsec="${gList.findIndex(x => x[0] === g[0])}"]`,
      x: `Choisissez le <b>secteur de formation</b> du groupe « ${esc(g[0])} ».` };
    if (!done('classer')) return { id: 'classer', el: '#sections .sec', demo: 'classer', ok: 'C’est fait',
      x: 'Vérifiez les groupes : <b>un groupe par secteur</b>, dans l’ordre de la visite. Cliquez un nom pour le corriger ; glissez une photo pour la changer de groupe.' };
    return next('orient', 'Les photos sont prêtes. Passez à l’<b>étape 2 : Relier</b>.');
  },
  plan() {
    if (!S.photos.length) return next('photos', 'Ajoutez d’abord des photos à l’<b>étape 1</b>.');
    if (!done('facultatif') && !S.photos.some(placed)) return { id: 'facultatif', el: '#planfile-btn', ok: 'Passer le plan',
      x: 'Le plan est <b>facultatif</b> : il sert seulement à la petite carte de la visite. Importez le plan d’évacuation de l’école (une photo suffit), puis glissez chaque photo à peu près à sa place.' };
    const un = S.photos.filter(p => !placed(p));
    if (un.length && S.photos.some(placed)) { const p = P(S.sel);
      if (!p || placed(p)) return { id: 'choisir', el: `#plan-list [data-id="${un[0].id}"]`, x: `Choisissez la photo <b>« ${esc(un[0].name)} »</b>, ou passez à l’Aperçu : le plan est facultatif.` };
      return { id: 'placer', el: '#plan', demo: 'plan', x: `Cliquez sur le plan <b>à l’endroit où « ${esc(p.name)} » a été prise</b>. Pas besoin d’être précis.` }; }
    return next('apercu', 'Passez à l’<b>étape 4 : Aperçu</b> pour essayer la visite.');
  },
  orient() {
    if (S.photos.length < 2) return next('photos', 'Il faut au moins deux photos. Ajoutez-les à l’<b>étape 1</b>.');
    const back = P(S.oBack);
    if (back) return { id: 'retour', el: '#slot-orient', x: `Cherchez dans cette photo l’endroit d’où vous venez, <b>« ${esc(back.name)} »</b>, et cliquez dessus.` };
    if (!S.links.length) return { id: 'premier', el: '#slot-orient', demo: 'orienter',
      x: 'Tournez dans la photo. Quand vous voyez l’endroit d’une autre photo (porte, corridor, trépied), <b>cliquez dessus</b>, puis choisissez cette photo.' };
    const real = S.photos.filter(p => !p.demo), pool = real.some(p => nbrs(p).length) || !S.photos.some(p => p.demo) ? real : S.photos.filter(p => p.demo);
    const alone = pool.filter(p => !nbrs(p).length);
    if (alone.length) return { id: 'seule', el: `#olist [data-id="${alone[0].id}"]`,
      x: `« ${esc(alone[0].name)} » n’a encore aucune flèche. Ouvrez une photo voisine et cliquez là où on la voit.` };
    return next('apercu', 'Toutes les photos sont reliées. Essayez la visite à l’<b>étape 4 : Aperçu</b>. Le plan (étape 3) est facultatif.');
  },
  apercu() {
    if (!S.links.length) return next('orient', 'Reliez d’abord les photos à l’<b>étape 2</b>.');
    if (!C.tried && !done('essai')) return { id: 'essai', el: '#slot-apercu', ok: 'C’est fait',
      x: 'Essayez la visite comme un visiteur : <b>cliquez une flèche</b> pour avancer.' };
    return next('publier', 'Tout fonctionne ? Passez à l’<b>étape 5 : Publier</b>.');
  },
  publier() {
    if (!pub().length) return next('photos', 'Rien à publier : les photos d’exemple ne le sont jamais. Ajoutez vos photos à l’<b>étape 1</b>.');
    if (!done('accueil')) return { id: 'accueil', el: '#pub-title', ok: 'C’est fait', x: 'Écrivez le <b>titre</b> et le <b>texte d’accueil</b> que verront les visiteurs.' };
    if (!done('verif')) return { id: 'verif', el: '#check', ok: 'C’est fait', x: 'Lisez la vérification. Les <b>!</b> montrent ce qui manque ; rien n’empêche de publier.' };
    if (C.published) return done('fini') ? null : { id: 'fini', el: '#log', ok: 'Terminer', x: '<b>Bravo, la visite est publiée !</b> Elle sera en ligne dans une à deux minutes.' };
    if (!$('#token').value.trim()) return { id: 'jeton', el: '#token',
      x: 'Collez votre <b>jeton GitHub</b>. Pas de jeton ? Ouvrez « Obtenir un jeton » plus bas, ou téléchargez le paquet .zip.' };
    return { id: 'envoyer', el: '#publish', x: 'Tout est prêt : cliquez <b>« Publier la visite »</b>.' };
  },
};
const cb = $('#coach');
let coachRAF = 0, coachTimer = 0;
function coachSoon() { cancelAnimationFrame(coachRAF); coachRAF = requestAnimationFrame(coach); }
function unpulse() { document.querySelectorAll('.coach-on').forEach(x => x.classList.remove('coach-on')); }
function coach() {
  unpulse();
  const t = !C.welcome && !C.off.has(S.view) && TASKS[S.view]?.();
  const el = t && t.el && document.querySelector(t.el);
  if (!t || !el) { cb.hidden = true; C.el = null; C.id = ''; clearInterval(coachTimer); return; }
  if (C.hush === S.view + ':' + t.id) {            // bulle fermée d'un clic à côté : seule l'action reste encadrée
    el.classList.add('coach-on'); cb.hidden = true; C.el = el; C.id = C.hush; clearInterval(coachTimer); return;
  }
  const [n, nom] = STEPS[S.view];
  $('#coach-k').textContent = `Étape ${n} sur 5 · ${nom}`;
  $('#coach-x').innerHTML = t.x;
  $('#coach-ok').hidden = !t.ok; $('#coach-ok').textContent = t.ok || '';
  $('#coach-ok').dataset.id = t.id; C.run = t.run || null;
  $('#coach-demo').hidden = !t.demo || !window.Demo; $('#coach-demo').dataset.demo = t.demo || '';
  $('#coach-off').hidden = false;
  el.classList.add('coach-on');
  cb.hidden = false;
  const fresh = C.id !== S.view + ':' + t.id;
  C.id = S.view + ':' + t.id; C.el = el;
  if (fresh) {
    const r = el.getBoundingClientRect();
    if (r.top < 70 || r.bottom > innerHeight) el.scrollIntoView({ block: r.height > innerHeight * .6 ? 'start' : 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  placeCoach();
  clearInterval(coachTimer); coachTimer = setInterval(placeCoach, 250);
}
// la bulle se place sous l'élément qui clignote, sinon au-dessus, sinon en bas de l'écran
function placeCoach() {
  const el = C.el; if (cb.hidden || !el) return;
  if (!el.isConnected) { coachSoon(); return; }
  const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, bw = cb.offsetWidth, bh = cb.offsetHeight, m = 10, gap = 14;
  let y, side = '';
  if (r.bottom >= 0 && r.top <= H) {
    if (r.bottom + gap + bh <= H - m) { y = r.bottom + gap; side = 'up'; }
    else if (r.top - gap - bh >= 64) { y = r.top - gap - bh; side = 'down'; }
  }
  let x = Math.max(m, Math.min(W - bw - m, r.left + r.width / 2 - bw / 2));
  if (!side) { y = H - bh - m; x = r.left + r.width / 2 > W / 2 ? m : W - bw - m; }   // en bas, du côté opposé à l'élément
  cb.className = side;
  cb.style.left = x + 'px'; cb.style.top = y + 'px';
  cb.style.setProperty('--ax', Math.max(18, Math.min(bw - 18, r.left + r.width / 2 - x)) + 'px');
}
$('#coach-ok').addEventListener('click', e => { if (C.run) { C.run(); return; } C.ok.add(S.view + ':' + e.currentTarget.dataset.id); saveC(); coach(); });
$('#coach-demo').addEventListener('click', e => Demo.open(e.currentTarget.dataset.demo));
$('#coach-off').addEventListener('click', () => {
  C.off.add(S.view); saveC(); unpulse(); clearInterval(coachTimer);
  // dernière bulle, au-dessus du bouton « ? Aide », pour savoir où rallumer l'aide
  C.el = $('#help'); C.id = '';
  $('#coach-k').textContent = 'Aide masquée';
  $('#coach-x').innerHTML = 'Le bouton <b>« ? Aide »</b> la ramène quand vous voulez.';
  $('#coach-ok').hidden = $('#coach-demo').hidden = $('#coach-off').hidden = true; C.run = null;
  placeCoach();
  setTimeout(() => { if (C.off.has(S.view)) coach(); }, 4000);
});
// un clic à côté de la bulle la fait disparaître ; elle revient pour l'action suivante ou avec « ? Aide »
document.addEventListener('pointerdown', e => {
  if (C.welcome || cb.hidden || cb.contains(e.target) || e.target.closest('#help, .dm-dlg')) return;
  C.hush = C.id; cb.hidden = true; clearInterval(coachTimer);
}, true);
$('#help').addEventListener('click', () => {
  if (C.welcome) return;
  C.hush = '';
  C.off.delete(S.view);
  for (const k of [...C.ok]) if (k.startsWith(S.view + ':')) C.ok.delete(k);
  saveC(); C.id = ''; coach();
});
addEventListener('resize', placeCoach);
addEventListener('resize', () => { if (S.view === 'plan') renderPlan(); });
addEventListener('scroll', placeCoach, true);
document.addEventListener('change', coachSoon, true);
document.addEventListener('input', e => { if (e.target.id === 'token') coachSoon(); }, true);

/* mot de bienvenue : une seule fois, il présente le menu en étapes */
const tourEl = $('#tour'), hole = $('#tour-hole'), box = $('#tour-box');
function welcome() {
  C.welcome = true; coach();
  const first = !S.photos.length;
  $('#tour-n').textContent = first ? 'Commencer l’étape 1' : 'Continuer';
  tourEl.classList.add('on');
  requestAnimationFrame(() => place($('#steps')));
  $('#tour-n').focus();
}
function endWelcome() {
  store.set('v360-aide-bienvenue', '1'); tourEl.classList.remove('on'); C.welcome = false;
  if (!S.photos.length && S.view !== 'photos') { try { history.replaceState(null, '', '#photos'); } catch (_) {} go('photos'); } else coach();
}
function place(el) {
  const W = innerWidth, H = innerHeight, bw = box.offsetWidth, bh = box.offsetHeight, m = 12;
  const r = el.getBoundingClientRect(), pad = 6;
  Object.assign(hole.style, { left: r.left - pad + 'px', top: Math.max(4, r.top - pad) + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
  box.style.top = Math.min(H - bh - m, r.bottom + pad + m) + 'px';
  box.style.left = Math.max(m, Math.min(W - bw - m, r.left)) + 'px';
}
$('#tour-n').addEventListener('click', endWelcome);
tourEl.addEventListener('click', e => { if (!box.contains(e.target)) endWelcome(); });   // un clic à côté ferme aussi le mot de bienvenue
addEventListener('keydown', e => { if (C.welcome && e.key === 'Escape') endWelcome(); });
addEventListener('resize', () => { if (C.welcome) place($('#steps')); });

/* ---------- navigation ---------- */
function renderNav() {
  const l = oList();
  $('#c-photos').textContent = S.photos.length;
  $('#c-plan').textContent = `${S.photos.filter(placed).length}/${S.photos.length}`;
  $('#c-orient').textContent = `${l.filter(isDone).length}/${l.length}`;
  document.querySelectorAll('#steps button').forEach(b => b.classList.toggle('on', b.dataset.v === S.view));
  coachSoon();
}
const views = ['photos', 'orient', 'plan', 'apercu', 'publier'];
function render() {
  renderNav();
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + S.view));
  V.st.onView = null;
  ({ photos: renderPhotos, plan: renderPlan, orient: renderOrient, apercu: renderApercu, publier: renderPublier })[S.view]();
}
function go(v) { S.view = views.includes(v) ? v : 'photos'; render(); }
$('#steps').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; try { history.replaceState(null, '', '#' + b.dataset.v); } catch (_) {} go(b.dataset.v); });
addEventListener('hashchange', () => go(location.hash.slice(1)));

/* ---------- chargement ---------- */
(async () => {
  try {
    db = await openDB();
    const [recs, meta, plan] = await Promise.all([tx('photos', 'readonly', s => s.getAll()), tx('meta', 'readonly', s => s.get('state')), tx('meta', 'readonly', s => s.get('plan'))]);
    const info = meta?.info || {};
    S.photos = (recs || []).sort(byName).map((r, i) => ({ ...r, thumbURL: URL.createObjectURL(r.thumb),
      x: info[r.id]?.x ?? null, y: info[r.id]?.y ?? null, h: info[r.id]?.h ?? null, k: info[r.id]?.k ?? null, hm: !!info[r.id]?.hm, ld: info[r.id]?.ld ?? null, head: r.head ?? null, sector: info[r.id]?.sector || sectorOf(r.name),
      name: info[r.id]?.name || r.name, order: info[r.id]?.order ?? i, demo: !!(r.demo || info[r.id]?.demo) }));
    sortPhotos(); renumber();
    S.sketch = meta?.sketch || []; S.north = meta?.north || 0;
    S.links = (meta?.links || []).filter(l => P(l.a) && P(l.b)); S.planA = meta?.planA || 4 / 3; S.title = meta?.title || '';
    S.ginfo = meta?.ginfo || {}; S.site = meta?.site || {};
    if (plan) { S.planBlob = plan; S.planURL = URL.createObjectURL(plan); }
    $('#save').textContent = S.photos.length ? 'Repris là où vous étiez' : '';
  } catch (e) { db = null; $('#save').textContent = 'Stockage local indisponible : le travail ne sera pas conservé'; }
  S.sel = S.photos[0]?.id || null;
  go(location.hash.slice(1));
  if (!store.get('v360-aide-bienvenue')) welcome();
})();
}
