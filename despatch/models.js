'use strict';
/* Despatch Planner: 3D models of trucks and machines, drawn from simple solids (no outside model files).
   Trucks: x runs from the cabin end (0) to the tail (t.L), the cabin sits at negative x, y is up from the road, z runs across 0..t.W.
   Machines: drawn in a box L x H x W starting at 0,0,0, with the operator side at z = W. Every part stays inside that box. */
const MODELS = (() => {
  const T3 = () => window.THREE, geo = new Map(), mats = new Map();
  const lin = h => new (T3().Color)(h).convertSRGBToLinear();
  function mat(hex, o) {                                   /* shared materials: colour, roughness, metalness, extras */
    const k = hex + JSON.stringify(o || {}); let m = mats.get(k);
    if (!m) { m = new (T3().MeshStandardMaterial)(Object.assign({ color: lin(hex), roughness: 0.55, metalness: 0.05 }, o || {})); m.userData.keep = true; mats.set(k, m); }
    return m;
  }
  const STEEL = () => mat('#C9CED6', { roughness: 0.28, metalness: 0.85 }), DARK = () => mat('#2A2F38', { roughness: 0.7 }), CAST = () => mat('#59616E', { roughness: 0.6, metalness: 0.2 }),
    BLACK = () => mat('#14171C', { roughness: 0.85 }), GREY = () => mat('#D9DDE3', { roughness: 0.5 }), GLASS = () => mat('#1B2A3D', { roughness: 0.08, metalness: 0.6 }), RED = () => mat('#C8202A'), YEL = () => mat('#F2B705'),
    WHITE = () => mat('#F1F3F6', { roughness: 0.4 }), SCREEN = () => mat('#1C6FD1', { roughness: 0.3, emissive: 0x0a2f66 }), LAMP = () => mat('#FFFFFF', { roughness: 0.1, emissive: 0x777777 }), AMBER = () => mat('#FF9A1F', { emissive: 0x552200 }), TAIL = () => mat('#D31F1F', { emissive: 0x440000 });
  const paintOf = (hex, k) => { const c = new (T3().Color)(hex); if (k < 1) c.multiplyScalar(k); else if (k > 1) c.lerp(new (T3().Color)('#fff'), k - 1); return mat('#' + c.getHexString(), { roughness: 0.42, metalness: 0.08 }); };
  function add(g, gm, m) { const o = new (T3().Mesh)(gm, m); o.castShadow = o.receiveShadow = true; g.add(o); return o; }
  /* block with softened edges */
  function B(g, x0, x1, y0, y1, z0, z1, m, r) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, b = Math.min(r === undefined ? 0.02 : r, w / 3, h / 3, d / 3); let gm;
    if (b < 0.004) gm = new (T3().BoxGeometry)(w, h, d);
    else { const s = new (T3().Shape)(), X = w / 2 - b, Y = h / 2 - b; s.moveTo(-X, -Y); s.lineTo(X, -Y); s.lineTo(X, Y); s.lineTo(-X, Y); s.lineTo(-X, -Y);
      gm = new (T3().ExtrudeGeometry)(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 1 }); gm.translate(0, 0, -(d / 2 - b)); }
    const o = add(g, gm, m); o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return o;
  }
  /* cylinder along an axis, centred at x,y,z */
  function C(g, ax, x, y, z, r, len, m, r2, seg) { const o = add(g, new (T3().CylinderGeometry)(r2 === undefined ? r : r2, r, len, seg || 24), m); if (ax === 'x') o.rotation.z = Math.PI / 2; else if (ax === 'z') o.rotation.x = Math.PI / 2; o.position.set(x, y, z); return o; }
  /* side profile in x,y pushed out across z */
  function P(g, pts, z0, z1, m, b) {
    let s = pts; if (Array.isArray(pts)) { s = new (T3().Shape)(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); }
    b = b === undefined ? 0.02 : b; const gm = new (T3().ExtrudeGeometry)(s, { depth: Math.max(0.002, z1 - z0 - 2 * b), bevelEnabled: b > 0, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 2, curveSegments: 14 });
    const o = add(g, gm, m); o.position.z = z0 + b; return o;
  }
  function wheelHand(g, ax, x, y, z, r, m) { const o = add(g, new (T3().TorusGeometry)(r, r * 0.13, 8, 22), m || STEEL()); if (ax === 'x') o.rotation.y = Math.PI / 2; o.position.set(x, y, z); C(g, ax, x, y, z, r * 0.22, r * 0.5, m || STEEL()); const s = C(g, 'x', x, y, z, r * 0.07, r * 2, m || STEEL(), undefined, 8); if (ax === 'x') { s.rotation.set(Math.PI / 2, 0, 0); } }
  function tex(key, w, h, fn, rx, ry) {
    let t = geo.get(key); if (!t) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); t = c; geo.set(key, t); }
    const x = new (T3().CanvasTexture)(t); x.wrapS = x.wrapT = T3().RepeatWrapping; x.repeat.set(rx, ry); x.encoding = T3().sRGBEncoding; x.anisotropy = 4; return x;
  }
  const wood = c => { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 8; i++) { const l = 50 + rnd() * 9; c.fillStyle = `hsl(31,33%,${l}%)`; c.fillRect(0, i * 32, 256, 32); for (let k = 0; k < 14; k++) { c.strokeStyle = `rgba(70,42,18,${0.05 + rnd() * 0.12})`; const y = i * 32 + rnd() * 30; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(80, y + rnd() * 5 - 2, 170, y + rnd() * 5 - 2, 256, y); c.stroke(); } c.fillStyle = 'rgba(35,20,8,.75)'; c.fillRect(0, i * 32, 256, 2); } };
  const chequer = c => { c.fillStyle = '#8A919C'; c.fillRect(0, 0, 128, 128); c.lineWidth = 5; c.lineCap = 'round'; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const X = x * 32 + 16, Y = y * 32 + 16, d = (x + y) % 2 ? 9 : -9; c.strokeStyle = 'rgba(35,40,48,.45)'; c.beginPath(); c.moveTo(X - 9, Y - d + 1.5); c.lineTo(X + 9, Y + d + 1.5); c.stroke(); c.strokeStyle = '#B4BAC4'; c.beginPath(); c.moveTo(X - 9, Y - d); c.lineTo(X + 9, Y + d); c.stroke(); } };

  /* ---------- truck parts ---------- */
  function wheel(g, x, zIn, side, r, w) {                  /* side: +1 outer face looks to +z, -1 to -z */
    const k = 'tyre' + r.toFixed(3) + w.toFixed(3); let gm = geo.get(k);
    if (!gm) { const V = T3().Vector2, h = w / 2, i = r * 0.6; gm = new (T3().LatheGeometry)([new V(i, -h * 0.8), new V(r * 0.86, -h), new V(r * 0.97, -h * 0.82), new V(r, -h * 0.55), new V(r, -h * 0.12), new V(r * 0.97, -h * 0.08), new V(r * 0.97, h * 0.08), new V(r, h * 0.12), new V(r, h * 0.55), new V(r * 0.97, h * 0.82), new V(r * 0.86, h), new V(i, h * 0.8)], 30); gm.userData = { keep: true }; geo.set(k, gm); }
    const z = zIn + side * w / 2, o = add(g, gm, mat('#1B1D21', { roughness: 0.95, side: 2 })); o.rotation.x = Math.PI / 2; o.position.set(x, r, z);
    const f = z + side * w * 0.28, rim = mat('#D3D7DD', { roughness: 0.35, metalness: 0.55 });
    C(g, 'z', x, r, f, r * 0.62, w * 0.18, rim); C(g, 'z', x, r, f + side * w * 0.1, r * 0.42, 0.02, mat('#8E959F', { roughness: 0.5, metalness: 0.5 })); C(g, 'z', x, r, f + side * w * 0.16, r * 0.2, w * 0.2, rim);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; C(g, 'z', x + Math.cos(a) * r * 0.31, r + Math.sin(a) * r * 0.31, f + side * w * 0.14, r * 0.045, 0.03, CAST(), undefined, 6); }
  }
  function axle(g, x, W, r, dual) {
    const w = Math.max(0.15, r * 0.52), n = dual ? 2 : 1;
    for (let i = 0; i < n; i++) { wheel(g, x, W - 0.03 - i * (w + 0.03) - w, 1, r, w); wheel(g, x, 0.03 + i * (w + 0.03) + w, -1, r, w); }
    C(g, 'z', x, r, W / 2, r * 0.16, W * 0.8, DARK()); if (dual) C(g, 'z', x, r, W / 2, r * 0.36, r * 0.5, DARK());
  }
  function guard(g, x, W, r, top) {                        /* mudguard over a rear wheel, only where the deck leaves room */
    const w = r * 1.2; if (top < r * 2 + 0.05) return; [[0.02, w], [W - w, W - 0.02]].forEach(z => { B(g, x + r * 1.08, x + r * 1.12, r * 0.5, Math.min(top, r * 1.9), z[0], z[1], BLACK(), 0); });
  }
  function cabin(g, xr, len, yb, yt, W, cw, wx, wr, o) {
    o = o || {}; const z0 = (W - cw) / 2, z1 = z0 + cw, x0 = xr - len, S = T3().Shape, body = mat(o.col || '#F4F5F7', { roughness: 0.28, metalness: 0.08 }), h = yt - yb;
    const bon = o.bonnet, yw = yb + h * (bon ? 0.5 : 0.46), wsB = bon ? x0 + len * 0.42 : x0 + 0.02, wsT = wsB + (bon ? 0.42 : Math.min(0.2, len * 0.14)), s = new S(), R = wr * 1.2;
    /* outline with a real wheel arch */
    s.moveTo(xr, yb); s.lineTo(xr, yt - 0.03); s.lineTo(xr - 0.05, yt); s.lineTo(wsT + 0.12, yt); s.quadraticCurveTo(wsT + 0.02, yt, wsT, yt - 0.07); s.lineTo(wsB, yw);
    if (bon) { s.lineTo(x0 + 0.12, yw - 0.1); s.quadraticCurveTo(x0 + 0.01, yw - 0.13, x0, yw - 0.26); }
    s.lineTo(x0, yb);
    const dy = wr - yb, half = R > Math.abs(dy) ? Math.sqrt(R * R - dy * dy) : 0;
    if (half && wx - half > x0 + 0.05 && wx + half < xr) { s.lineTo(wx - half, yb); s.absarc(wx, wr, R, Math.PI - Math.asin(-dy / R) , Math.asin(-dy / R), true); }
    s.lineTo(xr, yb); P(g, s, z0, z1, body, 0.035);
    B(g, wx - R, Math.min(xr, wx + R), Math.max(yb, wr), wr + R * 0.98, z0 + 0.3, z1 - 0.3, BLACK(), 0);
    /* windscreen, following the slope */
    const n = 0.012, ws = [[wsB + (wsT - wsB) * 0.08 - n, yw + (yt - yw) * 0.08], [wsT - (wsT - wsB) * 0.06 - n, yt - 0.12], [wsT - (wsT - wsB) * 0.06 + 0.03, yt - 0.12], [wsB + (wsT - wsB) * 0.08 + 0.03, yw + (yt - yw) * 0.08]];
    P(g, ws, z0 + 0.09, z1 - 0.09, GLASS(), 0);
    /* side windows, door lines, handle, on both sides */
    const dB = wsB + 0.12, dE = Math.min(xr - 0.1, wsB + Math.max(0.75, (xr - wsB) * 0.62)), slope = (wsT - wsB) / (yt - yw), wy0 = yw + 0.03, wy1 = yt - 0.14;
    [[z1 - 0.008, z1 + 0.006], [z0 - 0.006, z0 + 0.008]].forEach(z => {
      P(g, [[dB + 0.03, wy0], [dB + 0.03 + slope * (wy1 - wy0), wy1], [dE - 0.05, wy1], [dE - 0.05, wy0]], z[0], z[1], GLASS(), 0);
      const ln = mat('#7C8592'), top = wr + R + 0.02; [[dE, dE + 0.012, top, yt - 0.09], [dB - 0.012, dB, top, yw]].forEach(q => { if (q[3] > q[2]) B(g, q[0], q[1], q[2], q[3], z[0], z[1], ln, 0); });
      B(g, dE - 0.22, dE - 0.08, yw - 0.12, yw - 0.085, z[0] - 0.012, z[1] + 0.012, BLACK(), 0);
      B(g, x0 + (bon ? 0.3 : 0.06), xr - 0.04, yw - 0.2, yw - 0.13, z[0], z[1], mat('#1D4E9E'), 0); B(g, x0 + (bon ? 0.3 : 0.06), xr - 0.04, yw - 0.235, yw - 0.215, z[0], z[1], RED(), 0);
    });
    /* face: grille, lamps, bumper, plate, wipers, mirrors */
    const fy = bon ? yw - 0.3 : yw - 0.1, gy = yb + (fy - yb) * 0.42; const face = x0 - 0.02;
    B(g, face, x0 + 0.02, gy, fy, z0 + cw * 0.2, z1 - cw * 0.2, BLACK(), 0.01);
    for (let i = 1; i < 4; i++) { const y = gy + (fy - gy) * i / 4; B(g, face - 0.012, x0, y - 0.012, y + 0.012, z0 + cw * 0.22, z1 - cw * 0.22, STEEL(), 0); }
    B(g, x0 - 0.09, x0 + 0.16, yb - 0.05, yb + 0.16, z0 - 0.01, z1 + 0.01, o.big ? body : DARK(), 0.03);
    [[z0 + 0.05, z0 + cw * 0.17], [z1 - cw * 0.17, z1 - 0.05]].forEach((z, i) => { B(g, x0 - 0.03, x0 + 0.03, yb + 0.2, yb + 0.36, z[0], z[1], LAMP(), 0.02); B(g, x0 - 0.028, x0 + 0.03, yb + 0.375, yb + 0.42, z[0], z[1], AMBER(), 0.01); const zc = (z[0] + z[1]) / 2; C(g, 'x', x0 - 0.09, yb + 0.05, zc, 0.045, 0.02, LAMP()); });
    B(g, x0 - 0.1, x0 - 0.085, yb, yb + 0.1, W / 2 - 0.22, W / 2 + 0.22, YEL(), 0);
    [-0.25, 0.25].forEach(k => { const w = B(g, 0, 0.012, 0, (yt - yw) * 0.42, -0.008, 0.008, BLACK(), 0); w.position.set(wsB + 0.02, yw + (yt - yw) * 0.26, W / 2 + k * cw); w.rotation.z = -slope * 0.9; w.rotation.x = 0.7; });
    [[z1, 1], [z0, -1]].forEach(q => { const mx = wsB + 0.05, my = yw + (yt - yw) * 0.42; const a = q[0], b2 = a + q[1] * 0.13; B(g, mx - 0.012, mx + 0.012, my + 0.13, my + 0.155, Math.min(a, b2), Math.max(a, b2), BLACK(), 0); B(g, mx - 0.03, mx + 0.03, my - 0.13, my + 0.17, Math.min(b2, b2 + q[1] * 0.1), Math.max(b2, b2 + q[1] * 0.1), BLACK(), 0.015); });
    if (o.big) { B(g, wsT - 0.1, wsT + 0.16, yt - 0.04, yt + 0.02, z0 + 0.12, z1 - 0.12, BLACK(), 0.01); [-0.35, 0, 0.35].forEach(k => C(g, 'x', wsT + 0.04, yt + 0.045, W / 2 + k * cw, 0.03, 0.06, AMBER())); [z0 + 0.0, z1 - 0.06].forEach(z => B(g, dB, dE - 0.1, yb - 0.12, yb - 0.08, z, z + 0.06, STEEL(), 0)); }
    if (o.fairing) P(g, [[wsT + 0.25, yt], [xr - 0.1, yt], [xr - 0.1, yt + 0.42], [xr - 0.3, yt + 0.42]], z0 + 0.2, z1 - 0.2, body, 0.03);
  }
  function chassis(g, x0, x1, y0, y1, W, col) { const m = mat(col || '#30353E', { roughness: 0.65 }), a = Math.min(0.43, W * 0.24); [W / 2 - a, W / 2 + a - 0.09].forEach(z => B(g, x0, x1, y0, y1, z, z + 0.09, m, 0.01)); for (let x = x0 + 0.5; x < x1 - 0.1; x += 1.2) B(g, x, x + 0.09, y0 + 0.02, y1 - 0.02, W / 2 - a, W / 2 + a, m, 0); }
  function deck(g, L, W, d, steel) {
    const m = new (T3().MeshStandardMaterial)({ map: steel ? tex('chq', 128, 128, chequer, L * 2.2, W * 2.2) : tex('wood', 256, 256, wood, L / 1.6, W / 1.1), roughness: steel ? 0.5 : 0.85, metalness: steel ? 0.35 : 0 });
    B(g, 0, L, d - 0.11, d - 0.012, 0, W, mat(steel ? '#3A404A' : '#39404B'), 0.012); B(g, 0.02, L - 0.02, d - 0.03, d, 0.02, W - 0.02, m, 0);
    for (let x = 0.4; x < L; x += 0.8) B(g, x, x + 0.06, d - 0.17, d - 0.11, 0.04, W - 0.04, DARK(), 0);
    const pts = []; for (let x = 1; x < L - 0.01; x++) pts.push(x, d + 0.006, 0.02, x, d + 0.006, W - 0.02); const lg = new (T3().BufferGeometry)(); lg.setAttribute('position', new (T3().Float32BufferAttribute)(pts, 3));
    const l = new (T3().LineSegments)(lg, new (T3().LineBasicMaterial)({ color: 0xffffff, transparent: true, opacity: 0.38 })); g.add(l);
  }
  function tailEnd(g, L, W, d) { const y = Math.max(0.35, d - 0.36); B(g, L - 0.12, L - 0.04, y - 0.05, y + 0.07, 0.06, W - 0.06, mat('#3A404A'), 0.01); [0.1, W - 0.34].forEach((z, i) => { B(g, L - 0.05, L - 0.015, y - 0.03, y + 0.05, z + (i ? 0.1 : 0), z + (i ? 0.24 : 0.14), TAIL(), 0.005); B(g, L - 0.05, L - 0.015, y - 0.03, y + 0.05, z + (i ? 0 : 0.15), z + (i ? 0.09 : 0.24), AMBER(), 0.005); }); B(g, L - 0.04, L - 0.02, y - 0.04, y + 0.06, W / 2 - 0.2, W / 2 + 0.2, YEL(), 0); for (let z = 0.08; z < W - 0.2; z += 0.5) B(g, L - 0.003, L + 0.006, d - 0.085, d - 0.035, z, z + 0.25, RED(), 0); }
  /* open body: steel dropsides with ribs; heavier trucks get a taller front board */
  function sides(g, t, hb) {
    const L = t.L, W = t.W, d = t.deck, sh = Math.min(t.side || 0, 0.42), m = mat('#3B4C66', { roughness: 0.45, metalness: 0.2 }), rb = mat('#2A374C', { roughness: 0.5 }), w = 0.03;
    B(g, -0.05, 0, d - 0.1, d + hb, 0, W, m, 0.01); for (let i = 1; i < 6; i++) B(g, -0.075, -0.05, d, d + hb, W * i / 6 - 0.025, W * i / 6 + 0.025, rb, 0); B(g, -0.07, 0.015, d + hb - 0.05, d + hb + 0.02, 0, W, rb, 0.01);
    if (sh <= 0) return;
    [[W, W + w, W + w, W + w + 0.025], [-w, 0, -w - 0.025, -w]].forEach(z => { B(g, 0, L, d - 0.02, d + sh, z[0], z[1], m, 0.006); const n = Math.max(3, Math.round(L / 0.75)); for (let i = 0; i <= n; i++) { const x = Math.min(L - 0.05, L * i / n); B(g, x, x + 0.05, d - 0.06, d + sh, z[2], z[3], rb, 0); } B(g, 0, L, d + sh - 0.04, d + sh + 0.012, z[0] - 0.006, z[1] + 0.006, rb, 0.004); });
    B(g, L, L + w, d - 0.02, d + sh, 0, W, m, 0.006); for (let i = 0; i <= 4; i++) { const z = (W - 0.05) * i / 4; B(g, L + w, L + w + 0.025, d - 0.06, d + sh, z, z + 0.05, rb, 0); }
  }
  /* closed body: walls show only from their inner face, so you always look in through the near side */
  function container(g, t) {
    const L = t.L, W = t.W, d = t.deck, h = t.inH, THREE = T3();
    const wall = (len, m) => { const p = 0.3, a = 0.035, xs = []; for (let x = 0; x < len; x += p) xs.push([x, 0], [x + p * 0.32, 0], [x + p * 0.5, a], [x + p * 0.82, a]); const u = xs.filter(q => q[0] < len); u.push([len, 0]); const v = []; for (let i = 0; i < u.length - 1; i++) { const q = u[i], r = u[i + 1]; v.push(q[0], 0, q[1], r[0], 0, r[1], r[0], h, r[1], q[0], 0, q[1], r[0], h, r[1], q[0], h, q[1]); } const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); gm.computeVertexNormals(); const o = new THREE.Mesh(gm, m); o.receiveShadow = true; g.add(o); return o; };
    const m = new THREE.MeshStandardMaterial({ color: lin('#A9B4C4'), roughness: 0.55, metalness: 0.1, side: THREE.BackSide });
    wall(L, m).position.set(0, d, W); const b = wall(L, m); b.rotation.y = Math.PI; b.position.set(L, d, 0); const f = wall(W, m); f.rotation.y = -Math.PI / 2; f.position.set(0, d, 0);
    const F = mat('#3B4C66', { roughness: 0.4, metalness: 0.25 }), e = 0.07; [[-e, 0], [L - e, L]].forEach(x => [[-e, 0], [W, W + e]].forEach(z => B(g, x[0], x[1], d - 0.08, d + h + e, z[0], z[1], F, 0.012)));
    [d - 0.1, d + h].forEach(y => { [[-e, 0], [W, W + e]].forEach(z => B(g, 0, L, y, y + e, z[0], z[1], F, 0.012)); [[-e, 0], [L - e, L]].forEach(x => B(g, x[0], x[1], y, y + e, 0, W, F, 0.012)); });
    /* rear doors, folded open along the sides */
    [[W + e, 1], [-e, -1]].forEach(q => { const z = [q[0], q[0] + q[1] * 0.05].sort((a, c) => a - c); B(g, L, L + W / 2, d, d + h, z[0], z[1], mat('#8C98AA', { roughness: 0.4, metalness: 0.2 }), 0.01); [0.3, 0.7].forEach(k => C(g, 'y', L + W / 2 * k, d + h / 2, q[0] + q[1] * 0.075, 0.018, h * 0.94, STEEL())); });
  }
  const SPEC = { mini: [1.15, 1.85, 0.26], pickup: [2.15, 1.9, 0.34], lcv: [1.65, 2.35, 0.4], truck: [1.95, 2.75, 0.5], container: [1.95, 2.8, 0.5], trailer: [2.25, 2.95, 0.52] };
  function truck(g, t) {
    const d = t.deck, L = t.L, W = t.W, vis = t.vis || t.cat, sp = SPEC[vis] || SPEC.truck, cl = sp[0], cw = Math.min(vis === 'mini' || vis === 'pickup' ? W + 0.04 : W + 0.02, 2.45), wr = Math.min(sp[2], (d - 0.19) / 2), rear = t.rear || 1, dual = vis !== 'mini' && vis !== 'pickup';
    deck(g, L, W, d, t.cat === 'trailer' || vis === 'mini' || vis === 'pickup');
    if (t.cat === 'trailer') {
      const tr = 0.5, off = t.low ? -3.1 : 0, k = new (T3().Group)(); g.add(k); k.position.z = (W - 2.45) / 2;
      cabin(k, off - 0.4, sp[0], 0.62, sp[1], 2.45, 2.45, off - 1.72, tr, { big: true, stripe: true, fairing: true });
      chassis(k, off - 2.3, off + 2.1, 0.62, 0.9, 2.45); axle(k, off - 1.72, 2.45, tr, false); [0.4, 1.55].forEach(x => { axle(k, off + x, 2.45, tr, true); if (t.low) guard(k, off + x, 2.45, tr, 1.25); });
      C(k, 'x', off - 0.75 + 0.55, 0.62, 2.2, 0.24, 0.6, STEEL()); C(k, 'x', off - 0.2, 0.62, 0.25, 0.24, 0.6, STEEL()); C(k, 'y', off + 0.95, t.low ? 1.02 : Math.min(d - 0.24, 1.0), 1.22, 0.45, 0.1, CAST()); C(k, 'y', off - 0.28, 1.9, 2.2, 0.05, 2.2, STEEL());
      const R = mat('#C8202A', { roughness: 0.45 });
      if (t.low) { P(g, [[-3.2, 1.12], [-3.2, 1.36], [-0.35, 1.36], [0, d], [0, d - 0.3], [-0.5, 1.12]], W / 2 - 0.62, W / 2 + 0.62, R, 0.02); B(g, -3.15, -0.45, 1.34, 1.4, 0.15, W - 0.15, mat('#8A919C', { roughness: 0.5, metalness: 0.3 }), 0.01); }
      const y0 = Math.max(0.28, d - 0.42), a = 0.5; [W / 2 - a, W / 2 + a - 0.12].forEach(z => P(g, t.low ? [[0, y0], [0, d - 0.1], [L - 0.15, d - 0.1], [L - 0.15, y0 + 0.06]] : [[0.1, d - 0.24], [0.1, d - 0.1], [L - 0.15, d - 0.1], [L - 0.15, y0 + 0.12], [2.9, y0], [2.4, d - 0.24]], z, z + 0.12, R, 0.01));
      [[0, 0.03], [W - 0.03, W]].forEach(z => { B(g, 0, L, d - 0.13, d - 0.02, z[0], z[1], R, 0.005); for (let x = 0.3; x < L - 0.3; x += 1.5) B(g, x, x + 0.35, d - 0.1, d - 0.05, z[0] - 0.004, z[1] + 0.004, YEL(), 0); });
      if (!t.low) [0.35, W - 0.5].forEach(z => { B(g, 3.1, 3.24, 0.35, d - 0.15, z, z + 0.14, CAST(), 0.01); B(g, 3.02, 3.32, 0.28, 0.34, z - 0.06, z + 0.2, CAST(), 0.01); });
      for (let i = 0; i < rear; i++) axle(g, L - 1.1 - i * (wr * 2 + 0.24), W, wr, true);
    } else {
      const big = vis === 'truck' || vis === 'container', yb = big ? 0.6 : vis === 'lcv' ? 0.48 : 0.36, fx = -0.1 - cl * (vis === 'pickup' ? 0.74 : vis === 'mini' ? 0.6 : 0.58), top = Math.max(sp[1], d + 0.95);
      cabin(g, -0.1, cl, yb, top, W, cw, fx, wr, { bonnet: vis === 'pickup', big, stripe: big || vis === 'lcv' });
      const c0 = Math.max(wr, d - 0.4), c1 = d - 0.16; chassis(g, -cl * 0.8, L - 0.15, Math.min(c0, c1 - 0.08), c1, W); axle(g, fx, cw, wr, false);
      if (t.front === 2) axle(g, 0.75, W, wr, false);
      const rx = L * (rear > 1 ? 0.86 : 0.74); for (let i = 0; i < rear; i++) axle(g, rx - i * (wr * 2 + 0.22), W, wr, dual); guard(g, rx, W, wr, d - 0.12);
      if (dual) { const tx = t.front === 2 ? 1.95 : 0.75, y = Math.max(0.42, d - 0.52); C(g, 'x', tx, y, W - 0.27, 0.2, 0.75, STEEL()); [-0.2, 0.2].forEach(k => C(g, 'x', tx + k, y, W - 0.27, 0.207, 0.04, BLACK())); B(g, tx - 0.3, tx + 0.3, y - 0.18, y + 0.18, 0.08, 0.42, DARK(), 0.02); const e = rx - (rear - 1) * (wr * 2 + 0.22) - wr - 0.15; if (e > tx + 0.7) [0.03, W - 0.07].forEach(z => [0.42, 0.62].forEach(yy => B(g, tx + 0.5, e, yy, yy + 0.07, z, z + 0.04, mat('#9AA1AC', { metalness: 0.4 }), 0.005))); }
      if (t.closed) container(g, t); else sides(g, t, Math.max(t.side || 0, dual ? 0.85 : 0.42));
    }
    tailEnd(g, L, W, d);
  }

  /* ---------- machine parts ---------- */
  const panel = (g, x, y, z, w, h) => { B(g, x, x + w, y, y + h, z - 0.05, z - 0.006, mat('#E7EAEE', { roughness: 0.4 }), 0.008); B(g, x + w * 0.12, x + w * 0.88, y + h * 0.48, y + h * 0.9, z - 0.01, z - 0.003, SCREEN(), 0); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) B(g, x + w * (0.16 + i * 0.18), x + w * (0.27 + i * 0.18), y + h * (0.12 + j * 0.15), y + h * (0.21 + j * 0.15), z - 0.008, z - 0.001, i === 3 && !j ? RED() : DARK(), 0); };
  const plate = (g, x0, x1, y0, y1, z) => B(g, x0, x1, y0, y1, z - 0.006, z, WHITE(), 0);
  const MK = {
    /* plain item: a wooden packing crate */
    box(g, L, W, H) {
      const w = i => { const m = mats.get('crate' + i) || new (T3().MeshStandardMaterial)({ map: tex('wood', 256, 256, wood, 1, 1), color: lin(['#F2DDB8', '#D9BC8C'][i]), roughness: 0.85 }); m.userData.keep = true; mats.set('crate' + i, m); return m; }, s = Math.min(0.1, L / 8, W / 8), sk = Math.min(0.1, H * 0.1);
      [0.02, W / 2 - s / 2, W - s - 0.02].forEach(z => B(g, 0.02, L - 0.02, 0, sk, z, z + s, w(1), 0.005)); B(g, 0.02, L - 0.02, sk, H - 0.02, 0.02, W - 0.02, w(0), 0.005);
      const n = Math.max(1, Math.round(L / 0.8)), k = Math.max(1, Math.round(W / 0.8)); for (let i = 0; i <= n; i++) { const x = (L - s) * i / n; B(g, x, x + s, sk, H, 0, 0.02, w(1), 0); B(g, x, x + s, sk, H, W - 0.02, W, w(1), 0); B(g, x, x + s, H - 0.02, H, 0, W, w(1), 0); } for (let i = 0; i <= k; i++) { const z = (W - s) * i / k; B(g, 0, 0.02, sk, H, z, z + s, w(1), 0); B(g, L - 0.02, L, sk, H, z, z + s, w(1), 0); }
      [[sk, sk + s], [H - s, H]].forEach(y => { B(g, 0, L, y[0], y[1], W - 0.025, W, w(1), 0); B(g, 0, L, y[0], y[1], 0, 0.025, w(1), 0); });
    },
    lathe(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.7), by = H * 0.52, h1 = L * 0.27;
      B(g, 0, h1, 0, H * 0.36, W * 0.16, W * 0.84, dk, 0.03); B(g, L * 0.79, L, 0, H * 0.36, W * 0.16, W * 0.84, dk, 0.03); B(g, h1, L * 0.79, H * 0.16, H * 0.2, W * 0.12, W * 0.88, GREY(), 0.01); B(g, h1, L * 0.79, H * 0.2, H * 0.25, W * 0.12, W * 0.14, GREY(), 0); B(g, h1, L * 0.79, H * 0.2, H * 0.25, W * 0.86, W * 0.88, GREY(), 0);
      B(g, 0.01, L, H * 0.36, by - 0.03, W * 0.24, W * 0.76, m, 0.025); [0.27, 0.43, 0.55, 0.68].forEach(z => P(g, [[0, 0], [0.05, 0.035], [0.0, 0.035]], 0, 0.01, STEEL(), 0) && B(g, h1, L - 0.01, by - 0.03, by, W * z, W * z + W * 0.05, STEEL(), 0.004));
      B(g, 0, h1, by - 0.02, H * 0.9, W * 0.12, W * 0.86, m, 0.04); B(g, 0.03, h1 - 0.03, H * 0.9, H * 0.93, W * 0.18, W * 0.8, dk, 0.01); plate(g, h1 * 0.25, h1 * 0.75, H * 0.8, H * 0.86, W * 0.865);
      [0.22, 0.5, 0.78].forEach((k, i) => { const x = h1 * k, y = H * (i === 1 ? 0.7 : 0.66); C(g, 'z', x, y, W * 0.88, 0.035, 0.05, DARK()); const a = C(g, 'y', x, y + 0.06, W * 0.905, 0.009, 0.13, STEEL()); a.rotation.z = 0.5 - i * 0.5; const bb = add(g, new (T3().SphereGeometry)(0.02, 10, 8), RED()); bb.position.set(x - Math.sin(0.5 - i * 0.5) * 0.12, y + 0.12, W * 0.905); });
      const cy = H * 0.73, cz = W * 0.5, cr = Math.min(H * 0.15, W * 0.24), cx = h1 + 0.05; C(g, 'x', h1 + 0.02, cy, cz, cr * 0.7, 0.06, DARK()); C(g, 'x', cx + 0.06, cy, cz, cr, 0.11, STEEL()); for (let i = 0; i < 3; i++) { const j = B(g, -0.045, 0.045, cr * 0.32, cr * 0.95, -0.03, 0.03, CAST(), 0.006); j.geometry.translate(0, cr * 0.63, 0); j.position.set(cx + 0.14, cy, cz); j.rotation.x = i * 2.094; }
      const k0 = L * 0.5, kw = Math.min(0.42, L * 0.16); B(g, k0, k0 + kw, by, by + H * 0.05, W * 0.14, W * 0.88, dk, 0.015); B(g, k0, k0 + kw, H * 0.3, by, W * 0.77, W * 0.9, m, 0.02); B(g, k0 + kw * 0.25, k0 + kw * 0.75, by + H * 0.05, by + H * 0.11, W * 0.3, W * 0.92, STEEL(), 0.01); B(g, k0 + kw * 0.32, k0 + kw * 0.62, by + H * 0.11, by + H * 0.17, W * 0.46, W * 0.66, CAST(), 0.01); wheelHand(g, 'z', k0 + kw * 0.3, H * 0.42, W * 0.95, Math.min(0.085, W * 0.09)); wheelHand(g, 'z', k0 + kw * 0.5, by + H * 0.08, W * 0.95, Math.min(0.05, W * 0.05));
      C(g, 'x', (h1 + L * 0.96) / 2, H * 0.4, W * 0.82, 0.017, L * 0.96 - h1, STEEL()); C(g, 'x', (h1 + L * 0.96) / 2, H * 0.35, W * 0.82, 0.013, L * 0.96 - h1, STEEL()); B(g, L * 0.95, L * 0.99, H * 0.31, H * 0.44, W * 0.76, W * 0.87, dk, 0.01);
      const t0 = L * 0.82; P(g, [[t0, by], [t0 + L * 0.13, by], [t0 + L * 0.13, H * 0.84], [t0 + L * 0.02, H * 0.84], [t0, H * 0.78]], W * 0.34, W * 0.66, m, 0.02); C(g, 'x', t0 - 0.05, cy, cz, cr * 0.28, 0.12, STEEL()); C(g, 'x', t0 - 0.14, cy, cz, cr * 0.02, 0.07, STEEL(), cr * 0.24).rotation.z = -Math.PI / 2; wheelHand(g, 'x', Math.min(L - 0.03, t0 + L * 0.15), cy, cz, cr * 0.6);
      B(g, h1, L * 0.93, H * 0.25, H * 0.82, W * 0.05, W * 0.07, dk, 0); B(g, cx, cx + 0.24, cy, cy + cr * 1.2, cz - cr * 1.15, cz - cr * 1.05, YEL(), 0); C(g, 'y', L * 0.42, H * 0.9, W * 0.12, 0.012, H * 0.18, DARK()); const lm = C(g, 'z', L * 0.42, H * 0.965, W * 0.2, 0.035, 0.14, WHITE());
    },
    cnc(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.65), Z = W * 0.9; B(g, 0.02, L - 0.02, 0, H * 0.12, 0.05, Z - 0.03, DARK(), 0.02);
      P(g, [[0, H * 0.1], [L, H * 0.1], [L, H * 0.86], [L - 0.08, H * 0.9], [0.08, H * 0.9], [0, H * 0.86]], W * 0.06, Z - 0.03, GREY(), 0.03); B(g, 0, L, H * 0.1, H * 0.32, W * 0.05, Z, m, 0.02);
      B(g, L * 0.16, L * 0.7, H * 0.33, H * 0.84, Z - 0.04, Z, m, 0.015); B(g, L * 0.23, L * 0.56, H * 0.44, H * 0.77, Z - 0.02, Z + 0.006, GLASS(), 0.01); C(g, 'y', L * 0.64, H * 0.58, Z + 0.03, 0.014, H * 0.26, STEEL()); B(g, L * 0.16, L * 0.7, H * 0.325, H * 0.34, Z - 0.02, Z + 0.01, DARK(), 0);
      B(g, L * 0.74, L * 0.95, H * 0.36, H * 0.82, Z - 0.02, Z + 0.04, dk, 0.015); panel(g, L * 0.76, H * 0.44, Z + 0.05, L * 0.17, H * 0.35);
      B(g, L * 0.05, L * 0.4, H * 0.9, H * 0.95, W * 0.15, W * 0.6, GREY(), 0.01); C(g, 'x', L * 0.55, H * 0.94, W * 0.4, H * 0.045, L * 0.16, CAST()); [['#D31F1F', 0.985], ['#F2B705', 0.965], ['#2FA84F', 0.945]].forEach(q => C(g, 'y', L * 0.9, H * q[1], W * 0.5, 0.03, H * 0.02, mat(q[0], { emissive: 0x111111 }))); C(g, 'y', L * 0.9, H * 0.915, W * 0.5, 0.014, H * 0.04, STEEL());
      B(g, L * 0.1, L * 0.45, H * 0.02, H * 0.14, Z - 0.02, W, CAST(), 0.02); for (let i = 0; i < 6; i++) B(g, L - 0.004, L + 0, H * (0.5 + i * 0.04), H * (0.515 + i * 0.04), W * 0.3, W * 0.65, DARK(), 0);
    },
    vmc(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.65), Z = W * 0.88; B(g, 0.03, L - 0.03, 0, H * 0.1, W * 0.08, Z - 0.04, DARK(), 0.02); B(g, 0, L, H * 0.08, H * 0.7, W * 0.16, Z - 0.03, GREY(), 0.03); B(g, 0, L, H * 0.08, H * 0.3, W * 0.15, Z, m, 0.02);
      B(g, L * 0.32, L * 0.68, H * 0.7, H * 0.86, W * 0.1, W * 0.5, m, 0.03); B(g, L * 0.36, L * 0.64, H * 0.66, H * 0.94, W * 0.36, W * 0.66, dk, 0.03); C(g, 'y', L * 0.5, H * 0.965, W * 0.5, W * 0.05, H * 0.07, CAST()); C(g, 'y', L * 0.5, H * 0.955, W * 0.24, W * 0.035, H * 0.09, CAST()); B(g, L * 0.38, L * 0.62, H * 0.1, H * 0.84, 0, W * 0.16, m, 0.03);
      [[0.13, 0.42], [0.43, 0.72]].forEach((q, i) => { B(g, L * q[0], L * q[1], H * 0.31, H * 0.67, Z - 0.04, Z, m, 0.012); B(g, L * (q[0] + 0.04), L * (q[1] - 0.04), H * 0.38, H * 0.62, Z - 0.02, Z + 0.006, GLASS(), 0.008); C(g, 'y', L * (i ? 0.45 : 0.4), H * 0.48, Z + 0.03, 0.013, H * 0.18, STEEL()); });
      B(g, L * 0.77, L * 0.97, H * 0.34, H * 0.66, Z - 0.02, Z + 0.06, dk, 0.015); panel(g, L * 0.79, H * 0.38, Z + 0.07, L * 0.16, H * 0.26); C(g, 'z', H * 0.135, H * 0.6, W * 0.3, H * 0.13, W * 0.12, CAST()); B(g, L * 0.8, L, H * 0.05, H * 0.62, 0.02, W * 0.15, GREY(), 0.02);
      [['#D31F1F', 0.8], ['#F2B705', 0.78], ['#2FA84F', 0.76]].forEach(q => C(g, 'y', L * 0.88, H * q[1], W * 0.6, 0.03, H * 0.018, mat(q[0], { emissive: 0x111111 }))); C(g, 'y', L * 0.88, H * 0.725, W * 0.6, 0.014, H * 0.06, STEEL()); B(g, L * 0.25, L * 0.6, H * 0.02, H * 0.13, Z - 0.02, W, CAST(), 0.02);
    },
    bed(g, L, W, H, c) {                                       /* CNC router or open bed laser */
      const m = paintOf(c, 1), dk = paintOf(c, 0.7), y = H * 0.42; [0.03, 0.34, 0.64, 0.93].forEach(k => [W * 0.1, W * 0.84].forEach(z => B(g, L * k, L * k + 0.12, 0, y - 0.12, z, z + W * 0.06, dk, 0.01))); [W * 0.1, W * 0.84].forEach(z => B(g, L * 0.03, L * 0.97, H * 0.08, H * 0.13, z, z + W * 0.05, dk, 0.01));
      B(g, 0.02, L - 0.02, y - 0.16, y - 0.02, W * 0.08, W * 0.92, m, 0.02); const n = Math.round(L / 0.12); for (let i = 1; i < n; i++) B(g, L * i / n - 0.012, L * i / n + 0.012, y - 0.02, y + 0.025, W * 0.14, W * 0.86, STEEL(), 0); [W * 0.09, W * 0.87].forEach(z => { B(g, 0.04, L - 0.04, y - 0.02, y + 0.05, z, z + W * 0.035, STEEL(), 0.004); });
      const x = L * 0.34, w = Math.min(0.36, L * 0.1); [[0, W * 0.09], [W * 0.91, W]].forEach(z => P(g, [[x - w * 0.3, y - 0.12], [x + w * 1.3, y - 0.12], [x + w, H * 0.86], [x, H * 0.86]], z[0], z[1], m, 0.015)); B(g, x, x + w, H * 0.68, H * 0.86, 0.02, W - 0.02, m, 0.025); B(g, x + w, x + w + 0.03, H * 0.7, H * 0.735, 0.1, W - 0.1, STEEL(), 0); B(g, x + w, x + w + 0.03, H * 0.8, H * 0.835, 0.1, W - 0.1, STEEL(), 0);
      B(g, x + w, x + w + 0.2, H * 0.52, H * 0.97, W * 0.46, W * 0.6, WHITE(), 0.02); C(g, 'y', x + w + 0.1, H * 0.48, W * 0.53, 0.05, H * 0.1, STEEL()); C(g, 'y', x + w + 0.1, H * 0.425, W * 0.53, 0.01, 0.03, RED(), 0.03); B(g, x, x + w * 0.6, H * 0.86, H * 0.9, 0.1, W - 0.1, BLACK(), 0.01); plate(g, x + 0.05, x + w - 0.05, H * 0.6, H * 0.66, W + 0.0);
      B(g, L * 0.8, L * 0.95, y + 0.06, y + 0.09, W * 0.9, W, DARK(), 0); B(g, L * 0.8, L * 0.95, y, y + H * 0.22, W * 0.93, W * 0.96, GREY(), 0.008); B(g, L * 0.815, L * 0.935, y + 0.06, y + H * 0.2, W * 0.958, W * 0.965, SCREEN(), 0);
    },
    laserx(g, L, W, H, c) {                                    /* enclosed laser with exchange table */
      const m = paintOf(c, 1), dk = paintOf(c, 0.65), e = L * 0.58, Z = W * 0.95; B(g, 0, e, 0, H * 0.1, 0.05, Z - 0.04, DARK(), 0.02); B(g, 0, e, H * 0.08, H * 0.94, W * 0.04, Z - 0.03, WHITE(), 0.04); B(g, 0, e, H * 0.08, H * 0.28, W * 0.03, Z, m, 0.02); B(g, 0, e, H * 0.84, H * 0.95, W * 0.03, Z, m, 0.03);
      [0.08, 0.34, 0.6].forEach(k => { B(g, e * k, e * (k + 0.24), H * 0.3, H * 0.82, Z - 0.04, Z - 0.005, GREY(), 0.012); B(g, e * (k + 0.03), e * (k + 0.21), H * 0.42, H * 0.76, Z - 0.02, Z, GLASS(), 0.008); }); B(g, e * 0.88, e * 0.98, H * 0.3, H * 0.75, Z - 0.02, Z + 0.06, dk, 0.012); panel(g, e * 0.89, H * 0.4, Z + 0.07, e * 0.08, H * 0.32); C(g, 'y', e * 0.1, H * 0.975, W * 0.5, 0.04, H * 0.05, mat('#2FA84F', { emissive: 0x0a3311 }));
      B(g, e - 0.02, e + 0.05, H * 0.2, H * 0.84, W * 0.08, W * 0.9, dk, 0.01); B(g, e + 0.03, e + 0.06, H * 0.36, H * 0.7, W * 0.14, W * 0.84, BLACK(), 0);
      [W * 0.08, W * 0.84].forEach(z => { B(g, e, L, H * 0.24, H * 0.32, z, z + W * 0.06, m, 0.01); [0.05, 0.5, 0.94].forEach(k => B(g, e + (L - e) * k, e + (L - e) * k + 0.12, 0, H * 0.25, z, z + W * 0.06, dk, 0.01)); }); const n = Math.round((L - e) / 0.13); for (let i = 1; i < n; i++) B(g, e + (L - e) * i / n - 0.012, e + (L - e) * i / n + 0.012, H * 0.3, H * 0.36, W * 0.14, W * 0.84, STEEL(), 0); [W * 0.12, W * 0.83].forEach(z => B(g, e + 0.06, L - 0.02, H * 0.28, H * 0.37, z, z + 0.05, YEL(), 0.005));
    },
    brake(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68), e = L * 0.045, s = [[0, 0], [0, 0]]; const side = z => [[W * 0.05, 0], [W * 0.82, 0], [W * 0.82, H * 0.36], [W * 0.5, H * 0.38], [W * 0.46, H * 0.44], [W * 0.5, H * 0.5], [W * 0.72, H * 0.54], [W * 0.72, H * 0.95], [W * 0.05, H * 0.95]];
      [0.02, L - e - 0.02].forEach(x => { const q = new (T3().Group)(); g.add(q); P(q, side(), 0, e, m, 0.012); q.rotation.y = -Math.PI / 2; q.position.x = x + e; });
      B(g, e + 0.02, L - e - 0.02, H * 0.52, H * 0.88, W * 0.5, W * 0.6, m, 0.02); B(g, e + 0.02, L - e - 0.02, H * 0.06, H * 0.37, W * 0.5, W * 0.62, m, 0.02); B(g, e + 0.03, L - e - 0.03, H * 0.45, H * 0.52, W * 0.535, W * 0.565, STEEL(), 0.004); B(g, e + 0.03, L - e - 0.03, H * 0.37, H * 0.4, W * 0.52, W * 0.6, STEEL(), 0.004);
      [L * 0.13, L * 0.87].forEach(x => { C(g, 'y', x, H * 0.86, W * 0.62, Math.min(0.13, W * 0.09), H * 0.2, STEEL()); C(g, 'y', x, H * 0.72, W * 0.64, 0.05, H * 0.1, STEEL()); }); B(g, L * 0.05, L * 0.95, H * 0.88, H, W * 0.1, W * 0.55, dk, 0.03); B(g, L * 0.3, L * 0.7, H * 0.66, H * 0.74, W * 0.6, W * 0.608, WHITE(), 0);
      [L * 0.22, L * 0.72].forEach(x => B(g, x, x + 0.09, H * 0.33, H * 0.37, W * 0.62, W * 0.95, CAST(), 0.008)); B(g, L * 0.9, L * 0.92, H * 0.6, H * 0.63, W * 0.7, W * 0.95, DARK(), 0); B(g, L * 0.86, L * 0.97, H * 0.46, H * 0.68, W * 0.92, W * 0.96, GREY(), 0.008); B(g, L * 0.87, L * 0.96, H * 0.55, H * 0.66, W * 0.958, W * 0.966, SCREEN(), 0); B(g, L * 0.44, L * 0.54, 0, H * 0.05, W * 0.86, W, YEL(), 0.008); B(g, e, L - e, H * 0.05, H * 0.5, W * 0.06, W * 0.1, dk, 0.01);
    },
    shear(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68), e = L * 0.05; [0.0, L - e].forEach(x => { const q = new (T3().Group)(); g.add(q); P(q, [[W * 0.08, 0], [W * 0.68, 0], [W * 0.68, H * 0.42], [W * 0.62, H * 0.95], [W * 0.5, H], [W * 0.14, H], [W * 0.08, H * 0.9]], 0, e, m, 0.012); q.rotation.y = -Math.PI / 2; q.position.x = x + e; });
      const q = new (T3().Group)(); g.add(q); P(q, [[W * 0.4, H * 0.52], [W * 0.62, H * 0.52], [W * 0.58, H * 0.93], [W * 0.36, H * 0.93]], 0, L - 2 * e, m, 0.02); q.rotation.y = -Math.PI / 2; q.position.x = L - e; B(g, e, L - e, H * 0.08, H * 0.42, W * 0.42, W * 0.6, dk, 0.02); B(g, e, L - e, H * 0.41, H * 0.45, W * 0.4, W * 0.72, STEEL(), 0.005);
      const n = Math.round(L / 0.28); for (let i = 1; i < n; i++) { const x = e + (L - 2 * e) * i / n; C(g, 'y', x, H * 0.52, W * 0.65, 0.035, H * 0.12, STEEL()); C(g, 'y', x, H * 0.455, W * 0.65, 0.045, 0.02, BLACK()); } B(g, e, L - e, H * 0.5, H * 0.56, W * 0.6, W * 0.7, YEL(), 0.008);
      [0.12, 0.38, 0.62, 0.86].forEach(k => B(g, L * k, L * k + 0.08, H * 0.38, H * 0.43, W * 0.7, W * 0.98, CAST(), 0.008)); B(g, e + 0.05, L - e - 0.05, H * 0.93, H, W * 0.16, W * 0.44, dk, 0.02); B(g, L * 0.3, L * 0.7, H * 0.7, H * 0.8, W * 0.595, W * 0.61, WHITE(), 0); B(g, L * 0.86, L * 0.97, H * 0.6, H * 0.82, W * 0.62, W * 0.67, GREY(), 0.008); B(g, L * 0.875, L * 0.955, H * 0.7, H * 0.8, W * 0.668, W * 0.676, SCREEN(), 0);
    },
    press(g, L, W, H, c) {                                     /* C-frame power press with flywheel */
      const m = paintOf(c, 1), dk = paintOf(c, 0.68), f = W * 0.1; B(g, L * 0.06, L * 0.86, 0, H * 0.06, 0.01, W * 0.96, dk, 0.02);
      [L * 0.1, L * 0.7].forEach(x => { const q = new (T3().Group)(); g.add(q); P(q, [[f, H * 0.05], [W * 0.86, H * 0.05], [W * 0.86, H * 0.36], [W * 0.46, H * 0.38], [W * 0.42, H * 0.46], [W * 0.46, H * 0.56], [W * 0.84, H * 0.6], [W * 0.84, H * 0.92], [W * 0.7, H * 0.97], [f, H * 0.9]], 0, L * 0.12, m, 0.015); q.rotation.y = -Math.PI / 2; q.position.x = x + L * 0.12; });
      B(g, L * 0.2, L * 0.72, H * 0.05, H * 0.9, f, W * 0.24, m, 0.02); B(g, L * 0.08, L * 0.84, H * 0.36, H * 0.41, W * 0.42, W * 0.97, STEEL(), 0.012); B(g, L * 0.2, L * 0.72, H * 0.66, H * 0.94, W * 0.5, W * 0.87, m, 0.025); B(g, L * 0.26, L * 0.66, H * 0.52, H * 0.68, W * 0.56, W * 0.84, STEEL(), 0.015); B(g, L * 0.34, L * 0.58, H * 0.47, H * 0.52, W * 0.62, W * 0.8, CAST(), 0.01);
      const r = Math.min(H * 0.14, W * 0.42); C(g, 'x', L * 0.93, H * 0.8, W * 0.46, r, L * 0.11, CAST()); C(g, 'x', L * 0.93, H * 0.8, W * 0.46, r * 0.8, L * 0.115, dk); C(g, 'x', L * 0.95, H * 0.8, W * 0.46, r * 0.25, L * 0.1, STEEL()); C(g, 'x', L * 0.45, H * 0.955, W * 0.24, H * 0.04, L * 0.3, CAST()); B(g, L * 0.3, L * 0.62, H * 0.8, H * 0.86, W * 0.868, W * 0.878, WHITE(), 0); B(g, 0, L * 0.1, H * 0.5, H * 0.72, W * 0.5, W * 0.72, GREY(), 0.012);
    },
    hpress(g, L, W, H, c) {                                    /* H-frame hydraulic press */
      const m = paintOf(c, 1), dk = paintOf(c, 0.68), a = L * 0.72; B(g, 0, a, 0, H * 0.05, W * 0.08, W * 0.92, dk, 0.012); [0.02, a - L * 0.1 - 0.02].forEach(x => { B(g, x, x + L * 0.1, H * 0.04, H * 0.98, W * 0.28, W * 0.72, m, 0.015); }); B(g, 0, a, H * 0.82, H * 0.96, W * 0.24, W * 0.76, m, 0.02); B(g, L * 0.05, a - L * 0.05, H * 0.28, H * 0.38, W * 0.12, W * 0.88, m, 0.02); B(g, L * 0.06, a - L * 0.06, H * 0.38, H * 0.4, W * 0.12, W * 0.88, STEEL(), 0.005);
      C(g, 'y', a / 2, H * 0.84, W * 0.5, W * 0.16, H * 0.3, dk); C(g, 'y', a / 2, H * 0.64, W * 0.5, W * 0.09, H * 0.16, STEEL()); B(g, L * 0.1, a - L * 0.1, H * 0.5, H * 0.58, W * 0.2, W * 0.8, CAST(), 0.015); C(g, 'y', a / 2, H * 0.99, W * 0.5, W * 0.18, H * 0.02, CAST());
      B(g, L * 0.76, L, 0.02, H * 0.34, W * 0.15, W * 0.85, dk, 0.02); C(g, 'y', L * 0.88, H * 0.42, W * 0.5, W * 0.13, H * 0.15, CAST()); B(g, L * 0.76, L * 0.98, H * 0.36, H * 0.56, W * 0.72, W * 0.85, GREY(), 0.012); C(g, 'z', L * 0.87, H * 0.5, W * 0.855, 0.045, 0.02, WHITE());
    },
    pillar(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.7), cx = L * 0.28, z = W / 2; B(g, 0, L * 0.92, 0, H * 0.05, 0, W, dk, 0.015); C(g, 'y', cx, H * 0.45, z, Math.min(W * 0.14, 0.09), H * 0.85, STEEL()); C(g, 'y', cx, H * 0.08, z, W * 0.24, H * 0.08, dk); B(g, L * 0.05, L * 0.92, H * 0.72, H * 0.9, W * 0.2, W * 0.8, m, 0.03); P(g, [[0.01, H * 0.9], [L * 0.92, H * 0.9], [L * 0.86, H], [L * 0.05, H]], W * 0.16, W * 0.84, dk, 0.02);
      C(g, 'y', L * 0.74, H * 0.68, z, W * 0.09, H * 0.1, STEEL()); C(g, 'y', L * 0.74, H * 0.6, z, 0.012, H * 0.08, STEEL()); B(g, L * 0.2, L * 0.6, H * 0.4, H * 0.45, W * 0.36, W * 0.64, m, 0.012); C(g, 'y', L * 0.74, H * 0.46, z, Math.min(L * 0.24, W * 0.48), H * 0.025, STEEL()); C(g, 'y', L * 0.02 + 0.09, H * 0.8, z, W * 0.14, H * 0.16, CAST()); wheelHand(g, 'z', L * 0.7, H * 0.78, W * 0.9, W * 0.16);
    },
    drill(g, L, W, H, c) {                                     /* radial drill */
      const m = paintOf(c, 1), dk = paintOf(c, 0.7), cx = L * 0.17, z = W / 2, r = Math.min(W * 0.2, L * 0.11); B(g, 0, L * 0.98, 0, H * 0.08, W * 0.04, W * 0.96, dk, 0.02); [0.35, 0.55, 0.75, 0.9].forEach(k => B(g, L * k, L * k + 0.03, H * 0.078, H * 0.083, W * 0.06, W * 0.94, BLACK(), 0)); C(g, 'y', cx, H * 0.14, z, r * 1.5, H * 0.13, m); C(g, 'y', cx, H * 0.55, z, r, H * 0.86, STEEL()); C(g, 'y', cx, H * 0.95, z, r * 0.7, H * 0.1, CAST());
      C(g, 'y', cx, H * 0.7, z, r * 1.45, H * 0.26, m); P(g, [[cx, H * 0.6], [L, H * 0.68], [L, H * 0.8], [cx, H * 0.82]], W * 0.34, W * 0.6, m, 0.02); B(g, cx + r * 1.5, L - 0.02, H * 0.77, H * 0.79, W * 0.6, W * 0.64, STEEL(), 0); B(g, cx + r * 1.5, L - 0.02, H * 0.7, H * 0.72, W * 0.6, W * 0.64, STEEL(), 0);
      const hx = L * 0.62, hw = L * 0.2; B(g, hx, hx + hw, H * 0.54, H * 0.9, W * 0.5, W * 0.86, m, 0.03); C(g, 'y', hx + hw / 2, H * 0.94, W * 0.66, W * 0.1, H * 0.1, CAST()); C(g, 'y', hx + hw / 2, H * 0.48, W * 0.66, W * 0.065, H * 0.14, STEEL()); wheelHand(g, 'z', hx + hw * 0.5, H * 0.68, W * 0.93, Math.min(0.13, W * 0.13)); plate(g, hx + 0.04, hx + hw - 0.04, H * 0.82, H * 0.87, W * 0.866); B(g, L * 0.56, L * 0.92, H * 0.08, H * 0.3, W * 0.3, W * 0.9, dk, 0.02); [0.14, 0.22].forEach(k => B(g, L * 0.555, L * 0.925, H * k, H * (k + 0.02), W * 0.895, W * 0.903, BLACK(), 0));
    },
    mill(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68); B(g, L * 0.2, L * 0.8, 0, H * 0.07, 0.01, W * 0.86, dk, 0.02); const q = new (T3().Group)(); g.add(q); P(q, [[0.02, H * 0.06], [W * 0.42, H * 0.06], [W * 0.36, H * 0.72], [0.06, H * 0.72]], 0, L * 0.34, m, 0.025); q.rotation.y = -Math.PI / 2; q.position.x = L * 0.67;
      B(g, L * 0.37, L * 0.63, H * 0.71, H * 0.82, 0.02, W * 0.66, m, 0.025); B(g, L * 0.4, L * 0.6, H * 0.62, H * 0.92, W * 0.52, W * 0.72, m, 0.03); C(g, 'y', L * 0.5, H * 0.955, W * 0.62, W * 0.06, H * 0.09, CAST()); C(g, 'y', L * 0.5, H * 0.58, W * 0.62, W * 0.045, H * 0.1, STEEL()); B(g, L * 0.36, L * 0.64, H * 0.24, H * 0.38, W * 0.38, W * 0.84, m, 0.02); B(g, L * 0.4, L * 0.6, H * 0.38, H * 0.42, W * 0.4, W * 0.88, dk, 0.012); B(g, L * 0.06, L * 0.94, H * 0.42, H * 0.47, W * 0.5, W * 0.76, STEEL(), 0.01); [0.53, 0.62, 0.71].forEach(k => B(g, L * 0.07, L * 0.93, H * 0.468, H * 0.473, W * k, W * k + 0.018, BLACK(), 0));
      [0.03, 0.97].forEach(k => wheelHand(g, 'x', L * k, H * 0.44, W * 0.63, Math.min(0.08, W * 0.07))); wheelHand(g, 'z', L * 0.5, H * 0.35, W * 0.94, Math.min(0.08, W * 0.07)); C(g, 'y', L * 0.5, H * 0.15, W * 0.62, 0.04, H * 0.2, STEEL()); B(g, L * 0.7, L * 0.86, H * 0.6, H * 0.82, W * 0.55, W * 0.62, GREY(), 0.01); B(g, L * 0.715, L * 0.845, H * 0.7, H * 0.8, W * 0.618, W * 0.627, SCREEN(), 0);
    },
    grinder(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68); B(g, L * 0.14, L * 0.86, 0, H * 0.4, W * 0.22, W * 0.86, m, 0.03); B(g, L * 0.3, L * 0.7, 0, H * 0.4, 0.02, W * 0.3, m, 0.03); B(g, L * 0.36, L * 0.64, H * 0.38, H * 0.97, 0.03, W * 0.3, m, 0.03); B(g, L * 0.38, L * 0.62, H * 0.66, H * 0.86, W * 0.26, W * 0.6, dk, 0.03); C(g, 'z', L * 0.5, H * 0.72, W * 0.64, H * 0.1, W * 0.05, mat('#E9E2D0', { roughness: 0.95 })); P(g, (() => { const s = new (T3().Shape)(); s.absarc(L * 0.5, H * 0.72, H * 0.125, -0.2, Math.PI + 0.2, false); return s; })(), W * 0.6, W * 0.7, YEL(), 0.008);
      B(g, L * 0.08, L * 0.92, H * 0.4, H * 0.46, W * 0.36, W * 0.82, dk, 0.012); B(g, 0, L, H * 0.46, H * 0.51, W * 0.44, W * 0.74, STEEL(), 0.01); B(g, L * 0.2, L * 0.8, H * 0.51, H * 0.56, W * 0.47, W * 0.71, CAST(), 0.01); wheelHand(g, 'z', L * 0.3, H * 0.3, W * 0.93, 0.1); wheelHand(g, 'z', L * 0.62, H * 0.28, W * 0.93, 0.12); B(g, L * 0.76, L * 0.96, H * 0.58, H * 0.8, W * 0.2, W * 0.32, GREY(), 0.012); B(g, L * 0.0, L * 0.03, H * 0.5, H * 0.66, W * 0.42, W * 0.76, GREY(), 0.006);
    },
    shaper(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68); B(g, 0.0, L * 0.8, 0, H * 0.08, W * 0.12, W * 0.88, dk, 0.02); P(g, [[L * 0.06, H * 0.07], [L * 0.56, H * 0.07], [L * 0.56, H * 0.68], [L * 0.06, H * 0.68]], W * 0.22, W * 0.78, m, 0.04); B(g, 0, L * 0.72, H * 0.68, H * 0.86, W * 0.34, W * 0.66, m, 0.03); B(g, L * 0.02, L * 0.58, H * 0.86, H * 0.9, W * 0.42, W * 0.58, STEEL(), 0.005); C(g, 'x', L * 0.75, H * 0.76, W * 0.5, W * 0.17, L * 0.05, CAST()); B(g, L * 0.77, L * 0.84, H * 0.52, H * 0.9, W * 0.38, W * 0.62, dk, 0.015); wheelHand(g, 'x', L * 0.805, H * 0.93, W * 0.5, 0.05); B(g, L * 0.8, L * 0.83, H * 0.46, H * 0.56, W * 0.47, W * 0.53, STEEL(), 0);
      B(g, L * 0.57, L * 0.64, H * 0.12, H * 0.48, W * 0.1, W * 0.9, dk, 0.015); B(g, L * 0.64, L * 0.96, H * 0.16, H * 0.44, W * 0.28, W * 0.72, m, 0.02); [0.24, 0.32].forEach(k => B(g, L * 0.65, L * 0.95, H * k, H * k + 0.02, W * 0.715, W * 0.726, BLACK(), 0)); C(g, 'z', L * 0.26, H * 0.38, W * 0.84, H * 0.22, W * 0.1, dk); C(g, 'z', L * 0.26, H * 0.38, W * 0.9, H * 0.08, W * 0.06, STEEL()); C(g, 'z', L * 0.12, H * 0.94, W * 0.5, 0.05, W * 0.2, CAST());
    },
    saw(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68); B(g, 0.02, L * 0.3, 0, H * 0.48, W * 0.12, W * 0.88, m, 0.03); B(g, L * 0.66, L * 0.9, 0, H * 0.48, W * 0.12, W * 0.88, m, 0.03); B(g, L * 0.02, L * 0.9, H * 0.44, H * 0.52, W * 0.1, W * 0.9, dk, 0.02); B(g, L * 0.36, L * 0.42, H * 0.52, H * 0.68, W * 0.16, W * 0.84, CAST(), 0.012); B(g, L * 0.56, L * 0.62, H * 0.52, H * 0.68, W * 0.16, W * 0.84, CAST(), 0.012);
      const q = new (T3().Group)(); g.add(q); q.position.set(L * 0.02, H * 0.6, 0); q.rotation.z = 0.045; const w = L * 0.94, r = H * 0.14; C(q, 'z', r, r * 1.05, W * 0.45, r, W * 0.16, m); C(q, 'z', w - r, r * 1.05, W * 0.45, r, W * 0.16, m); B(q, r, w - r, r * 1.3, r * 2.05, W * 0.38, W * 0.53, m, 0.02); B(q, r, w - r, r * 0.05, r * 0.16, W * 0.44, W * 0.46, STEEL(), 0); C(q, 'z', r, r * 1.05, W * 0.55, r * 0.5, W * 0.06, CAST()); C(q, 'z', r, r * 1.05, W * 0.3, r * 0.6, W * 0.16, CAST()); C(g, 'y', L * 0.2, H * 0.55, W * 0.76, 0.03, H * 0.2, STEEL()); B(g, L * 0.05, L * 0.24, H * 0.24, H * 0.42, W * 0.87, W * 0.9, GREY(), 0.008);
    },
    roll(g, L, W, H, c) {                                      /* plate rolling */
      const m = paintOf(c, 1), dk = paintOf(c, 0.68), a = L * 0.16, b = L * 0.9; B(g, 0, L, 0, H * 0.1, W * 0.06, W * 0.94, dk, 0.02); [[a - L * 0.05, a + L * 0.02], [b - L * 0.02, b + L * 0.05]].forEach(x => P(g, [[x[0], H * 0.08], [x[1], H * 0.08], [x[1], H * 0.94], [x[0], H * 0.94]], W * 0.2, W * 0.8, m, 0.02)); const rr = Math.min(H * 0.12, W * 0.13); [[H * 0.7, 0.5, 1.1], [H * 0.42, 0.34, 1], [H * 0.42, 0.66, 1]].forEach(q => C(g, 'x', (a + b) / 2, q[0], W * q[1], rr * q[2], b - a + 0.02, STEEL()));
      B(g, 0, a - L * 0.05, H * 0.08, H * 0.72, W * 0.14, W * 0.86, m, 0.03); C(g, 'x', L * 0.05, H * 0.84, W * 0.5, H * 0.11, L * 0.1, CAST()); [a - L * 0.015, b + L * 0.015].forEach(x => C(g, 'y', x, H * 0.96, W * 0.5, 0.04, H * 0.08, STEEL())); B(g, L * 0.01, L * 0.09, H * 0.44, H * 0.64, W * 0.858, W * 0.88, GREY(), 0.006);
    },
    comp(g, L, W, H, c) {
      const m = paintOf(c, 1), r = Math.min(H * 0.23, W * 0.46), z = W / 2, y = r + H * 0.1; C(g, 'x', L / 2, y, z, r, L - r * 1.1, m); [r * 0.55, L - r * 0.55].forEach(x => { const s = add(g, new (T3().SphereGeometry)(r, 24, 14), m); s.scale.x = 0.55; s.position.set(x, y, z); }); [L * 0.22, L * 0.74].forEach(x => [W * 0.12, W * 0.78].forEach(q => B(g, x, x + 0.06, 0, y - r * 0.5, q, q + W * 0.1, DARK(), 0.006))); B(g, L * 0.12, L * 0.88, y + r * 0.92, y + r * 1.05, W * 0.2, W * 0.8, DARK(), 0.01);
      const t = y + r * 1.05, h = H - t; B(g, L * 0.2, L * 0.4, t, t + h * 0.5, W * 0.32, W * 0.68, CAST(), 0.02); [0.24, 0.36].forEach(k => { for (let i = 0; i < 4; i++) C(g, 'y', L * k, t + h * (0.56 + i * 0.1), z, W * 0.12, h * 0.05, STEEL()); C(g, 'y', L * k, t + h * 0.97, z, W * 0.09, h * 0.06, m); }); C(g, 'x', L * 0.7, t + h * 0.32, z, h * 0.3, L * 0.2, m); C(g, 'z', L * 0.3, t + h * 0.42, W * 0.8, h * 0.4, W * 0.07, CAST()); B(g, L * 0.14, L * 0.8, t + h * 0.02, t + h * 0.84, W * 0.86, W * 0.88, YEL(), 0); C(g, 'z', L * 0.55, y, W * 0.5 + r + 0.01, 0.05, 0.03, WHITE());
    },
    cobot(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68), y = H * 0.42; [[0.05, 0.08], [0.05, W - 0.18], [L - 0.15, 0.08], [L - 0.15, W - 0.18]].forEach(q => B(g, q[0], q[0] + 0.1, 0, y, q[1], q[1] + 0.1, dk, 0.01)); B(g, 0, L, y - 0.05, y, 0, W, STEEL(), 0.01); for (let i = 1; i < 8; i++) for (let j = 1; j < 6; j++) C(g, 'y', L * i / 8, y, W * j / 6, 0.012, 0.004, BLACK(), undefined, 8);
      const x = L * 0.22, z = W * 0.4, A = WHITE(); C(g, 'y', x, y + 0.08, z, 0.1, 0.16, A); C(g, 'z', x, y + 0.2, z, 0.085, 0.2, m); const s = (x0, y0, x1, y1, r) => { const dx = x1 - x0, dy = y1 - y0, o = C(g, 'y', (x0 + x1) / 2, (y0 + y1) / 2, z, r, Math.hypot(dx, dy), A); o.rotation.z = -Math.atan2(dx, dy); }; const ex = x + L * 0.12, ey = H * 0.88, tx = L * 0.62, ty = H * 0.8; s(x, y + 0.2, ex, ey, 0.06); C(g, 'z', ex, ey, z, 0.075, 0.18, m); s(ex, ey, tx, ty, 0.05); C(g, 'z', tx, ty, z, 0.06, 0.16, m); s(tx, ty, tx + 0.06, H * 0.6, 0.035); C(g, 'y', tx + 0.08, H * 0.54, z, 0.014, H * 0.1, mat('#C47A35', { metalness: 0.7, roughness: 0.3 }));
      B(g, L * 0.72, L * 0.94, 0.03, y * 0.8, W * 0.3, W * 0.8, RED(), 0.02); B(g, L * 0.5, L * 0.72, y, y + 0.03, W * 0.3, W * 0.5, CAST(), 0.005); B(g, L * 0.8, L * 0.95, y, y + H * 0.2, W * 0.86, W * 0.89, GREY(), 0.006); B(g, L * 0.815, L * 0.935, y + 0.04, y + H * 0.18, W * 0.888, W * 0.896, SCREEN(), 0);
    },
    fork(g, L, W, H, c) {                                      /* forks point to x = 0 */
      const m = paintOf(c, 1), wr = Math.min(0.3, H * 0.15), fx = L * 0.42, rx = L * 0.86; [[W * 0.2], [W * 0.68]].forEach(z => { B(g, 0, L * 0.3, 0.05, 0.1, z[0], z[0] + W * 0.12, STEEL(), 0.006); B(g, L * 0.285, L * 0.31, 0.05, H * 0.3, z[0], z[0] + W * 0.12, STEEL(), 0.004); });
      [W * 0.18, W * 0.74].forEach(z => { B(g, L * 0.32, L * 0.36, 0.06, H, z, z + W * 0.08, DARK(), 0.008); }); [0.1, 0.55, 0.97].forEach(k => B(g, L * 0.325, L * 0.355, H * k, H * k + 0.06, W * 0.2, W * 0.8, DARK(), 0)); B(g, L * 0.305, L * 0.32, H * 0.14, H * 0.42, W * 0.12, W * 0.88, DARK(), 0.005); C(g, 'y', L * 0.345, H * 0.4, W * 0.5, 0.04, H * 0.7, STEEL());
      P(g, (() => { const s = new (T3().Shape)(); s.moveTo(L * 0.37, H * 0.16); s.lineTo(L * 0.37, H * 0.36); s.lineTo(L * 0.56, H * 0.36); s.lineTo(L * 0.6, H * 0.5); s.lineTo(L * 0.95, H * 0.5); s.quadraticCurveTo(L, H * 0.48, L, H * 0.38); s.lineTo(L, H * 0.16); return s; })(), W * 0.1, W * 0.9, m, 0.03); B(g, L * 0.92, L, H * 0.14, H * 0.44, W * 0.08, W * 0.92, DARK(), 0.03);
      [fx, rx].forEach((x, i) => { const r = i ? wr * 0.85 : wr, w = r * 0.55; wheel(g, x, W - w - 0.01, 1, r, w); wheel(g, x, w + 0.01, -1, r, w); }); B(g, L * 0.6, L * 0.74, H * 0.5, H * 0.56, W * 0.28, W * 0.72, BLACK(), 0.02); B(g, L * 0.73, L * 0.77, H * 0.52, H * 0.72, W * 0.28, W * 0.72, BLACK(), 0.02); const st = C(g, 'y', L * 0.53, H * 0.5, W * 0.5, 0.02, H * 0.24, DARK()); st.rotation.z = -0.4; wheelHand(g, 'x', L * 0.565, H * 0.6, W * 0.5, W * 0.13, BLACK());
      [[0.43, 0.49], [0.88, 0.84]].forEach(p => [W * 0.12, W * 0.83].forEach(z => { const a = L * p[0], b = L * p[1], o = B(g, -0.022, 0.022, 0, Math.hypot(b - a, H * 0.6), 0, 0.045, BLACK(), 0.005); o.position.set((a + b) / 2, H * 0.66, z + 0.022); o.rotation.z = Math.atan2(a - b, H * 0.6); })); B(g, L * 0.46, L * 0.87, H * 0.94, H * 0.965, W * 0.1, W * 0.9, BLACK(), 0.006); [0.44, 0.9].forEach(k => C(g, 'x', L * k, H * 0.86, W * 0.16, 0.04, 0.05, k < 0.5 ? LAMP() : AMBER()));
    },
    stacker(g, L, W, H, c) {
      const m = paintOf(c, 1), a = L * 0.56; [W * 0.14, W * 0.66].forEach(z => { B(g, 0, a, 0.05, 0.12, z, z + W * 0.2, m, 0.01); C(g, 'z', 0.1, 0.05, z + W * 0.1, 0.045, W * 0.12, BLACK()); }); [W * 0.16, W * 0.76].forEach(z => B(g, a, a + 0.09, 0.03, H, z, z + W * 0.09, DARK(), 0.008)); [0.3, 0.65, 0.96].forEach(k => B(g, a + 0.01, a + 0.08, H * k, H * k + 0.05, W * 0.2, W * 0.8, DARK(), 0)); C(g, 'y', a + 0.05, H * 0.45, W * 0.5, 0.035, H * 0.75, STEEL()); B(g, a - 0.03, a, 0.1, H * 0.25, W * 0.12, W * 0.88, DARK(), 0.005);
      B(g, a + 0.1, L * 0.86, 0.08, H * 0.42, W * 0.08, W * 0.92, m, 0.04); C(g, 'z', L * 0.74, 0.11, W * 0.5, 0.11, W * 0.2, BLACK()); const h = C(g, 'y', L * 0.89, H * 0.44, W * 0.5, 0.02, H * 0.22, DARK()); h.rotation.z = -0.45; C(g, 'z', L * 0.95, H * 0.54, W * 0.5, 0.025, W * 0.34, BLACK());
    },
    pallet(g, L, W, H, c) {
      const m = paintOf(c, 1); [0, W * 0.7].forEach(z => { P(g, [[0.04, H * 0.05], [L * 0.76, H * 0.05], [L * 0.76, H * 0.16], [0.04, H * 0.1]], z, z + W * 0.3, m, 0.01); C(g, 'z', L * 0.1, 0.045, z + W * 0.15, 0.04, W * 0.14, BLACK()); }); P(g, [[L * 0.74, H * 0.05], [L * 0.84, H * 0.05], [L * 0.82, H * 0.34], [L * 0.76, H * 0.34]], W * 0.08, W * 0.92, m, 0.015); C(g, 'y', L * 0.86, H * 0.2, W * 0.5, W * 0.1, H * 0.24, DARK()); [W * 0.36, W * 0.64].forEach(z => C(g, 'z', L * 0.87, 0.09, z, 0.09, W * 0.1, BLACK())); const h = C(g, 'y', L * 0.92, H * 0.62, W * 0.5, 0.018, H * 0.68, m); h.rotation.z = -0.12; const t = add(g, new (T3().TorusGeometry)(W * 0.15, 0.014, 8, 24), BLACK()); t.rotation.y = Math.PI / 2; t.position.set(L * 0.965, H - W * 0.17, W * 0.5);
    },
    mixer(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68), z = W * 0.5; [W * 0.2, W * 0.74].forEach(q => B(g, 0.05, L * 0.86, H * 0.17, H * 0.22, q, q + 0.07, dk, 0.01)); [0.18, 0.68].forEach(k => { const r = H * 0.1; wheel(g, L * k, W * 0.86, 1, r, W * 0.08); wheel(g, L * k, W * 0.14, -1, r, W * 0.08); C(g, 'z', L * k, r, z, 0.03, W * 0.7, DARK()); });
      [L * 0.24, L * 0.58].forEach(x => B(g, x, x + 0.08, H * 0.2, H * 0.56, W * 0.4, W * 0.6, dk, 0.01)); C(g, 'x', L * 0.41, H * 0.58, z, W * 0.3, L * 0.18, m); C(g, 'x', L * 0.41 - L * 0.14, H * 0.58, z, W * 0.3, L * 0.1, m, W * 0.17); C(g, 'x', L * 0.41 + L * 0.14, H * 0.58, z, W * 0.17, L * 0.1, m, W * 0.3); const tr = add(g, new (T3().TorusGeometry)(W * 0.302, 0.03, 8, 36), CAST()); tr.rotation.y = Math.PI / 2; tr.position.set(L * 0.41, H * 0.58, z);
      P(g, [[L * 0.7, H * 0.04], [L * 0.98, H * 0.04], [L, H * 0.3], [L * 0.74, H * 0.3]], W * 0.18, W * 0.82, YEL(), 0.02); [W * 0.1, W * 0.86].forEach(q => { const b = B(g, -0.03, 0.03, 0, H * 0.78, 0, 0.05, dk, 0.006); b.position.set(L * 0.74, H * 0.57, q + 0.025); b.rotation.z = 0.12; }); C(g, 'z', L * 0.7, H * 0.95, z, 0.05, W * 0.74, CAST()); B(g, 0.02, L * 0.17, H * 0.23, H * 0.46, W * 0.28, W * 0.72, m, 0.03); C(g, 'y', L * 0.05, H * 0.51, W * 0.4, 0.025, H * 0.12, STEEL());
    },
    bender(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68); B(g, 0.03, L - 0.03, H * 0.1, H * 0.88, 0.03, W - 0.03, m, 0.04); [[0.1, 0.1], [0.1, 0.82], [0.82, 0.1], [0.82, 0.82]].forEach(q => C(g, 'y', L * (q[0] + 0.04), H * 0.06, W * (q[1] + 0.04), H * 0.055, 0.05, BLACK())); B(g, 0, L, H * 0.86, H * 0.92, 0, W, STEEL(), 0.012); C(g, 'y', L * 0.45, H * 0.93, W * 0.5, W * 0.26, H * 0.03, CAST()); [[0.45, 0.5], [0.6, 0.5], [0.45, 0.68], [0.33, 0.38], [0.84, 0.4], [0.84, 0.62]].forEach(q => C(g, 'y', L * q[0], H * 0.965, W * q[1], 0.026, H * 0.06, STEEL())); B(g, L * 0.2, L * 0.8, H * 0.3, H * 0.7, W - 0.032, W - 0.01, dk, 0.008); C(g, 'z', L * 0.86, H * 0.76, W - 0.015, 0.03, 0.02, RED());
    },
    weld(g, L, W, H, c) {
      const m = paintOf(c, 1), dk = paintOf(c, 0.68); [[0.14, 0.12], [0.86, 0.12], [0.14, 0.88], [0.86, 0.88]].forEach(q => C(g, 'z', L * q[0], 0.06, W * q[1], 0.058, 0.04, BLACK())); B(g, 0.01, L - 0.01, 0.11, H * 0.86, 0.02, W - 0.03, WHITE(), 0.03); B(g, 0, L, 0.1, H * 0.28, 0.015, W - 0.02, m, 0.02); B(g, 0, L, H * 0.8, H * 0.88, 0.015, W - 0.02, m, 0.02); B(g, L * 0.08, L * 0.52, H * 0.46, H * 0.74, W - 0.035, W - 0.02, DARK(), 0.006); B(g, L * 0.12, L * 0.48, H * 0.5, H * 0.72, W - 0.025, W - 0.014, SCREEN(), 0); C(g, 'z', L * 0.68, H * 0.68, W - 0.02, 0.03, 0.03, RED()); for (let i = 0; i < 6; i++) B(g, L * 0.6, L * 0.92, H * (0.34 + i * 0.035), H * (0.35 + i * 0.035), W - 0.034, W - 0.026, dk, 0);
      const t = add(g, new (T3().TorusGeometry)(0.12, 0.018, 8, 24), YEL()); t.rotation.y = Math.PI / 2; t.position.set(L * 0.93, H * 0.6, W * 0.5); [W * 0.2, W * 0.8].forEach(z => C(g, 'y', L * 0.9, H * 0.93, z, 0.014, H * 0.12, STEEL())); C(g, 'z', L * 0.9, H * 0.98, W * 0.5, 0.016, W * 0.62, STEEL()); B(g, L * 0.2, L * 0.4, H * 0.88, H * 0.94, W * 0.4, W * 0.5, DARK(), 0.01);
    }
  };
  /* group for one machine, turned if needed, with its corner at 0,0,0 */
  function machine(it) { const g = new (T3().Group)(), q = new (T3().Group)(); (Object.prototype.hasOwnProperty.call(MK, it.shape) ? MK[it.shape] : MK.box)(q, it.L, it.W, it.H, it.color); if (it.rot) { q.rotation.y = Math.PI / 2; q.position.z = it.L; } g.add(q); return g; }
  /* soft studio light for reflections */
  function env(rnd) {
    const THREE = T3(), s = new THREE.Scene(), p = (c, i) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: 2 }), b = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); s.add(o); };
    b(20, 12, 20, 0, 4, 0, p('#aebccf', 0.42)); b(20, 0.2, 20, 0, -1.9, 0, p('#8f8a82', 0.3)); b(9, 0.1, 9, 0, 9.5, 0, p('#ffffff', 5)); b(0.1, 4, 12, 9.5, 5, 0, p('#ffffff', 2.4)); b(12, 4, 0.1, 0, 5, 9.5, p('#fff4e2', 2.6));
    const g = new THREE.PMREMGenerator(rnd), t = g.fromScene(s, 0.03).texture; g.dispose(); return t;
  }
  return { truck, machine, env, kinds: Object.keys(MK) };
})();
