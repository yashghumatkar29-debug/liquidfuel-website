/* Liquid Fuel: live pour scene.
   Draws a real drink photo and brings it to life on a canvas:
   a liquid stream pouring in, splash droplets, surface ripples and shimmer,
   rising fizz for cold drinks and steam for warm ones. */
(function (root) {
  "use strict";
  const W = 660, H = 860;
  const CYCLE = 6.4, HEAD = 0.35, STOP = 3.6, TAIL = 3.9, FADE = 5.6;

  // Small seeded random so frames are reproducible in tests.
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  }
  function hex(c) { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function rgba(c, a) { return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }
  function mix(a, b, t) { return [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t)); }
  function smooth(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }

  function newState(seed) { return { rand: rng(seed), drops: [], rings: [], bubbles: [], air: [], steam: [], lastRing: 0, acc: 0 }; }

  // How strongly the stream is flowing at time t (0..1), and where its two ends are.
  function streamSpan(t, sy) {
    if (t < 0 || t > TAIL) return null;
    const top = t < STOP ? -20 : -20 + (sy + 20) * smooth((t - STOP) / (TAIL - STOP));
    const bot = t < HEAD ? -20 + (sy + 20) * smooth(t / HEAD) : sy;
    return bot > top + 2 ? { top, bot } : null;
  }
  function flowing(t) { return t >= HEAD && t < STOP + 0.1; }

  // Advance particles by dt seconds.
  function step(st, d, t, dt) {
    const r = st.rand, sy = d.sy, ix = d.ix;
    const span = (d.x1 - d.x0) / 2, cx = (d.x0 + d.x1) / 2;
    if (flowing(t)) {
      st.acc += dt * 60;
      while (st.acc > 1) {
        st.acc -= 1;
        st.drops.push({ x: ix + (r() - .5) * 14, y: sy - 2, vx: (r() - .5) * 190, vy: -(130 + r() * 240), r: 1.1 + r() * 2.3 });
        if (d.kind === "cold" && r() < .5) st.air.push({ x: ix + (r() - .5) * 14, y: sy + 4, vy: 40 + r() * 70, life: 0, max: .35 + r() * .5, r: .8 + r() * 1.6 });
      }
      if (t - st.lastRing > .22) { st.lastRing = t; st.rings.push({ age: 0, k: .9 + r() * .3 }); }
    }
    for (const p of st.drops) { p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    st.drops = st.drops.filter(p => p.y < sy + 3);
    for (const g of st.rings) g.age += dt;
    st.rings = st.rings.filter(g => g.age < 1.6);
    for (const a of st.air) { a.life += dt; a.y += (a.life < a.max * .5 ? a.vy : -a.vy * .8) * dt; }
    st.air = st.air.filter(a => a.life < a.max && a.y > sy);
    if (d.kind === "cold") {
      while (st.bubbles.length < 26) st.bubbles.push({ x: cx + (r() - .5) * span * 1.5, y: H - 70 - r() * 380, v: 18 + r() * 34, r: .6 + r() * 1.6, w: r() * 6 });
      for (const b of st.bubbles) { b.y -= b.v * dt; b.x += Math.sin(t * 3 + b.w) * 4 * dt; }
      st.bubbles = st.bubbles.filter(b => b.y > sy + 6);
    } else st.bubbles.length = 0;
    if (d.kind === "warm") {
      while (st.steam.length < 22) st.steam.push({ x: cx + (r() - .5) * span * 1.3, y: sy - r() * 40, age: r() * 3, v: 16 + r() * 14, s: 18 + r() * 26, w: r() * 6 });
      for (const s of st.steam) { s.age += dt; s.y -= s.v * dt; s.x += Math.sin(s.age * 1.3 + s.w) * 10 * dt; }
      st.steam = st.steam.filter(s => s.age < 4.5);
    } else st.steam.length = 0;
  }

  function surfaceClip(ctx, d, grow) {
    const cx = (d.x0 + d.x1) / 2, rx = (d.x1 - d.x0) / 2 * .93;
    ctx.beginPath(); ctx.ellipse(cx, d.sy + 8, rx, 30 + (grow || 0), 0, 0, Math.PI * 2); ctx.clip();
  }

  // Draw one frame. img: the drink photo (660x860). t: seconds into this drink's cycle.
  function draw(ctx, img, d, st, t, next) {
    const now = t;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0, W, H);
    const core = hex(d.c), deep = hex(d.d);
    const pour = flowing(t) ? 1 : t < HEAD ? smooth(t / HEAD) : Math.max(0, 1 - (t - STOP) / 1.4);

    // Surface shimmer: re-draw thin rows of the photo with a moving wave offset.
    const amp = .5 + 1.8 * pour;
    ctx.save(); surfaceClip(ctx, d);
    for (let y = d.sy - 14; y < d.sy + 34; y += 2) {
      const fall = 1 - Math.abs(y - d.sy) / 40;
      const off = Math.sin(y * .45 - now * 9) * amp * fall;
      ctx.drawImage(img, d.x0, y, d.x1 - d.x0, 2, d.x0 + off, y, d.x1 - d.x0, 2);
    }
    // Ripple rings spreading from the impact point.
    for (const g of st.rings) {
      const p = g.age / 1.6, rx = 6 + (d.x1 - d.x0) * .42 * smooth(p) * g.k, ry = rx * .17;
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = `rgba(255,255,255,${(.55 * (1 - p)).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(d.ix, d.sy + 2, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = rgba(deep, (.5 * (1 - p)).toFixed(3));
      ctx.beginPath(); ctx.ellipse(d.ix, d.sy + 4, rx * .96, ry * .9, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    // Fizz rising through a cold drink.
    for (const b of st.bubbles) {
      const a = Math.min(.45, (b.y - d.sy) / 120);
      ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    }
    // Air carried under the surface by the stream.
    for (const a of st.air) {
      ctx.fillStyle = `rgba(255,255,255,${(.55 * (1 - a.life / a.max)).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2); ctx.fill();
    }

    // The stream itself.
    const span = streamSpan(t, d.sy);
    if (span) {
      const base = 11, len = d.sy + 20, lean = d.lean || 26;
      const xAt = y => { const u = (y + 20) / len; return d.ix + lean * (1 - u) * (1 - u) + Math.sin(y * .05 - now * 14) * 1.1 * u; };
      const wAt = y => { const u = (y + 20) / len; return base * (1.25 - .45 * u) * (1 + .06 * Math.sin(y * .09 - now * 22)); };
      const steps = 40, L = [], R = [];
      for (let i = 0; i <= steps; i++) {
        const y = span.top + (span.bot - span.top) * i / steps, x = xAt(y), w = wAt(y);
        L.push([x - w, y]); R.push([x + w, y]);
      }
      const mid = xAt((span.top + span.bot) / 2), wm = wAt((span.top + span.bot) / 2);
      const grad = ctx.createLinearGradient(mid - wm, 0, mid + wm, 0);
      grad.addColorStop(0, rgba(deep, .92));
      grad.addColorStop(.32, rgba(mix(deep, core, .75), .9));
      grad.addColorStop(.55, rgba(mix(deep, core, .55), .88));
      grad.addColorStop(1, rgba(deep, .95));
      ctx.beginPath(); ctx.moveTo(L[0][0], L[0][1]);
      for (const p of L) ctx.lineTo(p[0], p[1]);
      for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
      ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
      // Specular highlight and a softer second glint.
      for (const [o, a, lw] of [[-.38, .6, 1.6], [.32, .18, 1.2]]) {
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const y = span.top + (span.bot - span.top) * i / steps, x = xAt(y) + wAt(y) * o;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = lw; ctx.stroke();
      }
      // Flowing glints travelling down the stream.
      const h = span.bot - span.top;
      for (let k = 0; k < 7; k++) {
        const y = span.top + ((now * 820 + k * 131) % Math.max(h, 1));
        const x = xAt(y) - wAt(y) * .15;
        ctx.fillStyle = "rgba(255,255,255,.1)";
        ctx.beginPath(); ctx.ellipse(x, y, wAt(y) * .28, 16, 0, 0, Math.PI * 2); ctx.fill();
      }
      // Foam where the stream hits the surface.
      if (span.bot >= d.sy - 1) {
        ctx.save(); ctx.translate(d.ix, d.sy + 1); ctx.scale(1, .32);
        const f = ctx.createRadialGradient(0, 0, 1, 0, 0, 38 * (.6 + .4 * pour));
        f.addColorStop(0, `rgba(255,255,255,${(.75 * pour).toFixed(3)})`);
        f.addColorStop(.5, rgba(mix(core, [255, 255, 255], .5), (.35 * pour).toFixed(3)));
        f.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = f; ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    }
    // Splash droplets.
    for (const p of st.drops) {
      ctx.fillStyle = rgba(mix(deep, core, .7), .9);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.7)";
      ctx.beginPath(); ctx.arc(p.x - p.r * .3, p.y - p.r * .3, p.r * .35, 0, Math.PI * 2); ctx.fill();
    }
    // Steam over a warm drink.
    for (const s of st.steam) {
      const life = s.age / 4.5, a = .085 * Math.sin(Math.PI * life), rad = s.s * (1 + life * 1.4);
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, rad);
      g.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, Math.PI * 2); ctx.fill();
    }
    // Cross-fade into the next drink at the end of the cycle.
    if (next && t > FADE) {
      ctx.globalAlpha = smooth((t - FADE) / (CYCLE - FADE));
      ctx.drawImage(next, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  const api = { W, H, CYCLE, HEAD, STOP, TAIL, FADE, newState, step, draw, streamSpan };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LFPour = api;
})(this);
