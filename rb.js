/* React Bits effects, ported to vanilla JS + GSAP 3.13 (SplitText, ScrollTrigger).
   SplitText · BlurText · ScrollFloat · CountUp · Magnet · ClickSpark · SpotlightCard · AnimatedContent · ShinyText(CSS)
   Everything is skipped under prefers-reduced-motion; hover effects only for a fine pointer. */
(function () {
  const W = window, RB = {};
  W.RB = RB;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const ok = () => !!W.gsap && !still;
  const splits = new Map(), floats = new Map();

  function split(el, type) {
    if (!W.SplitText || !el) return null;
    const old = splits.get(el); if (old) old.revert();
    const s = new SplitText(el, { type }); splits.set(el, s); return s;
  }

  /* SplitText — letters rise in */
  RB.reveal = function (el, delay = 0) {
    if (!ok() || !el) return;
    const s = split(el, 'words,chars'); if (!s) return;
    gsap.fromTo(s.chars, { yPercent: 70, opacity: 0, rotate: 6 }, { yPercent: 0, opacity: 1, rotate: 0, duration: 0.7, delay, ease: 'power3.out', stagger: 0.018, overwrite: true });
  };

  /* BlurText — words come into focus */
  RB.blur = function (el, delay = 0) {
    if (!ok() || !el) return;
    const s = split(el, 'words'); if (!s) return;
    gsap.fromTo(s.words, { filter: 'blur(8px)', opacity: 0, y: 10 }, { filter: 'blur(0px)', opacity: 1, y: 0, duration: 0.6, delay, ease: 'power2.out', stagger: 0.025, overwrite: true });
  };

  /* ScrollFloat — section headings stretch into place while scrolling */
  RB.floatHeads = function (sel) {
    if (!ok() || !W.ScrollTrigger) return;
    document.querySelectorAll(sel).forEach(el => {
      const prev = floats.get(el); if (prev) prev.kill();
      const s = split(el, 'words,chars'); if (!s) return;
      const tw = gsap.fromTo(s.chars,
        { yPercent: 90, scaleY: 1.9, scaleX: 0.75, opacity: 0, transformOrigin: '50% 0%' },
        { yPercent: 0, scaleY: 1, scaleX: 1, opacity: 1, ease: 'back.inOut(2)', stagger: 0.02,
          scrollTrigger: { trigger: el, start: 'top bottom-=6%', end: 'top 55%', scrub: 0.6 } });
      floats.set(el, tw);
    });
  };

  /* CountUp — numbers like "73%" count from zero */
  RB.countUp = function (els) {
    if (!ok()) return;
    els.forEach(el => {
      const n = +(el.dataset.v || (el.dataset.v = parseInt(el.textContent, 10))); if (isNaN(n)) return;
      const o = { v: 0 };
      gsap.to(o, { v: n, duration: 1.4, ease: 'power2.out', overwrite: true, onUpdate: () => { el.textContent = Math.round(o.v) + '%'; } });
    });
  };
  RB.bars = function (sel) {
    if (!ok()) return;
    document.querySelectorAll(sel).forEach((b, i) => {
      const w = b.dataset.w || (b.dataset.w = b.style.width);
      gsap.fromTo(b, { width: 0 }, { width: w, duration: 1.3, delay: i * 0.06, ease: 'power3.out', overwrite: true });
    });
  };

  /* AnimatedContent — cards slide up once when they enter the screen */
  RB.fadeIn = function (sel) {
    if (!ok() || !W.ScrollTrigger) return;
    ScrollTrigger.batch(sel, {
      start: 'top 90%', once: true,
      onEnter: b => gsap.from(b, { y: 42, opacity: 0, duration: 0.8, ease: 'power3.out', stagger: 0.08, clearProps: 'transform,opacity' })
    });
  };

  /* Magnet — buttons lean toward the cursor */
  function magnet() {
    if (!fine || !ok()) return;
    let cur = null;
    const release = b => gsap.to(b, { x: 0, y: 0, duration: 0.7, ease: 'elastic.out(1,0.4)' });
    document.addEventListener('pointermove', e => {
      const b = e.target.closest && e.target.closest('.btn');
      if (b !== cur) { if (cur) release(cur); cur = b; }
      if (!b) return;
      const r = b.getBoundingClientRect();
      gsap.to(b, { x: (e.clientX - r.left - r.width / 2) * 0.22, y: (e.clientY - r.top - r.height / 2) * 0.32, duration: 0.3, ease: 'power2.out' });
    }, { passive: true });
    document.addEventListener('pointerleave', () => { if (cur) release(cur); cur = null; });
  }

  /* SpotlightCard — a soft light follows the cursor over cards */
  function spotlight() {
    if (!fine) return;
    document.addEventListener('pointermove', e => {
      const c = e.target.closest && e.target.closest('.card,.tile,.jp');
      if (!c) return;
      const r = c.getBoundingClientRect();
      c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      c.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
  }

  /* ClickSpark — teal sparks wherever you click */
  function spark() {
    if (still) return;
    const cv = document.createElement('canvas'), cx = cv.getContext('2d');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:70';
    document.body.appendChild(cv);
    let sparks = [], raf = 0, dpr = 1;
    const size = () => { dpr = Math.min(W.devicePixelRatio || 1, 2); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    size(); addEventListener('resize', size);
    function draw(now) {
      cx.clearRect(0, 0, cv.width, cv.height);
      sparks = sparks.filter(s => now - s.t < 450);
      for (const s of sparks) {
        const p = (now - s.t) / 450, e = 1 - (1 - p) * (1 - p), len = 14 * (1 - e), d = 6 + 26 * e;
        cx.strokeStyle = s.c; cx.lineWidth = 2.2 * dpr; cx.lineCap = 'round';
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          cx.beginPath();
          cx.moveTo((s.x + Math.cos(a) * d) * dpr, (s.y + Math.sin(a) * d) * dpr);
          cx.lineTo((s.x + Math.cos(a) * (d + len)) * dpr, (s.y + Math.sin(a) * (d + len)) * dpr);
          cx.stroke();
        }
      }
      raf = sparks.length ? requestAnimationFrame(draw) : 0;
    }
    addEventListener('pointerdown', e => {
      sparks.push({ x: e.clientX, y: e.clientY, t: performance.now(), c: e.target.closest && e.target.closest('.stage') ? '#ffffff' : '#1fa595' });
      if (!raf) raf = requestAnimationFrame(draw);
    }, { passive: true });
  }

  /* one-time setup */
  RB.init = function (o) {
    if (W.gsap && W.SplitText) gsap.registerPlugin(SplitText);
    magnet(); spotlight(); spark();
    RB.fadeIn('#tiles .tile,#test .card,.radar,#path div,#wcards .card,.chat');
    RB.floatHeads(o.heads);
    RB.hero();
    if (ok() && W.ScrollTrigger) {
      ScrollTrigger.create({ trigger: '#result', start: 'top 75%', onEnter: () => o.onResult && o.onResult(), onEnterBack: () => o.onResult && o.onResult() });
    }
    RB._o = o;
  };
  RB.hero = function () {
    const p = document.querySelector('.jp.hero');
    if (!p) return;
    RB.reveal(p.querySelector('h1'), 0.1); RB.blur(p.querySelector('p'), 0.45);
  };
  RB.station = function (k) {
    const p = document.querySelector(`.jp[data-s="${k}"]`); if (!p) return;
    RB.reveal(p.querySelector('h1,h2'), 0.15);
  };
  RB.relang = function () { floats.forEach(t => t.kill()); floats.clear(); splits.clear(); if (RB._o) RB.floatHeads(RB._o.heads); RB.hero(); if (W.ScrollTrigger) ScrollTrigger.refresh(); };
})();
