/* Кәсіп жолы AI — 3D campus of professions (Three.js r128 + GSAP ScrollTrigger + Lenis).
   Everything is procedural: unified stone/teal architecture, open facades with modelled interiors,
   animated machinery, wheat, KZ flag, day → dusk lighting. Camera follows CatmullRomCurve3 paths.
   Public API: window.KJWorld.start(opts) / enter(id) / resync() / goStation(k) / scrollTo(el, now) / stats */
(function () {
  const W = window;
  const ORDER = ['agro', 'it', 'road', 'cook', 'gas', 'rail'];
  // campus layout (x, z); every building faces the south approach (VIEW)
  const B = {
    college: { x: 0, z: -26, w: 40, d: 11, h: 10 },
    agro: { x: -26, z: -6, w: 14, d: 10, h: 5.2, rh: 2.4 },
    it: { x: 22, z: -10, w: 16, d: 10, h: 5.6 },
    road: { x: 38, z: 4, w: 18, d: 12, h: 7.2, rh: 2.2, cam: [-14, 24] },
    cook: { x: -42, z: 10, w: 13, d: 9, h: 5, rh: 2.2, cam: [-11, 17] },
    gas: { x: -12, z: 17, w: 13, d: 9, h: 5, rh: 2.1, cam: [-13, 15] },
    rail: { x: 15, z: 27.5, w: 18, d: 8, h: 5.4, rh: 2.6 }
  };
  const VIEW = [0, 80];
  const TRACK_Z = 39.6;
  const HS = { // interior hotspots: local [x, y, z], kz, ru
    agro: [[-1.5, 2.2, 0, 'Шөп пен жем қоры — малды қыстан аман алып шығу', 'Запас сена и корма для фермы'], [0, 0, 0, 'Трактор: жер жыртады, егін егеді, жинайды', 'Трактор: пашет, сеет и убирает урожай'], [10.5, 5, -1, 'Астық сақтайтын силос', 'Силос для хранения зерна']],
    it: [[-3, 1.8, -1, 'Компьютерді жинау, баптау, жөндеу', 'Сборка, настройка и ремонт компьютеров'], [5.8, 2.2, -3.6, 'Желі және сервер шкафы', 'Сетевое оборудование и сервер']],
    road: [[-4, 2.6, 1, 'Экскаватор — жер қазады, жүк тиейді', 'Экскаватор копает и грузит грунт'], [4.5, 2.2, 1, 'Каток — асфальтты тығыздайды', 'Каток уплотняет асфальт']],
    cook: [[-0.6, 3.6, -3.2, 'Ыстық цех: плита мен сорғыш', 'Горячий цех: плиты и вытяжка'], [0.4, 1.6, 0.6, 'Дайындау үстелі — көкөніс, ыдыс', 'Стол заготовки: овощи и посуда']],
    gas: [[-1.8, 2.7, -2.4, 'Манометр — газ қысымын өлшейді', 'Манометр измеряет давление газа'], [3.2, 2.45, -2.4, 'Ысырма — газ ағынын жабады', 'Задвижка перекрывает поток газа'], [0.4, 2.0, -1.4, 'Сүзгі-сепаратор', 'Фильтр-сепаратор']],
    rail: [[0, 0, 0, 'Тепловоз: машинист көмекшісі осында жұмыс істейді', 'Тепловоз — рабочее место помощника машиниста'], [0, 7.3, 4.2, 'Перрон мен вокзал сағаты', 'Перрон и вокзальные часы']]
  };

  let lenis = null, tl = null, override = null, ready = false, MOBILE = false;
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

  /* ---------- small helpers ---------- */
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rr = (a, b) => a + rnd() * (b - a);
  const lin = c => new THREE.Color(c).convertSRGBToLinear();
  function cv(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
  function rep(t, x, y) { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (x) t.repeat.set(x, y); return t; }
  function noise2(x, z) {
    const s = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    return (s(xi, zi) * (1 - u) + s(xi + 1, zi) * u) * (1 - v) + (s(xi, zi + 1) * (1 - u) + s(xi + 1, zi + 1) * u) * v;
  }
  // box whose UVs follow world size, so tiled textures keep one scale (s = units per tile)
  function boxUV(w, h, d, s) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / s, uv.getY(k) * dims[f][1] / s); }
    return g;
  }
  function merge(list) {
    const arrs = { position: [], normal: [], uv: [] };
    list.forEach(g => { const n = g.index ? g.toNonIndexed() : g; for (const k in arrs) { const a = n.attributes[k]; arrs[k].push(a ? a.array : new Float32Array(n.attributes.position.count * (k === 'uv' ? 2 : 3))); } });
    const out = new THREE.BufferGeometry();
    for (const k in arrs) { const len = arrs[k].reduce((s, a) => s + a.length, 0), buf = new Float32Array(len); let o = 0; arrs[k].forEach(a => { buf.set(a, o); o += a.length; }); out.setAttribute(k, new THREE.BufferAttribute(buf, k === 'uv' ? 2 : 3)); }
    return out;
  }
  const T = (g, x, y, z, rx, ry, rz, sx, sy, sz) => { g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1))); return g; };

  function start(o) {
    const root = o.root;
    if (!W.gsap || !W.ScrollTrigger || !W.THREE || !webgl()) { root.classList.add('flat'); return false; }
    gsap.registerPlugin(ScrollTrigger);
    MOBILE = matchMedia('(max-width: 760px)').matches || matchMedia('(pointer: coarse)').matches;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    API.stats.mobile = MOBILE;
    const Q = MOBILE ? 0.45 : 1; // density factor

    if (W.Lenis && !still) {
      lenis = API.lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(t => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }

    /* ---------- renderer ---------- */
    const R = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: !MOBILE, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(W.devicePixelRatio || 1, MOBILE ? 1.25 : 1.6));
    R.outputEncoding = THREE.sRGBEncoding;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = 1.05;
    R.shadowMap.enabled = !MOBILE;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    API.stats.shadows = !MOBILE;
    const scene = new THREE.Scene();
    const FOG_DAY = lin(0xe8d9c4), FOG_DUSK = lin(0xc9a3b3);
    scene.fog = new THREE.Fog(FOG_DAY.clone(), 120, 480);
    const cam = new THREE.PerspectiveCamera(42, 1, 0.3, 1600);
    const anim = [];

    /* ---------- sky dome + PBR environment ---------- */
    const skyU = { uDusk: { value: 0 } };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uDusk; varying vec3 vp;
        vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
        void main(){ float y = clamp(vp.y, -0.2, 1.0);
          vec3 dTop = lin(vec3(0.42,0.64,0.88)), dMid = lin(vec3(0.72,0.83,0.94)), dHor = lin(vec3(0.97,0.88,0.74));
          vec3 nTop = lin(vec3(0.38,0.38,0.66)), nMid = lin(vec3(0.74,0.56,0.76)), nHor = lin(vec3(0.99,0.70,0.56));
          vec3 top = mix(dTop, nTop, uDusk), mid = mix(dMid, nMid, uDusk), hor = mix(dHor, nHor, uDusk);
          vec3 c = y < 0.1 ? mix(hor, mid, smoothstep(0.0, 0.1, y)) : mix(mid, top, smoothstep(0.1, 0.6, y));
          gl_FragColor = vec4(c, 1.0); }`
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyMat));
    {
      const pm = new THREE.PMREMGenerator(R);
      const eq = cv(256, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6d9fd8'); g.addColorStop(0.42, '#c4d6ea'); g.addColorStop(0.5, '#f4e2c2'); g.addColorStop(0.53, '#a8956e'); g.addColorStop(1, '#6f6248'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
      eq.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pm.fromEquirectangular(eq).texture; pm.dispose(); eq.dispose();
    }

    /* ---------- lights ---------- */
    const hemi = new THREE.HemisphereLight(lin(0xd8e8ff), lin(0xc4a26a), 0.55); scene.add(hemi);
    const sun = new THREE.DirectionalLight(lin(0xffe0b0), 2.3);
    sun.position.set(-70, 60, 55); scene.add(sun, sun.target);
    if (!MOBILE) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -64; sc.right = 64; sc.top = 64; sc.bottom = -64; sc.near = 20; sc.far = 230; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; }
    const SUN_DAY = lin(0xffe0b0), SUN_DUSK = lin(0xff9e6e);

    /* ---------- textures ---------- */
    const stoneTex = rep(cv(512, 512, (c, w, h) => {
      c.fillStyle = '#efe4cf'; c.fillRect(0, 0, w, h);
      for (let y = 0, row = 0; y < h; y += 64, row++) {
        let x = -(row % 2) * 60;
        while (x < w) { const bw = 110 + Math.floor(rnd() * 90), l = 80 + rnd() * 9;
          c.fillStyle = `hsl(${36 + rnd() * 6},${26 + rnd() * 10}%,${l}%)`; c.fillRect(x + 2, y + 2, bw - 4, 60);
          for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(120,95,60,${rnd() * 0.08})`; c.fillRect(x + rnd() * bw, y + rnd() * 62, 2, 2); }
          x += bw; }
      }
    }));
    const tileTex = rep(cv(256, 256, (c, w, h) => { c.fillStyle = '#e1ded8'; c.fillRect(0, 0, w, h); c.fillStyle = '#fbfaf7'; for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) c.fillRect(x + 1, y + 1, 30, 30); }), 3, 2);
    const strawTex = rep(cv(128, 128, (c, w, h) => { c.fillStyle = '#d9b25a'; c.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { c.strokeStyle = rnd() < 0.5 ? '#b88c34' : '#efd28a'; c.beginPath(); const x = rnd() * w, y = rnd() * h; c.moveTo(x, y); c.lineTo(x + rr(-6, 6), y + rr(8, 18)); c.stroke(); } }));
    const corrTex = rep(cv(64, 8, (c, w) => { for (let x = 0; x < w; x++) { const v = 170 + Math.sin(x / w * Math.PI * 8) * 40; c.fillStyle = `rgb(${v | 0},${(v + 4) | 0},${(v + 8) | 0})`; c.fillRect(x, 0, 1, 8); } }), 6, 1);
    const hazTex = rep(cv(64, 64, (c, w, h) => { c.fillStyle = '#f2c230'; c.fillRect(0, 0, w, h); c.fillStyle = '#1d1d1d'; for (let i = -2; i < 4; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + 16, 0); c.lineTo(i * 32 + 80, 64); c.lineTo(i * 32 + 64, 64); c.fill(); } }), 1, 3);
    const gravelTex = rep(cv(128, 128, (c, w, h) => { c.fillStyle = '#8d8a84'; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { const v = 90 + rnd() * 110 | 0; c.fillStyle = `rgb(${v},${v - 4},${v - 10})`; c.fillRect(rnd() * w, rnd() * h, 3, 3); } }));
    const pavTex = rep(cv(128, 128, (c, w, h) => { c.fillStyle = '#d8d3c8'; c.fillRect(0, 0, w, h); c.strokeStyle = '#c2bcb0'; c.lineWidth = 2; for (let i = 0; i <= 128; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); } }), 8, 8);
    function ornamentTex(wide) {
      return cv(wide ? 512 : 128, wide ? 128 : 512, (c, w, h) => {
        c.fillStyle = '#f1e6d0'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#13625d'; c.lineWidth = 10; c.strokeRect(8, 8, w - 16, h - 16);
        c.lineWidth = 7; c.lineCap = 'round';
        const horn = (cx, cy, s, f) => { c.beginPath(); c.moveTo(cx, cy + s * 0.9); c.lineTo(cx, cy);
          c.bezierCurveTo(cx, cy - s, cx + f * s * 1.1, cy - s, cx + f * s * 0.9, cy - s * 0.2);
          c.bezierCurveTo(cx + f * s * 0.7, cy + s * 0.3, cx + f * s * 0.25, cy, cx + f * s * 0.45, cy - s * 0.35); c.stroke(); };
        for (let i = 0; i < 4; i++) {
          if (wide) { const cx = (i + 0.5) * w / 4, cy = h * 0.55; horn(cx, cy, 26, 1); horn(cx, cy, 26, -1); }
          else { const cx = w / 2, cy = (i + 0.55) * h / 4; horn(cx, cy, 36, 1); horn(cx, cy, 36, -1); c.beginPath(); c.arc(cx, cy + 40, 6, 0, 7); c.stroke(); }
        }
      });
    }
    const ornV = ornamentTex(false), ornH = ornamentTex(true);
    function emblem(kind) {
      return cv(256, 256, (c) => {
        c.strokeStyle = '#13625d'; c.fillStyle = '#13625d'; c.lineWidth = 16; c.lineCap = 'round'; c.lineJoin = 'round';
        if (kind === 'flame') { c.beginPath(); c.moveTo(128, 236); c.bezierCurveTo(40, 236, 34, 150, 80, 100); c.bezierCurveTo(90, 140, 110, 140, 112, 120); c.bezierCurveTo(100, 80, 120, 40, 150, 20); c.bezierCurveTo(140, 70, 220, 110, 210, 170); c.bezierCurveTo(206, 214, 170, 236, 128, 236); c.fill();
          c.fillStyle = '#f1e6d0'; c.beginPath(); c.moveTo(128, 222); c.bezierCurveTo(96, 222, 92, 180, 120, 150); c.bezierCurveTo(124, 176, 150, 170, 150, 160); c.bezierCurveTo(166, 190, 160, 222, 128, 222); c.fill(); }
        else if (kind === 'hat') { c.beginPath(); c.arc(78, 110, 46, Math.PI * 0.6, Math.PI * 1.75); c.arc(128, 74, 50, Math.PI * 1.1, Math.PI * 1.9); c.arc(178, 110, 46, Math.PI * 1.25, Math.PI * 0.4); c.lineTo(184, 210); c.lineTo(72, 210); c.closePath(); c.stroke(); c.beginPath(); c.moveTo(80, 178); c.lineTo(176, 178); c.stroke(); c.beginPath(); c.moveTo(108, 150); c.lineTo(108, 176); c.moveTo(148, 150); c.lineTo(148, 176); c.stroke(); }
        else if (kind === 'circuit') { c.lineWidth = 10; [[60, 60, 60, 128, 128, 128], [196, 60, 196, 128, 128, 128], [60, 196, 128, 196, 128, 128], [196, 196, 160, 160]].forEach(p => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); }); [[60, 60], [196, 60], [60, 196], [196, 196]].forEach(p => { c.beginPath(); c.arc(p[0], p[1], 14, 0, 7); c.fill(); }); c.strokeRect(100, 100, 56, 56); }
        else {
          c.lineWidth = 12; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, x = 128 + Math.cos(a) * 52, y = 128 + Math.sin(a) * 52; c.beginPath(); c.arc(x, y, 30, a + Math.PI * 0.6, a + Math.PI * 2.4); c.stroke(); }
          c.beginPath(); c.moveTo(128, 92); c.lineTo(164, 128); c.lineTo(128, 164); c.lineTo(92, 128); c.closePath(); c.stroke();
        }
      });
    }
    const clockTex = cv(256, 256, (c) => { c.fillStyle = '#fbfaf5'; c.beginPath(); c.arc(128, 128, 120, 0, 7); c.fill(); c.lineWidth = 10; c.strokeStyle = '#1d1d1d'; c.stroke();
      c.fillStyle = '#1d1d1d'; c.font = 'bold 30px Georgia'; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2 - Math.PI / 2; c.fillText(String(i), 128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); }
      c.lineWidth = 8; c.beginPath(); c.moveTo(128, 128); c.lineTo(168, 98); c.stroke(); c.lineWidth = 5; c.beginPath(); c.moveTo(128, 128); c.lineTo(118, 50); c.stroke(); });
    const dialTex = cv(128, 128, (c) => { c.fillStyle = '#fbfbf7'; c.beginPath(); c.arc(64, 64, 60, 0, 7); c.fill(); c.strokeStyle = '#222'; c.lineWidth = 3; for (let i = 0; i <= 10; i++) { const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5; c.beginPath(); c.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44); c.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); c.stroke(); } c.strokeStyle = '#c62828'; c.lineWidth = 4; c.beginPath(); c.moveTo(64, 64); c.lineTo(96, 40); c.stroke(); });
    const flagTex = cv(256, 128, (c, w, h) => {
      c.fillStyle = '#00afca'; c.fillRect(0, 0, w, h); c.fillStyle = '#fec50c'; c.strokeStyle = '#fec50c';
      c.beginPath(); c.arc(138, 52, 20, 0, 7); c.fill();
      for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; c.beginPath(); c.moveTo(138 + Math.cos(a) * 24, 52 + Math.sin(a) * 24); c.lineTo(138 + Math.cos(a + 0.08) * 32, 52 + Math.sin(a + 0.08) * 32); c.lineTo(138 + Math.cos(a + 0.16) * 24, 52 + Math.sin(a + 0.16) * 24); c.fill(); }
      c.beginPath(); c.moveTo(138, 92); c.bezierCurveTo(100, 70, 92, 92, 86, 100); c.bezierCurveTo(110, 96, 126, 100, 138, 104); c.bezierCurveTo(150, 100, 166, 96, 190, 100); c.bezierCurveTo(184, 92, 176, 70, 138, 92); c.fill();
      c.lineWidth = 4; for (let y = 8; y < h; y += 24) { c.beginPath(); c.moveTo(14, y); c.bezierCurveTo(30, y, 30, y + 12, 18, y + 12); c.bezierCurveTo(6, y + 12, 6, y + 22, 14, y + 24); c.stroke(); }
    });
    const locoTex = cv(256, 128, (c, w, h) => { c.fillStyle = '#126d66'; c.fillRect(0, 0, w, h); c.fillStyle = '#f2c230'; c.fillRect(0, h * 0.62, w, h * 0.22); c.beginPath(); c.moveTo(0, h * 0.5); c.lineTo(w / 2, h * 0.8); c.lineTo(w, h * 0.5); c.lineTo(w, h * 0.62); c.lineTo(w / 2, h * 0.92); c.lineTo(0, h * 0.62); c.fill(); c.fillStyle = '#b8402f'; c.fillRect(0, h * 0.9, w, h * 0.1); });
    const carTex = cv(256, 64, (c, w, h) => { c.fillStyle = '#16706a'; c.fillRect(0, 0, w, h); c.fillStyle = '#f2c230'; c.fillRect(0, h * 0.66, w, h * 0.08); c.fillStyle = '#1c2b30'; for (let x = 10; x < w; x += 42) c.fillRect(x, h * 0.2, 30, h * 0.34); });
    const cloudTex = cv(256, 128, (c, w, h) => { for (let i = 0; i < 14; i++) { const x = rr(50, 206), y = rr(52, 86), r = rr(18, 44), g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); } });

    /* ---------- materials ---------- */
    const MS = (col, rough, metal, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: lin(col), roughness: rough == null ? 0.7 : rough, metalness: metal || 0 }, extra || {}));
    const mat = {
      stone: MS(0xffffff, 0.82, 0, { map: stoneTex, bumpMap: stoneTex, bumpScale: 0.02 }),
      stoneDark: MS(0xd9ccb3, 0.85, 0, { map: stoneTex }),
      teal: MS(0x136b66, 0.38, 0.55), tealDk: MS(0x0e4f4b, 0.45, 0.5), tealPaint: MS(0x15706a, 0.5, 0.2),
      glass: MS(0xa7cdd6, 0.06, 0.2, { transparent: true, opacity: 0.3, depthWrite: false }),
      floor: MS(0xdedbd4, 0.22, 0.05), ceil: MS(0xf2f0ea, 0.9),
      steel: MS(0xd6dade, 0.28, 0.9, { side: THREE.DoubleSide }), steelDk: MS(0x7c8288, 0.4, 0.8, { side: THREE.DoubleSide }), copper: MS(0xc77a4a, 0.3, 0.9),
      rubber: MS(0x222222, 0.9), black: MS(0x1b1d1f, 0.5, 0.3), white: MS(0xf5f3ee, 0.6),
      yellow: MS(0xf2c230, 0.45, 0.25), green: MS(0x2f8a2f, 0.42, 0.2, { side: THREE.DoubleSide }), red: MS(0xc62828, 0.5, 0.2), blue: MS(0x2a4fa8, 0.4, 0.4),
      wood: MS(0xa8743f, 0.7), straw: MS(0xffffff, 0.95, 0, { map: strawTex }), tile: MS(0xffffff, 0.35, 0, { map: tileTex }),
      asphalt: MS(0x3a3c40, 0.92), curb: MS(0xd2ccbf, 0.8), paving: MS(0xffffff, 0.75, 0, { map: pavTex }), gravel: MS(0xffffff, 0.95, 0, { map: gravelTex }),
      hazard: MS(0xffffff, 0.5, 0, { map: hazTex }), corr: MS(0xffffff, 0.35, 0.85, { map: corrTex }),
      lightStrip: new THREE.MeshBasicMaterial({ color: lin(0xfff4dc) }),
      screen: MS(0x0a1a2a, 0.3, 0, { emissive: lin(0x3aa0ff), emissiveIntensity: 1.1 }),
      warmWin: MS(0x30404a, 0.15, 0.3, { emissive: lin(0xffa24a), emissiveIntensity: 0.25 }),
      lampHead: MS(0x2b2b2b, 0.5, 0.2, { emissive: lin(0xffd08a), emissiveIntensity: 0.6 }),
      plant: MS(0x4f8a3a, 0.8), pot: MS(0xefece4, 0.6)
    };
    const glowLine = new THREE.MeshBasicMaterial({ color: lin(0x46f3df), toneMapped: false });
    const add = (par, geo, m, x, y, z, ry, cast) => { const me = new THREE.Mesh(geo, m); me.position.set(x || 0, y || 0, z || 0); if (ry) me.rotation.y = ry; if (cast !== false && !MOBILE) { me.castShadow = true; me.receiveShadow = true; } par.add(me); return me; };
    const Bx = (w, h, d) => new THREE.BoxGeometry(w, h, d), Cy = (rt, rb, h, s) => new THREE.CylinderGeometry(rt, rb, h, s || 16);
    const plane = (par, tex, w, h, x, y, z, ry, extra) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial(Object.assign({ map: tex, roughness: 0.7, transparent: true, alphaTest: 0.4 }, extra || {}))); m.position.set(x, y, z); if (ry) m.rotation.y = ry; par.add(m); return m; };

    /* ---------- terrain: lawn campus fading into golden steppe, hills, mountains, clouds ---------- */
    {
      const S = 1300, N = MOBILE ? 110 : 170, g = new THREE.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
      const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
      const lawn = lin(0x86a552), lawn2 = lin(0x9bb35c), steppe = lin(0xd2ae66), steppe2 = lin(0xb98f4e), far = lin(0xc79e66);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z - 4), n = noise2(x * 0.05, z * 0.05), n2 = noise2(x * 0.012 + 9, z * 0.012);
        const hill = Math.max(0, r - 80) / 150;
        p.setY(i, -0.02 + Math.min(1, hill) * hill * 7 * (0.4 + n2) + (r > 66 ? n * 1.2 : 0));
        const k = THREE.MathUtils.smoothstep(r, 46 + n * 8, 66 + n * 8);
        c.copy(lawn).lerp(lawn2, n); const s = steppe.clone().lerp(steppe2, n * 0.8).lerp(far, Math.min(1, r / 400));
        c.lerp(s, k); col.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
      const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
      ground.receiveShadow = !MOBILE; scene.add(ground);
      const mg = [];
      for (let i = 0; i < 46; i++) {
        const a = i / 46 * Math.PI * 2 + rr(-0.05, 0.05), r = rr(520, 600), h = rr(60, 130);
        const cg = new THREE.ConeGeometry(rr(70, 120), h, 9, 3), cp = cg.attributes.position;
        for (let j = 0; j < cp.count; j++) if (cp.getY(j) < h / 2 - 1) { cp.setX(j, cp.getX(j) * rr(0.8, 1.2)); cp.setZ(j, cp.getZ(j) * rr(0.8, 1.2)); cp.setY(j, cp.getY(j) + rr(-4, 4)); }
        mg.push(T(cg, Math.cos(a) * r, h / 2 - 8, Math.sin(a) * r, 0, rr(0, 3), 0));
      }
      const mm = merge(mg); mm.computeVertexNormals();
      scene.add(new THREE.Mesh(mm, new THREE.MeshBasicMaterial({ color: lin(0x9fa8bf), fog: false })));
      const cm = new THREE.SpriteMaterial({ map: cloudTex, fog: false, transparent: true, depthWrite: false, opacity: 0.9 });
      const clouds = [];
      for (let i = 0; i < 20; i++) { const s = new THREE.Sprite(cm), a = rr(-0.7, 0.7) * Math.PI + (i % 4 === 0 ? Math.PI : 0), r = rr(420, 700); s.position.set(Math.sin(a) * r, rr(110, 240), -Math.cos(a) * r); s.scale.set(rr(130, 240), rr(50, 85), 1); scene.add(s); clouds.push(s); }
      anim.push(() => clouds.forEach((s, i) => { s.position.x += 0.012 * (1 + (i % 3)); if (s.position.x > 800) s.position.x = -800; }));
    }

    /* ---------- roads: asphalt ribbon, curbs, glowing teal guide line, pulsing nodes ---------- */
    const roadPts = [], nodes = [];
    function ribbon(curve, width, y, m, n, off) {
      const pos = [], idx = [], uv = [], P = curve.getSpacedPoints(n);
      for (let i = 0; i <= n; i++) {
        const a = P[i], b = P[Math.min(n, i + 1)], c0 = P[Math.max(0, i - 1)];
        const dx = b.x - c0.x, dz = b.z - c0.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, o1 = (off || 0) - width / 2, o2 = (off || 0) + width / 2;
        pos.push(a.x + nx * o1, y, a.z + nz * o1, a.x + nx * o2, y, a.z + nz * o2); uv.push(0, i / 2, 1, i / 2);
        if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const me = new THREE.Mesh(g, m); me.material.side = THREE.DoubleSide; me.receiveShadow = !MOBILE; scene.add(me); return me;
    }
    function road(pts, opt) {
      opt = opt || {}; const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], 0, p[1])), !!opt.closed, 'catmullrom', 0.5);
      const len = curve.getLength(), n = Math.max(8, Math.round(len / 1.2)), wd = opt.w || 4.4;
      ribbon(curve, wd, 0.05, mat.asphalt, n);
      ribbon(curve, 0.45, 0.12, mat.curb, n, wd / 2 + 0.2); ribbon(curve, 0.45, 0.12, mat.curb, n, -wd / 2 - 0.2);
      if (opt.glow !== false) ribbon(curve, 0.16, 0.08, glowLine, n * 2, opt.glowOff == null ? -0.6 : opt.glowOff);
      curve.getSpacedPoints(Math.max(2, Math.round(len / 2))).forEach(p => roadPts.push([p.x, p.z, wd / 2 + 1.2]));
      (opt.nodes || []).forEach(u => { const p = curve.getPointAt(u); nodes.push([p.x, p.z]); });
      return curve;
    }
    const RING = 13;
    const front = id => { const b = B[id], a = Math.atan2(VIEW[0] - b.x, VIEW[1] - b.z); return { a, fx: Math.sin(a), fz: Math.cos(a), rx: Math.cos(a), rz: -Math.sin(a) }; };
    road(Array.from({ length: 12 }, (_, i) => [Math.cos(i / 12 * Math.PI * 2) * RING, Math.sin(i / 12 * Math.PI * 2) * RING + 2]), { closed: true, nodes: [0.08, 0.42, 0.58, 0.92] });
    road([[2, 15], [2.5, 30], [1, 46], [-6, 70], [-20, 110]], { nodes: [0.08] });
    road([[0, -11], [0, -14.5]], { glow: false, w: 6 });
    ORDER.forEach(id => {
      if (id === 'rail') return;
      const b = B[id], f = front(id), ax = b.x + f.fx * (b.d / 2 + 6), az = b.z + f.fz * (b.d / 2 + 6);
      const ang = Math.atan2(az - 2, ax), rx = Math.cos(ang) * RING, rz = Math.sin(ang) * RING + 2;
      road([[rx, rz], [(rx + ax) / 2, (rz + az) / 2 + 2], [ax - f.rx * 4, az - f.rz * 4], [ax + f.rx * 6, az + f.rz * 6]], { nodes: [0.78] });
    });
    const nodeMeshes = [];
    nodes.forEach(([x, z]) => {
      const r1 = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.85, 32), glowLine); r1.rotation.x = -Math.PI / 2; r1.position.set(x, 0.1, z); scene.add(r1);
      const r2 = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.3, 32), new THREE.MeshBasicMaterial({ color: lin(0x46f3df), toneMapped: false, transparent: true })); r2.rotation.x = -Math.PI / 2; r2.position.set(x, 0.1, z); scene.add(r2); nodeMeshes.push(r2);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20), glowLine); dot.rotation.x = -Math.PI / 2; dot.position.set(x, 0.11, z); scene.add(dot);
    });
    anim.push(t => nodeMeshes.forEach((m, i) => { const k = (t * 0.6 + i * 0.13) % 1; m.scale.setScalar(1 + k * 0.9); m.material.opacity = 1 - k; }));

    /* ---------- plaza, fountain, flowers, armillary sculpture ---------- */
    {
      const pz = new THREE.Mesh(new THREE.CircleGeometry(RING - 2.6, 48), mat.paving); pz.rotation.x = -Math.PI / 2; pz.position.set(0, 0.06, 2); pz.receiveShadow = !MOBILE; scene.add(pz);
      const bed = new THREE.Mesh(new THREE.RingGeometry(4.2, 7.2, 48), MS(0x5f8f3a, 0.9)); bed.rotation.x = -Math.PI / 2; bed.position.set(0, 0.09, 2); scene.add(bed);
      add(scene, new THREE.TorusGeometry(3.2, 0.32, 8, 40), mat.curb, 0, 0.35, 2).rotation.x = Math.PI / 2;
      const water = new THREE.Mesh(new THREE.CircleGeometry(3.1, 40), MS(0x5fa9c0, 0.08, 0.3)); water.rotation.x = -Math.PI / 2; water.position.set(0, 0.42, 2); scene.add(water);
      add(scene, Cy(0.5, 0.8, 1.6), mat.curb, 0, 0.9, 2); add(scene, Cy(1.3, 0.9, 0.25), mat.curb, 0, 1.75, 2);
      const jet = add(scene, new THREE.ConeGeometry(0.55, 2.6, 16, 1, true), MS(0xeaf6fb, 0.1, 0, { transparent: true, opacity: 0.55, depthWrite: false }), 0, 3.1, 2, 0, false);
      anim.push(t => { jet.scale.y = 0.85 + Math.sin(t * 3) * 0.12; jet.position.y = 2.95 + Math.sin(t * 3) * 0.15; });
      const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.22, 0), MS(0xffffff, 0.8), Math.round(260 * Q)), m4 = new THREE.Matrix4(), fc = [0xe84a7a, 0xf4c542, 0xb07ad9, 0xffffff, 0xff7a3d].map(lin);
      for (let i = 0; i < fl.count; i++) { const a = rnd() * Math.PI * 2, r = rr(4.5, 6.9); m4.makeTranslation(Math.cos(a) * r, 0.25, Math.sin(a) * r + 2); fl.setMatrixAt(i, m4); fl.setColorAt(i, fc[i % 5]); }
      scene.add(fl);
      const arm = new THREE.Group(); arm.position.set(-4, 0, -9.5); arm.userData.dyn = true; scene.add(arm);
      const bed2 = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), MS(0x6b9a44, 0.9)); bed2.rotation.x = -Math.PI / 2; bed2.position.y = 0.09; arm.add(bed2);
      add(arm, new THREE.TorusGeometry(2.65, 0.18, 6, 40), mat.curb, 0, 0.12, 0).rotation.x = Math.PI / 2;
      add(arm, Cy(0.5, 0.7, 0.9), mat.stone, 0, 0.45, 0);
      const brass = MS(0xb8955a, 0.3, 0.9), rings = [];
      for (let i = 0; i < 3; i++) { const r = add(arm, new THREE.TorusGeometry(1.0 - i * 0.12, 0.05, 8, 48), brass, 0, 2.0, 0); r.rotation.set(i * 0.9, i * 0.6, 0.3); rings.push(r); }
      add(arm, Cy(0.04, 0.04, 2.4), brass, 0, 2.0, 0).rotation.z = 0.5;
      anim.push(t => rings.forEach((r, i) => { r.rotation.y = t * 0.15 * (i + 1); }));
    }

    /* ---------- generic architecture ---------- */
    const GR = {};
    function bgroup(id) { const b = B[id], g = new THREE.Group(); g.position.set(b.x, 0, b.z); g.rotation.y = id === 'rail' || id === 'college' ? 0 : front(id).a; scene.add(g); g.updateMatrixWorld(); GR[id] = g; return g; }
    function windowFrame(par, w, h, x, y, z, ry, bars) {
      const g = new THREE.Group(); g.position.set(x, y, z); if (ry) g.rotation.y = ry; par.add(g);
      add(g, Bx(w, h, 0.05), mat.glass, 0, 0, 0, 0, false);
      const t = 0.14; [h / 2, -h / 2].forEach(y2 => add(g, Bx(w + t, t, 0.16), mat.teal, 0, y2, 0));
      [-w / 2, w / 2].forEach(xx => add(g, Bx(t, h, 0.16), mat.teal, xx, 0, 0));
      for (let i = 1; i < (bars || 1); i++) add(g, Bx(0.08, h, 0.12), mat.teal, -w / 2 + i * w / bars, 0, 0);
      return g;
    }
    function shell(id, s) {
      const b = B[id], g = bgroup(id), w = b.w, d = b.d, h = b.h, ow = s.open, oh = s.openH, ox = s.openX || 0, wt = 0.5;
      add(g, boxUV(w + 1.2, 0.36, d + 1.2, 4), mat.stoneDark, 0, 0.18, 0);
      add(g, Bx(w - 0.8, 0.05, d - 0.8), mat.floor, 0, 0.38, 0, 0, false).receiveShadow = !MOBILE;
      add(g, boxUV(w, h, wt, 4), mat.stone, 0, h / 2, -d / 2 + wt / 2);
      [-1, 1].forEach(sx => add(g, boxUV(wt, h, d, 4), mat.stone, sx * (w / 2 - wt / 2), h / 2, 0));
      const lw = w / 2 + ox - ow / 2, rw = w / 2 - ox - ow / 2;
      if (lw > 0.05) add(g, boxUV(lw, h, wt, 4), mat.stone, -w / 2 + lw / 2, h / 2, d / 2 - wt / 2);
      if (rw > 0.05) add(g, boxUV(rw, h, wt, 4), mat.stone, w / 2 - rw / 2, h / 2, d / 2 - wt / 2);
      add(g, boxUV(ow, h - oh, wt, 4), mat.stone, ox, oh + (h - oh) / 2, d / 2 - wt / 2);
      add(g, Bx(ow + 0.5, 0.32, 0.7), mat.teal, ox, oh + 0.06, d / 2 - 0.2);
      [-1, 1].forEach(sx => add(g, Bx(0.32, oh, 0.7), mat.teal, ox + sx * (ow / 2 + 0.06), oh / 2 + 0.36, d / 2 - 0.2));
      add(g, Bx(w - 1, 0.12, d - 1), mat.ceil, 0, h - 0.1, 0, 0, false);
      for (let i = 0; i < 3; i++) add(g, Bx(0.18, 0.06, d - 2.4), mat.lightStrip, -w / 3 + i * w / 3, h - 0.2, 0, 0, false);
      if (!MOBILE) { const pl = new THREE.PointLight(lin(0xffe6c0), 0.9, Math.max(w, d) * 1.3, 2); pl.position.set(0, h - 1, 0); g.add(pl); }
      if (s.roof === 'flat') {
        add(g, Bx(w + 0.9, 0.42, d + 0.9), mat.tealDk, 0, h + 0.2, 0);
        add(g, Bx(w + 1.0, 0.55, 0.2), mat.teal, 0, h + 0.2, d / 2 + 0.5); add(g, Bx(w + 1.0, 0.55, 0.2), mat.teal, 0, h + 0.2, -d / 2 - 0.5);
      } else {
        const rh = b.rh, half = w / 2 + 0.5, L = Math.hypot(half, rh), ang = Math.atan2(rh, half);
        [-1, 1].forEach(sx => { const m = add(g, Bx(L + 0.3, 0.2, d + 1.4), mat.teal, sx * half / 2, h + rh / 2 + 0.05, 0); m.rotation.z = -sx * ang;
          [d / 2 + 0.7, -d / 2 - 0.7].forEach(zz => { const t = add(g, Bx(L + 0.35, 0.34, 0.16), mat.tealDk, sx * half / 2, h + rh / 2 + 0.02, zz); t.rotation.z = -sx * ang; }); });
        add(g, Bx(0.35, 0.3, d + 1.5), mat.tealDk, 0, h + rh + 0.12, 0);
        const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, rh); sh.closePath();
        const tg = new THREE.ExtrudeGeometry(sh, { depth: wt, bevelEnabled: false }), tuv = tg.attributes.uv; for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) / 4, tuv.getY(i) / 4);
        add(g, tg, mat.stone, 0, h, d / 2 - wt); add(g, tg, mat.stone, 0, h, -d / 2);
        add(g, Bx(w + 0.4, 0.24, 0.2), mat.tealDk, 0, h + 0.02, d / 2 + 0.02);
      }
      if (s.emblem) { const es = s.roof === 'flat' ? 2.2 : b.rh * 0.95; plane(g, emblem(s.emblem), es, es, s.emblemX || 0, s.roof === 'flat' ? h - 0.9 : h + b.rh * 0.42, d / 2 + 0.03); }
      [].concat(s.orn || []).forEach(x => plane(g, ornV, 1.05, Math.min(4.2, h * 0.78), x, h * 0.5, d / 2 + 0.03));
      (s.sideWin || []).forEach(([sx, n]) => { for (let i = 0; i < n; i++) windowFrame(g, 1.6, 2.2, sx * (w / 2 + 0.03), 2.4, -d / 2 + (i + 0.5) * d / n, sx * Math.PI / 2, 2); });
      add(g, Bx(w + 3, 0.1, 5.5), mat.paving, 0, 0.08, d / 2 + 2.8, 0, false).receiveShadow = !MOBILE;
      return g;
    }

    /* ---------- vehicles ---------- */
    function wheel(par, r, wd, x, y, z, rim) {
      const g = new THREE.Group(); g.position.set(x, y, z); par.add(g);
      add(g, Cy(r, r, wd, 24), mat.rubber).rotation.x = Math.PI / 2;
      const lm = new THREE.InstancedMesh(Bx(0.12, r * 0.22, wd * 1.02), mat.rubber, 18), m4 = new THREE.Matrix4();
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; m4.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, a + 0.4)), new THREE.Vector3(1, 1, 1)); lm.setMatrixAt(i, m4); }
      g.add(lm);
      [-1, 1].forEach(s => { add(g, Cy(r * 0.62, r * 0.62, 0.06, 20), rim || mat.yellow, 0, 0, s * wd / 2).rotation.x = Math.PI / 2; add(g, Cy(r * 0.2, r * 0.2, 0.1, 10), mat.steelDk, 0, 0, s * (wd / 2 + 0.03)).rotation.x = Math.PI / 2; });
      return g;
    }
    function tractor() {
      const g = new THREE.Group();
      add(g, Bx(3.4, 0.6, 1.3), mat.green, 0.2, 1.15, 0);
      add(g, Bx(2.0, 0.95, 1.15), mat.green, 1.3, 1.55, 0);
      add(g, Bx(0.1, 0.8, 1.0), mat.black, 2.33, 1.5, 0);
      add(g, Bx(0.08, 0.12, 1.12), mat.yellow, 2.3, 1.98, 0);
      add(g, Cy(0.07, 0.07, 1.4), mat.black, 1.7, 2.6, 0.35);
      const cab = new THREE.Group(); cab.position.set(-0.6, 1.9, 0); g.add(cab);
      add(cab, Bx(1.6, 0.12, 1.45), mat.green, 0, 1.75, 0); add(cab, Bx(1.7, 0.1, 1.55), mat.white, 0, 1.84, 0);
      [[-0.75, -0.66], [-0.75, 0.66], [0.75, -0.66], [0.75, 0.66]].forEach(p => add(cab, Bx(0.08, 1.7, 0.08), mat.black, p[0], 0.85, p[1]));
      add(cab, Bx(1.5, 1.5, 1.3), mat.glass, 0, 0.85, 0, 0, false);
      add(cab, Bx(0.8, 0.5, 0.6), mat.black, -0.1, 0.25, 0);
      [-0.5, 0.5].forEach(z => add(cab, Cy(0.08, 0.08, 0.12), MS(0xff9a20, 0.4, 0, { emissive: lin(0xff8a00), emissiveIntensity: 0.6 }), 0.5, 1.95, z));
      const wh = [wheel(g, 1.05, 0.65, -0.9, 1.05, 1.0), wheel(g, 1.05, 0.65, -0.9, 1.05, -1.0), wheel(g, 0.58, 0.4, 1.7, 0.58, 0.85), wheel(g, 0.58, 0.4, 1.7, 0.58, -0.85)];
      [-1, 1].forEach(s => { const f = add(g, new THREE.CylinderGeometry(1.2, 1.2, 0.7, 20, 1, true, -Math.PI / 2, Math.PI), mat.green, -0.9, 1.08, s * 1.0); f.rotation.x = Math.PI / 2; });
      g.userData.wheels = wh; return g;
    }
    function excavator() {
      const g = new THREE.Group();
      [-1, 1].forEach(s => { add(g, Bx(3.6, 0.8, 0.8), mat.black, 0, 0.45, s * 1.05); for (let i = 0; i < 5; i++) add(g, Cy(0.28, 0.28, 0.82, 12), mat.steelDk, -1.4 + i * 0.7, 0.45, s * 1.05).rotation.x = Math.PI / 2; });
      const top = new THREE.Group(); top.position.y = 0.95; g.add(top);
      add(top, Bx(2.8, 0.9, 2.2), mat.yellow, -0.3, 0.45, 0); add(top, Bx(1.1, 0.6, 2.1), mat.steelDk, -1.6, 0.4, 0);
      const cab = new THREE.Group(); cab.position.set(0.55, 1.4, 0.55); top.add(cab);
      add(cab, Bx(1.1, 1.3, 1.0), mat.yellow, 0, 0, 0); add(cab, Bx(1.12, 0.9, 0.9), MS(0x1c2b30, 0.1, 0.4), 0.02, 0.12, 0, 0, false);
      const boom = new THREE.Group(); boom.position.set(0.9, 1.0, -0.4); top.add(boom);
      add(boom, Bx(3.4, 0.45, 0.4), mat.yellow, 1.6, 0.8, 0).rotation.z = 0.5;
      const stick = new THREE.Group(); stick.position.set(3.0, 1.6, 0); boom.add(stick);
      add(stick, Bx(0.38, 2.6, 0.36), mat.yellow, 0.2, -1.2, 0);
      const bucket = new THREE.Group(); bucket.position.set(0.25, -2.5, 0); stick.add(bucket);
      add(bucket, new THREE.CylinderGeometry(0.6, 0.6, 0.9, 12, 1, true, 0, Math.PI * 1.1), mat.steelDk, 0.2, -0.2, 0).rotation.x = Math.PI / 2;
      anim.push(t => { boom.rotation.z = -0.15 + Math.sin(t * 0.7) * 0.18; stick.rotation.z = -0.25 + Math.sin(t * 0.7 + 1) * 0.3; bucket.rotation.z = Math.sin(t * 0.7 + 2) * 0.5; top.rotation.y = Math.sin(t * 0.35) * 0.25; });
      return g;
    }
    function roller() {
      const g = new THREE.Group();
      add(g, Cy(0.85, 0.85, 1.9, 28), mat.steel, 1.4, 0.85, 0).rotation.x = Math.PI / 2;
      add(g, Bx(0.5, 1.2, 2.1), mat.yellow, 1.4, 1.5, 0);
      add(g, Bx(2.0, 1.0, 1.8), mat.yellow, -0.4, 1.1, 0);
      wheel(g, 0.7, 0.55, -0.8, 0.7, 0.95, mat.black); wheel(g, 0.7, 0.55, -0.8, 0.7, -0.95, mat.black);
      add(g, Bx(1.2, 1.2, 1.4), mat.glass, -0.2, 2.2, 0, 0, false); add(g, Bx(1.4, 0.1, 1.6), mat.yellow, -0.2, 2.85, 0);
      [[-0.75, -0.65], [-0.75, 0.65], [0.35, -0.65], [0.35, 0.65]].forEach(p => add(g, Bx(0.07, 1.25, 0.07), mat.black, p[0], 2.2, p[1]));
      return g;
    }
    const bale = (par, x, y, z, r) => add(par, boxUV(1.5, 0.85, 0.95, 1), mat.straw, x, y, z, r || 0);

    /* ---------- AGRO ---------- */
    let tractorObj;
    {
      const b = B.agro, g = shell('agro', { open: 8, openH: 4.2, emblem: 'knot', sideWin: [[1, 3]] });
      for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - (row === 2 ? 1 : 0); i++) for (let k = 0; k < 2; k++) bale(g, -2.4 + i * 1.6 + (row === 2 ? 0.8 : 0), 0.85 + row * 0.86, -2.6 + k * 1.0);
      bale(g, -3.0, 0.85, 1.0, 0.3); bale(g, 2.6, 0.85, 1.4, -0.2); bale(g, 2.9, 1.71, 1.3, 0.1);
      [-4.6, 4.6].forEach(x => add(g, Bx(0.25, 0.5, 0.2), mat.lampHead, x, 3.2, b.d / 2 + 0.1));
      [[b.w / 2 + 3.2, -1.2, 1.9, 10], [b.w / 2 + 7.4, -2.4, 2.2, 11.5]].forEach(([x, z, r, hh]) => {
        add(g, Cy(r, r, hh, 32), mat.corr, x, hh / 2 + 0.2, z);
        add(g, new THREE.ConeGeometry(r * 1.06, r * 0.9, 32), mat.steel, x, hh + 0.2 + r * 0.45, z);
        for (let i = 0; i < 4; i++) add(g, Bx(0.18, hh * 0.35, 0.18), mat.steelDk, x + Math.cos(i * 1.57 + 0.78) * r * 0.9, hh * 0.17, z + Math.sin(i * 1.57 + 0.78) * r * 0.9);
        [0.3, -0.3].forEach(dz => add(g, Bx(0.06, hh, 0.06), mat.steelDk, x + r + 0.15, hh / 2, z + dz));
        for (let y = 0.6; y < hh; y += 0.5) add(g, Bx(0.05, 0.05, 0.62), mat.steelDk, x + r + 0.15, y, z, 0, false);
      });
      tractorObj = tractor(); const f = front('agro'), base = g.localToWorld(new THREE.Vector3(-9, 0, 12));
      tractorObj.position.copy(base); tractorObj.rotation.y = f.a + Math.PI / 2 - 0.5; scene.add(tractorObj);
      const dir = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), tractorObj.rotation.y);
      anim.push(t => { const s = Math.sin(t * 0.22) * 3; tractorObj.position.copy(base).addScaledVector(dir, s); tractorObj.userData.wheels.forEach((w, i) => { w.rotation.z = -s * (i < 2 ? 0.95 : 1.7); }); });
      HS.agro[1].world = () => tractorObj.position.clone().add(new THREE.Vector3(0, 4.3, 0));
    }
    /* ---------- IT ---------- */
    {
      const b = B.it, g = shell('it', { open: 12.6, openH: 5.1, openX: -1.6, roof: 'flat', emblem: 'circuit', emblemX: 6.4, orn: [b.w / 2 - 1.6], sideWin: [[-1, 3]] });
      const gw = 12.6; add(g, Bx(gw, 4.7, 0.05), mat.glass, -1.6, 2.75, b.d / 2 - 0.2, 0, false);
      for (let i = 0; i <= 6; i++) add(g, Bx(0.14, 4.8, 0.2), mat.teal, -1.6 - gw / 2 + i * gw / 6, 2.75, b.d / 2 - 0.15);
      add(g, Bx(gw, 0.14, 0.2), mat.teal, -1.6, 3.9, b.d / 2 - 0.15);
      const desk = MS(0xf4f1ea, 0.5);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
        const x = -6.5 + i * 3.1, z = -3 + r * 2.3;
        add(g, Bx(2.6, 0.08, 1.0), desk, x, 1.15, z); [-1.2, 1.2].forEach(dx => add(g, Bx(0.06, 0.75, 0.9), mat.steelDk, x + dx, 0.75, z));
        [-0.6, 0.6].forEach(dx => { add(g, Bx(0.75, 0.45, 0.05), mat.screen, x + dx, 1.55, z - 0.3); add(g, Bx(0.06, 0.25, 0.06), mat.black, x + dx, 1.3, z - 0.33); });
        add(g, Bx(0.55, 0.08, 0.5), mat.black, x, 0.85, z + 0.75); add(g, Bx(0.55, 0.6, 0.08), mat.black, x, 1.2, z + 1.0);
      }
      add(g, Bx(1.2, 2.4, 0.8), mat.black, 5.8, 1.6, -3.9);
      const led = MS(0x113322, 0.3, 0, { emissive: lin(0x30ff9a), emissiveIntensity: 0.8 });
      for (let i = 0; i < 6; i++) add(g, Bx(1.0, 0.04, 0.05), led, 5.8, 0.8 + i * 0.35, -3.48, 0, false);
      for (let i = 0; i < 3; i++) { add(g, Cy(0.35, 0.28, 0.6), mat.pot, -7 + i * 6.5, 0.7, 3.6); add(g, new THREE.IcosahedronGeometry(0.6, 1), mat.plant, -7 + i * 6.5, 1.5, 3.6); }
    }
    /* ---------- ROAD MACHINERY HANGAR ---------- */
    {
      const b = B.road, g = shell('road', { open: 13.4, openH: 6.2, orn: [-b.w / 2 + 1.15, b.w / 2 - 1.15] });
      add(g, Bx(b.w - 1.2, 4.5, 0.1), mat.corr, 0, 2.8, -b.d / 2 + 0.55, 0, false);
      const ex = excavator(); ex.userData.dyn = true; ex.position.set(-3.6, 0.4, 0.2); ex.rotation.y = 0.5; g.add(ex);
      const ro = roller(); ro.position.set(4.4, 0.4, 0.6); ro.rotation.y = -Math.PI / 2 + 0.3; g.add(ro);
      add(g, Bx(b.w - 1.4, 0.5, 0.6), mat.yellow, 0, 5.9, -1.5); add(g, Bx(0.6, 1.0, 0.8), mat.yellow, 2.5, 5.5, -1.5); add(g, Cy(0.03, 0.03, 2.2), mat.black, 2.5, 4.3, -1.5);
      for (let i = 0; i < 4; i++) add(g, Bx(1.7, 1.0, 0.7), mat.tealPaint, -6 + i * 2.2, 0.9, -b.d / 2 + 1.0);
      [-1, 1].forEach(s => { add(g, Cy(0.24, 0.24, 1.6, 12), mat.hazard, s * 7.6, 1.2, b.d / 2 + 0.9); add(g, Cy(0.24, 0.24, 1.6, 12), mat.hazard, s * 9.4, 1.2, b.d / 2 + 2.0); add(g, Bx(0.6, 4.6, 0.6), mat.hazard, s * 7.05, 2.7, b.d / 2 + 0.2); });
    }
    /* ---------- COOK ---------- */
    {
      const b = B.cook, g = shell('cook', { open: 7.4, openH: 4.2, openX: 1.6, emblem: 'hat', orn: [b.w / 2 - 0.75, -b.w / 2 + 1.0], sideWin: [[-1, 3]] });
      windowFrame(g, 2.4, 3.7, -3.4, 2.25, b.d / 2 + 0.02, 0, 2);
      add(g, Bx(b.w - 1.1, b.h - 0.6, 0.05), mat.tile, 0, b.h / 2, -b.d / 2 + 0.53, 0, false);
      for (let i = 0; i < 4; i++) { add(g, Bx(1.5, 0.95, 0.9), mat.steel, -3 + i * 1.6, 0.85, -3.6); add(g, Bx(1.4, 0.05, 0.8), mat.black, -3 + i * 1.6, 1.34, -3.6); }
      const hood = add(g, new THREE.CylinderGeometry(1.4, 3.4, 1.3, 4, 1, true), mat.steel, -0.6, 3.8, -3.0); hood.rotation.y = Math.PI / 4; hood.scale.set(1.45, 1, 0.55);
      add(g, Bx(1.5, 1.1, 0.9), mat.steel, -0.6, 4.6, -3.6);
      add(g, Cy(0.04, 0.04, 6.4), MS(0xc9a050, 0.3, 0.9), 0.4, 3.2, -3.9).rotation.z = Math.PI / 2;
      for (let i = 0; i < 9; i++) { const x = -2.4 + i * 0.7; add(g, Cy(0.015, 0.015, 0.5), mat.steelDk, x, 2.95, -3.9); add(g, Cy(0.28 - (i % 3) * 0.05, 0.24, 0.12, 18), i % 2 ? mat.copper : mat.steel, x, 2.55, -3.85).rotation.x = Math.PI / 2; }
      add(g, Bx(4.2, 0.08, 1.6), mat.steel, 0.4, 1.3, 0.6); add(g, Bx(4.0, 0.06, 1.5), mat.steel, 0.4, 0.6, 0.6);
      [[-1.6, 0], [2.4, 0], [-1.6, 1.2], [2.4, 1.2]].forEach(p => add(g, Bx(0.07, 1.25, 0.07), mat.steel, p[0], 0.7, p[1]));
      add(g, Cy(0.45, 0.4, 0.55, 24), mat.steel, -0.8, 1.62, 0.5);
      const veg = [0xd83a2a, 0x3d9a3a, 0xf4c542, 0xe86a1a].map(c => MS(c, 0.55));
      for (let i = 0; i < 10; i++) add(g, new THREE.SphereGeometry(0.14, 10, 8), veg[i % 4], 0.6 + (i % 5) * 0.3, 1.45, 0.3 + Math.floor(i / 5) * 0.35);
      for (let i = 0; i < 3; i++) add(g, new THREE.CylinderGeometry(0.32, 0.2, 0.22, 18, 1, true), mat.steel, -0.2 + i * 0.8, 0.75, 0.8);
      const rack = new THREE.Group(); rack.position.set(4.6, 0, -1.6); g.add(rack);
      [[-0.6, -0.35], [-0.6, 0.35], [0.6, -0.35], [0.6, 0.35]].forEach(p => add(rack, Bx(0.05, 3.2, 0.05), mat.steel, p[0], 2, p[1]));
      const jars = [0xe8d9b0, 0xd08a3a, 0xf2e6c8, 0xa85a2a].map(c => MS(c, 0.4));
      for (let k = 0; k < 4; k++) { add(rack, Bx(1.25, 0.04, 0.75), mat.steel, 0, 0.9 + k * 0.75, 0); for (let i = 0; i < 4; i++) add(rack, Cy(0.11, 0.11, 0.3, 12), jars[i], -0.45 + i * 0.3, 1.08 + k * 0.75, 0); }
    }
    /* ---------- GAS ---------- */
    {
      const b = B.gas, g = shell('gas', { open: 8.4, openH: 4.2, openX: 0.4, emblem: 'flame', orn: [b.w / 2 - 0.95], sideWin: [[1, 3]] });
      windowFrame(g, 1.6, 3.6, -4.9, 2.2, b.d / 2 + 0.02, 0, 2);
      const pipeM = MS(0xf2c21a, 0.35, 0.35), flange = MS(0x6d7276, 0.4, 0.8), Z = -2.6;
      const V = (x, y, z) => new THREE.Vector3(x, y, z), up = new THREE.Vector3(0, 1, 0);
      const seg = (a, c, r) => { const v = new THREE.Vector3().subVectors(c, a), l = v.length(), m = new THREE.Mesh(Cy(r, r, l, 14), pipeM); m.position.copy(a).addScaledVector(v, 0.5); m.quaternion.setFromUnitVectors(up, v.normalize()); if (!MOBILE) m.castShadow = true; g.add(m); };
      const paths = [[V(-4.2, 0.4, Z), V(-4.2, 2.0, Z), V(3.6, 2.0, Z), V(3.6, 3.4, Z), V(-2.4, 3.4, Z), V(-2.4, 0.4, Z)], [V(1.4, 0.4, Z), V(1.4, 3.4, Z)], [V(-4.6, 1.1, Z + 1.2), V(4.2, 1.1, Z + 1.2)]];
      paths.forEach(p => { for (let i = 0; i < p.length - 1; i++) seg(p[i], p[i + 1], 0.2); p.forEach(q => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 10), pipeM); s.position.copy(q); g.add(s); }); });
      [[-3.2, 2.0, Z], [0.2, 2.0, Z], [2.6, 2.0, Z], [-0.6, 3.4, Z], [2.4, 3.4, Z], [-3.6, 1.1, Z + 1.2], [3.2, 1.1, Z + 1.2], [-0.4, 1.1, Z + 1.2]].forEach(([x, y, z]) => add(g, Cy(0.32, 0.32, 0.12, 18), flange, x, y, z).rotation.z = Math.PI / 2);
      [[3.2, 2.45, Z + 0.15], [-3.6, 1.55, Z + 1.35], [-0.6, 3.85, Z + 0.1]].forEach(([x, y, z]) => { add(g, Cy(0.04, 0.04, 0.4), mat.steelDk, x, y - 0.2, z); add(g, new THREE.TorusGeometry(0.3, 0.05, 8, 24), mat.red, x, y, z).rotation.x = Math.PI / 2; for (let k = 0; k < 2; k++) add(g, Bx(0.6, 0.03, 0.03), mat.red, x, y, z, k * Math.PI / 2); });
      [[-1.8, 2.7], [-0.6, 2.7]].forEach(([x, y]) => { add(g, Cy(0.05, 0.05, 0.5), mat.steelDk, x, y - 0.4, Z + 0.05); add(g, Cy(0.36, 0.36, 0.14, 24), mat.steel, x, y, Z + 0.1).rotation.x = Math.PI / 2; plane(g, dialTex, 0.62, 0.62, x, y, Z + 0.18, 0, { alphaTest: 0.1 }); });
      add(g, Cy(0.8, 0.8, 2.2, 28), mat.steel, 0.4, 1.7, Z + 0.9); add(g, new THREE.SphereGeometry(0.8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat.steel, 0.4, 2.8, Z + 0.9);
      add(g, Cy(0.5, 0.6, 0.6, 20), mat.steelDk, 0.4, 0.6, Z + 0.9);
      const bench = new THREE.Group(); bench.position.set(3.6, 0, 1.6); g.add(bench);
      add(bench, Bx(3.4, 0.12, 1.1), MS(0xb9a58a, 0.6), 0, 1.25, 0);
      [-1.1, 1.1].forEach(x => { add(bench, Bx(1.0, 1.1, 1.0), mat.tealPaint, x, 0.65, 0); for (let i = 0; i < 3; i++) add(bench, Bx(0.85, 0.03, 0.02), mat.tealDk, x, 0.45 + i * 0.32, 0.51, 0, false); });
      add(bench, Bx(0.5, 0.35, 0.3), mat.blue, -0.6, 1.5, 0);
      const board = new THREE.Group(); board.position.set(4.3, 2.8, -b.d / 2 + 0.6); g.add(board);
      add(board, Bx(2.4, 1.4, 0.05), MS(0x2b3a3a, 0.7), 0, 0, 0); add(board, Bx(2.5, 0.08, 0.1), MS(0xc9a050, 0.4, 0.6), 0, 0.72, 0);
      for (let i = 0; i < 9; i++) add(board, Bx(0.07, 0.5 + (i % 3) * 0.15, 0.04), mat.steel, -1 + i * 0.25, 0, 0.05, 0, false);
    }
    /* ---------- RAILWAY STATION + TRACK + TRAIN ---------- */
    let train;
    {
      const b = B.rail, g = shell('rail', { open: 3.2, openH: 3.4, orn: [-b.w / 2 + 0.9, b.w / 2 - 0.9] });
      [-6.2, -3.2, 3.2, 6.2].forEach(x => { windowFrame(g, 1.9, 2.6, x, 1.95, b.d / 2 + 0.02, 0, 2); add(g, new THREE.CircleGeometry(0.95, 20, 0, Math.PI), mat.glass, x, 3.25, b.d / 2 + 0.03, 0, false); add(g, new THREE.TorusGeometry(0.95, 0.08, 6, 20, Math.PI), mat.teal, x, 3.25, b.d / 2 + 0.05); });
      const tw = new THREE.Group(); tw.position.set(0, 0, b.d / 2 - 1.2); g.add(tw);
      add(tw, boxUV(5, 3.4, 2.6, 4), mat.stone, 0, b.h + 1.7, 0);
      [-1, 1].forEach(s => { const m = add(tw, Bx(3.8, 0.18, 3.2), mat.teal, s * 1.35, b.h + 4.3, 0); m.rotation.z = -s * 0.6; });
      add(tw, new THREE.CircleGeometry(1.25, 40), new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.5 }), 0, b.h + 1.9, 1.32, 0, false);
      add(tw, new THREE.TorusGeometry(1.28, 0.1, 8, 40), mat.tealDk, 0, b.h + 1.9, 1.33);
      add(g, boxUV(b.w + 14, 0.9, 5.6, 3), mat.stoneDark, -3, 0.45, b.d / 2 + 2.8).receiveShadow = !MOBILE;
      add(g, Bx(b.w + 14, 0.04, 0.25), mat.yellow, -3, 0.92, b.d / 2 + 5.4, 0, false);
      add(g, Bx(b.w + 10, 0.05, 5.4), mat.paving, -3, 0.92, b.d / 2 + 2.6, 0, false);
      add(g, Bx(b.w + 10, 0.22, 5.6), mat.teal, -3, 4.85, b.d / 2 + 2.8).rotation.x = 0.08;
      for (let i = 0; i < 8; i++) { const x = -b.w / 2 - 3.5 + i * 3.6; add(g, Cy(0.13, 0.16, 3.9, 12), mat.tealDk, x, 2.85, b.d / 2 + 4.6); add(g, new THREE.TorusGeometry(0.7, 0.06, 6, 12, Math.PI / 2), mat.tealDk, x, 4.05, b.d / 2 + 3.9).rotation.y = Math.PI / 2; add(g, Bx(0.25, 0.35, 0.25), mat.lampHead, x, 4.3, b.d / 2 + 3.4, 0, false); }
      for (let i = 0; i < 3; i++) { const bx = -6 + i * 6; add(g, Bx(2.2, 0.12, 0.6), mat.wood, bx, 1.45, b.d / 2 + 1.6); add(g, Bx(2.2, 0.5, 0.1), mat.wood, bx, 1.75, b.d / 2 + 1.35); [-0.9, 0.9].forEach(x => add(g, Bx(0.08, 0.55, 0.55), mat.black, bx + x, 1.17, b.d / 2 + 1.55)); add(g, Cy(0.4, 0.3, 0.7), mat.pot, bx + 2.2, 1.27, b.d / 2 + 1.4); add(g, new THREE.IcosahedronGeometry(0.5, 1), mat.plant, bx + 2.2, 1.95, b.d / 2 + 1.4); }
      const L = 460, tz = TRACK_Z;
      add(scene, boxUV(L, 0.35, 4.4, 3), mat.gravel, 0, 0.12, tz, 0, false).receiveShadow = !MOBILE;
      [-0.75, 0.75].forEach(o2 => add(scene, Bx(L, 0.18, 0.12), mat.steel, 0, 0.55, tz + o2, 0, false));
      const sl = new THREE.InstancedMesh(Bx(0.32, 0.14, 2.6), MS(0x6b5a48, 0.9), Math.round(L / 0.8)), m4 = new THREE.Matrix4();
      for (let i = 0; i < sl.count; i++) { m4.makeTranslation(-L / 2 + i * 0.8, 0.38, tz); sl.setMatrixAt(i, m4); } scene.add(sl);
      train = new THREE.Group(); train.position.set(0, 0.6, tz); scene.add(train);
      const loco = new THREE.Group(); train.add(loco);
      add(loco, Bx(12, 3.0, 2.9), MS(0x126d66, 0.4, 0.3), 0, 2.1, 0);
      add(loco, Bx(12, 0.5, 2.95), mat.yellow, 0, 1.25, 0);
      add(loco, Bx(0.1, 3.0, 2.92), new THREE.MeshStandardMaterial({ map: locoTex, roughness: 0.4 }), 6.04, 2.1, 0, 0, false);
      add(loco, Bx(0.12, 0.9, 2.3), MS(0x1c2b30, 0.1, 0.5), 6.08, 2.95, 0, 0, false);
      const hl = MS(0xffffff, 0.2, 0, { emissive: lin(0xfff2c0), emissiveIntensity: 2 });
      [-0.8, 0.8].forEach(z => add(loco, Cy(0.18, 0.18, 0.12, 16), hl, 6.1, 1.6, z, 0, false).rotation.z = Math.PI / 2);
      add(loco, Cy(0.2, 0.2, 0.1, 16), hl, 6.1, 3.45, 0, 0, false).rotation.z = Math.PI / 2;
      for (let i = 0; i < 9; i++) add(loco, Bx(0.9, 0.5, 0.06), MS(0x0e4f4b, 0.5), -4.5 + i * 1.05, 2.6, 1.47, 0, false);
      add(loco, Bx(11, 0.35, 2.4), mat.tealDk, 0, 3.75, 0);
      [-3.6, 3.6].forEach(x => { add(loco, Bx(3, 0.6, 2.4), mat.black, x, 0.5, 0); [-0.8, 0.8].forEach(dx => [-1.1, 1.1].forEach(z => add(loco, Cy(0.45, 0.45, 0.2, 16), mat.steelDk, x + dx, 0.35, z).rotation.x = Math.PI / 2)); });
      const carM = MS(0xffffff, 0.4, 0.2, { map: carTex });
      for (let c = 0; c < 2; c++) {
        const car = new THREE.Group(); car.position.x = -13.2 - c * 13.2; train.add(car);
        add(car, Bx(12.6, 2.9, 2.8), carM, 0, 2.15, 0);
        add(car, Bx(12.4, 0.3, 2.5), mat.tealDk, 0, 3.72, 0);
        [-4.2, 4.2].forEach(x => add(car, Bx(2.6, 0.5, 2.3), mat.black, x, 0.5, 0));
      }
      const STOP = 2;
      anim.push(t => { const c = t % 40; let x; if (c < 9) x = STOP - (1 - THREE.MathUtils.smootherstep(c, 0, 9)) * 170; else if (c < 31) x = STOP; else x = STOP + THREE.MathUtils.smootherstep(c, 31, 40) * 220; train.position.x = x; });
      HS.rail[0].world = () => new THREE.Vector3(train.position.x + 2, 4.6, TRACK_Z);
    }
    /* ---------- COLLEGE ---------- */
    {
      const b = B.college, g = bgroup('college');
      const cw = 15, cd = 12, ch = 10.5;
      add(g, boxUV(b.w + 4, 0.6, cd + 4, 4), mat.stoneDark, 0, 0.3, 0);
      add(g, boxUV(cw, ch, cd, 4), mat.stone, 0, ch / 2, 0);
      [-1, 1].forEach(s => { add(g, boxUV(13, 8, 10, 4), mat.stone, s * (cw / 2 + 6.5), 4, -0.5); add(g, boxUV(4, 8.6, 9, 4), mat.stone, s * (cw / 2 + 14), 4.3, 0); });
      const wins = [];
      for (let f = 0; f < 2; f++) for (let i = 0; i < 5; i++) [-1, 1].forEach(s => wins.push([s * (cw / 2 + 1.6 + i * 2.4), 2.2 + f * 3.4, 4.55, 1.5, 2.3]));
      for (let f = 0; f < 3; f++) for (let i = 0; i < 2; i++) [-1, 1].forEach(s => wins.push([s * (2.2 + i * 2.6), 1.9 + f * 3.0, cd / 2 + 0.02, 1.4, 2.0]));
      [-1, 1].forEach(s => { for (let f = 0; f < 2; f++) wins.push([s * (cw / 2 + 14), 2.4 + f * 3.4, 4.55, 2.2, 2.4]); });
      const wm = new THREE.InstancedMesh(Bx(1, 1, 0.08), mat.warmWin, wins.length), fm = new THREE.InstancedMesh(Bx(1, 1, 0.06), mat.teal, wins.length), m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion();
      wins.forEach((w, i) => { m4.compose(new THREE.Vector3(w[0], w[1], w[2]), q0, new THREE.Vector3(w[3], w[4], 1)); wm.setMatrixAt(i, m4); m4.compose(new THREE.Vector3(w[0], w[1], w[2] - 0.03), q0, new THREE.Vector3(w[3] + 0.3, w[4] + 0.3, 1)); fm.setMatrixAt(i, m4); });
      g.add(fm, wm);
      const pz = cd / 2 + 2.4;
      add(g, boxUV(cw + 1, 0.5, 5.2, 4), mat.stoneDark, 0, 0.85, cd / 2 + 2.1);
      for (let i = 0; i < 6; i++) { const x = -6 + i * 2.4; add(g, Cy(0.42, 0.48, 7.6, 20), mat.stone, x, 4.9, pz); add(g, Bx(1.1, 0.35, 1.1), mat.stone, x, 1.25, pz); add(g, Bx(1.15, 0.35, 1.15), mat.stone, x, 8.85, pz); }
      add(g, boxUV(cw + 0.6, 1.1, 2.4, 4), mat.stone, 0, 9.6, pz - 0.4);
      const sh = new THREE.Shape(); sh.moveTo(-cw / 2 - 0.3, 0); sh.lineTo(cw / 2 + 0.3, 0); sh.lineTo(0, 3); sh.closePath();
      const pg = new THREE.ExtrudeGeometry(sh, { depth: 2.4, bevelEnabled: false }), puv = pg.attributes.uv; for (let i = 0; i < puv.count; i++) puv.setXY(i, puv.getX(i) / 4, puv.getY(i) / 4);
      add(g, pg, mat.stone, 0, 10.15, pz - 1.6);
      [-1, 1].forEach(s => { const r = add(g, Bx(9.2, 0.25, 3.2), mat.teal, s * 3.9, 11.75, pz - 0.4); r.rotation.z = -s * 0.36; });
      plane(g, emblem('knot'), 2.2, 2.2, 0, 11.2, pz + 0.82);
      for (let i = 0; i < 5; i++) add(g, Bx(cw - 2 + (4 - i) * 0.6, 0.22, 0.7), mat.stoneDark, 0, 0.11 + i * 0.22, pz + 3.6 - i * 0.65);
      const hip = (par, x, y, z, w, d, hh) => { const r = add(par, new THREE.CylinderGeometry(0.26, 0.7072, hh, 4, 1), mat.teal, x, y, z); r.rotation.y = Math.PI / 4; r.scale.set(w, 1, d); return r; };
      hip(g, 0, ch + 1.5, 0, cw + 1, 3, cd + 1);
      [-1, 1].forEach(s => { hip(g, s * (cw / 2 + 6.5), 9.2, -0.5, 13.6, 2.4, 10.6); hip(g, s * (cw / 2 + 14), 9.3, 0, 4.8, 1.4, 9.8); });
      [-1, 1].forEach(s => plane(g, ornV, 1.2, 6, s * (cw / 2 + 0.6), 4.3, cd / 2 + 0.03));
      plane(g, ornH, cw - 1, 0.9, 0, ch - 0.6, cd / 2 + 0.04);
      add(g, Cy(0.08, 0.1, 7), mat.steel, 0, ch + 6, -1);
      const fg = new THREE.PlaneGeometry(4, 2, 20, 8);
      const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.7 })); flag.position.set(2.05, ch + 8.4, -1); flag.userData.dyn = true; g.add(flag);
      const base = fg.attributes.position.array.slice();
      anim.push(t => { const p = fg.attributes.position; for (let i = 0; i < p.count; i++) { const x = base[i * 3] + 2; p.setZ(i, Math.sin(x * 1.6 - t * 4.5) * 0.22 * x / 4); p.setY(i, base[i * 3 + 1] + Math.sin(x * 1.2 - t * 3.5) * 0.06 * x); } p.needsUpdate = true; fg.computeVertexNormals(); });
      [-1, 1].forEach(s => { const pv = new THREE.Group(); pv.position.set(s * 33, 0, -19); pv.rotation.y = -s * 0.45; scene.add(pv);
        add(pv, boxUV(9, 4.4, 7, 4), mat.stone, 0, 2.2, 0); hip(pv, 0, 5.4, 0, 9.8, 2, 7.8);
        for (let i = 0; i < 3; i++) windowFrame(pv, 1.6, 2.2, -2.8 + i * 2.8, 2.2, 3.52, 0, 2); });
    }

    /* ---------- vegetation: trees, wheat, lavender, shrubs, rocks, lamps, people ---------- */
    const avoid = [], noTree = [];
    for (const id in B) { const b = B[id]; avoid.push([b.x, b.z, Math.max(b.w, b.d) * 0.62 + 2.5]); }
    const silo = GR.agro.localToWorld(new THREE.Vector3(12, 0, -2));
    avoid.push([silo.x, silo.z, 6], [0, 2, RING + 3.5], [-33, -19, 7], [33, -19, 7], [-4, -9.5, 3.5], [B.rail.x - 3, B.rail.z + 7, 13]);
    ORDER.forEach(id => { if (id === 'rail') return; const b = B[id], c = b.cam || [-b.w * 0.75, b.d / 2 + b.w * 1.2], p = GR[id].localToWorld(new THREE.Vector3(c[0], 0, c[1])); noTree.push([p.x, p.z, 9]); });
    noTree.push([39, TRACK_Z - 2.6, 9], [44, TRACK_Z - 2, 9]);
    const isFree = (x, z, pad) => { for (const a of avoid) if (Math.hypot(x - a[0], z - a[1]) < a[2] + (pad || 0)) return false; for (const r of roadPts) if (Math.hypot(x - r[0], z - r[1]) < r[2] + (pad || 0)) return false; if (Math.abs(z - TRACK_Z) < 4) return false; return true; };
    const swayU = { uT: { value: 0 } };
    function sway(m, amt) { m.onBeforeCompile = sh => { sh.uniforms.uT = swayU.uT; sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float hh = max(position.y, 0.0); vec4 wp = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
      transformed.x += sin(uT*1.6 + wp.x*0.35 + wp.z*0.21) * ${amt.toFixed(3)} * hh * hh;
      transformed.z += cos(uT*1.25 + wp.x*0.18) * ${(amt * 0.5).toFixed(3)} * hh * hh;`); }; return m; }
    anim.push(t => { swayU.uT.value = t; });
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
    function scatter(geo, m, n, place, cast) {
      const im = new THREE.InstancedMesh(geo, m, n); let k = 0;
      for (let tries = 0; k < n && tries < n * 30; tries++) { const p = place(k); if (!p) continue; e3.set(p.rx || 0, p.ry || 0, p.rz || 0); qq.setFromEuler(e3); v3.set(p.x, p.y || 0, p.z); s3.setScalar(p.s || 1); if (p.sy) s3.y = p.sy; m4.compose(v3, qq, s3); im.setMatrixAt(k, m4); if (p.c) im.setColorAt(k, p.c); k++; }
      im.count = k; if (cast && !MOBILE) im.castShadow = true; im.receiveShadow = !MOBILE; scene.add(im); return im;
    }
    const trunk = T(Cy(0.16, 0.24, 2.4, 7), 0, 1.2, 0);
    const crown = merge([T(new THREE.IcosahedronGeometry(1.3, 1), 0, 3.2, 0), T(new THREE.IcosahedronGeometry(1.0, 1), 0.8, 2.8, 0.3), T(new THREE.IcosahedronGeometry(1.0, 1), -0.7, 2.9, -0.4), T(new THREE.IcosahedronGeometry(0.9, 1), 0.1, 4.0, 0.2)]);
    const treePts = [];
    const placeTree = () => { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 66 + 4, x = Math.cos(a) * r, z = Math.sin(a) * r + 4; if (!isFree(x, z, 1.8)) return null; for (const n of noTree) if (Math.hypot(x - n[0], z - n[1]) < n[2]) return null; for (const t of treePts) if (Math.hypot(x - t[0], z - t[1]) < 3) return null; treePts.push([x, z]); return { x, z, s: rr(0.85, 1.4), ry: rnd() * 6 }; };
    const trunks = scatter(trunk, MS(0x6b4a2e, 0.9), Math.round(170 * Q), placeTree, true);
    const crowns = new THREE.InstancedMesh(crown, sway(MS(0xffffff, 0.85), 0.012), trunks.count), cc = [0x6f9a3a, 0x86a83c, 0xa7b03e, 0x5d8a36].map(lin);
    for (let i = 0; i < trunks.count; i++) { trunks.getMatrixAt(i, m4); crowns.setMatrixAt(i, m4); crowns.setColorAt(i, cc[i % 4]); }
    if (!MOBILE) crowns.castShadow = true; scene.add(crowns);
    const stalk = merge([T(new THREE.CylinderGeometry(0.015, 0.02, 1.1, 3, 1, true), 0, 0.55, 0), T(new THREE.OctahedronGeometry(0.05, 0), 0, 1.12, 0, 0, 0, 0, 1, 2.8, 1)]); stalk.computeVertexNormals();
    const wc = [0xd9b04e, 0xe6c36a, 0xc99a3c, 0xf0d27e].map(lin);
    const fieldC = GR.agro.localToWorld(new THREE.Vector3(-9, 0, 12));
    const placeWheat = k => {
      let x, z;
      if (k % 3 === 0) { x = fieldC.x + rr(-9, 9); z = fieldC.z + rr(-8, 9); if (Math.hypot(x - tractorObj.position.x, z - tractorObj.position.z) < 2.2) return null; }
      else { const a = rnd() * Math.PI * 2, r = rr(38, 74); x = Math.cos(a) * r; z = Math.sin(a) * r + 6; if (noise2(x * 0.08, z * 0.08) < 0.4) return null; }
      if (!isFree(x, z, 0.3)) return null;
      for (const t of treePts) if (Math.abs(x - t[0]) < 1.2 && Math.abs(z - t[1]) < 1.2) return null;
      return { x, z, s: rr(0.85, 1.25), ry: rnd() * 6, rz: rr(-0.12, 0.12), c: wc[Math.floor(rnd() * 4)] };
    };
    scatter(stalk, sway(MS(0xffffff, 0.85), 0.09), Math.round(10000 * Q), placeWheat, false);
    const lav = merge([T(new THREE.ConeGeometry(0.14, 0.7, 5), 0, 0.35, 0), T(new THREE.ConeGeometry(0.12, 0.6, 5), 0.16, 0.3, 0.08), T(new THREE.ConeGeometry(0.12, 0.6, 5), -0.14, 0.3, -0.1)]);
    lav.computeVertexNormals();
    const lc = [0x8a6fc4, 0x9d7fd6, 0x7a5fb0, 0x5f8f3a].map(lin);
    const placeEdge = () => { const r = roadPts[Math.floor(rnd() * roadPts.length)], a = rnd() * Math.PI * 2, d = r[2] + rr(0.2, 2.4), x = r[0] + Math.cos(a) * d, z = r[1] + Math.sin(a) * d; for (const p of roadPts) if (Math.hypot(x - p[0], z - p[1]) < p[2] - 0.4) return null; for (const a2 of avoid) if (Math.hypot(x - a2[0], z - a2[1]) < a2[2] - 1.5) return null; if (Math.abs(z - TRACK_Z) < 3) return null; return { x, z, s: rr(0.8, 1.6), ry: rnd() * 6, c: lc[Math.floor(rnd() * 4)] }; };
    scatter(lav, sway(MS(0xffffff, 0.8), 0.1), Math.round(1000 * Q), placeEdge, false);
    scatter(new THREE.IcosahedronGeometry(0.7, 1), MS(0xffffff, 0.85), Math.round(240 * Q), () => { const p = placeEdge(); if (p) { p.y = 0.35; p.sy = p.s * 0.8; p.c = cc[Math.floor(rnd() * 4)]; } return p; }, true);
    const rock = new THREE.DodecahedronGeometry(1, 0); { const rp = rock.attributes.position; for (let i = 0; i < rp.count; i++) rp.setXYZ(i, rp.getX(i) * rr(0.8, 1.2), rp.getY(i) * rr(0.6, 0.9), rp.getZ(i) * rr(0.8, 1.2)); rock.computeVertexNormals(); }
    scatter(rock, MS(0xb9ab98, 0.9, 0, { flatShading: true }), Math.round(120 * Q), () => { const p = placeEdge(); if (p) { p.s = rr(0.3, 1.5); p.y = 0.1; p.c = lin(0xffffff); } return p; }, true);
    const lampPts = []; for (let i = 0; i < roadPts.length - 1; i += 3) { const r = roadPts[i], nx = roadPts[i + 1], s = (i / 3) % 2 ? 1 : -1, dx = nx[0] - r[0], dz = nx[1] - r[1], l = Math.hypot(dx, dz) || 1; if (l > 5) continue; const x = r[0] - dz / l * (r[2] - 0.5) * s, z = r[1] + dx / l * (r[2] - 0.5) * s; let ok = Math.abs(z - TRACK_Z) > 3; for (const a of avoid) if (Math.hypot(x - a[0], z - a[1]) < a[2] - 2) ok = false; if (ok) lampPts.push([x, z]); }
    const lp = lampPts.slice(0, MOBILE ? 50 : 120);
    let li = 0; scatter(T(Cy(0.07, 0.09, 1.3, 8), 0, 0.65, 0), mat.black, lp.length, () => { const p = lp[li++]; return p ? { x: p[0], z: p[1] } : null; }, false);
    li = 0; scatter(T(Bx(0.26, 0.4, 0.26), 0, 1.45, 0), mat.lampHead, lp.length, () => { const p = lp[li++]; return p ? { x: p[0], z: p[1] } : null; }, false);
    const ppl = [], pcols = [0x2b6c66, 0xd8312b, 0x3d5a98, 0xe0a43a, 0x6b4a8a, 0x2f2f2f];
    for (let i = 0; i < (MOBILE ? 6 : 14); i++) { const p = new THREE.Group(); add(p, Cy(0.2, 0.24, 0.9, 8), MS(pcols[i % 6], 0.7), 0, 0.55, 0); add(p, new THREE.SphereGeometry(0.18, 10, 8), MS(0xe0b48c, 0.7), 0, 1.15, 0); scene.add(p); ppl.push([p, rnd() * 6.28, rr(7.8, 9.6), (rnd() < 0.5 ? -1 : 1) * rr(0.06, 0.12)]); }
    anim.push(t => ppl.forEach(([p, a0, r, v]) => { const a = a0 + t * v; p.position.set(Math.cos(a) * r, Math.abs(Math.sin(t * 6 + a0)) * 0.06, 2 + Math.sin(a) * r); }));

    /* ---------- merge static meshes per material (keeps draw calls low) ---------- */
    function bake(root) {
      root.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), buckets = new Map(), kill = [], mw = new THREE.Matrix4();
      (function walk(o) {
        if (o !== root && o.userData.dyn) return;
        if (o.isMesh && !o.isInstancedMesh && o !== root) {
          const key = o.material.uuid + (o.castShadow ? 's' : '');
          if (!buckets.has(key)) buckets.set(key, { m: o.material, cast: o.castShadow, rec: o.receiveShadow, g: [] });
          const g = o.geometry.clone(); mw.multiplyMatrices(inv, o.matrixWorld); g.applyMatrix4(mw); buckets.get(key).g.push(g); kill.push(o);
        }
        o.children.slice().forEach(walk);
      })(root);
      kill.forEach(o => { if (!o.children.length) o.parent.remove(o); else { const k = new THREE.Object3D(); k.position.copy(o.position); k.quaternion.copy(o.quaternion); k.scale.copy(o.scale); o.children.slice().forEach(c => k.add(c)); o.parent.add(k); o.parent.remove(o); } });
      buckets.forEach(b => { const me = new THREE.Mesh(merge(b.g), b.m); me.castShadow = b.cast; me.receiveShadow = b.rec || b.cast; root.add(me); });
    }
    Object.values(GR).forEach(bake);
    scene.children.filter(c => c.isGroup && !c.userData.dyn && !Object.values(GR).includes(c) && c !== tractorObj && c !== train && !ppl.some(p => p[0] === c)).forEach(bake);
    { const loose = new THREE.Group(); scene.children.filter(c => c.isMesh && !c.isInstancedMesh && !c.userData.dyn && c.material !== skyMat && !nodeMeshes.includes(c) && c.geometry.type !== 'ConeGeometry' && !c.geometry.attributes.color).forEach(c => loose.add(c)); scene.add(loose); bake(loose); }

    /* ---------- camera stations + CatmullRom paths ---------- */
    const local = (id, x, y, z) => GR[id].localToWorld(new THREE.Vector3(x, y, z));
    function stationPose(id) { // low 3/4 view from the front-left; the building sits on the right like the references
      const b = B[id];
      if (id === 'rail') return MOBILE ? { p: new THREE.Vector3(44, 8, TRACK_Z - 2), t: new THREE.Vector3(10, 2, 31) } : { p: new THREE.Vector3(39, 4.2, TRACK_Z - 2.6), t: new THREE.Vector3(10, 3.6, 31.5) };
      const c = b.cam || [-b.w * 0.75, b.d / 2 + b.w * 1.2];
      if (MOBILE) return { p: local(id, c[0] * 0.8, 13, c[1] * 1.3), t: local(id, 0, b.h * 0.25, 0) };
      return { p: local(id, c[0], 3.3, c[1]), t: local(id, MOBILE ? 0 : -b.w * 0.3, MOBILE ? b.h * 0.3 : b.h * 0.72, 0.6) };
    }
    function insidePose(id) { const b = B[id]; if (id === 'rail') return { p: local(id, 0, 2.4, b.d / 2 + 3.6), t: local(id, 0, 2.2, -b.d / 2) }; return { p: local(id, 0, 2.2, b.d * 0.1), t: local(id, 0, 1.8, -b.d / 2) }; }
    const P0 = MOBILE ? { p: new THREE.Vector3(4, 78, 128), t: new THREE.Vector3(0, -8, -4) } : { p: new THREE.Vector3(8, 25, 90), t: new THREE.Vector3(4, 7, -16) };
    const P7 = MOBILE ? { p: new THREE.Vector3(3, 4, 30), t: new THREE.Vector3(0, 8, -26) } : { p: new THREE.Vector3(7, 3.6, 24), t: new THREE.Vector3(-3, 9.5, -26) };
    const ST = [P0].concat(ORDER.map(stationPose), [P7]);
    const camPts = [], tgtPts = [];
    ST.forEach((s, i) => {
      camPts.push(s.p.clone()); tgtPts.push(s.t.clone());
      if (i < ST.length - 1) { const n = ST[i + 1], mp = s.p.clone().lerp(n.p, 0.5), mt = s.t.clone().lerp(n.t, 0.5); mp.y = Math.max(mp.y, 18); camPts.push(mp); tgtPts.push(mt); }
    });
    const camCurve = new THREE.CatmullRomCurve3(camPts, false, 'centripetal'), tgtCurve = new THREE.CatmullRomCurve3(tgtPts, false, 'centripetal');
    const INS = ORDER.map(insidePose);

    /* ---------- interactive hotspots on objects inside each building ---------- */
    const hsBox = document.createElement('div'); hsBox.className = 'hsb'; o.stage.appendChild(hsBox);
    const hsList = [];
    ORDER.forEach((id, si) => HS[id].forEach(hd => {
      const el = document.createElement('button'); el.type = 'button'; el.className = 'mk hs'; el.setAttribute('aria-expanded', 'false');
      el.innerHTML = '<span class="pl" aria-hidden="true">+</span><span class="lb"></span>';
      el.addEventListener('click', e => { e.stopPropagation(); const open = !el.classList.contains('open'); hsList.forEach(x => { x.el.classList.remove('open'); x.el.setAttribute('aria-expanded', 'false'); }); el.classList.toggle('open', open); el.setAttribute('aria-expanded', String(open)); });
      hsBox.appendChild(el); hsList.push({ el, st: si + 1, h: hd, p: hd.world ? null : local(id, hd[0], hd[1], hd[2]) });
    }));
    function hsText() { const ru = document.documentElement.lang === 'ru'; hsList.forEach(x => { const s = ru ? x.h[4] : x.h[3]; x.el.querySelector('.lb').textContent = s; x.el.setAttribute('aria-label', s); }); }
    hsText(); new MutationObserver(hsText).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

    /* ---------- scroll-driven timeline: 8 stations, evenly spaced ---------- */
    const st = { k: 0, push: 0, inter: 0 };
    const total = 0.6 + ORDER.length * 4.6 + 1.9;
    root.style.height = Math.round(total * (MOBILE ? 44 : 40) + 100) + 'vh';
    tl = API.tl = gsap.timeline({ defaults: { ease: 'power2.inOut' }, onUpdate: () => onScroll(), scrollTrigger: { trigger: root, start: 'top top', end: 'bottom bottom', scrub: still ? true : 1.1, onUpdate: onScroll } });
    tl.addLabel('s0', 0).to({}, { duration: 0.6 });
    ORDER.forEach((id, i) => {
      if (i) tl.to(st, { push: 0, inter: 0, duration: 0.5, ease: 'power1.out' });
      tl.to(st, { k: i + 1, duration: 1.4 });
      tl.addLabel('s' + (i + 1)).to({}, { duration: 0.8 });
      tl.to(st, { push: 1, duration: 0.9, ease: 'power1.in' });
      tl.to(st, { inter: 1, duration: 0.42, ease: 'none' }, '<0.48');
      tl.to({}, { duration: 1.0 });
    });
    tl.to(st, { push: 0, inter: 0, duration: 0.5, ease: 'power1.out' });
    tl.to(st, { k: 7, duration: 1.4 });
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
        hsList.forEach(x => { x.el.classList.remove('open'); x.el.setAttribute('aria-expanded', 'false'); });
        o.onStation && o.onStation(k);
      }
    }
    let curImg = '';
    function setInterior(id) { const u = `url(in-${id}.jpg)`; if (u !== curImg) { curImg = u; o.jin.style.setProperty('--img', u); } }
    API._enterPose = id => { const i = ORDER.indexOf(id); if (i < 0) return; setInterior(id); override = Object.assign({}, st); gsap.to(override, { k: i + 1, duration: 0.5, ease: 'power2.out' }); gsap.to(override, { push: 1, inter: 1, duration: 0.9, delay: 0.2, ease: 'power2.in' }); };

    /* ---------- render loop ---------- */
    const v = new THREE.Vector3(), mkPos = { college: new THREE.Vector3(0, 16, -20) };
    ORDER.forEach(id => { const b = B[id]; mkPos[id] = local(id, 0, b.h + (b.rh || 0) + 2.6, 0); });
    let visible = true, w = 0, h = 0, last = performance.now(), acc = 0, fr = 0, sheetTop = 0, hh = 64;
    new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe(root);
    function measure() { const hd = document.querySelector('header'); hh = hd ? hd.offsetHeight : 64; const pn = o.panels.querySelector('.jp[data-s="1"]'); sheetTop = pn ? pn.offsetTop : h; }
    function resize() { w = o.stage.clientWidth; h = o.stage.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; cam.fov = w / h < 0.8 ? 56 : 42; cam.updateProjectionMatrix(); measure(); }
    addEventListener('resize', resize); resize();
    API.measure = measure;
    const cp = new THREE.Vector3(), ct = new THREE.Vector3();
    const t0 = performance.now();
    gsap.ticker.add(() => {
      if (!visible || document.hidden || root.offsetParent === null) return;
      if (!w) resize();
      const now = performance.now(), t = (now - t0) / 1000;
      fr++; acc += now - last; last = now; if (acc > 1000) { API.stats.fps = Math.round(fr * 1000 / acc); fr = 0; acc = 0; }
      API.stats.frames++;
      for (const f of anim) f(t);
      const s = override || st, u = Math.min(1, Math.max(0, s.k / 7));
      camCurve.getPoint(u, cp); tgtCurve.getPoint(u, ct);
      const si = Math.round(s.k), near = 1 - Math.min(1, Math.abs(s.k - si) * 2.5);
      if (s.push > 0.001 && si >= 1 && si <= 6) { const ins = INS[si - 1]; cp.lerp(ins.p, s.push); ct.lerp(ins.t, s.push); }
      cam.position.copy(cp); cam.lookAt(ct);
      const fo = MOBILE && si >= 1 && si <= 6 ? near * (1 - s.push) : 0; // mobile: keep the building above the bottom sheet
      if (fo > 0.001) { const cy = (hh + Math.max(hh + 140, sheetTop)) / 2; cam.setViewOffset(w, h, 0, (h / 2 - cy) * fo, w, h); } else if (cam.view && cam.view.enabled) cam.clearViewOffset();
      const dusk = THREE.MathUtils.smoothstep(s.k, 6.15, 6.95);
      skyU.uDusk.value = dusk;
      sun.color.copy(SUN_DAY).lerp(SUN_DUSK, dusk); sun.intensity = 2.3 - dusk * 1.55; hemi.intensity = 0.55 - dusk * 0.1;
      scene.fog.color.copy(FOG_DAY).lerp(FOG_DUSK, dusk);
      mat.warmWin.emissiveIntensity = 0.25 + dusk * 2.4; mat.lampHead.emissiveIntensity = 0.6 + dusk * 3;
      R.toneMappingExposure = 1.05 - dusk * 0.08;
      const ins = s.inter > 0.25; if (ins !== API._ins) { API._ins = ins; o.stage.classList.toggle('inside', ins); }
      o.jin.style.opacity = Math.min(1, s.inter * 1.4).toFixed(3); o.jin.style.setProperty('--k', s.inter.toFixed(3));
      R.render(scene, cam);
      const hide = s.inter > 0.15, hideMk = hide || (si >= 1 && si <= 6 && near > 0.35);
      for (const el of o.mk.children) {
        const id = el.dataset.id; if (!mkPos[id]) continue;
        v.copy(mkPos[id]).project(cam);
        const on = !hideMk && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
        el.style.opacity = on ? 1 : 0; el.style.pointerEvents = on ? 'auto' : 'none';
        if (on) el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px)`;
      }
      for (const x of hsList) {
        const show = x.st === station && near > 0.6 && s.push < 0.08 && !hide;
        let on = false;
        if (show) { v.copy(x.p || x.h.world()).project(cam); on = v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.9; }
        x.el.style.opacity = on ? 1 : 0; x.el.style.pointerEvents = on ? 'auto' : 'none';
        if (on) x.el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px)`;
      }
    });
    ready = true; onScroll();
    return true;
  }

  function enter(id) { if (ready && API._enterPose) API._enterPose(id); }
  function resync() { override = null; if (lenis && lenis.resize) lenis.resize(); if (tl) { ScrollTrigger.refresh(); tl.progress(tl.scrollTrigger.progress); } }
})();
