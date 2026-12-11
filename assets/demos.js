/* Démonstrations animées de l'éditeur : un faux curseur montre chaque manipulation
   avec des photos 360 d'exemple dessinées ici (un atelier photographié à 4 endroits, en L).
   Demo.mount(conteneur, nom, { texte }) → { stop() }   ·   Demo.open(nom) ouvre la fenêtre. */
(() => {
const TAU = Math.PI * 2;
const wrapA = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const store = {
  get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} },
};
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- le lieu d'exemple : 4 photos en L, caméra tournée n'importe comment ---------- */
const PL = [
  { n: 'Atelier 01', f: 'Atelier 01.jpg', x: 0, y: 0, h: 0.4 },
  { n: 'Atelier 02', f: 'Atelier 02.jpg', x: 1.2, y: -4, h: 2.3 },
  { n: 'Atelier 03', f: 'IMG_0457.jpg', x: 0, y: -8, h: -1.3 },
  { n: 'Corridor B', f: 'Corridor B.jpg', x: 5, y: -8, h: 3.4 },
];
const LINKS = [[0, 1], [1, 2], [2, 3]];
const bear = (a, b) => Math.atan2(b.x - a.x, -(b.y - a.y));      // 0 = nord (haut du plan)
const WORLD = [                                                    // repères fixes de l'atelier
  { x: -2.5, y: -2, w: 1.6, hg: 1.0, c: '#7a5c3a', t: 'établi' },
  { x: 2.4, y: -3, w: 1.2, hg: 2.0, c: '#2b688d', t: 'armoire' },
  { x: -2.4, y: -7, w: 1.4, hg: 1.8, c: '#5f6b73', t: 'poste' },
  { x: 2.2, y: 1.8, w: 2.2, hg: 2.2, c: '#d0d4d8', t: 'porte', door: 1 },
  { x: 7, y: -8.5, w: 1.6, hg: 2.2, c: '#d0d4d8', t: 'sortie', door: 1 },
  { x: -1.5, y: -10.5, w: 2.5, hg: 1.2, c: '#b8432f', t: 'cabine' },
];
/* dessine la photo 360 (équirectangulaire 2:1) prise à l'endroit i ; W = largeur en pixels */
function panoCanvas(i, W = 1024) {
  const H = W / 2, k = W / 1024, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), me = PL[i], camH = 1.5;
  const X = b => ((wrapA(b - me.h) / TAU + 0.5) % 1 + 1) % 1 * W;   // relèvement absolu → colonne
  const Y = (z, d) => H / 2 - Math.atan2(z - camH, d) / (Math.PI / 2) * (H / 2);
  const sky = g.createLinearGradient(0, 0, 0, H / 2); sky.addColorStop(0, '#e9edf1'); sky.addColorStop(1, '#c9d2da');
  g.fillStyle = sky; g.fillRect(0, 0, W, H / 2);
  const fl = g.createLinearGradient(0, H / 2, 0, H); fl.addColorStop(0, '#9aa1a6'); fl.addColorStop(1, '#5e6469');
  g.fillStyle = fl; g.fillRect(0, H / 2, W, H / 2);
  for (let n = 0; n < 72; n++) {                                     // murs : teinte selon la direction, colonnes tous les 30°
    const b = n / 72 * TAU, x = X(b), hue = 200 + 25 * Math.sin(b * 2);
    g.fillStyle = `hsl(${hue} 14% ${70 + 8 * Math.cos(b)}%)`;
    g.fillRect(x, H * 0.33, W / 72 + 1.5 * k, H * 0.24);
    if (n % 6 === 0) { g.fillStyle = 'rgb(60 70 80/.35)'; g.fillRect(x, H * 0.2, 4 * k, H * 0.42); }
  }
  g.fillStyle = 'rgb(255 255 255/.7)';                               // néons
  for (let n = 0; n < 8; n++) g.fillRect(X(n / 8 * TAU), H * 0.12, 60 * k, 6 * k);
  const items = WORLD.map(o => ({ ...o, kind: 'w' })).concat(PL.map((o, j) => ({ ...o, kind: 't', j })).filter(o => o.j !== i));
  items.forEach(o => o.d = Math.hypot(o.x - me.x, o.y - me.y));
  g.textAlign = 'center';
  for (const shift of [-W, 0, W]) items.slice().sort((a, b) => b.d - a.d).forEach(o => {   // dessiné 3 fois : rien n'est coupé à la jonction
    const x = X(bear(me, o)) + shift, d = Math.max(o.d, 0.8);
    if (o.kind === 'w') {
      const half = Math.atan2(o.w / 2, d) / TAU * W, y0 = Y(o.hg, d), y1 = Y(0, d);
      g.fillStyle = o.door ? '#3a3f44' : o.c; g.fillRect(x - half, y0, half * 2, y1 - y0);
      if (o.door) { g.strokeStyle = o.c; g.lineWidth = 5 * k; g.strokeRect(x - half, y0, half * 2, y1 - y0); }
      g.fillStyle = 'rgb(255 255 255/.85)'; g.font = `600 ${Math.max(11, 34 / d) * k}px sans-serif`;
      g.fillText(o.t, x, y0 - 6 * k);
    } else {                                                          // trépied de la photo voisine
      const y0 = Y(camH, d), y1 = Y(0, d), sp = Math.max(6, 60 / d) * k;
      g.strokeStyle = '#f2b705'; g.lineWidth = Math.max(2, 9 / d) * k;
      g.beginPath(); g.moveTo(x, y0); g.lineTo(x - sp, y1); g.moveTo(x, y0); g.lineTo(x + sp, y1); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke();
      g.fillStyle = '#222'; g.beginPath(); g.arc(x, y0 - sp * 0.4, sp * 0.45, 0, TAU); g.fill();
      g.fillStyle = '#f2b705'; g.font = `700 ${Math.max(12, 44 / d) * k}px sans-serif`;
      g.fillText(o.n.replace('Atelier ', ''), x, y0 - sp - 8 * k);
    }
  });
  g.fillStyle = 'rgb(255 255 255/.8)'; g.font = `700 ${22 * k}px sans-serif`;   // au sol, sous la caméra
  for (let n = 0; n < 4; n++) g.fillText(`Ici : ${me.n} (exemple)`, (n + 0.5) * W / 4, H * 0.9);
  return c;
}
const cache = {};
const pano = i => cache[i] || (cache[i] = panoCanvas(i).toDataURL('image/jpeg', 0.82));
/* les photos d'exemple de l'éditeur, en vraies images 360 de 4096 × 2048 */
const examplePhotos = () => Promise.all(PL.map((p, i) => new Promise(ok => panoCanvas(i, 4096).toBlob(b => ok({ ...p, blob: b }), 'image/jpeg', 0.85))));

/* ---------- moteur : scène, curseur, légende ---------- */
const CUR = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 11-6.5 1 3.7 7.4-2.8 1.4-3.7-7.4L4 20z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
function mount(host, name, opt = {}) {
  host.innerHTML = `<div class="dm-wrap"><div class="dm-stage"></div></div><p class="dm-cap" aria-live="polite"></p>`;
  const wrap = host.querySelector('.dm-wrap'), st = host.querySelector('.dm-stage'), capEl = host.querySelector('.dm-cap');
  let alive = true, scale = 1;
  const fit = () => { scale = wrap.clientWidth / 640 || 1; st.style.transform = `scale(${scale})`; wrap.style.height = 360 * scale + 'px'; };
  const ro = new ResizeObserver(fit); ro.observe(wrap); fit();
  const stop = () => { alive = false; ro.disconnect(); };
  const sleep = ms => new Promise((ok, no) => setTimeout(() => alive ? ok() : no('stop'), reduce ? 0 : ms));
  const el = (cls, html = '', css = {}) => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; Object.assign(e.style, css); return e; };
  const cur = el('dm-cur', CUR);
  const at = e => { const r = e.getBoundingClientRect(), s = st.getBoundingClientRect(); return { x: (r.left - s.left + r.width / 2) / scale, y: (r.top - s.top + r.height / 2) / scale }; };
  const A = {
    st, el, sleep, wrapA, TAU, PL, LINKS, bear, pano,
    cap: t => { capEl.textContent = t; },
    pos: { x: 600, y: 330 },
    async move(p, ms = 650) {
      if (p instanceof Element) p = at(p);
      A.pos = p; cur.style.transitionDuration = (reduce ? 0 : ms) + 'ms';
      cur.style.transform = `translate(${p.x}px,${p.y}px)`;
      if (A.carry) { A.carry.style.transitionDuration = cur.style.transitionDuration; A.carry.style.transform = `translate(${p.x - 40}px,${p.y - 26}px)`; }
      await sleep(ms + 60);
    },
    async click(target, ms) {
      if (target) await A.move(target, ms);
      const r = el('dm-ring', '', { left: A.pos.x + 'px', top: A.pos.y + 'px' }); st.appendChild(r);
      cur.classList.add('down'); await sleep(170); cur.classList.remove('down'); await sleep(260); r.remove();
    },
    async type(e, text, sel = true) {
      e.classList.add('dm-edit');
      if (sel) { e.classList.add('dm-sel'); await sleep(450); e.classList.remove('dm-sel'); e.textContent = ''; }
      for (const ch of text) { e.textContent += ch; await sleep(55); }
      await sleep(300); e.classList.remove('dm-edit');
    },
    async drag(from, to, ghost) {                                    // glisser un élément jusqu'à une cible
      await A.move(from); cur.classList.add('down'); await sleep(150);
      A.carry = ghost; ghost.classList.add('dm-ghost'); st.appendChild(ghost);
      ghost.style.transform = `translate(${A.pos.x - 40}px,${A.pos.y - 26}px)`;
      await sleep(80); await A.move(to, 1100);
      cur.classList.remove('down'); A.carry = null; ghost.remove(); await sleep(150);
    },
  };
  (async () => {
    try {
      for (;;) {
        st.innerHTML = ''; A.cap(''); cur.style.transitionDuration = '0ms'; A.pos = { x: 600, y: 330 };
        cur.style.transform = `translate(600px,330px)`;
        await SCENES[name](A); st.appendChild(cur);
        await SCENES[name].run(A);
        await sleep(2600);
        if (reduce) return;
      }
    } catch (e) { if (e !== 'stop') console.error(e); }
  })();
  host.classList.toggle('dm-text', !!opt.texte);
  return { stop };
}

/* ---------- petits morceaux d'interface ---------- */
const thumb = (A, i) => A.el('dm-th', '', { backgroundImage: `url(${A.pano(i)})` });
function card(A, i, name) {
  const c = A.el('dm-card'); c.append(thumb(A, i));
  const n = A.el('dm-nm', name); c.append(n);
  c.append(A.el('dm-ctl', '<span>◀</span><span>▶</span>'));
  c.nm = n; return c;
}
/* range les cartes par groupe ; les cartes glissent à leur nouvelle place */
function layout(A, groups, cards, heads, x0 = 250, y0 = 126) {
  let y = y0, x = x0, prev = 0;
  groups.forEach(g => {
    if (g.inline) { y -= 116; x += prev * 104 + 16; } else x = x0;    // groupe sur la même rangée que le précédent
    const h = heads[g.id]; h.style.left = x + 'px'; h.style.top = y + 'px'; h.style.opacity = g.ids.length ? 1 : 0; y += 26;
    g.ids.forEach((id, k) => Object.assign(cards[id].style, { left: x + k * 104 + 'px', top: y + 'px', opacity: 1 }));
    y += 90; prev = Math.max(1, g.ids.length);
  });
}
function head(A, txt) { const h = A.el('dm-gh', `<b>${txt}</b><span class="dm-ud">↑</span><span class="dm-ud">↓</span>`); h.b = h.querySelector('b'); h.up = h.querySelector('.dm-ud'); return h; }
/* vue 360 aplatie : on glisse pour tourner */
function strip(A, i, w, h) {
  const v = A.el('dm-pano'); Object.assign(v.style, { width: w + 'px', height: h + 'px' });
  const W = w * 3; v.style.backgroundImage = `url(${A.pano(i)})`; v.style.backgroundSize = `${W}px ${W / 2}px`;
  v.W = W; v.w = w; v.h = h; v.look = 0;
  v.set = (lon, ms = 0) => { v.look = lon; v.style.transitionDuration = ms + 'ms'; v.style.backgroundPosition = `${w / 2 - (lon / A.TAU + 0.5) * W}px ${h / 2 - W / 4}px`; v.onlook && v.onlook(lon, ms); };
  v.xOf = lon => w / 2 + A.wrapA(lon - v.look) / A.TAU * W;
  v.set(0); return v;
}
function plan(A, x, y, size) {
  const p = A.el('dm-plan', '<svg width="100%" height="100%"></svg>', { left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px' });
  p.svg = p.querySelector('svg'); return p;
}

/* ---------- les scènes ---------- */
const SCENES = {};

SCENES.importer = A => {
  const win = A.el('dm-win', '<div class="dm-wt">Mes photos</div>', { left: '16px', top: '16px' });
  A.files = PL.map((p, i) => { const f = A.el('dm-file', `<i style="background-image:url(${A.pano(i)})"></i>${p.f}`); win.append(f); return f; });
  const drop = A.el('dm-drop', '<b>Importer les photos 360</b><span>Glissez vos fichiers ici</span>', { left: '250px', top: '16px' });
  A.st.append(win, drop); A.drop = drop;
};
SCENES.importer.run = async A => {
  A.cap('Choisissez les photos dans votre dossier.');
  await A.click(A.files[0]); A.files[0].classList.add('on');
  await A.move(A.files[3]); A.files.forEach(f => f.classList.add('on')); await A.click();
  A.cap('Glissez-les dans le cadre.');
  const gh = A.el('dm-stack', '4 photos'); A.drop.classList.add('over');
  await A.drag(A.files[1], A.drop, gh); A.drop.classList.remove('over');
  A.files.forEach(f => f.classList.remove('on'));
  A.cap('Le groupe est deviné d’après le nom du fichier. Un nom d’appareil photo (IMG) sera à renommer.');
  const cards = PL.map((p, i) => { const c = card(A, i, p.f.replace('.jpg', '')); c.style.opacity = 0; A.st.append(c); return c; });
  const heads = { s: head(A, 'Atelier'), c: head(A, 'Corridor B'), x: head(A, 'IMG') };
  Object.values(heads).forEach(h => { h.style.opacity = 0; A.st.append(h); });
  const groups = [{ id: 's', ids: [] }, { id: 'x', ids: [] }, { id: 'c', ids: [], inline: 1 }];
  for (const [g, id] of [['s', 0], ['s', 1], ['x', 2], ['c', 3]]) {
    groups.find(x => x.id === g).ids.push(id); cards[id].style.left = '440px'; cards[id].style.top = '60px';
    await A.sleep(30); layout(A, groups, cards, heads); await A.sleep(450);
  }
  await A.move({ x: 470, y: 260 }); await A.sleep(400);
};

SCENES.classer = A => {
  A.cards = PL.map((p, i) => A.st.appendChild(card(A, i, p.f.replace('.jpg', ''))));
  A.heads = { s: head(A, 'Atelier'), c: head(A, 'Corridor B'), i: head(A, 'IMG') };
  Object.values(A.heads).forEach(h => A.st.append(h));
  A.groups = [{ id: 's', ids: [0, 1] }, { id: 'i', ids: [2] }, { id: 'c', ids: [3] }];
  layout(A, A.groups, A.cards, A.heads, 40, 8);
};
SCENES.classer.run = async A => {
  const re = () => layout(A, A.groups, A.cards, A.heads, 40, 8);
  A.cap('Renommer une photo : cliquez son nom et écrivez.');
  await A.click(A.cards[2].nm); await A.type(A.cards[2].nm, 'Atelier 03');
  A.cap('Changer de groupe : glissez la carte dans un autre groupe.');
  const gh = A.cards[2].cloneNode(true); A.cards[2].style.opacity = .3;
  await A.drag(A.cards[2], { x: 40 + 2 * 104 + 48, y: 8 + 26 + 38 }, gh);
  A.groups[0].ids.push(2); A.groups.splice(1, 1); A.heads.i.style.opacity = 0; re(); await A.sleep(700);
  A.cap('Renommer un groupe : cliquez son titre.');
  await A.click(A.heads.c.b); await A.type(A.heads.c.b, 'Corridor');
  A.cap('Changer l’ordre : la flèche ↑ monte le groupe. Le corridor sera visité en premier.');
  await A.click(A.heads.c.up); A.groups.reverse(); re(); await A.sleep(800);
  A.cap('Les flèches ◀ ▶ changent l’ordre des photos dans le groupe.');
  const ctl = A.cards[1].querySelector('.dm-ctl span');
  await A.click(ctl); A.groups[1].ids = [1, 0, 2]; re(); await A.sleep(700);
  await A.click(A.cards[1].querySelectorAll('.dm-ctl span')[1]); A.groups[1].ids = [0, 1, 2]; re(); await A.sleep(700);
};

const toPlan = (p, size, layoutPts) => { const L = layoutPts; const xs = L.map(q => q.x), ys = L.map(q => q.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, sp = size * 0.75 / Math.max(8, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return { x: size / 2 + (p.x - cx) * sp, y: size / 2 + (p.y - cy) * sp }; };
function dots(A, pl, size, pts, labels = true) {
  return pts.map((q, i) => { const d = A.el('dm-dot', labels ? `<span>${PL[i].n}</span>` : ''); const s = toPlan(q, size, pts);
    d.style.left = s.x + 'px'; d.style.top = s.y + 'px'; pl.append(d); return d; });
}
function line(pl, a, b) { const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  const set = () => { l.setAttribute('x1', a.style.left); l.setAttribute('y1', a.style.top); l.setAttribute('x2', b.style.left); l.setAttribute('y2', b.style.top); };
  set(); pl.svg.append(l); l.set = set; return l; }

SCENES.plan = A => {
  A.view = strip(A, 0, 250, 150); Object.assign(A.view.style, { left: '16px', top: '16px' });
  A.chips = PL.map(p => A.el('dm-chip', p.n));
  const box = A.el('dm-chips', '', { left: '16px', top: '180px', width: '250px' }); A.chips.forEach(c => box.append(c));
  A.pl = plan(A, 300, 16, 320);
  A.bt = A.el('dm-btn', 'Relier', { left: '16px', top: '300px' });
  A.st.append(A.view, box, A.pl, A.bt);
};
SCENES.plan.run = async A => {
  const pts = PL, ds = [];
  for (let i = 0; i < 4; i++) {
    A.cap(i ? 'Photo suivante : regardez-la, puis cliquez sur le plan.' : 'Choisissez une photo et regardez-la pour reconnaître l’endroit.');
    await A.click(A.chips[i]); A.chips.forEach((c, k) => c.classList.toggle('on', k === i));
    A.view.style.backgroundImage = `url(${A.pano(i)})`; A.view.set(0); A.view.set(1.2, 900); await A.sleep(900);
    const s = toPlan(pts[i], 320, pts);
    if (!i) A.cap('Cliquez sur le plan, là où la photo a été prise.');
    await A.click({ x: 300 + s.x, y: 16 + s.y });
    const d = A.el('dm-dot pop', `<span>${PL[i].n}</span>`); d.style.left = s.x + 'px'; d.style.top = s.y + 'px'; A.pl.append(d); ds.push(d);
    A.chips[i].classList.add('done');
  }
  A.cap('Puis « Relier » : cliquez deux photos voisines, où l’on peut marcher de l’une à l’autre.');
  await A.click(A.bt); A.bt.classList.add('on');
  for (const [a, b] of LINKS) {
    await A.click(ds[a], 500); ds[a].classList.add('from');
    await A.click(ds[b], 700); ds[a].classList.remove('from'); line(A.pl, ds[a], ds[b]);
  }
  A.cap('Chaque lien deviendra une flèche dans la visite.');
  await A.move({ x: 600, y: 340 }); await A.sleep(800);
};

SCENES.formes = A => {
  A.pl = plan(A, 16, 16, 328);
  A.lab = A.el('dm-shape', '', { left: '370px', top: '40px', width: '250px' });
  A.st.append(A.pl, A.lab);
};
SCENES.formes.run = async A => {
  const shapes = [
    { t: 'En L', s: 'tourner au bout', p: [{ x: 0, y: 0 }, { x: 0, y: -4 }, { x: 0, y: -8 }, { x: 4, y: -8 }] },
    { t: 'En ligne', s: 'l’une derrière l’autre', p: [{ x: 0, y: 0 }, { x: 0, y: -4 }, { x: 0, y: -8 }, { x: 0, y: -12 }] },
    { t: 'En carré', s: 'l’une à côté de l’autre', p: [{ x: 0, y: 0 }, { x: 0, y: -4 }, { x: 4, y: -4 }, { x: 4, y: 0 }] },
  ];
  const S = 328, ds = dots(A, A.pl, S, shapes[0].p), ls = LINKS.map(([a, b]) => line(A.pl, ds[a], ds[b]));
  ls.forEach(l => l.classList.add('ok'));
  const walker = A.el('dm-walk'); A.pl.append(walker);
  const goto = async (i, ms) => { walker.style.transitionDuration = (reduce ? 0 : ms) + 'ms'; walker.style.left = ds[i].style.left; walker.style.top = ds[i].style.top; await A.sleep(ms); };
  let cur = shapes[0]; await goto(0, 0);
  for (const sh of shapes.concat([shapes[0]])) {
    A.cap(`${sh.t} : placez chaque point là où la photo a été prise. La flèche pointera toujours du bon côté.`);
    A.lab.innerHTML = `<b>${sh.t}</b><span>${sh.s}</span>`;
    const from = cur.p.map(q => toPlan(q, S, cur.p)), to = sh.p.map(q => toPlan(q, S, sh.p)), t0 = performance.now(), D = reduce ? 1 : 1200;
    await new Promise(ok => { const f = now => { const k = Math.min(1, (now - t0) / D), e = k * k * (3 - 2 * k);
      ds.forEach((d, i) => { d.style.left = from[i].x + (to[i].x - from[i].x) * e + 'px'; d.style.top = from[i].y + (to[i].y - from[i].y) * e + 'px'; });
      ls.forEach(l => l.set()); walker.style.transitionDuration = '0ms'; walker.style.left = ds[0].style.left; walker.style.top = ds[0].style.top;
      k < 1 ? requestAnimationFrame(f) : ok(); }; requestAnimationFrame(f); });
    cur = sh; await A.sleep(400);
    for (let i = 1; i < 4; i++) await goto(i, 800);
    await A.sleep(500); await goto(0, 0); await A.sleep(300);
  }
};

SCENES.orienter = A => {
  A.i = 1; A.view = strip(A, 1, 400, 250); Object.assign(A.view.style, { left: '16px', top: '60px' });
  A.pr = A.el('dm-prompt', 'Cliquez où se trouve <b>Atelier 01</b>', { left: '16px', top: '14px', width: '400px' });
  A.pl = plan(A, 436, 60, 190);
  A.ds = dots(A, A.pl, 190, PL, false); A.ds[1].classList.add('sel');
  LINKS.forEach(([a, b]) => line(A.pl, A.ds[a], A.ds[b]));
  A.cone = A.el('dm-cone', '', { left: A.ds[1].style.left, top: A.ds[1].style.top }); A.pl.append(A.cone);
  A.ok = A.el('dm-ok', 'Orientée ✓', { left: '436px', top: '262px' }); A.ok.style.opacity = 0;
  A.st.append(A.view, A.pr, A.pl, A.ok);
};
SCENES.orienter.run = async A => {
  const me = PL[1], off = { v: 0 };                                // la caméra regardait n'importe où : la boussole est fausse
  A.view.onlook = (lon, ms) => { A.cone.style.transitionDuration = ms + 'ms'; A.cone.style.transform = `rotate(${(lon + off.v) * 180 / Math.PI}deg)`; place(); };
  const nb = [0, 2], spots = nb.map(j => { const s = A.el('dm-spot', `<i>➜</i><span>${PL[j].n}</span>`); s.style.display = 'none'; A.view.append(s); return s; });
  const place = () => nb.forEach((j, k) => { if (!spots[k].on) return; const x = A.view.xOf(A.bear(me, PL[j]) - me.h);
    spots[k].style.left = x + 'px'; spots[k].style.display = x < -20 || x > A.view.w + 20 ? 'none' : ''; });
  A.view.set(0.9);
  A.cap('Le cône sur le plan ne pointe pas du bon côté : la caméra était tournée autrement.');
  await A.sleep(1800);
  A.cap('Glissez dans la photo pour trouver l’endroit où était Atelier 01.');
  const target = A.wrapA(A.bear(me, PL[0]) - me.h);                  // où se trouve le trépied 01 dans la photo
  await A.move({ x: 300, y: 200 }); A.st.querySelector('.dm-cur').classList.add('down');
  const steps = 3, start = A.view.look, d = A.wrapA(target - start);
  for (let s = 1; s <= steps; s++) { A.view.set(start + d * s / steps, 600); await A.move({ x: 300 - 70 * s, y: 200 }, 600); }
  A.st.querySelector('.dm-cur').classList.remove('down'); await A.sleep(300);
  A.cap('Cliquez dessus : la boussole se règle toute seule.');
  await A.click({ x: 16 + A.view.xOf(target), y: 60 + 125 });
  off.v = me.h; spots.forEach(s => s.on = true); A.view.set(A.view.look, 500);
  A.ok.style.opacity = 1; A.pr.innerHTML = 'Les flèches de <b>toutes</b> les voisines sont placées.';
  await A.sleep(1400);
  A.cap('Tournez : le cône suit votre regard, et la flèche Atelier 03 tombe sur son trépied.');
  const t3 = A.wrapA(A.bear(me, PL[2]) - me.h);
  A.view.set(t3, 2600); await A.sleep(2900);
};

/* ---------- fenêtre « Voir comment » ---------- */
const TITLES = { importer: 'Importer les photos', classer: 'Renommer, regrouper, ordonner', plan: 'Placer et relier sur le plan', formes: 'En L, en ligne ou en carré', orienter: 'Poser une flèche dans la photo' };
let dlg, ctl;
function open(name) {
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.className = 'dm-dlg';
    dlg.innerHTML = `<div class="dm-top"><h3></h3><label class="dm-tt"><input type="checkbox"> Texte</label><button class="btn sm" value="x">Fermer</button></div><div class="dm-host"></div>`;
    document.body.append(dlg);
    dlg.querySelector('button').onclick = () => dlg.close();
    dlg.addEventListener('close', () => ctl && ctl.stop());
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    const cb = dlg.querySelector('input'); cb.checked = store.get('v360-demo-texte') === '1';
    cb.onchange = () => { store.set('v360-demo-texte', cb.checked ? '1' : '0'); dlg.querySelector('.dm-host').classList.toggle('dm-text', cb.checked); };
  }
  dlg.querySelector('h3').textContent = TITLES[name];
  ctl && ctl.stop();
  dlg.showModal();
  ctl = mount(dlg.querySelector('.dm-host'), name, { texte: store.get('v360-demo-texte') === '1' });
}
document.addEventListener('click', e => { const b = e.target.closest('[data-demo]'); if (b) open(b.dataset.demo); });

window.Demo = { mount, open, examplePhotos, TITLES, texte: () => store.get('v360-demo-texte') === '1', setTexte: v => store.set('v360-demo-texte', v ? '1' : '0') };
})();
