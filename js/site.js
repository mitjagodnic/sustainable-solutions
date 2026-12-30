(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canHover = matchMedia('(hover: hover)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
  const MOSS = [0x56 / 255, 0x62 / 255, 0x46 / 255];

  /* ---------- one clock for every scene, scenes off screen do not run ---------- */
  const scenes = [];
  const watcher = new IntersectionObserver(es => es.forEach(e => {
    const s = scenes.find(s => s.el === e.target);
    if (s) s.on = e.isIntersecting;
  }), { rootMargin: '80px' });
  function add(el, tick, resize) {
    const s = { el, tick, resize, on: true };
    scenes.push(s); watcher.observe(el);
    if (resize) resize();
    tick(0, performance.now() / 1000);
    return s;
  }
  let last = performance.now(), sy = scrollY, vScroll = 0;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 1 / 20); last = now;
    const y = scrollY; vScroll = y - sy; sy = y;
    for (const s of scenes) if (s.on) s.tick(dt, now / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  let rs;
  const relayout = () => { cancelAnimationFrame(rs); rs = requestAnimationFrame(() => scenes.forEach(s => { if (s.resize) s.resize(); s.tick(0, performance.now() / 1000); })); };
  addEventListener('resize', relayout);
  addEventListener('load', relayout);
  if (document.fonts) document.fonts.ready.then(relayout);

  /* spring with fixed small steps, so it behaves the same at 60 and 120 Hz */
  function spring(o, key, target, k, c, dt) {
    const v = 'v' + key;
    let left = dt;
    while (left > 0) {
      const h = Math.min(left, 1 / 240); left -= h;
      o[v] = (o[v] || 0) + (-k * (o[key] - target) - c * (o[v] || 0)) * h;
      o[key] += o[v] * h;
    }
  }

  /* ---------- hero: a drop falls on moss and opens into the mark ---------- */
  const HOME = [[-.2159, -.464, .1563], [-.531, -.6898, .1266], [-.1365, -.8486, .1365], [.1489, -.6328, .0993], [.464, -.2184, .1563], [.6923, -.531, .1266], [.8486, -.134, .1365], [.6328, .1489, .0993], [.1811, .8089, .1563], [-.1439, .6079, .1266], [.2457, .4218, .1365], [.5385, .6154, .0993], [-.8089, .1836, .1563], [-.6055, -.1439, .1266], [-.4218, .2432, .1365], [-.6203, .5409, .0993], [.4144, -.7717, .0918], [.7717, .4169, .0918], [-.4144, .7717, .0918], [-.7717, -.4144, .0918], [0, 0, .1886]];

  async function hero() {
    const el = $('[data-hero]'), canvas = $('.hero-canvas', el), mark = $('[data-mark]', el);
    const L = Goo.Layer(canvas, Goo.HERO, 1.75);
    const img = await Goo.load('img/moss.webp');
    L.texture(img); L.f('uTexSize', img.naturalWidth, img.naturalHeight);

    const cx = { x: 0, y: 0, R: 1 };
    const balls = HOME.map(([x, y, r], i) => ({ hx: x, hy: y, hr: r, x: 0, y: 0, r: 0, i, ph: i * 1.7 }));
    const drop = { x: 0, y: 0, r: 0 };                       // follows the pointer
    const env = { k: .15, g: .16, sq: 0, vsq: 0, px: 0, py: 0 };
    const buf = new Float32Array(66);
    const ptr = { x: 0, y: 0, in: false };
    let phase = 'fall', t0 = null, big = { y: -2.1, v: 0, r: .44 };

    const settle = () => {
      balls.forEach(b => { b.x = b.hx; b.y = b.hy; b.r = b.hr; });
      env.k = .072; env.g = .02; phase = 'live'; el.classList.add('open');
    };
    const burst = () => {
      phase = 'live'; el.classList.add('open');
      env.k = .05; env.vk = 1.6; env.g = .03; env.vg = 2.2;   // the skin swells first, then lets go
      balls.forEach((b, i) => {
        const d = Math.hypot(b.hx, b.hy) || 1, ox = b.hx / d, oy = b.hy / d, late = i > 15 && i < 20 ? .55 : 1;
        b.x = ox * .05; b.y = oy * .05; b.r = i === 20 ? big.r : b.hr * .45;
        // outward and sideways at once: every drop travels on an arc
        b.vx = (ox * 3.4 - oy * 4.2) * late * d; b.vy = (oy * 3.4 + ox * 4.2) * late * d;
      });
    };

    el.classList.add('gl');
    if (calm || scrollY > innerHeight * .5) settle();

    if (canHover && !calm) {
      el.addEventListener('pointermove', e => {
        const b = canvas.getBoundingClientRect();
        ptr.x = (e.clientX - b.left - cx.x) / cx.R; ptr.y = (e.clientY - b.top - cx.y) / cx.R;
        ptr.nx = (e.clientX - b.left) / b.width - .5; ptr.ny = (e.clientY - b.top) / b.height - .5; ptr.in = true;
      });
      el.addEventListener('pointerleave', () => { ptr.in = false; });
    }
    if (!calm) el.addEventListener('pointerdown', e => {
      if (e.target.closest('a')) return;
      const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left - cx.x) / cx.R, y = (e.clientY - r.top - cx.y) / cx.R;
      if (Math.hypot(x, y) > 1.3 || phase !== 'live') return;
      env.vsq = -5;
      balls.forEach(b => {
        const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy) + .12, f = 1.5 / (d + .25);
        b.vx += dx / d * f; b.vy += dy / d * f;
      });
    });

    add(el, (dt, t) => {
      if (t0 === null) t0 = t + .12;
      const T = t - t0;
      if (phase === 'fall' && T >= 0) {
        big.v += 15 * dt; big.y += big.v * dt;
        env.sq = clamp(big.v * .035, 0, .3);                  // stretched while falling
        if (big.y >= 0) { big.y = 0; phase = 'land'; big.t = t; env.vsq = -9; }
      } else if (phase === 'land') {
        spring(env, 'sq', 0, 420, 15, dt);                    // squashed on impact, then it opens
        if (t - big.t > .15) burst();
      }

      if (phase === 'live' && dt) {
        const prog = clamp(scrollY / el.offsetHeight);
        const a = (calm ? 0 : .07 * Math.sin(t * .31)) + prog * .8, ca = Math.cos(a), sa = Math.sin(a), sp = 1 + prog * .04;
        spring(env, 'k', .072, 40, 9, dt); spring(env, 'g', .02, 60, 13, dt); spring(env, 'sq', 0, 300, 13, dt);
        const lag = clamp(vScroll, -60, 60) * .011;
        for (const b of balls) {
          const br = calm ? 0 : .012;
          // a cluster sways as one body, so its bridges never tear on their own
          const g = b.i < 16 ? (b.i >> 2) * 2.1 : b.ph, own = b.i < 16 ? .25 : 1;
          let tx = (b.hx * ca - b.hy * sa) * sp + br * (Math.sin(t * .9 + g) + own * Math.sin(t * 1.3 + b.ph)), ty = (b.hx * sa + b.hy * ca) * sp + br * (Math.cos(t * .74 + g * 1.3) + own * Math.cos(t * 1.1 + b.ph));
          let tr = b.hr * (1 + br * 2 * Math.sin(t * 1.1 + b.ph * 2));
          if (ptr.in) {
            const dx = ptr.x - b.x, dy = ptr.y - b.y, d = Math.hypot(dx, dy), f = smooth(1 - d / .62);
            tx += dx * f * .34; ty += dy * f * .34; tr *= 1 + f * .08;
          }
          const k = b.i === 20 ? 70 : 88 + (b.i % 4) * 9, c = b.i > 15 ? 8.6 : 10.5;
          b.vy = (b.vy || 0) - lag * (.6 + (b.i % 5) * .16);
          spring(b, 'x', tx, k, c, dt); spring(b, 'y', ty, k, c, dt); spring(b, 'r', tr, 130, 15, dt);
        }
      }
      const near = ptr.in && phase === 'live' && Math.hypot(ptr.x, ptr.y) < 1.2;
      if (dt) {
        spring(drop, 'x', near ? ptr.x : drop.x, 190, 17, dt); spring(drop, 'y', near ? ptr.y : drop.y, 190, 17, dt);
        spring(drop, 'r', near ? .058 : 0, 160, 17, dt);
        if (!near && drop.r < .004) { drop.x = ptr.x || 0; drop.y = ptr.y || 0; }
        // the ground moves with the pointer and drifts on its own, near moss more than far moss
        spring(env, 'px', (ptr.in ? ptr.nx * 26 : 0) + (calm ? 0 : Math.sin(t * .13) * 26), 18, 8, dt);
        spring(env, 'py', (ptr.in ? ptr.ny * 12 : 0) + clamp(scrollY / el.offsetHeight) * -34, 30, 11, dt);
      }

      for (let i = 0; i < 21; i++) {
        const b = balls[i], falling = phase !== 'live';
        buf[i * 3] = cx.x + (falling ? 0 : b.x) * cx.R;
        buf[i * 3 + 1] = cx.y + (falling ? big.y : b.y) * cx.R;
        buf[i * 3 + 2] = (falling ? (i === 20 ? big.r : .01) : Math.max(b.r, .004)) * cx.R;
      }
      buf[63] = cx.x + drop.x * cx.R; buf[64] = cx.y + drop.y * cx.R; buf[65] = Math.max(0, drop.r) * cx.R;
      const s = Math.exp(clamp(env.sq, -.45, .45));
      L.fv('uB[0]', 3, buf); L.f('uC', cx.x, cx.y + (phase === 'live' ? 0 : big.y * cx.R)); L.f('uSq', 1 / s, s); L.f('uR', cx.R);
      L.f('uK', Math.max(.004, phase === 'live' ? env.k : .002) * cx.R); L.f('uG', Math.max(.004, phase === 'live' ? env.g : .06) * cx.R);
      L.f('uPar', env.px, env.py);
      L.draw();
    }, () => {
      L.resize();
      const a = canvas.getBoundingClientRect(), b = mark.getBoundingClientRect();
      cx.x = b.left - a.left + b.width / 2; cx.y = b.top - a.top + b.height / 2; cx.R = b.width / 2;
      L.f('uNarrow', innerWidth <= 820 ? 1 : 0);
    });
  }

  /* ---------- who we are: the gap in the sentence gets bridged ---------- */
  function bridge() {
    const el = $('[data-bridge]'), gap = $('.span-gap', el), canvas = $('canvas', gap);
    const L = Goo.Layer(canvas, Goo.BRIDGE);
    L.f('uCol', ...MOSS);
    const s = { p: 0, w: 0, run: -1 };
    let joined = false, vert = false, len = 0, em = 50;
    if (canHover && !calm) el.addEventListener('pointerenter', () => { if (joined && (s.run < 0 || s.run > 1)) { s.run = 0; } });
    add(el, (dt) => {
      const r = gap.getBoundingClientRect(), vh = innerHeight;
      const want = calm ? 1 : clamp((vh * .88 - r.top) / (vh * .36));
      if (dt) spring(s, 'p', smooth(want), 70, 14, dt); else if (calm) s.p = 1;
      if (!joined && s.p > .965) { joined = true; s.vw = 5; s.run = calm ? 2 : 0; }
      if (joined && s.p < .8) { joined = false; }
      if (dt) spring(s, 'w', joined ? 1 : 0, 210, 9, dt); else if (calm) s.w = 1;
      if (s.run >= 0 && s.run <= 1) s.run += dt / .95;

      const pad = em * .46, rd = em * .125, a0 = vert ? rd + 6 : pad, a1 = len - a0, mid = (a0 + a1) / 2;
      const ta = lerp(a0, mid, s.p), tb = lerp(a1, mid, s.p), thread = em * (.016 + .014 * s.w);
      const e = smooth(s.run), run = s.run >= 0 && s.run <= 1 ? Math.sin(Math.PI * clamp(s.run)) : 0;
      L.f('uEnds', a0, a1, rd * (1 + (s.run > .8 && s.run <= 1 ? .22 * Math.sin((s.run - .8) * 5 * Math.PI) : 0)), vert ? em * .3 : L.h * .56);
      L.f('uTips', ta, tb, Math.max(thread, .5), em * (.05 * (1 - .75 * clamp(s.w))));
      L.f('uRun', lerp(a0, a1, e), run * em * .105, em * .2 * clamp(1 - s.w * .97, .03, 1));
      L.f('uVert', vert ? 1 : 0); L.f('uK', em * .2);
      L.draw();
    }, () => {
      L.resize();
      vert = innerWidth <= 820; len = vert ? L.h : L.w;
      em = parseFloat(getComputedStyle(el).fontSize);
    });
  }

  /* ---------- sectors: one drop divides into six ---------- */
  const state = { sector: '' };
  async function discs() {
    const el = $('[data-discs]'), canvas = $('canvas', el), btns = $$('.disc', el), pics = btns.map(b => $('.disc-pic', b));
    const L = Goo.Layer(canvas, Goo.DISCS);
    L.texture(await Goo.load('img/sectors.webp'));
    const balls = btns.map(() => ({ x: 0, y: 0, r: 0, z: 1, a: 0 }));
    let homes = [], centre = { x: 0, y: 0 }, phase = calm ? 'live' : 'whole', t0 = 0, first = true, hot = -1;
    const env = { k: 6, sq: 0, hx: 0, hy: 0, hk: 0 }, bB = new Float32Array(18), bW = new Float32Array(12), ptr = { x: 0, y: 0 };
    el.classList.add('gl');
    btns.forEach((b, i) => {
      b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hot = i; });
      b.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; });
      b.addEventListener('pointerleave', () => { if (hot === i) hot = -1; });
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) hot = i; ptr.x = homes[i].x; ptr.y = homes[i].y; });
      b.addEventListener('blur', () => { if (hot === i) hot = -1; });
      b.addEventListener('pointerdown', () => { balls[i].vr = -homes[i].r * 3.4; });
      b.addEventListener('click', () => { balls[i].vr = homes[i].r * 2.6; });
    });
    if (!calm) new IntersectionObserver((es, o) => {
      if (es[0].isIntersecting && phase === 'whole') { phase = 'hold'; t0 = performance.now() / 1000; env.vsq = -4.5; o.disconnect(); }
    }, { threshold: .45 }).observe(el);

    add(el, (dt, t) => {
      const T = t - t0;
      if (phase === 'hold' && T > .2) { phase = 'two'; }
      if (phase === 'two' && T > .46) { phase = 'live'; }
      const whole = phase === 'whole' || phase === 'hold';
      balls.forEach((b, i) => {
        const h = homes[i]; let x = h.x, y = h.y, r = h.r, z = 1;
        if (whole) { x = centre.x; y = centre.y; r = h.r * (phase === 'hold' ? 1.02 : 1.12); }
        else if (phase === 'two') { const g = homes[[0, 1, 2].includes(i) ? 1 : 4]; x = lerp(centre.x, g.x, .72); y = lerp(centre.y, g.y, .72); r = h.r * .98; }
        else if (hot >= 0) {
          if (hot === i) { r *= 1.1; z = 1.07; x += clamp((ptr.x - h.x) * .1, -9, 9); y += clamp((ptr.y - h.y) * .1, -9, 9); }
          else { const o = homes[hot], dx = o.x - h.x, dy = o.y - h.y, d = Math.hypot(dx, dy); if (d < h.r * 2.9) { x += dx / d * h.r * .075; y += dy / d * h.r * .075; } }
        }
        if (dt) {
          const late = 1 - i % 3 * .06;
          spring(b, 'x', x, 92 * late, 11.5, dt); spring(b, 'y', y, 92 * late, 11.5, dt); spring(b, 'r', r, 170, 13, dt); spring(b, 'z', z, 60, 14, dt);
        } else if (first || calm || phase !== 'live') { b.x = x; b.y = y; b.r = r; b.z = z; }
        else { b.x = x; b.y = y; b.r = r; }
        // while still in one drop, only one photograph shows
        const lead = i === 1 || i === 4 ? 1 : 0;
        b.a = whole ? (i === 1 ? 1 : 0) : phase === 'two' ? (lead ? 1 : .0) : Math.max(b.a, clamp((T - .46) * 5));
        if (calm) b.a = 1;
      });
      first = false;
      if (dt) spring(env, 'sq', 0, 260, 11, dt);
      // bridges are long only while drops are parting, or when one is touched
      const R = homes[0].r, away = Math.max(...balls.map((b, i) => Math.hypot(b.x - homes[i].x, b.y - homes[i].y))) / R;
      const parting = whole ? 0 : smooth((away - .22) / .7);
      const goal = R * (.03 + .24 * parting);
      if (dt) spring(env, 'k', goal, 120, 17, dt); else env.k = goal;
      if (hot >= 0) { env.hx = balls[hot].x; env.hy = balls[hot].y; }
      if (dt) spring(env, 'hk', hot >= 0 && phase === 'live' ? R * .1 : 0, 150, 17, dt);
      L.f('uHot', env.hx, env.hy, R, Math.max(0, env.hk));
      balls.forEach((b, i) => { bB[i * 3] = b.x; bB[i * 3 + 1] = b.y; bB[i * 3 + 2] = Math.max(b.r, 1); bW[i * 2] = b.a; bW[i * 2 + 1] = b.z; });
      const s = Math.exp(clamp(env.sq, -.3, .3));
      L.fv('uB[0]', 3, bB); L.fv('uW[0]', 2, bW); L.f('uK', whole ? .01 : Math.max(.01, env.k)); L.f('uSq', 1 / s, s); L.f('uC', centre.x, centre.y);
      L.draw();
    }, () => {
      L.resize();
      const a = canvas.getBoundingClientRect();
      homes = pics.map(p => { const r = p.getBoundingClientRect(); return { x: r.left - a.left + r.width / 2, y: r.top - a.top + r.height / 2, r: r.width / 2 }; });
      centre = { x: homes.reduce((s, h) => s + h.x, 0) / 6, y: homes.reduce((s, h) => s + h.y, 0) / 6 };
      first = true;
    });
  }

  /* ---------- what we do: each service brings more into the opportunity ---------- */
  function diagram() {
    const el = $('[data-diagram]'), canvas = $('canvas', el), core = $('[data-core]', el), nodes = $$('[data-node]', el), items = $$('[data-services] li');
    let step = 0, H = 1;
    const paint = () => {
      items.forEach((li, i) => li.classList.toggle('on', i === step));
      const lit = [[1, 3], [0, 1, 2, 3], [0, 1, 2, 3]][step];
      nodes.forEach((n, i) => n.classList.toggle('on', lit.includes(i)));
    };
    paint();
    const spy = () => {
      const narrow = innerWidth <= 820, line = innerHeight * (narrow ? .74 : .56);
      let best = 0;
      items.forEach((li, i) => { if (li.getBoundingClientRect().top < line) best = i; });
      if (best !== step) { step = best; paint(); }
    };
    addEventListener('scroll', spy, { passive: true }); addEventListener('resize', spy); spy();

    const L = Goo.Layer(canvas, Goo.FLAT);
    L.f('uCol', ...MOSS); el.classList.add('live');
    // the same curves as the dashed lines: a drop never travels straight
    const P0 = [[-.78, -.70], [.74, -.70], [-.82, .70], [.74, .70]], P1 = [[-.24, -.54], [.54, -.24], [-.54, .24], [.24, .54]];
    const sats = P0.map(() => ({ s: .02, r: .032 })), c = { r: .265 }, R1 = [.13, .155, .145, .11], buf = new Float32Array(15);
    // where on its curve a drop stops, so that a short bridge to the centre can form
    const dock = (i, dist) => { let a = 0, b = 1; for (let n = 0; n < 24; n++) { const e = (a + b) / 2, u = 1 - e; Math.hypot(u * u * P0[i][0] + 2 * e * u * P1[i][0], u * u * P0[i][1] + 2 * e * u * P1[i][1]) > dist ? a = e : b = e; } return a; };
    let base = .265, S1;                                     // the core is never smaller than its label
    let first = true;
    add(el, (dt) => {
      const goalC = base * [1, 1.02, 1.6][step];
      sats.forEach((q, i) => {
        const busy = step === 0 ? (i === 1 || i === 3) : true;
        const s = !busy ? .02 : step === 2 ? .93 : S1[i], r = !busy ? .032 : R1[i];
        if (dt && !calm) { spring(q, 's', s, 46 + i * 5, 8.6, dt); spring(q, 'r', r, 90, 12, dt); }
        else if (first || calm) { q.s = s; q.r = r; }
        const e = clamp(q.s, 0, 1), u = 1 - e;
        buf[(i + 1) * 3] = L.w / 2 + (u * u * P0[i][0] + 2 * e * u * P1[i][0]) * H;
        buf[(i + 1) * 3 + 1] = L.h / 2 + (u * u * P0[i][1] + 2 * e * u * P1[i][1]) * H;
        buf[(i + 1) * 3 + 2] = Math.max(q.r, .01) * H;
      });
      if (dt && !calm) spring(c, 'r', goalC, 74, 8.4, dt); else if (first || calm) c.r = goalC;
      first = false;
      buf[0] = L.w / 2; buf[1] = L.h / 2; buf[2] = c.r * H;
      core.style.setProperty('--k', (c.r / base).toFixed(3));
      L.fv('uB[0]', 3, buf); L.f('uK', H * .046); L.draw();
    }, () => {
      L.resize(); H = Math.min(L.w, L.h) / 2;
      base = Math.max(.265, (core.offsetWidth / 2 + 13) / H);
      S1 = R1.map((r, i) => dock(i, base + r + [.065, .055, .06, .065][i]));
      first = true;
    });
  }

  /* ---------- founder: a drop on the orbit, moved by the scroll ---------- */
  function orbit() {
    const el = $('[data-portrait]'), d = $('[data-orbit-drop]', el), o = { a: -2.6 };
    add(el, (dt) => {
      const r = el.getBoundingClientRect(), p = clamp((innerHeight - r.top) / (innerHeight + r.height));
      const goal = -2.75 + p * 3.6;
      if (dt && !calm) spring(o, 'a', goal, 40, 9, dt); else o.a = goal;
      const R = r.width * .495, st = 1 + clamp(Math.abs(o.va || 0) * .16, 0, .5);
      d.style.transform = `translate(${Math.cos(o.a) * R}px,${Math.sin(o.a) * R}px) rotate(${o.a + Math.PI / 2}rad) scale(${st},${1 / st})`;
    });
  }

  /* ---------- projects: drag, throw, snap ---------- */
  function strip() {
    const el = $('[data-strip]'), pager = $('[data-pager]'), items = $$('.project', el);
    const blob = document.createElement('i');
    const dots = items.map((it, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Project ' + (i + 1));
      b.addEventListener('click', () => el.scrollTo({ left: stops()[i], behavior: calm ? 'auto' : 'smooth' }));
      pager.append(b); return b;
    });
    pager.append(blob);
    const max = () => el.scrollWidth - el.clientWidth;
    const stops = () => {
      const pad = parseFloat(getComputedStyle(el).paddingLeft), m = max();
      const raw = items.map(it => it.offsetLeft - el.offsetLeft - pad), n = items.length - 1;
      // the last projects cannot reach the left edge, so their stops share what is left of the strip
      const from = raw.findIndex(v => v >= m), k = from < 0 ? n : from - 1;
      return raw.map((v, i) => i <= k ? v : lerp(raw[k], m, (i - k) / (n - k)));
    };
    let cur = -1;
    const mark = () => {
      const s = stops(), x = el.scrollLeft; let i = 0;
      s.forEach((v, k) => { if (Math.abs(v - x) < Math.abs(s[i] - x)) i = k; });
      if (i === cur) return;
      blob.className = i >= cur ? 'fwd' : 'back';           // the front edge leads, the back edge follows
      cur = i;
      blob.style.setProperty('--l', i * 44 + 11 + 'px'); blob.style.setProperty('--r', (items.length - 1 - i) * 44 + 11 + 'px');
      dots.forEach((d, k) => d.toggleAttribute('aria-current', k === i));
    };
    el.addEventListener('scroll', mark, { passive: true }); addEventListener('resize', () => { cur = -1; mark(); }); mark();

    let held = false, x0 = 0, s0 = 0, v = 0, lx = 0, lt = 0, glide = null, moved = false;
    el.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button) return;
      held = true; moved = false; x0 = lx = e.clientX; s0 = el.scrollLeft; v = 0; lt = e.timeStamp; glide = null;
    });
    addEventListener('pointermove', e => {
      if (!held) return;
      if (!moved && Math.abs(e.clientX - x0) < 4) return;
      moved = true; el.classList.add('held');
      el.scrollLeft = s0 - (e.clientX - x0);
      const d = Math.max(e.timeStamp - lt, 1); v = lerp(v, -(e.clientX - lx) / d * 1000, .5); lx = e.clientX; lt = e.timeStamp;
    });
    const up = e => {
      if (!held) return; held = false;
      if (!moved) return;
      if (e.timeStamp - lt > 90) v = 0;
      const aim = clamp(el.scrollLeft + clamp(v * .28, -720, 720), 0, max()), s = stops();
      glide = { x: el.scrollLeft, vx: v, to: s.reduce((a, b) => Math.abs(b - aim) < Math.abs(a - aim) ? b : a) };
      if (calm) { el.scrollLeft = glide.to; glide = null; el.classList.remove('held'); }
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    el.addEventListener('wheel', () => { if (glide) { glide = null; el.classList.remove('held'); } }, { passive: true });
    let px = el.scrollLeft; const st = { s: 1 };
    add(el, (dt) => {
      if (!dt) return;
      if (glide) {
        spring(glide, 'x', glide.to, 60, 14, dt); el.scrollLeft = glide.x;
        if (Math.abs(glide.vx) < 4 && Math.abs(glide.x - glide.to) < .6) { el.scrollLeft = glide.to; glide = null; el.classList.remove('held'); }
      }
      const speed = Math.abs(el.scrollLeft - px) / dt; px = el.scrollLeft;
      if (calm) return;
      spring(st, 's', 1 + clamp(speed / 90000, 0, .028), 220, 15, dt);
      if (Math.abs(st.s - 1) > .0004 || st.live) { st.live = Math.abs(st.s - 1) > .0004; el.style.setProperty('--sx', st.s.toFixed(4)); }
    });
  }

  /* ---------- a choice made on the way is remembered in the contact form ---------- */
  function choices() {
    const btns = $$('.disc'), sector = $('[data-sector-select]'), role = $('[data-role-select]'), cta = $('[data-cta-text]');
    const pop = s => { s.classList.remove('changed'); void s.offsetWidth; s.classList.add('changed'); };
    const setSector = v => {
      state.sector = v;
      btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sector === v)));
      cta.textContent = v ? 'Contact us about ' + v.toLowerCase() : 'Contact us';
      if (sector.value !== v) { sector.value = v; pop(sector); fit(sector); }
    };
    // browsers without field-sizing get the width of the chosen words measured
    const ruler = document.createElement('span'); ruler.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;left:0;top:0';
    const fit = s => {
      if (CSS.supports('field-sizing', 'content')) return;
      ruler.textContent = s.selectedOptions[0].textContent; s.parentNode.append(ruler);
      s.style.width = ruler.offsetWidth + 8 + 'px'; ruler.remove();
    };
    btns.forEach(b => b.addEventListener('click', () => setSector(state.sector === b.dataset.sector ? '' : b.dataset.sector)));
    sector.addEventListener('change', () => { setSector(sector.value); fit(sector); });
    role.addEventListener('change', () => fit(role));
    $$('[data-role]').forEach(a => a.addEventListener('click', () => { role.value = a.dataset.role; fit(role); setTimeout(() => pop(role), calm ? 0 : 700); }));
    fit(sector); fit(role); if (document.fonts) document.fonts.ready.then(() => { fit(sector); fit(role); });
  }

  /* ---------- form: takes untidy input, sends tidy output ---------- */
  function form() {
    const f = $('[data-form]'), note = $('[data-note]', f), send = $('[data-send]', f);
    const name = f.elements.name, mail = f.elements.email, msg = f.elements.message;
    const tidyMail = v => v.replace(/^mailto:/i, '').replace(/.*<([^>]+)>.*/, '$1').replace(/\s*[([{]?\s*\bat\b\s*[)\]}]?\s*(?=[^@]*$)/i, m => v.includes('@') ? m : '@').replace(/\s*[([{]\s*dot\s*[)\]}]\s*/gi, '.').replace(/\s+/g, '').replace(/,/g, '.').replace(/[.;]+$/, '').replace(/@(.*)$/, (m, d) => '@' + d.toLowerCase());
    const tidy = { name: v => v.trim().replace(/\s+/g, ' '), email: tidyMail, message: v => v.trim() };
    const test = {
      name: v => v ? '' : 'Please tell us your name.',
      email: v => !v ? 'Please add an e-mail address, so we can reply.' : /^[^@\s]+@[^@\s]+\.[^@\s.]{2,}$/.test(v) ? '' : 'This address looks incomplete. It should read like name@company.com.',
      message: v => v ? '' : 'Please write a sentence about what you would like to achieve.'
    };
    const check = i => {
      i.value = tidy[i.name](i.value); const e = test[i.name](i.value);
      $('#' + i.getAttribute('aria-describedby')).textContent = e; i.toggleAttribute('aria-invalid', !!e);
      return !e;
    };
    [name, mail, msg].forEach(i => {
      i.addEventListener('blur', () => { if (i.value) check(i); });
      i.addEventListener('input', () => { if (i.hasAttribute('aria-invalid') && !test[i.name](tidy[i.name](i.value))) { $('#' + i.getAttribute('aria-describedby')).textContent = ''; i.removeAttribute('aria-invalid'); } });
    });
    f.addEventListener('submit', async e => {
      e.preventDefault(); note.textContent = '';
      const bad = [name, mail, msg].filter(i => !check(i));
      if (bad.length) { bad[0].focus(); return; }
      if (!f.dataset.endpoint) { note.textContent = 'This form is not connected to an inbox yet, so nothing was sent.'; return; }
      send.disabled = true; send.textContent = 'Sending your message';
      try {
        const r = await fetch(f.dataset.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(f))) });
        if (!r.ok) throw 0;
        name.value = mail.value = msg.value = '';
        note.textContent = 'Thank you, your message has been sent.';
      } catch (_) { note.textContent = 'The message could not be sent. Please try again in a moment.'; }
      send.disabled = false; send.textContent = 'Send message';
    });
  }

  /* ---------- bar, menu, film ---------- */
  function chrome() {
    const bar = $('[data-bar]'), h = $('[data-hero]'), btn = $('[data-menu-btn]'), menu = $('[data-menu]');
    const over = () => bar.classList.toggle('over', h.getBoundingClientRect().bottom > 76);
    addEventListener('scroll', over, { passive: true }); addEventListener('resize', over); over();
    const set = o => { menu.classList.toggle('open', o); bar.classList.toggle('menu-open', o); btn.setAttribute('aria-expanded', o); btn.textContent = o ? 'Close' : 'Menu'; document.body.style.overflow = o ? 'hidden' : ''; };
    btn.addEventListener('click', () => set(!menu.classList.contains('open')));
    menu.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('open')) { set(false); btn.focus(); } });
    matchMedia('(min-width:901px)').addEventListener('change', () => set(false));

    const p = $('[data-portrait]'), film = $('[data-film]'), v = $('video', film);
    if (p.dataset.video) {
      const play = $('[data-play]', p); play.hidden = false;
      play.addEventListener('click', () => { v.src = v.src || p.dataset.video; film.showModal(); v.play().catch(() => {}); });
      const shut = () => film.close();
      $('[data-film-close]', film).addEventListener('click', shut);
      film.addEventListener('click', e => { if (e.target === film) shut(); });
      film.addEventListener('close', () => v.pause());
    }
  }

  const safe = (fn, el) => { try { const r = fn(); if (r && r.catch) r.catch(e => { console.warn(e); if (el) $(el).classList.remove('gl', 'live'); }); } catch (e) { console.warn(e); if (el) $(el).classList.remove('gl', 'live'); } };
  chrome(); choices(); form();
  safe(strip); safe(orbit);
  safe(hero, '[data-hero]'); safe(bridge); safe(discs, '[data-discs]'); safe(diagram, '[data-diagram]');
})();
