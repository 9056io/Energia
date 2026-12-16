/* ENERGIA: map animations, the new-day banner, confetti, floating text and weather icons. */
'use strict';
/* ---------- map animations ---------- */
const wrapN = (v, n) => ((v % n) + n) % n;
function drawWaterGlints(time, s) {
  ctx.fillStyle = '#ffffff';
  for (const t of fxWater) {
    const k = (time * 0.35 + hash(t.x, t.y, 5)) % 1;
    if (k > 0.2) continue;
    ctx.globalAlpha = Math.sin((k / 0.2) * Math.PI) * 0.6;
    const gx = t.x * s + s * (0.2 + hash(t.y, t.x, 6) * 0.6),
      gy = t.y * s + s * (0.2 + hash(t.x, t.y, 7) * 0.6),
      w = s * (0.12 + k * 0.6);
    ctx.fillRect(gx - w / 2, gy, w, Math.max(1, s * 0.045));
  }
  ctx.globalAlpha = 1;
}
function drawDust(x, y, k, s) {
  const e = 1 - (1 - k) ** 3;
  ctx.fillStyle = `rgba(214,198,166,${0.6 * (1 - k)})`;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + hash(x, y, i) * 0.6,
      d = s * (0.25 + 0.55 * e);
    ctx.beginPath();
    ctx.arc(x * s + s / 2 + Math.cos(a) * d, y * s + s * 0.8 + Math.sin(a) * d * 0.45, s * (0.1 + 0.16 * k), 0, 7);
    ctx.fill();
  }
}
function drawBuildBurst(b, k, s) {
  const cx = b.x * s + s / 2,
    cy = b.y * s + s * 0.78,
    e = 1 - (1 - k) ** 3;
  ctx.strokeStyle = `rgba(255,255,255,${0.85 * (1 - k)})`;
  ctx.lineWidth = Math.max(1.5, s * 0.08 * (1 - k));
  ctx.beginPath();
  ctx.ellipse(cx, cy, s * (0.35 + e), s * (0.18 + e * 0.5), 0, 0, 7);
  ctx.stroke();
  drawDust(b.x, b.y, k, s);
  // sparkles in the producer's colour
  ctx.fillStyle = TECH[b.key].color;
  ctx.globalAlpha = 1 - k;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4,
      r = s * (0.3 + e * 0.75),
      z = Math.max(1.5, s * 0.09 * (1 - k));
    const px = cx + Math.cos(a) * r,
      py = b.y * s + s * 0.45 + Math.sin(a) * r * 0.7 - e * s * 0.4;
    ctx.fillRect(px - z / 2, py - z * 1.5, z, z * 3);
    ctx.fillRect(px - z * 1.5, py - z / 2, z * 3, z);
  }
  ctx.globalAlpha = 1;
}
function drawBreakdown(b, time, s) {
  const cx = b.x * s + s / 2,
    cy = b.y * s + s / 2;
  // black smoke rising from the broken plant
  for (let i = 0; i < 3; i++) {
    const k = (time * 0.5 + i / 3) % 1;
    ctx.fillStyle = `rgba(35,35,38,${0.45 * (1 - k)})`;
    ctx.beginPath();
    ctx.arc(cx + Math.sin(time * 2 + i) * s * 0.12, cy - s * 0.2 - k * s * 1.3, s * (0.14 + k * 0.3), 0, 7);
    ctx.fill();
  }
  // electrical sparks every half second
  const cyc = Math.floor(time * 1.8),
    f = time * 1.8 - cyc;
  if (f > 0.5) return;
  ctx.strokeStyle = `rgba(255,214,74,${1 - f * 2})`;
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = hash(cyc, i, b.id) * Math.PI * 2,
      r1 = s * 0.1 + f * s * 0.5,
      r2 = r1 + s * 0.18;
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
  }
  ctx.stroke();
}
function drawWeather(w, time, s, dark, fx = 3) {
  const W = canvas.width,
    H = canvas.height,
    [wx, wy] = WIND_DIR(),
    live = S.running;
  // cloud shadows drifting with the wind
  if (S.layer === 'none' && cloudSprite) {
    const n = { cloudy: 7, storm: 9, cold: 5, windy: 4, calm: 2, clear: 2, heat: 1, drought: 1 }[w] ?? 2,
      speed = s * ({ windy: 1.4, storm: 2 }[w] || 0.5),
      size = s * 7,
      spanX = W + size * 2,
      spanY = H + size * 2;
    ctx.globalAlpha = (w === 'storm' ? 0.8 : w === 'cloudy' || w === 'cold' ? 0.6 : 0.35) * (live ? 1 : 0.6);
    for (let i = 0; i < n; i++) {
      const sz = size * (0.7 + hash(i, 3, 41) * 0.8),
        x = wrapN(hash(i, 1, 41) * spanX + time * speed * wx, spanX) - size,
        y = wrapN(hash(i, 2, 41) * spanY + time * speed * wy, spanY) - size;
      ctx.drawImage(cloudSprite, x - sz / 2, y - sz * 0.35, sz, sz * 0.7);
    }
    ctx.globalAlpha = 1;
  }
  if (w === 'storm') {
    // slanting rain, heavier while the day runs
    const n = (live ? 150 : 60) * (fx >= 3 ? 1 : 0.55),
      len = s * 0.6,
      dx = wx * s * 0.35;
    ctx.strokeStyle = 'rgba(205,225,240,.45)';
    ctx.lineWidth = Math.max(1, s * 0.035);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const y = wrapN(hash(i, 6, 9) * H + time * H * 0.9, H),
        x = wrapN(hash(i, 5, 9) * W + time * wx * s * 4, W);
      ctx.moveTo(x, y);
      ctx.lineTo(x - dx, y - len);
    }
    ctx.stroke();
    // lightning now and then while the day runs
    if (live) {
      const cyc = Math.floor(time / 3.3),
        f = (time / 3.3 - cyc) / 0.16;
      if (hash(cyc, 11, 13) < 0.55 && f < 1) {
        ctx.fillStyle = `rgba(235,240,255,${0.3 * (1 - f)})`;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = `rgba(255,255,240,${1 - f})`;
        ctx.lineWidth = Math.max(1.5, s * 0.08);
        ctx.beginPath();
        let x = hash(cyc, 12, 13) * W,
          y = 0;
        ctx.moveTo(x, y);
        const end = H * (0.35 + 0.4 * hash(cyc, 14, 13));
        for (let i = 1; i <= 8; i++) {
          x += (hash(cyc, i, 15) - 0.5) * s * 1.6;
          y = (end * i) / 8;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  } else if (w === 'cold') {
    // gently falling snow
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    const z = Math.max(2, s * 0.09);
    for (let i = 0; i < (live ? 90 : 45) * (fx >= 3 ? 1 : 0.55); i++) {
      const y = wrapN(hash(i, 6, 19) * H + time * s * 1.1, H),
        x = wrapN(hash(i, 5, 19) * W + Math.sin(time * 1.3 + i) * s * 0.4 + time * wx * s * 0.4, W);
      ctx.fillRect(x, y, z, z);
    }
  } else if ((w === 'heat' || w === 'drought') && live) {
    // heat haze that swells around midday
    const sun = sunShape(S.hour);
    if (sun > 0) {
      ctx.fillStyle = `rgba(255,150,60,${sun * (0.06 + 0.03 * Math.sin(time * 2.2))})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  // a flock of birds crosses the map in fair daytime weather
  if (w !== 'storm' && dark < 0.4) {
    const cyc = Math.floor(time / 20),
      k = (time / 20 - cyc) / 0.6;
    if (k < 1 && hash(cyc, 1, 77) < 0.7) {
      const ltr = hash(cyc, 2, 77) < 0.5,
        y0 = H * (0.15 + 0.7 * hash(cyc, 3, 77)),
        y1 = H * (0.15 + 0.7 * hash(cyc, 4, 77)),
        bx = ltr ? -s * 2 + (W + s * 4) * k : W + s * 2 - (W + s * 4) * k,
        by = y0 + (y1 - y0) * k,
        dir = ltr ? -1 : 1;
      ctx.strokeStyle = 'rgba(28,38,46,.75)';
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      for (let j = 0; j < 5; j++) {
        const row = Math.ceil(j / 2),
          side = j % 2 ? 1 : -1,
          x = bx + dir * row * s * 0.5,
          y = by + side * row * s * 0.35,
          flap = Math.sin(time * 11 + j * 1.7) * s * 0.1,
          r = s * 0.16;
        ctx.moveTo(x - r, y - flap);
        ctx.quadraticCurveTo(x - r * 0.4, y - flap * 0.3, x, y + s * 0.04);
        ctx.quadraticCurveTo(x + r * 0.4, y - flap * 0.3, x + r, y - flap);
      }
      ctx.stroke();
    }
  }
}
// "Day 3 · Storm front" card that slides across the top of the map as a new day begins
function dayBanner() {
  const el = $('dayBanner'),
    w = S.city.forecast[S.day],
    W = weather(w);
  if (!el || !W) return;
  el.innerHTML = `${weatherIcon(w)}<div><b>Day ${S.day}</b><span>${W.label}</span></div>`;
  el.hidden = false;
  restartAnim(el, 'show');
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.hidden = true), 2600);
}
// a short burst of confetti for wins and achievements
function confetti(n = 120) {
  if (RM.matches) return;
  const c = document.createElement('canvas'),
    W = (c.width = innerWidth),
    H = (c.height = innerHeight),
    g = c.getContext('2d'),
    cols = ['#ff6b2c', '#ffd24a', '#4fc1c6', '#8ff0b4', '#3b4fd8', '#ffffff'];
  c.className = 'confetti';
  document.body.appendChild(c);
  const P = Array.from({ length: n }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3,
    y: H * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -6 - Math.random() * 12,
    r: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.4,
    w: 6 + Math.random() * 6,
    c: cols[(Math.random() * cols.length) | 0]
  }));
  const t0 = performance.now();
  const step = now => {
    const k = (now - t0) / 2600;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = Math.min(1, 3 * (1 - k));
    for (const p of P) {
      p.vy += 0.35;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.fillStyle = p.c;
      g.fillRect(-p.w / 2, -p.w / 4, p.w, (p.w / 2) * Math.abs(Math.cos(p.r * 2)) + 1);
      g.restore();
    }
    if (k < 1) requestAnimationFrame(step);
    else c.remove();
  };
  requestAnimationFrame(step);
}
function floatText(x, y, text, color = '#ffffff') {
  if (RM.matches) return;
  S.floats.push({ x, y, text, color, t0: performance.now() });
}

/* ---------- weather icons ---------- */
function weatherIcon(id) {
  const sun =
    '<circle cx="20" cy="18" r="7" fill="#f7c948"/><g class="rays" stroke="#f7c948" stroke-width="2.4" stroke-linecap="round"><path d="M20 4v4M20 28v4M6 18h4M30 18h4M10 8l3 3M27 25l3 3M30 8l-3 3M13 25l-3 3"/></g>';
  const cloud = (y = 0, c = '#cfd8de') =>
    `<path class="cl" transform="translate(0 ${y})" d="M11 30h18a6 6 0 0 0 0-12 8 8 0 0 0-15-2 6 6 0 0 0-3 14z" fill="${c}"/>`;
  const wind =
    '<g class="gust" stroke="#8fd0ec" stroke-width="2.6" fill="none" stroke-linecap="round"><path d="M5 14h20a4 4 0 1 0-4-4"/><path d="M5 21h26a4 4 0 1 1-4 4"/><path d="M5 28h14"/></g>';
  const m = {
    clear: sun,
    cloudy: cloud(0),
    windy: wind,
    calm:
      '<path d="M6 20h28M10 26h20" stroke="#9fb0b8" stroke-width="2.6" stroke-linecap="round"/>' +
      '<circle cx="20" cy="11" r="5" fill="#f7c948" opacity=".7"/>',
    storm: cloud(-4, '#7d8a94') + '<path class="bolt" d="M21 26l-5 8h5l-2 6 7-10h-5l2-4z" fill="#f7c948"/>',
    heat: sun + '<path d="M8 36h24" stroke="#e8452c" stroke-width="3" stroke-linecap="round"/>',
    cold: '<g stroke="#a7dcf2" stroke-width="2.6" stroke-linecap="round"><path d="M20 5v30M7 12l26 16M33 12 7 28"/></g>',
    drought: sun + '<path d="M8 35l5-3 5 3 5-3 5 3 5-3" stroke="#b6833a" stroke-width="2.4" fill="none"/>'
  };
  return `<svg class="wx wx-${id}" viewBox="0 0 40 40" aria-hidden="true">${m[id] || sun}</svg>`;
}
const weatherAdvice = {
  clear: 'Strong sun. Solar will shine, wind is a little lighter.',
  cloudy: 'Solar output roughly halves under cloud.',
  windy: 'Gusty: wind farms will outperform.',
  calm: 'Still air: wind output collapses. Have backup ready.',
  storm: 'Storm: little sun, violent wind. In Advanced Mode turbines cut out in the worst gusts.',
  heat: 'Heatwave: air-conditioning pushes demand about 15% higher.',
  cold: 'Cold snap: heating lifts morning and evening demand.',
  drought: 'Drought: hydro dams get far less water.'
};
