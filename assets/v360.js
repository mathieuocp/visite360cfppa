/* Visite 360 — code partagé : géométrie, visionneuse WebGL, dessin du plan.
   Utilisé par index.html (visite publique) et editeur.html (éditeur). */
window.V360 = (() => {
  const D = 180 / Math.PI, TAU = Math.PI * 2;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const wrapA = a => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };

  /* T = { photos:[{id,name,sector,x,y}], links:[{a,b,ya,yb}], planA }
     ya = direction (radians, dans l'image A) où l'on voit B ; yb l'inverse. */
  function geo(T) {
    const P = id => T.photos.find(p => p.id === id);
    const placed = p => !!p && p.x != null;
    const bearing = (a, b) => Math.atan2((b.x - a.x) * T.planA, -(b.y - a.y)); // 0 = haut du plan, sens horaire
    function nbrs(p) {
      const out = [];
      for (const l of T.links) {
        if (l.a === p.id) out.push({ q: P(l.b), l, side: 'ya' });
        else if (l.b === p.id) out.push({ q: P(l.a), l, side: 'yb' });
      }
      return out.filter(n => n.q);
    }
    function offset(p) {
      if (!placed(p)) return null;
      if (p.h != null) return p.h;                 // orientée en tournant sa miniature sur le plan
      let s = 0, c = 0, n = 0;
      for (const { q, l, side } of nbrs(p)) {
        const y = l[side];
        if (y == null || !placed(q)) continue;
        const o = bearing(p, q) - y; s += Math.sin(o); c += Math.cos(o); n++;
      }
      return n ? Math.atan2(s, c) : null;
    }
    // où se trouve la voisine n dans la photo p : le clic fait dans la photo d'abord, sinon le plan
    function spotLon(p, n) {
      const y = n.l[n.side]; if (y != null) return y;
      const o = offset(p); return o != null && placed(n.q) ? wrapA(bearing(p, n.q) - o) : null;
    }
    // hauteur du point (radians) : posée dans l'éditeur (la / lb), sinon un peu sous l'horizon
    const LAT0 = -.28, spotLat = n => n.l[n.side === 'ya' ? 'la' : 'lb'] ?? LAT0;
    const spots = p => nbrs(p).map(n => ({ n, q: n.q, lon: spotLon(p, n), lat: spotLat(n), direct: n.l[n.side] != null })).filter(s => s.lon != null);
    // regard en arrivant dans q depuis p : dos à l'endroit d'où l'on vient
    function arrive(p, q) {
      const back = nbrs(q).find(m => m.q.id === p.id), y = back && spotLon(q, back);
      return y != null ? wrapA(y + Math.PI) : null;
    }
    return { P, placed, bearing, nbrs, offset, spotLon, spots, arrive };
  }

  /* Visionneuse. srcOf(photo) renvoie un Blob ou une URL. */
  function makeViewer(srcOf) {
    const el = document.createElement('div'); el.className = 'vw';
    el.innerHTML = '<canvas></canvas><div class="hs"></div><div class="vcap"></div><div class="vmsg"></div>' +
      '<div class="vbtns"><button class="vb" data-z="-1" aria-label="Zoom avant">+</button><button class="vb" data-z="1" aria-label="Zoom arrière">−</button><button class="vb vfs" aria-label="Plein écran">⤢</button></div>';
    const cv = el.querySelector('canvas'), hs = el.querySelector('.hs'), cap = el.querySelector('.vcap'), msg = el.querySelector('.vmsg');
    const gl = cv.getContext('webgl', { antialias: false });
    const st = { auto: 0, yaw: 0, pitch: 0, fov: 80 / D, spots: [], onPick: null, onSpot: null, onView: null, onMove: null, id: null, ok: false };
    let tex, tex2, uRes, uYaw, uPitch, uTh, uYaw2, uPitch2, uTh2, uMix, MAXT = 4096;
    if (gl) {
      const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
      // deux photos à la fois, chacune avec sa caméra : fondu croisé pendant un déplacement (mixv > 0)
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `precision highp float;uniform sampler2D t,t2;uniform vec2 res;uniform float yaw,pitch,th,yaw2,pitch2,th2,mixv;
vec2 uv(vec2 n,float yw,float pt,float tt){vec3 d=normalize(vec3(n.x*tt*res.x/res.y,n.y*tt,1.));
float cp=cos(pt),sp=sin(pt);d=vec3(d.x,d.y*cp+d.z*sp,-d.y*sp+d.z*cp);
float cy=cos(yw),sy=sin(yw);d=vec3(d.x*cy+d.z*sy,d.y,-d.x*sy+d.z*cy);
return vec2(atan(d.x,d.z)/6.2831853+.5,.5-asin(clamp(d.y,-1.,1.))/3.1415927);}
void main(){vec2 n=gl_FragCoord.xy/res*2.-1.;vec4 a=texture2D(t,uv(n,yaw,pitch,th));
if(mixv>0.)a=mix(a,texture2D(t2,uv(n,yaw2,pitch2,th2)),mixv);gl_FragColor=a;}`));
      gl.linkProgram(prog); gl.useProgram(prog);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const U = n => gl.getUniformLocation(prog, n);
      uRes = U('res'); uYaw = U('yaw'); uPitch = U('pitch'); uTh = U('th'); uYaw2 = U('yaw2'); uPitch2 = U('pitch2'); uTh2 = U('th2'); uMix = U('mixv');
      gl.uniform1i(U('t'), 0); gl.uniform1i(U('t2'), 1); gl.uniform1f(uMix, 0);
      const mk = () => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        return x; };
      gl.activeTexture(gl.TEXTURE1); tex2 = mk(); gl.activeTexture(gl.TEXTURE0); tex = mk();
      MAXT = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192);
    } else msg.textContent = 'WebGL n’est pas disponible dans ce navigateur.';

    let raf = 0; const draw = () => { if (!raf) raf = requestAnimationFrame(frame); };
    let last = 0;
    function frame(t) {
      raf = 0;
      if (st.auto && st.ok && !drag && !document.hidden) { // rotation automatique (présentation)
        const dt = last ? Math.min(.05, (t - last) / 1000) : 0; last = t;
        st.yaw = wrapA(st.yaw + st.auto * dt); raf = requestAnimationFrame(frame);
      } else last = 0;
      const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
      const r = Math.min(devicePixelRatio || 1, 2);
      if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
      if (gl && st.ok) {
        gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(uRes, cv.width, cv.height);
        gl.uniform1f(uYaw, st.yaw); gl.uniform1f(uPitch, st.pitch); gl.uniform1f(uTh, Math.tan(st.fov / 2));
        const x = st.x; gl.uniform1f(uMix, x ? x.mix : 0);
        if (x) { gl.uniform1f(uYaw2, x.yaw); gl.uniform1f(uPitch2, x.pitch); gl.uniform1f(uTh2, Math.tan(x.fov / 2)); }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else if (gl) { gl.clearColor(.05, .06, .07, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
      const th = Math.tan(st.fov / 2), asp = W / H, cy = Math.cos(st.yaw), sy = Math.sin(st.yaw), cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
      hs.querySelectorAll('.spot').forEach((e, i) => {
        const s = st.spots[i]; if (!s) return;
        const x = Math.cos(s.lat) * Math.sin(s.lon), y = Math.sin(s.lat), z = Math.cos(s.lat) * Math.cos(s.lon);
        const x1 = x * cy - z * sy, z1 = x * sy + z * cy, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
        if (z2 < .08) { e.style.display = 'none'; return; }
        e.style.display = '';
        e.style.transform = `translate(${((x1 / z2 / (th * asp)) + 1) / 2 * W}px,${(1 - y2 / z2 / th) / 2 * H}px) translate(-50%,-26px)`;
      });
      st.onView && st.onView(st.yaw);
    }
    new ResizeObserver(draw).observe(cv);

    let drag = null; const pts = new Map();
    el.addEventListener('pointerdown', e => {
      if (e.target.closest('.spot,.vbtns,.minimap')) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      drag = pts.size === 1 ? { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false } : null;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        const [c, d] = [...pts.values()], d1 = Math.hypot(c[0] - d[0], c[1] - d[1]);
        if (d0 > 0 && d1 > 0) zoom(d0 / d1); return;
      }
      pts.set(e.pointerId, [e.clientX, e.clientY]); if (!drag) return;
      const k = st.fov / cv.clientHeight;
      st.yaw = wrapA(st.yaw - (e.clientX - drag.x) * k);
      st.pitch = Math.max(-1.45, Math.min(1.45, st.pitch + (e.clientY - drag.y) * k));
      drag.x = e.clientX; drag.y = e.clientY;
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 5) { if (!drag.moved) st.onMove && st.onMove(); drag.moved = true; }
      draw();
    });
    el.addEventListener('pointerup', e => {
      if (!pts.has(e.pointerId)) return; pts.delete(e.pointerId);
      if (drag && !drag.moved && st.ok && st.onPick) { const r = cv.getBoundingClientRect(); st.onPick({ ...pick(e.clientX - r.left, e.clientY - r.top), cx: e.clientX, cy: e.clientY }); }
      drag = null;
    });
    el.addEventListener('pointercancel', e => { pts.delete(e.pointerId); drag = null; });
    const zoom = f => { st.fov = Math.max(30 / D, Math.min(110 / D, st.fov * f)); draw(); };
    el.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(e.deltaY * .001)); }, { passive: false });
    el.querySelector('.vbtns').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.z) { zoom(b.dataset.z === '1' ? 1.2 : 1 / 1.2); return; }
      const t = el.closest('.vslot') || el;
      try { document.fullscreenElement ? document.exitFullscreen() : t.requestFullscreen().catch(() => {}); } catch (_) {}
    });
    // éditeur : un point se glisse (st.onSpotMove) ; un clic sans glisser reste un clic
    let sd = null, swallow = false;
    let onName = false;                 // le clic a commencé sur le nom du point (la capture du pointeur change e.target)
    hs.addEventListener('pointerdown', e => {
      onName = !!e.target.closest('.spot .l');
      const b = e.target.closest('.spot'); if (!b || !st.onSpotMove) return;
      const s = st.spots[+b.dataset.i]; if (!s || s.fixed) return;
      const c = b.querySelector('.c').getBoundingClientRect();
      sd = { b, s, id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: e.clientX - (c.left + c.width / 2), dy: e.clientY - (c.top + c.height / 2), moved: false };
      b.setPointerCapture(e.pointerId); e.preventDefault();
    });
    hs.addEventListener('pointermove', e => {
      if (!sd || e.pointerId !== sd.id) return;
      if (!sd.moved && Math.hypot(e.clientX - sd.sx, e.clientY - sd.sy) < 6) return;
      if (!sd.moved) { sd.moved = true; sd.b.classList.add('drag'); st.onSpotDrag && st.onSpotDrag(sd.s); }
      const r = cv.getBoundingClientRect(), q = pick(e.clientX - sd.dx - r.left, e.clientY - sd.dy - r.top);
      sd.s.lon = q.lon; sd.s.lat = Math.max(-1.3, Math.min(1.3, q.lat)); draw();
    });
    const sdEnd = e => {
      if (!sd || e.pointerId !== sd.id) return; const d = sd; sd = null;
      if (d.moved) { swallow = true; setTimeout(() => swallow = false, 0); d.b.classList.remove('drag'); if (e.type === 'pointerup') st.onSpotMove(d.s, { lon: d.s.lon, lat: d.s.lat }); }
    };
    hs.addEventListener('pointerup', sdEnd); hs.addEventListener('pointercancel', sdEnd);
    hs.addEventListener('click', e => { const b = e.target.closest('.spot'); if (swallow) { swallow = false; return; } if (b && st.onSpot) st.onSpot(st.spots[+b.dataset.i], b, onName || !!e.target.closest('.l')); });
    function pick(px, py) {
      const W = cv.clientWidth, H = cv.clientHeight, th = Math.tan(st.fov / 2);
      let x = (px / W * 2 - 1) * th * W / H, y = (1 - py / H * 2) * th, z = 1;
      const n = Math.hypot(x, y, z); x /= n; y /= n; z /= n;
      const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch); [y, z] = [y * cp + z * sp, -y * sp + z * cp];
      const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw); [x, z] = [x * cy + z * sy, -x * sy + z * cy];
      return { lon: Math.atan2(x, z), lat: Math.asin(Math.max(-1, Math.min(1, y))) };
    }

    // Les 4 dernières images décodées restent en mémoire.
    const cache = new Map(), pending = new Map();
    function source(p) {
      if (cache.has(p.id)) { const c = cache.get(p.id); cache.delete(p.id); cache.set(p.id, c); return Promise.resolve(c); }
      if (pending.has(p.id)) return pending.get(p.id);
      const job = (async () => {
        const s = srcOf(p), url = s instanceof Blob ? URL.createObjectURL(s) : s;
        try {
          const img = new Image(); img.src = url; await img.decode();
          // 5792 × 2896 reste sous la limite de 16,7 Mpx des canevas de Safari avant iOS 18 (au-delà, l'image ne s'affiche pas)
          const w = Math.min(img.naturalWidth, MAXT, 5792), h = Math.min(Math.round(w / 2), MAXT);
          const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
          cache.set(p.id, c); if (cache.size > 4) cache.delete(cache.keys().next().value);
          return c;
        } finally { if (s instanceof Blob) URL.revokeObjectURL(url); pending.delete(p.id); }
      })();
      pending.set(p.id, job); return job;
    }
    let token = 0;
    const capHTML = p => `${esc(p.name)}<small>${esc(p.sector)}</small>`;
    async function show(p, yaw) {
      const my = ++token;
      if (!p) { st.ok = false; st.id = null; cap.innerHTML = ''; msg.textContent = 'Aucune photo à afficher.'; setSpots([]); draw(); return; }
      cap.innerHTML = capHTML(p);
      if (st.id === p.id && st.ok) { if (yaw != null) { st.yaw = yaw; draw(); } return; }
      el.classList.add('fade'); msg.textContent = 'Chargement…';
      try {
        const c = await source(p); if (my !== token) return;
        if (gl) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); }
        st.ok = !!gl; st.id = p.id; st.yaw = yaw ?? 0; st.pitch = 0; msg.textContent = ''; draw();
        requestAnimationFrame(() => el.classList.remove('fade'));
      } catch (e) { if (my === token) { msg.textContent = 'Impossible de lire cette image.'; el.classList.remove('fade'); } }
    }
    /* déplacement vers la photo p : la photo de départ avance (zoom) pendant que la photo d'arrivée apparaît
       en fondu croisé ; celle-ci arrive un peu de loin et finit son approche. yaw2 = regard à l'arrivée. */
    async function cross(p, { yaw2 = 0, pitch2 = 0, dur = 1500, zoomA = .6, zoomB = 1.3, fovEnd = st.fov } = {}) {
      if (!gl || !st.ok) { await show(p, yaw2); st.pitch = pitch2; st.fov = fovEnd; draw(); return; }
      const my = ++token; let c;
      try { c = await source(p); } catch (e) { if (my === token) msg.textContent = 'Impossible de lire cette image.'; return; }
      if (my !== token) return;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.activeTexture(gl.TEXTURE0);
      setSpots([]); cap.innerHTML = capHTML(p);
      const fA = st.fov, pA = st.pitch, auto = st.auto; st.auto = 0;
      const eIn = u => u * u, eOut = u => 1 - (1 - u) * (1 - u), sm = (a, b, u) => { const v = Math.max(0, Math.min(1, (u - a) / (b - a))); return v * v * (3 - 2 * v); };
      st.x = { yaw: yaw2, pitch: pitch2, fov: fovEnd * zoomB, mix: .001 };
      // la carte graphique reçoit la grande photo au premier dessin : on la dessine une fois, puis on attend deux images
      frame(performance.now()); gl.finish();
      await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
      // le temps avance d'au plus 40 ms par image : un ralentissement ne saute pas l'animation
      let el = 0, prev = performance.now();
      await new Promise(ok => { const fr = t => {
        if (my !== token) return ok();
        el += Math.max(0, Math.min(40, t - prev)); prev = t;
        const u = Math.min(1, el / dur);
        st.fov = fA * (1 - (1 - zoomA) * eIn(u)); st.pitch = pA * (1 - u);            // on avance dans la photo de départ
        st.x.fov = fovEnd * (zoomB + (1 - zoomB) * eOut(u));                            // et on finit l'approche dans la photo d'arrivée
        st.x.mix = sm(.12, .85, u); frame(t);
        u < 1 ? requestAnimationFrame(fr) : ok(); }; requestAnimationFrame(fr); });
      st.x = null; st.auto = auto;
      if (my !== token) return;
      [tex, tex2] = [tex2, tex];                                                       // la photo d'arrivée devient la photo courante
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex2); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      st.id = p.id; st.ok = true; st.yaw = yaw2; st.pitch = pitch2; st.fov = fovEnd; msg.textContent = ''; draw();
    }
    function setSpots(list) {
      st.spots = list;
      hs.innerHTML = list.map((s, i) => `<button class="spot${s.ghost ? ' ghost' : ''}${s.cls ? ' ' + s.cls : ''}" data-i="${i}" title="${esc(s.label)}"><span class="c"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 15l7-7 7 7"/></svg></span><span class="l">${esc(s.label)}</span></button>`).join('');
      draw();
    }
    return { el, st, show, cross, setSpots, draw, snapshot: () => { frame(performance.now()); const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; try { c.getContext('2d').drawImage(cv, 0, 0); } catch (_) {} return c; },
      prefetch: p => p && source(p).catch(() => {}), turn: d => { st.yaw = wrapA(st.yaw + d); draw(); }, zoom, forget: id => cache.delete(id),
      pickAt: (x, y) => { const r = cv.getBoundingClientRect(); return pick(x - r.left, y - r.top); },
      mount: slot => { if (el.parentNode !== slot) slot.prepend(el); draw(); } };
  }

  /* Plan : points, liens, cône de vision. */
  function planHTML(box, T, planURL, { sel, from, nb = [], cone = null } = {}) {
    const g = geo(T);
    box.style.aspectRatio = T.planA; box.classList.toggle('img', !!planURL);
    box.style.backgroundImage = planURL ? `url("${planURL}")` : '';
    const lines = T.links.map(l => {
      const a = g.P(l.a), b = g.P(l.b); if (!g.placed(a) || !g.placed(b)) return '';
      return `<line class="${l.ya != null || l.yb != null ? 'ok' : ''}" x1="${a.x * 100}" y1="${a.y * 100}" x2="${b.x * 100}" y2="${b.y * 100}" vector-effect="non-scaling-stroke"/>`;
    }).join('');
    const sp = g.P(sel);
    // croquis du lieu : traits dessinés sur le quadrillé (murs, passages, escaliers)
    const sk = (T.sketch || []).map(st => `<polyline class="sk" points="${st.map(q => `${q.x * 100},${q.y * 100}`).join(' ')}" vector-effect="non-scaling-stroke"/>`).join('');
    box.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${sk}${lines}</svg>` +
      (cone != null && g.placed(sp) ? `<div class="cone" style="left:${sp.x * 100}%;top:${sp.y * 100}%;transform:rotate(${cone * D}deg)"></div>` : '') +
      T.photos.filter(g.placed).map(p => `<button class="dot${p.id === sel ? ' sel' : ''}${p.id === from ? ' from' : ''}${nb.includes(p.id) ? ' nb' : ''}" data-id="${esc(p.id)}" style="left:${p.x * 100}%;top:${p.y * 100}%" title="${esc(p.name)}"><span>${esc(p.name)}</span></button>`).join('');
  }
  const setCone = (box, a) => { const c = box.querySelector('.cone'); if (c) c.style.transform = `rotate(${a * D}deg)`; };

  /* Groupes (secteurs) dans l'ordre des photos. */
  function groups(list) {
    const m = new Map();
    for (const p of list) { if (!m.has(p.sector)) m.set(p.sector, []); m.get(p.sector).push(p); }
    return [...m.entries()];
  }

  return { D, TAU, esc, wrapA, geo, makeViewer, planHTML, setCone, groups };
})();
