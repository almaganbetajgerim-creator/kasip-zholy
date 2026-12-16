/* Кәсіп жолы AI — 3D journey through the village of professions.
   Three.js r128 (procedural low-poly models) + GSAP ScrollTrigger + Lenis.
   Public API: window.KJWorld.start(opts) / enter(id) / resync() / goStation(k) / scrollTo(el) / stats */
(function () {
  const W = window;
  const POS = { college: [0, 0], agro: [-15, -8], it: [13, -10], road: [17, 4], cook: [-16, 5], gas: [-8, 14], rail: [9, 13] };
  const ORDER = ['agro', 'it', 'road', 'cook', 'gas', 'rail'];
  const MK_H = { college: 9.2, agro: 9, it: 7.6, road: 6.4, cook: 9, gas: 7.2, rail: 9.6 };

  let lenis = null, tl = null, override = null, ready = false;
  const API = { start, enter, resync, goStation, scrollTo, stats: { fps: 0, frames: 0, mobile: false, shadows: false } };
  W.KJWorld = API;

  function webgl() {
    try { const c = document.createElement('canvas'); return !!(W.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
    catch (e) { return false; }
  }
  function scrollTo(el, now) {
    if (!lenis || el == null) return false;
    lenis.resize && lenis.resize();
    lenis.scrollTo(el, now ? { offset: el === 0 ? 0 : -64, immediate: true, force: true } : { offset: -64, duration: 1.2 });
    return true;
  }
  function goStation(k) {
    if (!tl) return;
    const y = tl.scrollTrigger.labelToScroll('s' + k);
    if (lenis) lenis.scrollTo(y, { duration: 1.6 }); else W.scrollTo({ top: y, behavior: 'smooth' });
  }

  /* ---------- camera poses ---------- */
  let MOBILE = false;
  function dirOf(id) { const [x, z] = POS[id]; const l = Math.hypot(x, z) || 1; return [-x / l, -z / l]; }
  const BS = {}; // building bounding spheres, filled after the scene is built
  function ext(id) {
    // elevated 3/4 view from the plaza side, aimed at the building's centre.
    // The real distance is fitted every frame to the free part of the screen (see fit()).
    const b = BS[id], [dx, dz] = dirOf(id), sx = -dz, sz = dx;
    const x = b ? b.x : POS[id][0], y = b ? b.y : 2.5, z = b ? b.z : POS[id][1];
    return { px: x + dx * 15 + sx * 3, py: y + 11, pz: z + dz * 15 + sz * 3, tx: x, ty: y, tz: z, foc: 1 };
  }
  function inside(id) {
    const [x, z] = POS[id], [dx, dz] = dirOf(id);
    return { px: x + dx * 4.4, py: 2.1, pz: z + dz * 4.4, tx: x - dx * 1, ty: 1.9, tz: z - dz * 1, foc: 0 };
  }
  const P0 = () => MOBILE ? { px: 0, py: 58, pz: 84, tx: 0, ty: -2, tz: 2, foc: 0 } : { px: 4, py: 42, pz: 62, tx: -10, ty: -3, tz: 3, foc: 0 };
  const P7 = () => MOBILE ? { px: 0, py: 8, pz: 25, tx: 0, ty: 4.6, tz: 0, foc: 0 } : { px: 0, py: 7, pz: 21, tx: 0, ty: 4.6, tz: 0, foc: 0 };

  function start(o) {
    const root = o.root;
    if (!W.gsap || !W.ScrollTrigger || !W.THREE || !webgl()) { root.classList.add('flat'); return false; }
    gsap.registerPlugin(ScrollTrigger);
    MOBILE = matchMedia('(max-width: 760px)').matches || matchMedia('(pointer: coarse)').matches;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    API.stats.mobile = MOBILE;

    if (W.Lenis && !still) {
      lenis = API.lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(t => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }

    /* ---------- renderer ---------- */
    const R = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: !MOBILE, alpha: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(W.devicePixelRatio || 1, MOBILE ? 1.25 : 1.75));
    R.outputEncoding = THREE.sRGBEncoding;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = 0.98;
    R.shadowMap.enabled = !MOBILE;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    API.stats.shadows = !MOBILE;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xeadcc4, 130, 330); scene.fog.color.convertSRGBToLinear();
    const cam = new THREE.PerspectiveCamera(MOBILE ? 50 : 40, 1, 0.5, 600);

    /* ---------- helpers ---------- */
    const mats = {};
    function M(c, r = 0.85, m = 0, e = 0, ei = 1, flat = false) {
      const k = [c, r, m, e, ei, flat].join('|');
      if (mats[k]) return mats[k];
      const mt = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: e, emissiveIntensity: ei, flatShading: flat });
      mt.color.convertSRGBToLinear(); mt.emissive.convertSRGBToLinear(); // hex colours are authored in sRGB
      return (mats[k] = mt);
    }
    function add(par, geo, mat, x = 0, y = 0, z = 0, cast = true) {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
      m.castShadow = cast; m.receiveShadow = true; par.add(m); return m;
    }
    const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const C = (rt, rb, h, s = 16, open = false, ts = 0, tl2 = Math.PI * 2) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open, ts, tl2);
    function gable(w, h, d) { // triangle cross-section in XY, extruded along Z (ridge along Z)
      const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0);
      const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g;
    }
    function ctex(w, h, draw, rep) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
      if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
      return t;
    }
    function sign(par, text, bg, fg, w, h, x, y, z, ry = 0, glow = false) {
      const t = ctex(512, Math.round(512 * h / w), (c, cw, ch) => {
        c.fillStyle = bg; c.fillRect(0, 0, cw, ch);
        c.fillStyle = fg; c.font = `700 ${Math.round(ch * 0.6)}px "Noto Serif", Georgia, serif`;
        c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, cw / 2, ch * 0.55);
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: glow ? false : true }));
      m.position.set(x, y, z); m.rotation.y = ry; par.add(m); return m;
    }
    function group(id) {
      const g = new THREE.Group(); const [x, z] = POS[id];
      g.position.set(x, 0, z); g.rotation.y = id === 'college' ? 0 : Math.atan2(-x, -z);
      scene.add(g); GR[id] = g; return g;
    }
    const GR = {};
    const glass = M(0x2c5560, 0.18, 0.45, 0x0a1d22);
    const warm = M(0xffd59a, 0.5, 0, 0xffa24a, 0.55);
    const white = M(0xf4efe4, 0.7);
    const dark = M(0x2b2b2b, 0.8);
    const yellow = M(0xf0b20a, 0.55, 0.1);
    const steel = M(0xbfc4c8, 0.35, 0.75);
    const anim = []; // per-frame updaters

    /* ---------- lights ---------- */
    scene.add(new THREE.HemisphereLight(0xfff0d4, 0x58663a, 0.78));
    const sun = new THREE.DirectionalLight(0xffd29a, 2.1);
    sun.position.set(-38, 46, 30);
    if (!MOBILE) {
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
      const sc = sun.shadow.camera; sc.left = -36; sc.right = 36; sc.top = 36; sc.bottom = -36; sc.near = 5; sc.far = 140;
      sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    }
    scene.add(sun);
    const fillL = new THREE.DirectionalLight(0xbfd8ff, 0.35); fillL.position.set(30, 20, -30); scene.add(fillL);

    /* ---------- terrain: floating island over a hazy valley ---------- */
    const noise = (x, z) => Math.sin(x * 0.37 + z * 0.11) * 0.6 + Math.sin(z * 0.53 - x * 0.21) * 0.5 + Math.sin((x + z) * 1.3) * 0.25;
    {
      const g = C(30, 23, 6, 64, false); g.translate(0, -3, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i); if (y > -0.05) continue;
        const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.04 * noise(a * 9, y * 2);
        p.setXYZ(i, x * k, y + 0.4 * Math.sin(a * 13), z * k);
      }
      g.computeVertexNormals();
      add(scene, g, M(0x9a7752, 0.95, 0, 0, 1, true), 0, 0, 0, false);
      const u = new THREE.ConeGeometry(23, 15, 40, 4); u.rotateX(Math.PI);
      const q = u.attributes.position;
      for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), k = 1 + 0.12 * noise(x * 0.4, y * 0.6); q.setXYZ(i, x * k, y, z * k); }
      u.computeVertexNormals();
      add(scene, u, M(0x7d6146, 1, 0, 0, 1, true), 0, -13.4, 0, false);
      const grassT = ctex(256, 256, (c, w, h) => {
        c.fillStyle = '#8fa35a'; c.fillRect(0, 0, w, h);
        for (let i = 0; i < 1400; i++) { c.fillStyle = ['#9db267', '#829853', '#a7b96f', '#7b8f4c'][i % 4]; c.fillRect(Math.random() * w, Math.random() * h, 2, 3); }
      }, [10, 10]);
      const top = add(scene, new THREE.CircleGeometry(30.6, 64), new THREE.MeshStandardMaterial({ map: grassT, roughness: 1 }), 0, 0.01, 0, false);
      top.rotation.x = -Math.PI / 2;
      // valley far below + hills
      const v = add(scene, new THREE.PlaneGeometry(900, 900), M(0xcdbf98, 1), 0, -34, 0, false); v.rotation.x = -Math.PI / 2;
      const hc = [0xc6b78a, 0xb4ae7c, 0xa6a66f, 0xbfb185];
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2 + Math.sin(i * 7) * 0.2, d = 120 + (i % 3) * 22, h = 18 + (i * 37 % 19);
        const hill = add(scene, new THREE.ConeGeometry(26 + (i % 4) * 7, h, 7), M(hc[i % 4], 1, 0, 0, 1, true), Math.cos(a) * d, -34 + h / 2, Math.sin(a) * d, false);
        hill.rotation.y = i;
      }
    }

    /* ---------- roads ---------- */
    const roadMat = M(0x9d978a, 0.95);
    const roadPts = [];
    function ribbon(curve, w, mat, y = 0.05) {
      const n = 48, pts = curve.getSpacedPoints(n), pos = [], idx = [];
      for (let i = 0; i <= n; i++) {
        const t = curve.getTangentAt(i / n), nx = -t.z, nz = t.x, l = Math.hypot(nx, nz) || 1, p = pts[i];
        pos.push(p.x + nx / l * w / 2, y, p.z + nz / l * w / 2, p.x - nx / l * w / 2, y, p.z - nz / l * w / 2);
        roadPts.push([p.x, p.z]);
        if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); return m;
    }
    {
      const ring = add(scene, new THREE.RingGeometry(7.2, 9, 64), roadMat, 0, 0.045, 9, false); ring.rotation.x = -Math.PI / 2;
      for (let a = 0; a < 64; a++) roadPts.push([Math.cos(a / 10) * 8, 9 + Math.sin(a / 10) * 8]);
      const plaza = add(scene, C(7.2, 7.2, 0.08, 48), M(0xe3d7bf, 0.9), 0, 0.04, 9, false);
      // fountain
      add(scene, C(2.2, 2.4, 0.6, 32), M(0xd9ccb1, 0.8), 0, 0.3, 9);
      add(scene, C(1.9, 1.9, 0.05, 32), M(0x7cc3cf, 0.15, 0.2), 0, 0.58, 9, false);
      add(scene, C(0.25, 0.35, 1.6, 12), M(0xd9ccb1, 0.8), 0, 1.2, 9);
      const jet = add(scene, new THREE.SphereGeometry(0.45, 12, 8), M(0xbfe9f0, 0.1, 0, 0x6fd3e0, 0.4), 0, 2.1, 9, false);
      anim.push(t => { const s = 1 + 0.12 * Math.sin(t * 5); jet.scale.set(s, 1.3 - s * 0.3, s); });
      // ornament flower bed (kazakh-style pattern in yellow flowers)
      const orn = ctex(256, 256, (c, w, h) => {
        c.fillStyle = '#6f9a45'; c.beginPath(); c.arc(w / 2, h / 2, w / 2, 0, 7); c.fill();
        c.strokeStyle = '#f2c94c'; c.lineWidth = 14; c.lineCap = 'round';
        for (let k = 0; k < 4; k++) {
          c.save(); c.translate(w / 2, h / 2); c.rotate(k * Math.PI / 2);
          c.beginPath(); c.moveTo(0, -30); c.bezierCurveTo(40, -70, 90, -40, 70, -10); c.bezierCurveTo(60, 10, 40, 0, 45, -15); c.stroke(); c.restore();
        }
      });
      for (const s of [-1, 1]) {
        const bed = add(scene, new THREE.CircleGeometry(2.4, 40), new THREE.MeshStandardMaterial({ map: orn, roughness: 1 }), s * 4.6, 0.09, 9, false);
        bed.rotation.x = -Math.PI / 2;
      }
      for (const id of ORDER) {
        const [x, z] = POS[id], [dx, dz] = dirOf(id), l = Math.hypot(x, z);
        const end = new THREE.Vector3(x + dx * 4.5, 0, z + dz * 4.5);
        const st = new THREE.Vector3(-dx * 8, 0, 9 - dz * 8);
        const mid = st.clone().lerp(end, 0.5); mid.x += -dz * 3; mid.z += dx * 3;
        ribbon(new THREE.QuadraticBezierCurve3(st, mid, end), 2.2, roadMat);
      }
      ribbon(new THREE.LineCurve3(new THREE.Vector3(0, 0, 4.4), new THREE.Vector3(0, 0, 1.2)), 3, roadMat, 0.06);
    }

    /* ---------- college (centre) ---------- */
    {
      const g = group('college');
      add(g, B(13.4, 0.5, 7.2), M(0xd6c9ae), 0, 0.25, 0);
      add(g, B(12.6, 4.6, 6.2), M(0xf0e4cb, 0.8), 0, 2.8, 0);
      add(g, B(12.8, 0.35, 6.4), M(0xc7b38f), 0, 5.1, 0);
      add(g, gable(6.8, 2.3, 13.2), M(0x2b6c66, 0.65), 0, 5.25, 0).rotation.y = Math.PI / 2;
      add(g, B(4.8, 5.8, 1.7), M(0xf7eedb, 0.75), 0, 3.2, 3.8);
      add(g, gable(5.3, 1.5, 1.9), M(0x2b6c66, 0.65), 0, 6.1, 3.8);
      for (const x of [-1.8, -0.62, 0.62, 1.8]) add(g, C(0.22, 0.25, 3.8, 12), M(0xffffff, 0.55), x, 2.4, 4.75);
      sign(g, 'КОЛЛЕДЖ', '#2b6c66', '#f7eedb', 3.8, 0.72, 0, 5.15, 4.66);
      for (const y of [1.9, 3.7]) for (let i = 0; i < 8; i++) { const x = -5.6 + i * 1.6; if (Math.abs(x) < 2.6) continue; add(g, B(0.9, 1.15, 0.12), glass, x, y, 3.12, false); add(g, B(1.05, 0.12, 0.2), white, x, y - 0.65, 3.14, false); }
      add(g, B(1.7, 2.5, 0.2), M(0x1f5a55, 0.4, 0.3), 0, 1.75, 4.62);
      add(g, B(5.8, 0.3, 1.6), M(0xd6c9ae), 0, 0.15, 5.4);
      add(g, B(5.2, 0.3, 1), M(0xd6c9ae), 0, 0.45, 5.2);
      add(g, C(0.07, 0.07, 4.4, 8), steel, 0, 9.7, -1);
      const flagT = ctex(240, 140, (c, w, h) => {
        c.fillStyle = '#00a7c7'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#ffd200'; c.beginPath(); c.arc(w * 0.55, h * 0.45, 26, 0, 7); c.fill();
        c.beginPath(); c.moveTo(w * 0.36, h * 0.78); c.quadraticCurveTo(w * 0.55, h * 0.58, w * 0.74, h * 0.78); c.lineTo(w * 0.55, h * 0.7); c.fill();
        c.fillRect(10, 8, 10, h - 16);
      });
      const fg = new THREE.PlaneGeometry(2.2, 1.3, 12, 1);
      const flag = add(g, fg, new THREE.MeshStandardMaterial({ map: flagT, side: THREE.DoubleSide, roughness: 0.8 }), 1.13, 11.2, -1, false);
      const base = fg.attributes.position.array.slice();
      anim.push(t => {
        const p = fg.attributes.position;
        for (let i = 0; i < p.count; i++) { const x = base[i * 3]; p.setZ(i, Math.sin(x * 2.4 - t * 4) * 0.12 * (x + 1.1)); }
        p.needsUpdate = true;
      });
    }

    /* ---------- agro farm + field + tractor ---------- */
    {
      const g = group('agro');
      add(g, B(7.2, 4, 6.2), M(0xe9e4d6, 0.85), 0, 2, 0);
      add(g, gable(8, 2.9, 6.8), M(0x2f6e58, 0.65), 0, 4, 0);
      add(g, gable(7.1, 2.55, 0.12), M(0xe9e4d6), 0, 4, 3.12);
      add(g, B(3.2, 3.1, 0.15), M(0x6b4a2f), 0, 1.55, 3.18);
      for (const s of [1, -1]) { const t = add(g, B(4.3, 0.2, 0.1), white, 0, 1.55, 3.28, false); t.rotation.z = 0.77 * s; }
      add(g, B(3.5, 0.22, 0.12), white, 0, 3.15, 3.26, false);
      add(g, C(0.55, 0.55, 0.12, 20), M(0x2f6e58), 0, 5.2, 3.26, false).rotation.x = Math.PI / 2;
      for (const sx of [5.4, 8]) {
        add(g, C(1.3, 1.3, 6.6, 24), steel, sx, 3.3, -0.6);
        add(g, new THREE.ConeGeometry(1.42, 1.3, 24), M(0xa7aeb3, 0.3, 0.8), sx, 7.25, -0.6);
        for (const y of [1.6, 3.3, 5]) add(g, new THREE.TorusGeometry(1.32, 0.06, 6, 24), M(0x8d959b, 0.4, 0.8), sx, y, -0.6, false).rotation.x = Math.PI / 2;
      }
      add(g, B(0.3, 7.5, 0.3), steel, 6.7, 4, 0.9); add(g, B(3, 0.25, 0.25), steel, 6.7, 7.6, 0.1);
      for (let i = 0; i < 5; i++) add(g, C(0.55, 0.55, 1.1, 16), M(0xd8b35a, 0.95), -4.6 + (i % 3) * 1.2, 0.55 + Math.floor(i / 3) * 1.05, 3.8 - (i % 2) * 0.4).rotation.z = Math.PI / 2;
      // fence
      for (let i = 0; i < 9; i++) add(g, B(0.15, 1, 0.15), M(0x8a6a48), -8.5, 0.5, -4 + i * 1.2);
      add(g, B(0.08, 0.12, 9.8), M(0x8a6a48), -8.5, 0.85, 0.8); add(g, B(0.08, 0.12, 9.8), M(0x8a6a48), -8.5, 0.45, 0.8);
      // wheat field (world coords)
      const fx = -23, fz = -0.5;
      const fieldT = ctex(256, 256, (c, w, h) => { for (let y = 0; y < h; y += 8) { c.fillStyle = y % 16 ? '#d9b453' : '#c99f3f'; c.fillRect(0, y, w, 8); } });
      const field = add(scene, new THREE.PlaneGeometry(10, 13), new THREE.MeshStandardMaterial({ map: fieldT, roughness: 1 }), fx, 0.05, fz, false); field.rotation.x = -Math.PI / 2;
      const nW = MOBILE ? 260 : 620, wheat = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 0.95, 5), M(0xe0b955, 0.9), nW);
      const d = new THREE.Object3D();
      for (let i = 0; i < nW; i++) {
        const x = fx - 4.6 + Math.random() * 9.2, z = fz - 6.2 + Math.random() * 12.4;
        if (Math.hypot((x - fx) / 3.6, (z - fz) / 4.6) > 0.78 && Math.hypot((x - fx) / 3.6, (z - fz) / 4.6) < 1.22) { i--; continue; } // tractor lane
        d.position.set(x, 0.45, z); d.rotation.set((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3); d.scale.setScalar(0.8 + Math.random() * 0.5); d.updateMatrix(); wheat.setMatrixAt(i, d.matrix);
      }
      wheat.castShadow = !MOBILE; scene.add(wheat);
      // tractor
      const tr = new THREE.Group(), green = M(0x2e8a3c, 0.5, 0.15);
      add(tr, B(2.3, 0.9, 1.15), green, 0.2, 1.05, 0); add(tr, B(1.3, 0.75, 1.0), green, 1.4, 1.0, 0);
      add(tr, B(1.1, 1.25, 1.1), glass, -0.4, 2.1, 0); add(tr, B(1.3, 0.12, 1.25), green, -0.4, 2.78, 0);
      add(tr, C(0.07, 0.07, 1, 8), dark, 1.6, 1.8, 0.3);
      const wheels = [];
      for (const s of [-1, 1]) {
        const rw = add(tr, C(0.82, 0.82, 0.5, 18), dark, -0.6, 0.82, s * 0.78); rw.rotation.x = Math.PI / 2; wheels.push(rw);
        add(tr, C(0.45, 0.45, 0.52, 12), yellow, -0.6, 0.82, s * 0.79).rotation.x = Math.PI / 2;
        const fw = add(tr, C(0.46, 0.46, 0.34, 14), dark, 1.5, 0.46, s * 0.62); fw.rotation.x = Math.PI / 2; wheels.push(fw);
        add(tr, C(0.24, 0.24, 0.36, 10), yellow, 1.5, 0.46, s * 0.63).rotation.x = Math.PI / 2;
      }
      scene.add(tr);
      anim.push(t => {
        const a = t * 0.22, x = fx + 3.6 * Math.cos(a), z = fz + 4.6 * Math.sin(a), dx = -3.6 * Math.sin(a), dz = 4.6 * Math.cos(a);
        tr.position.set(x, 0, z); tr.rotation.y = Math.atan2(-dz, dx); wheels.forEach(w => w.rotation.y = -t * 2.2);
      });
      // wind turbine at the island edge
      const wt = new THREE.Group(); wt.position.set(-24, 0, -15); scene.add(wt);
      add(wt, C(0.18, 0.32, 12, 10), M(0xf3f3f0, 0.5), 0, 6, 0); add(wt, B(0.8, 0.6, 1.4), M(0xf3f3f0, 0.5), 0, 12.1, 0.2);
      const rotor = new THREE.Group(); rotor.position.set(0, 12.1, 0.95); wt.add(rotor);
      for (let k = 0; k < 3; k++) { const b = add(rotor, B(0.32, 5.2, 0.08), M(0xfafafa, 0.5), 0, 2.6, 0); const p = new THREE.Group(); p.rotation.z = k * 2.094; p.add(b); rotor.add(p); }
      wt.rotation.y = 0.8;
      anim.push(t => rotor.rotation.z = t * 1.1);
    }

    /* ---------- IT centre ---------- */
    {
      const g = group('it');
      add(g, B(10, 0.4, 7), M(0xd5d6d0), 0, 0.2, 0);
      add(g, B(9, 5.2, 6.2), M(0xeef0ec, 0.55), 0, 2.8, 0);
      const gl = M(0x3a8f8a, 0.12, 0.55, 0x0f6d64, 0.35);
      add(g, B(8.4, 4.2, 0.15), gl, 0.3, 2.7, 3.12, false);
      for (let i = 0; i < 8; i++) add(g, B(0.12, 4.4, 0.25), M(0x23302f, 0.4, 0.5), -3.7 + i * 1.15, 2.7, 3.2, false);
      for (const y of [1.55, 3.05, 4.7]) add(g, B(8.6, 0.12, 0.25), M(0x23302f, 0.4, 0.5), 0.3, y, 3.2, false);
      add(g, B(2.6, 6.6, 6.6), M(0x1c3634, 0.5, 0.2), -5.6, 3.3, 0);
      const itT = ctex(256, 384, (c, w, h) => {
        c.fillStyle = '#1c3634'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#2fe0c8'; c.lineWidth = 5;
        for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(20, 230 + i * 22); c.lineTo(90 + i * 12, 230 + i * 22); c.lineTo(120 + i * 14, 200 + i * 10); c.lineTo(230, 200 + i * 10); c.stroke(); c.beginPath(); c.arc(230, 200 + i * 10, 5, 0, 7); c.fillStyle = '#2fe0c8'; c.fill(); }
        c.fillStyle = '#ffffff'; c.font = '800 150px Inter, Arial, sans-serif'; c.textAlign = 'center'; c.fillText('IT', w / 2, 160);
      });
      const itS = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.45), new THREE.MeshBasicMaterial({ map: itT, toneMapped: false }));
      itS.position.set(-5.6, 3.9, 3.32); g.add(itS);
      for (let i = 0; i < 6; i++) { const p = add(g, B(1.5, 0.07, 1), M(0x1d3557, 0.25, 0.6), -2.6 + (i % 3) * 2.1, 5.65, -1.6 + Math.floor(i / 3) * 1.7); p.rotation.x = -0.35; }
      add(g, B(1.2, 0.8, 1), M(0xb9bcbd, 0.5, 0.4), 3.2, 5.8, 1.8);
      add(g, C(0.05, 0.05, 2.2, 6), steel, 3.6, 6.9, -2);
      // screens glowing inside
      const scr = M(0x9ff0ff, 0.3, 0, 0x2bc4e8, 1.2);
      for (let i = 0; i < 5; i++) add(g, B(0.9, 0.55, 0.05), scr, -2.8 + i * 1.6, 1.4, 2.7, false);
      anim.push(t => { gl.emissiveIntensity = 0.3 + 0.12 * Math.sin(t * 1.5); scr.emissiveIntensity = 1 + 0.25 * Math.sin(t * 7); });
    }

    /* ---------- road machinery park ---------- */
    {
      const g = group('road');
      add(g, B(13, 0.08, 11), M(0x8e8a83, 0.95), 0, 0.05, 1.5, false);
      const corr = ctex(256, 64, (c, w, h) => { for (let x = 0; x < w; x += 8) { c.fillStyle = x % 16 ? '#c1bdb3' : '#a9a59c'; c.fillRect(x, 0, 8, h); } }, [6, 1]);
      const hg = C(3.8, 3.8, 9.4, 28, true, -Math.PI / 2, Math.PI);
      const hm = add(g, hg, new THREE.MeshStandardMaterial({ map: corr, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }), 0, 0, -1.5); hm.rotation.x = -Math.PI / 2;
      add(g, new THREE.CircleGeometry(3.8, 28, 0, Math.PI), M(0xa9a59c, 0.6, 0.3), 0, 0, -6.2).rotation.y = Math.PI;
      add(g, new THREE.CircleGeometry(3.8, 28, 0, Math.PI), yellow, 0, 0, 3.2);
      add(g, B(4.6, 3.3, 0.1), M(0x2b2b2b, 0.9), 0, 1.65, 3.26, false);
      add(g, B(7.6, 0.35, 0.12), dark, 0, 3.6, 3.27, false);
      // excavator
      const ex = new THREE.Group(); ex.position.set(-4.4, 0, 4.6); ex.rotation.y = 0.6; g.add(ex);
      for (const s of [-1, 1]) add(ex, B(2.8, 0.65, 0.62), dark, 0, 0.33, s * 0.85);
      const top = new THREE.Group(); top.position.y = 0.7; ex.add(top);
      add(top, B(2.2, 1, 1.9), yellow, -0.2, 0.55, 0); add(top, B(0.95, 1.15, 1), glass, 0.55, 1.5, 0.35);
      add(top, B(0.9, 0.7, 1.9), yellow, -1.25, 0.6, 0);
      const boom = new THREE.Group(); boom.position.set(0.7, 1.1, -0.35); top.add(boom);
      add(boom, B(3.2, 0.38, 0.38), yellow, 1.5, 0, 0);
      const stick = new THREE.Group(); stick.position.set(3.05, 0, 0); boom.add(stick);
      add(stick, B(0.32, 2.2, 0.32), yellow, 0, -1.05, 0);
      const bucket = add(stick, B(0.75, 0.6, 0.8), dark, 0.2, -2.2, 0);
      anim.push(t => { boom.rotation.z = 0.35 + 0.22 * Math.sin(t * 0.9); stick.rotation.z = -0.35 + 0.3 * Math.sin(t * 0.9 + 1); top.rotation.y = 0.35 * Math.sin(t * 0.45); bucket.rotation.z = 0.3 * Math.sin(t * 0.9 + 2); });
      // road roller
      const ro = new THREE.Group(); g.add(ro);
      add(ro, B(2.1, 1.1, 1.3), yellow, 0, 1.1, 0); add(ro, B(1, 1, 1.1), glass, -0.3, 2.1, 0); add(ro, B(1.2, 0.12, 1.3), yellow, -0.3, 2.66, 0);
      const drum = add(ro, C(0.72, 0.72, 1.7, 22), M(0x8b9096, 0.35, 0.7), 1.45, 0.72, 0); drum.rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) add(ro, C(0.5, 0.5, 0.3, 14), dark, -0.8, 0.5, s * 0.6).rotation.x = Math.PI / 2;
      anim.push(t => { const x = 3.5 + 1.6 * Math.sin(t * 0.35); ro.position.set(x, 0, 6); drum.rotation.y = -x * 1.4; });
      for (let i = 0; i < 6; i++) { const c = add(g, new THREE.ConeGeometry(0.22, 0.65, 10), M(0xf06a1d, 0.6), 1.4 + i * 0.9, 0.33, 7.6); add(c, C(0.15, 0.17, 0.12, 10), white, 0, 0.02, 0, false); }
      for (let i = 0; i < 3; i++) add(g, C(0.45, 0.45, 3, 14), M(0x9a9a95, 0.6, 0.3), 5.2, 0.45 + (i === 2 ? 0.78 : 0), -1 + (i % 2) * 0.95 + (i === 2 ? 0.47 : 0)).rotation.x = Math.PI / 2;
    }

    /* ---------- restaurant ---------- */
    {
      const g = group('cook');
      const brick = ctex(256, 128, (c, w, h) => {
        c.fillStyle = '#9b4a37'; c.fillRect(0, 0, w, h); c.strokeStyle = '#7a3628'; c.lineWidth = 3;
        for (let y = 0; y < h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 16); c.stroke(); } }
      }, [3, 2]);
      add(g, B(8.4, 4.2, 6.2), new THREE.MeshStandardMaterial({ map: brick, roughness: 0.9 }), 0, 2.1, 0);
      add(g, gable(7, 2.4, 9), M(0x3d3634, 0.75), 0, 4.2, 0).rotation.y = Math.PI / 2;
      add(g, B(0.8, 1.8, 0.8), M(0x7a3628), 2.6, 5.6, -1);
      for (const x of [-2.8, -1.1, 1.1, 2.8]) { if (Math.abs(x) < 1.5) continue; add(g, B(1.5, 1.6, 0.12), warm, x, 1.6, 3.12, false); add(g, new THREE.CircleGeometry(0.75, 14, 0, Math.PI), warm, x, 2.4, 3.13, false); }
      add(g, B(1.4, 2.4, 0.15), M(0x5a1f1a), 0, 1.2, 3.14);
      const aw = ctex(256, 64, (c, w, h) => { for (let x = 0; x < w; x += 32) { c.fillStyle = x % 64 ? '#ffffff' : '#d8312b'; c.fillRect(x, 0, 32, h); } });
      const awn = add(g, B(8, 0.08, 1.7), new THREE.MeshStandardMaterial({ map: aw, roughness: 0.8 }), 0, 3.05, 3.85); awn.rotation.x = 0.38;
      const hat = new THREE.Group(); hat.position.set(0, 6.4, 0.6); g.add(hat);
      add(hat, C(0.85, 0.8, 1, 18), white, 0, 0, 0);
      for (const [x, z] of [[-0.45, 0], [0.45, 0], [0, 0.4], [0, -0.4], [0, 0]]) add(hat, new THREE.SphereGeometry(0.62, 14, 10), white, x, 0.75, z);
      anim.push(t => hat.rotation.y = t * 0.6);
      for (let i = 0; i < 3; i++) {
        const x = -3 + i * 3, z = 6;
        add(g, C(0.6, 0.6, 0.06, 16), M(0xf4efe4), x, 0.78, z); add(g, C(0.06, 0.06, 0.78, 6), dark, x, 0.39, z);
        add(g, C(0.04, 0.04, 2.2, 6), dark, x, 1.5, z);
        const um = add(g, new THREE.ConeGeometry(1.3, 0.55, 12), M(i % 2 ? 0xd8312b : 0xf4efe4, 0.8), x, 2.6, z);
        for (const s of [-1, 1]) add(g, B(0.45, 0.5, 0.45), M(0x7a5a3c), x + s * 0.9, 0.25, z);
      }
      // warm lights flicker softly
      anim.push(t => warm.emissiveIntensity = 0.5 + 0.06 * Math.sin(t * 3));
    }

    /* ---------- gas facility ---------- */
    {
      const g = group('gas');
      add(g, B(8.4, 3.8, 5.2), M(0xf0ece2, 0.75), 0, 1.9, 0);
      add(g, B(8.6, 0.45, 5.4), M(0xe07a1f, 0.6), 0, 3.95, 0);
      add(g, B(8.45, 0.35, 5.25), yellow, 0, 0.6, 0);
      for (const x of [-2.6, 2.6]) add(g, B(1.6, 1.3, 0.12), glass, x, 2.3, 2.62, false);
      add(g, B(1.4, 2.3, 0.15), M(0x6b6b6b, 0.5, 0.4), 0, 1.15, 2.65);
      const fl = ctex(256, 256, (c, w, h) => {
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(w / 2, h / 2, w / 2 - 4, 0, 7); c.fill();
        c.fillStyle = '#f07a1a'; c.beginPath(); c.moveTo(128, 40); c.bezierCurveTo(190, 110, 200, 160, 128, 215); c.bezierCurveTo(56, 160, 70, 110, 112, 80); c.bezierCurveTo(112, 120, 128, 130, 128, 40); c.fill();
        c.fillStyle = '#ffd04a'; c.beginPath(); c.moveTo(128, 120); c.bezierCurveTo(160, 160, 150, 190, 128, 205); c.bezierCurveTo(106, 190, 100, 160, 128, 120); c.fill();
      });
      const fs = new THREE.Mesh(new THREE.CircleGeometry(0.9, 32), new THREE.MeshBasicMaterial({ map: fl, toneMapped: false })); fs.position.set(0, 3.1, 2.65); g.add(fs);
      const pipe = M(0xf2c230, 0.4, 0.3);
      for (const y of [1.2, 2.0]) add(g, C(0.2, 0.2, 9.4, 12), pipe, 0.2, y, 3.1).rotation.z = Math.PI / 2;
      for (const x of [-3.6, -1.4, 1.6, 3.8]) add(g, C(0.18, 0.18, 2.4, 10), pipe, x, 1.6, 3.1);
      for (const x of [-2.5, 2.7]) { const v = add(g, new THREE.TorusGeometry(0.32, 0.07, 8, 16), M(0xd42a1f, 0.5), x, 2.0, 3.4); }
      for (const z of [-1.2, 1.2]) {
        const tk = new THREE.Group(); tk.position.set(6.4, 1.3, z); g.add(tk);
        add(tk, C(0.85, 0.85, 3.4, 20), steel, 0, 0, 0).rotation.z = Math.PI / 2;
        for (const s of [-1, 1]) add(tk, new THREE.SphereGeometry(0.85, 16, 10), steel, s * 1.7, 0, 0);
        for (const s of [-1, 1]) add(tk, B(0.3, 0.9, 1.2), M(0x6b6b6b), s * 1.1, -0.85, 0);
      }
      add(g, C(0.22, 0.26, 7, 10), M(0x9da3a8, 0.4, 0.7), -5.4, 3.5, -1.5);
      const flame = add(g, new THREE.ConeGeometry(0.4, 1.4, 10), new THREE.MeshBasicMaterial({ color: 0xffa630, transparent: true, opacity: 0.92 }), -5.4, 7.7, -1.5, false);
      const flame2 = add(g, new THREE.ConeGeometry(0.22, 0.8, 10), new THREE.MeshBasicMaterial({ color: 0xfff2a8 }), -5.4, 7.45, -1.5, false);
      const glow = new THREE.PointLight(0xffa040, 1.2, 9); glow.position.set(-5.4, 8, -1.5); g.add(glow);
      anim.push(t => { const s = 1 + 0.18 * Math.sin(t * 13) + 0.08 * Math.sin(t * 29); flame.scale.set(1, s, 1); flame2.scale.set(1, 2 - s, 1); glow.intensity = 1 + 0.4 * Math.sin(t * 17); });
    }

    /* ---------- railway station + track + train ---------- */
    {
      const g = group('rail');
      add(g, B(10.4, 0.45, 5.6), M(0xd6c9ae), 0, 0.22, 0);
      add(g, B(10, 4.4, 5), M(0xefe5cf, 0.8), 0, 2.4, 0);
      add(g, gable(5.6, 1.8, 10.6), M(0x2e5d62, 0.65), 0, 4.6, 0).rotation.y = Math.PI / 2;
      for (let i = 0; i < 5; i++) {
        const x = -4 + i * 2; if (i === 2) continue;
        add(g, B(1.1, 1.7, 0.12), glass, x, 2.1, 2.52, false); add(g, new THREE.CircleGeometry(0.55, 14, 0, Math.PI), glass, x, 2.95, 2.53, false);
      }
      add(g, B(1.6, 2.8, 0.15), M(0x5b3a26), 0, 1.6, 2.55); add(g, new THREE.CircleGeometry(0.8, 16, 0, Math.PI), M(0x5b3a26), 0, 3, 2.56, false);
      add(g, B(2, 3.4, 2), M(0xefe5cf, 0.8), 0, 6.3, 0.6);
      add(g, new THREE.ConeGeometry(1.7, 1.8, 4), M(0x2e5d62, 0.65), 0, 8.9, 0.6).rotation.y = Math.PI / 4;
      const clk = ctex(256, 256, (c, w, h) => {
        c.fillStyle = '#fffdf6'; c.beginPath(); c.arc(128, 128, 120, 0, 7); c.fill(); c.strokeStyle = '#2e5d62'; c.lineWidth = 12; c.stroke();
        c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.moveTo(128, 128); c.lineTo(128, 50); c.moveTo(128, 128); c.lineTo(180, 150); c.stroke();
      });
      const cf = new THREE.Mesh(new THREE.CircleGeometry(0.75, 32), new THREE.MeshBasicMaterial({ map: clk })); cf.position.set(0, 6.6, 1.62); g.add(cf);
      // platform canopy behind the station
      add(g, B(11, 0.5, 3), M(0xcfc6b4), 0, 0.25, -4);
      for (let i = 0; i < 5; i++) add(g, C(0.1, 0.1, 3, 8), dark, -4.4 + i * 2.2, 1.9, -5);
      add(g, B(11.2, 0.15, 3.2), M(0x2e5d62, 0.6), 0, 3.4, -4.4);
      // track along z = 21 (world)
      const tz = 21, n = 46;
      add(scene, B(44, 0.25, 3.2), M(0xb7ad9a, 1), 0, 0.12, tz, false);
      const sl = new THREE.InstancedMesh(B(0.35, 0.15, 2.6), M(0x6a5240, 0.9), n), d = new THREE.Object3D();
      for (let i = 0; i < n; i++) { d.position.set(-21.5 + i * 0.95, 0.3, tz); d.updateMatrix(); sl.setMatrixAt(i, d.matrix); }
      sl.receiveShadow = true; scene.add(sl);
      for (const s of [-0.7, 0.7]) add(scene, B(44, 0.14, 0.12), M(0x8a8f94, 0.3, 0.8), 0, 0.44, tz + s, false);
      const train = new THREE.Group(); train.position.set(0, 0.5, tz); scene.add(train);
      const body = M(0x1f6f8b, 0.45, 0.25), stripe = M(0xf2c230, 0.5), cream = M(0xf1e8d4, 0.6);
      add(train, B(5.4, 2.1, 1.9), body, 0, 1.25, 0); add(train, B(5.45, 0.25, 1.95), stripe, 0, 0.75, 0);
      const nose = add(train, B(1.3, 1.5, 1.85), body, 3.2, 0.95, 0); add(train, B(0.1, 0.8, 1.5), glass, 2.68, 1.85, 0, false);
      add(train, B(0.1, 0.6, 1.4), glass, 3.86, 1.3, 0, false); nose.rotation.z = -0.25;
      for (let k = 0; k < 2; k++) {
        const x = -5.9 - k * 6;
        add(train, B(5.6, 1.9, 1.8), k ? cream : M(0x2a8178, 0.5, 0.2), x, 1.15, 0);
        for (let w = 0; w < 4; w++) add(train, B(0.8, 0.6, 1.82), glass, x - 2 + w * 1.3, 1.45, 0, false);
      }
      for (let w = 0; w < 10; w++) for (const s of [-0.7, 0.7]) add(train, C(0.32, 0.32, 0.18, 12), dark, 2.2 - w * 1.6, 0.25, s).rotation.x = Math.PI / 2;
      const head = new THREE.PointLight(0xfff1c0, 0.8, 7); head.position.set(4, 1.2, 0); train.add(head);
      anim.push(t => { const x = 6 + 12 * Math.sin(t * 0.16); train.position.x = x; });
    }

    /* ---------- trees, bushes ---------- */
    {
      const nT = MOBILE ? 90 : 170, avoid = [];
      for (const id in POS) avoid.push([POS[id][0], POS[id][1], id === 'college' ? 9 : 7.5]);
      avoid.push([0, 9, 9.5], [-23, -0.5, 8], [-24, -15, 2.5]);
      const okAt = (x, z) => {
        if (Math.hypot(x, z) > 28) return false; if (Math.abs(z - 21) < 2.4) return false;
        for (const [ax, az, r] of avoid) if (Math.hypot(x - ax, z - az) < r) return false;
        for (let i = 0; i < roadPts.length; i += 2) if (Math.hypot(x - roadPts[i][0], z - roadPts[i][1]) < 1.9) return false;
        return true;
      };
      const trunks = new THREE.InstancedMesh(C(0.13, 0.2, 1.4, 6), M(0x6e5137, 0.9), nT);
      const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), M(0xffffff, 0.85, 0, 0, 1, true), nT);
      const pops = new THREE.InstancedMesh(new THREE.ConeGeometry(0.75, 3.6, 7), M(0xffffff, 0.85, 0, 0, 1, true), nT);
      const d = new THREE.Object3D(), col = new THREE.Color(), greens = [0x6f9440, 0x5c8536, 0x86a64b, 0x4f7a34, 0x9bb35a];
      let c1 = 0, c2 = 0, tries = 0;
      for (let i = 0; i < nT && tries < 6000; tries++) {
        const a = Math.random() * Math.PI * 2, r = 4 + Math.sqrt(Math.random()) * 24, x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!okAt(x, z)) continue;
        const s = 0.8 + Math.random() * 0.6;
        d.position.set(x, 0.7 * s, z); d.rotation.set(0, Math.random() * 6, 0); d.scale.set(s, s, s); d.updateMatrix(); trunks.setMatrixAt(i, d.matrix);
        col.setHex(greens[i % 5]).convertSRGBToLinear();
        if (Math.random() < 0.35) { d.position.y = 2.6 * s; d.updateMatrix(); pops.setMatrixAt(c2, d.matrix); pops.setColorAt(c2++, col); }
        else { d.position.y = 1.9 * s; d.scale.set(s * 1.25, s * 1.15, s * 1.25); d.updateMatrix(); crowns.setMatrixAt(c1, d.matrix); crowns.setColorAt(c1++, col); }
        i++;
      }
      crowns.count = c1; pops.count = c2;
      for (const m of [trunks, crowns, pops]) { m.castShadow = !MOBILE; m.receiveShadow = true; scene.add(m); }
      const nb = MOBILE ? 50 : 110, bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.4, 0), M(0xffffff, 0.9, 0, 0, 1, true), nb);
      const fc = [0xd35d9a, 0x9b6ad8, 0xf2c94c, 0xe46a5e, 0x6b9a43];
      for (let i = 0; i < nb; i++) {
        const a = Math.random() * Math.PI * 2, r = 7.6 + Math.random() * 3.2;
        d.position.set(Math.cos(a) * r, 0.3, 9 + Math.sin(a) * r); d.scale.setScalar(0.7 + Math.random() * 0.6); d.updateMatrix();
        bush.setMatrixAt(i, d.matrix); col.setHex(fc[i % 5]).convertSRGBToLinear(); bush.setColorAt(i, col);
      }
      scene.add(bush);
      // little people walking around the plaza
      const ppl = [], cols = [0x2b6c66, 0xd8312b, 0x3d5a98, 0xe0a43a, 0x6b4a8a, 0x2f2f2f];
      for (let i = 0; i < (MOBILE ? 8 : 16); i++) {
        const p = new THREE.Group(); add(p, C(0.18, 0.22, 0.8, 8), M(cols[i % 6], 0.7), 0, 0.5, 0); add(p, new THREE.SphereGeometry(0.17, 10, 8), M(0xe0b48c, 0.7), 0, 1.05, 0);
        scene.add(p); ppl.push([p, Math.random() * 6.28, 7.4 + Math.random() * 1.6, (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.08)]);
      }
      anim.push(t => ppl.forEach(([p, a0, r, v]) => { const a = a0 + t * v; p.position.set(Math.cos(a) * r, Math.abs(Math.sin(t * 6 + a0)) * 0.06, 9 + Math.sin(a) * r); }));
    }

    /* ---------- building bounds: main block only (hand-tuned radius) ---------- */
    const RAD = { agro: 6, it: 6, road: 6.5, cook: 5.5, gas: 6, rail: 6.5 };
    ORDER.forEach(id => { BS[id] = { x: POS[id][0], y: 3, z: POS[id][1], r: RAD[id] }; });
    API.bounds = BS;

    /* ---------- scroll-driven camera ---------- */
    const st = Object.assign({ inter: 0, foc: 0 }, P0());
    const total = 0.6 + ORDER.length * 4.4 + 1.9;
    root.style.height = Math.round(total * (MOBILE ? 44 : 40) + 100) + 'vh';
    tl = API.tl = gsap.timeline({ defaults: { ease: 'power2.inOut' }, onUpdate: () => onScroll(), scrollTrigger: { trigger: root, start: 'top top', end: 'bottom bottom', scrub: still ? true : 1.1, onUpdate: onScroll } });
    tl.addLabel('s0', 0).to({}, { duration: 0.6 });
    ORDER.forEach((id, i) => {
      tl.to(st, Object.assign({ duration: 1.3 }, ext(id)));
      if (i) tl.to(st, { inter: 0, duration: 0.3, ease: 'none' }, '<');
      tl.addLabel('s' + (i + 1)).to({}, { duration: 0.9 });
      tl.to(st, Object.assign({ duration: 0.9, ease: 'power1.in' }, inside(id)));
      tl.to(st, { inter: 1, duration: 0.42, ease: 'none' }, '<0.48');
      tl.to({}, { duration: 1.3 });
    });
    tl.to(st, Object.assign({ duration: 1.3 }, P7()));
    tl.to(st, { inter: 0, duration: 0.3, ease: 'none' }, '<');
    tl.addLabel('s7').to({}, { duration: 0.6 });
    const labelT = [0, 1, 2, 3, 4, 5, 6, 7].map(k => tl.labels['s' + k]);

    let station = -1;
    function onScroll() {
      const t = tl.time(); let k = 0;
      for (let i = 0; i < labelT.length; i++) if (t + 0.7 >= labelT[i]) k = i;
      if (k !== station) {
        station = k;
        o.panels.querySelectorAll('[data-s]').forEach(p => p.classList.toggle('on', +p.dataset.s === k));
        o.dots.querySelectorAll('[data-s]').forEach(p => p.setAttribute('aria-current', +p.dataset.s === k ? 'step' : 'false'));
        o.stage.dataset.station = k;
        if (k >= 1 && k <= 6) setInterior(ORDER[k - 1]);
        o.onStation && o.onStation(k);
      }
    }
    let curImg = '';
    function setInterior(id) { const u = `url(in-${id}.jpg)`; if (u !== curImg) { curImg = u; o.jin.style.setProperty('--img', u); } }
    API._enterPose = id => { setInterior(id); override = Object.assign({}, st); gsap.to(override, Object.assign({ duration: 0.9, ease: 'power2.in', inter: 1 }, inside(id))); };

    /* ---------- render loop ---------- */
    const v = new THREE.Vector3(), mkPos = {};
    for (const id in POS) mkPos[id] = new THREE.Vector3(POS[id][0], MK_H[id], POS[id][1]);
    let visible = true, w = 0, h = 0, last = performance.now(), acc = 0, fr = 0;
    new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe(root);
    /* free screen area not covered by the header and the station card */
    let free = null;
    function measure() {
      const hd = document.querySelector('header'), hh = hd ? hd.offsetHeight : 64;
      const pn = o.panels.querySelector('.jp[data-s="1"]'); if (!pn || !w) { free = null; return; }
      const pl = pn.offsetLeft, pt = pn.offsetTop, pw = pn.offsetWidth;
      if (pw < w * 0.62 && pl + pw < w - 260) free = { x: pl + pw + 24, y: hh + 16, w: w - (pl + pw + 24) - 32, h: h - hh - 40 };
      else free = { x: 14, y: hh + 14, w: w - 28 - 34, h: Math.max(120, pt - hh - 28) };
    }
    API.free = () => free;
    const tgt = new THREE.Vector3();
    function fit(s) {
      const f = s.foc || 0;
      tgt.set(s.tx, s.ty, s.tz);
      cam.position.set(s.px, s.py, s.pz);
      if (f > 0.001 && free && station >= 1 && station <= 6) {
        const b = BS[ORDER[station - 1]], r = b ? b.r : 7, half = Math.tan(cam.fov * Math.PI / 360);
        const tv = half * free.h / h, th = half * cam.aspect * free.w / w;
        const want = r * 1.25 / Math.min(tv, th), d = cam.position.distanceTo(tgt);
        cam.position.sub(tgt).multiplyScalar(1 + (want / d - 1) * f).add(tgt);
        const cx = free.x + free.w / 2, cy = free.y + free.h / 2;
        cam.setViewOffset(w, h, (w / 2 - cx) * f, (h / 2 - cy) * f, w, h);
      } else if (cam.view && cam.view.enabled) cam.clearViewOffset();
      cam.lookAt(tgt);
    }
    function resize() {
      w = o.stage.clientWidth; h = o.stage.clientHeight; if (!w || !h) return;
      R.setSize(w, h, false); cam.aspect = w / h; cam.fov = (w / h < 0.8 ? 52 : MOBILE ? 48 : 40); cam.updateProjectionMatrix(); measure();
    }
    addEventListener('resize', resize); resize();
    const t0 = performance.now();
    gsap.ticker.add(() => {
      if (!visible || document.hidden || root.offsetParent === null) return;
      if (!w) resize();
      const now = performance.now(), t = (now - t0) / 1000;
      fr++; acc += now - last; last = now; if (acc > 1000) { API.stats.fps = Math.round(fr * 1000 / acc); fr = 0; acc = 0; }
      API.stats.frames++;
      for (const f of anim) f(t);
      const s = override || st;
      fit(s);
      o.jin.style.opacity = Math.min(1, s.inter * 1.4).toFixed(3); o.jin.style.setProperty('--k', s.inter.toFixed(3));
      R.render(scene, cam);
      // markers
      const hide = s.inter > 0.15;
      for (const el of o.mk.children) {
        const id = el.dataset.id; if (!mkPos[id]) continue;
        v.copy(mkPos[id]).project(cam);
        const on = !hide && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
        el.style.opacity = on ? 1 : 0; el.style.pointerEvents = on ? 'auto' : 'none';
        if (on) el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px)`;
      }
    });
    ready = true; onScroll();
    return true;
  }

  function enter(id) { if (ready && API._enterPose) API._enterPose(id); }
  function resync() { override = null; if (lenis && lenis.resize) lenis.resize(); if (tl) { ScrollTrigger.refresh(); tl.progress(tl.scrollTrigger.progress); } }
})();
