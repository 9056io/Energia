/* ENERGIA: the map canvas, its cached layers and the per-frame drawing. */
'use strict';
/* ---------- canvas sizing & caches ---------- */
function resize() {
  const w = wrap.clientWidth,
    h = wrap.clientHeight;
  // sharp on retina screens, but capped at about 1.2 million pixels so big tablets don't redraw a huge canvas
  dpr = Math.max(1, Math.min(2, qualityCap, window.devicePixelRatio || 1, Math.sqrt(1.2e6 / Math.max(1, w * h))));
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  tileS = canvas.width / MAP_W;
  rebuildCaches();
}
function rebuildCaches() {
  if (!S.city) return;
  cacheGen++;
  coveredDrawn = false;
  terrainCache = document.createElement('canvas');
  terrainCache.width = canvas.width;
  terrainCache.height = canvas.height;
  drawTerrain(terrainCache.getContext('2d'), S.city, tileS);
  buildOverlay();
  // a sample of water tiles that sparkle in the sun (capped so big seas stay cheap)
  const water = S.city.tiles.filter(t => WATERS.includes(t.type));
  const step = Math.max(1, Math.ceil(water.length / 260));
  fxWater = water.filter((t, i) => i % step === 0);
  // one soft blob, reused for every drifting cloud shadow
  if (!cloudSprite) {
    cloudSprite = document.createElement('canvas');
    cloudSprite.width = cloudSprite.height = 128;
    const c = cloudSprite.getContext('2d');
    for (const [x, y, r] of [
      [64, 70, 44],
      [40, 72, 30],
      [88, 74, 32],
      [58, 50, 30],
      [80, 56, 24]
    ]) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(20,32,44,.55)');
      g.addColorStop(1, 'rgba(20,32,44,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }
  }
}
function heatColor(v) {
  const stops = [
    [59, 79, 216],
    [79, 193, 198],
    [247, 228, 99],
    [232, 69, 44]
  ];
  const x = Math.max(0, Math.min(0.999, v)) * 3,
    i = Math.floor(x),
    f = x - i;
  const a = stops[i],
    b = stops[i + 1];
  return `rgb(${(a[0] + (b[0] - a[0]) * f) | 0},${(a[1] + (b[1] - a[1]) * f) | 0},${(a[2] + (b[2] - a[2]) * f) | 0})`;
}
function buildOverlay() {
  overlayCache = null;
  $('scale').hidden = S.layer === 'none';
  const sp = $('scale').querySelectorAll('span');
  sp[0].textContent = S.layer === 'air' ? 'Clean air' : 'Poor';
  sp[1].textContent = S.layer === 'air' ? 'Heavy smog' : 'Excellent';
  if (S.layer === 'none') return;
  overlayCache = document.createElement('canvas');
  overlayCache.width = canvas.width;
  overlayCache.height = canvas.height;
  const o = overlayCache.getContext('2d'),
    air = S.layer === 'air',
    src = air ? airSources() : null,
    always = air || S.layer === 'sun' || S.layer === 'wind'; // other layers leave empty tiles uncoloured
  o.globalAlpha = 0.62;
  for (const t of S.city.tiles) {
    const v = air ? airAt(t, src) : t[S.layer];
    if (always || !(v <= 0)) {
      o.fillStyle = heatColor(v);
      o.fillRect(t.x * tileS, t.y * tileS, tileS + 1, tileS + 1);
    }
  }
  if (S.layer === 'water' || S.layer === 'heat' || S.layer === 'bio') {
    o.globalAlpha = 1;
    o.fillStyle = 'rgba(8,20,28,.45)';
    for (const t of S.city.tiles) if (!(t[S.layer] > 0)) o.fillRect(t.x * tileS, t.y * tileS, tileS + 1, tileS + 1);
  }
}

/* ---------- environment ---------- */
const WIND_DIR = () => {
  const a = hash(S.city.seed, 3, 7) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)];
};
function airSources() {
  // average smoke output of each burning plant over the projected day
  const r = S.running && S.live ? S.live : S.proj,
    out = [];
  if (!r) return out;
  const mwh = unitMWh(r);
  for (const b of S.b) {
    const d = TECH[b.key];
    if (d.air && mwh[b.id] > 0) out.push({ x: b.x, y: b.y, v: (mwh[b.id] / 24) * d.air });
  }
  return out;
}
function airAt(t, src) {
  const [wx, wy] = WIND_DIR();
  let v = 0;
  for (const p of src) {
    const dx = t.x - p.x,
      dy = t.y - p.y,
      along = dx * wx + dy * wy,
      d2 = dx * dx + dy * dy;
    v += (p.v / 60) * Math.exp(-d2 / (10 + Math.max(0, along) * 6)) * (along >= 0 ? 1.2 : 0.6);
  }
  return Math.min(1, v * (S.proj?.disperse || 1));
}
function habitat() {
  return habitatScore(S.b);
}
function envScore(r) {
  return 0.5 * (r ? r.air : 100) + 0.5 * habitat();
}

/* ---------- drawing ---------- */
// true while a full-screen panel (title, academy, report) hides the map behind it
function mapCovered() {
  return !$('title').hidden || !$('academy').hidden || !$('modal').hidden;
}
// if the map keeps missing its frame budget, drop to a lower pixel density (never below 1x)
function trackFrame(ms) {
  const gap = ms - lastDraw;
  lastDraw = ms;
  if (gap <= 0 || gap > 250) return; // a paused tab or a one-off stall, not steady slowness
  perfSum += gap;
  if (++perfN < 90) return;
  const avg = perfSum / perfN;
  perfN = perfSum = 0;
  if (avg > 20 && dpr > 1) {
    qualityCap = Math.max(1, dpr - 0.5);
    resize();
  }
}
function drawPlacement(key, s) {
  const sig = key + '|' + cacheGen + '|' + S.b.map(b => b.id).join(',');
  if (sig !== placeSig || !placeCache) {
    placeSig = sig;
    placeCache = placeCache || document.createElement('canvas');
    placeCache.width = canvas.width;
    placeCache.height = canvas.height;
    const g = placeCache.getContext('2d');
    for (const t of S.city.tiles) {
      const ok = canPlace(S.city, key, t).ok;
      g.fillStyle = ok ? `rgba(80,230,140,${0.18 + 0.5 * siteQuality(key, t) * 0.6})` : 'rgba(10,20,30,.35)';
      g.fillRect(t.x * s, t.y * s, s, s);
      if (ok) {
        g.strokeStyle = 'rgba(255,255,255,.55)';
        g.lineWidth = 1;
        g.strokeRect(t.x * s + 0.5, t.y * s + 0.5, s - 1, s - 1);
      }
    }
  }
  ctx.drawImage(placeCache, 0, 0);
}
function frame(ms) {
  requestAnimationFrame(frame);
  if (!S.city || !terrainCache) return;
  // nothing to see: skip the work, and leave the pacing stats alone
  if (!mapVisible || document.hidden) {
    lastDraw = 0;
    return;
  }
  if (mapCovered()) {
    lastDraw = 0;
    if (coveredDrawn) return;
    coveredDrawn = true;
  } else {
    coveredDrawn = false;
    trackFrame(ms);
  }
  const motion = !RM.matches,
    // reduced motion: freeze the map's moving parts (turbines, smoke, power flow, pulses) in place
    time = motion ? ms / 1000 : 0;
  const s = tileS;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(terrainCache, 0, 0);
  if (overlayCache) ctx.drawImage(overlayCache, 0, 0);
  const wxId = S.city.forecast[S.day] || 'clear';
  if (motion && S.layer === 'none') drawWaterGlints(time, s);
  const key = S.drag?.key || S.armed;
  if (key) drawPlacement(key, s);
  // night & blackout
  const h = S.hour,
    dark = S.running ? Math.max(0, 1 - Math.min(1, sunShape(h) * 2.2)) : 0;
  const hr = S.live && S.running ? S.live.hours[Math.min(23, Math.floor(h))] : null;
  const outFrac = hr ? hr.unmet / hr.demand : 0;
  if (S.running) {
    // warm sunrise and sunset glow
    const warm = Math.max(0, 1 - Math.abs(h - 6.6) / 1.5) + Math.max(0, 1 - Math.abs(h - 18.8) / 1.5);
    if (warm > 0) {
      ctx.fillStyle = `rgba(255,132,60,${0.2 * warm})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
  if (dark > 0) {
    ctx.fillStyle = `rgba(8,18,48,${0.55 * dark})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const t of S.city.cityTiles) {
      // tiles at the edge of a blackout flicker before they go dark
      const edge = outFrac > 0 && motion ? 0.09 * Math.sin(time * 17 + t.x * 7.3 + t.y * 3.1) : 0;
      const off = hash(t.x, t.y, 9) < outFrac * 1.3 + edge;
      if (off) continue;
      ctx.fillStyle = `rgba(255,214,120,${0.85 * dark})`;
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(
          t.x * s + s * (0.18 + hash(t.x, t.y, i) * 0.6),
          t.y * s + s * (0.2 + hash(t.y, t.x, i) * 0.6),
          Math.max(1.5, s * 0.07),
          Math.max(1.5, s * 0.07)
        );
      }
    }
  }
  if (outFrac > 0 && S.running) {
    ctx.fillStyle = `rgba(217,71,58,${0.12 + 0.1 * Math.sin(time * 8)})`;
    for (const t of S.city.cityTiles) if (hash(t.x, t.y, 9) < outFrac * 1.3) ctx.fillRect(t.x * s, t.y * s, s, s);
    // red warning glow pulsing round the map edge
    const W = canvas.width,
      H = canvas.height,
      g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
    g.addColorStop(0, 'rgba(217,50,40,0)');
    g.addColorStop(1, `rgba(217,50,40,${Math.min(0.45, 0.12 + outFrac * 1.5) * (0.75 + 0.25 * Math.sin(time * 6))})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // reservoirs flooded by dams
  for (const b of S.b) {
    if (!b.flood) continue;
    for (const f of b.flood) {
      ctx.fillStyle = 'rgba(47,120,171,.92)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(f.x * s + s * 0.04, f.y * s + s * 0.04, s * 0.92, s * 0.92, s * 0.3);
      else ctx.rect(f.x * s, f.y * s, s, s);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.25)';
      ctx.lineWidth = Math.max(1, s * 0.04);
      ctx.beginPath();
      ctx.moveTo(f.x * s + s * 0.25, f.y * s + s * 0.5);
      ctx.lineTo(f.x * s + s * 0.6, f.y * s + s * 0.5);
      ctx.stroke();
    }
  }
  // buildings
  const snap = hr ? new Map(hr.snap.map(x => [x.id, x])) : null;
  // power lines carrying electricity into the city; dots flow while the plant is producing
  for (const b of S.b) {
    if (!b.link || b.online > S.day) continue;
    const d = TECH[b.key],
      sn = snap?.get(b.id),
      flow = sn ? Math.max(0, sn.now) / d.cap : S.running ? 0 : 0.35;
    const x1 = b.x * s + s / 2,
      y1 = b.y * s + s / 2,
      x2 = b.link.x * s + s / 2,
      y2 = b.link.y * s + s / 2,
      len = Math.hypot(x2 - x1, y2 - y1);
    ctx.strokeStyle = 'rgba(30,40,48,.5)';
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = Math.max(0.5, s * 0.02);
    ctx.stroke();
    if (dark > 0.2 && flow > 0.03) {
      ctx.globalAlpha = 0.3 * dark * Math.min(1, flow + 0.3);
      ctx.strokeStyle = d.color;
      ctx.lineWidth = Math.max(2, s * 0.16);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (flow > 0.03 && len > s) {
      const n = Math.max(1, Math.floor(len / (s * 1.2)));
      ctx.fillStyle = d.color;
      for (let i = 0; i < n; i++) {
        const k = (time * (0.25 + flow * 0.6) + i / n) % 1;
        ctx.beginPath();
        ctx.arc(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, Math.max(1.5, s * (0.05 + flow * 0.05)), 0, 7);
        ctx.fill();
      }
    }
  }
  for (const b of S.b) {
    const d = TECH[b.key],
      sn = snap?.get(b.id);
    let p = sn
      ? Math.max(0, sn.now) / d.cap
      : d.kind === 'variable'
        ? b.key === 'solar'
          ? 0.6
          : b.q * 0.6
        : d.kind === 'dispatch' || d.kind === 'hydro'
          ? 0.3
          : 1;
    const soc = (sn ? sn.soc : b.soc) / TECH.battery.store;
    if (b.online > S.day) {
      ctx.save();
      ctx.setLineDash([s * 0.12, s * 0.08]);
      ctx.strokeStyle = '#ffd24a';
      ctx.lineWidth = Math.max(1, s * 0.06);
      ctx.strokeRect(b.x * s + s * 0.1, b.y * s + s * 0.1, s * 0.8, s * 0.8);
      ctx.restore();
      ctx.globalAlpha = 0.5;
      drawSprite(ctx, b.key, b.x * s, b.y * s, s, time, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffd24a';
      ctx.font = `700 ${Math.max(9, s * 0.32)}px Chakra Petch, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(b.online - S.day + 'd', b.x * s + s / 2, b.y * s + s * 0.62);
      continue;
    }
    if (S.running && S.live && S.live.trips.includes(b.id)) {
      // Meltdown breakdown: plant is offline for the day
      ctx.globalAlpha = 0.45;
      drawSprite(ctx, b.key, b.x * s, b.y * s, s, time, 0, 0);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ff5a4a';
      ctx.lineWidth = Math.max(2, s * 0.1);
      ctx.beginPath();
      ctx.moveTo(b.x * s + s * 0.2, b.y * s + s * 0.2);
      ctx.lineTo(b.x * s + s * 0.8, b.y * s + s * 0.8);
      ctx.moveTo(b.x * s + s * 0.8, b.y * s + s * 0.2);
      ctx.lineTo(b.x * s + s * 0.2, b.y * s + s * 0.8);
      ctx.stroke();
      if (motion) drawBreakdown(b, time, s);
      continue;
    }
    if (dark > 0.2 && p > 0.05 && d.kind !== 'variable') {
      ctx.fillStyle = `rgba(255,200,90,${0.25 * dark})`;
      ctx.beginPath();
      ctx.arc(b.x * s + s / 2, b.y * s + s / 2, s * 0.7, 0, 7);
      ctx.fill();
    }
    const age = motion ? (ms - (b.t0 || 0)) / 350 : 1;
    if (age < 1) {
      const k = 0.4 + 0.6 * (1 - (1 - age) ** 3) + Math.sin(age * Math.PI) * 0.12;
      ctx.save();
      ctx.translate(b.x * s + s / 2, b.y * s + s * 0.8);
      ctx.scale(k, k);
      ctx.translate(-(b.x * s + s / 2), -(b.y * s + s * 0.8));
      drawSprite(ctx, b.key, b.x * s, b.y * s, s, time, p, soc);
      ctx.restore();
    } else drawSprite(ctx, b.key, b.x * s, b.y * s, s, time, p, soc);
    if (motion && ms - (b.t0 || 0) < 900) drawBuildBurst(b, Math.max(0, (ms - b.t0) / 900), s);
    if (S.selected === b) {
      ctx.strokeStyle = '#ff6b2c';
      ctx.lineWidth = Math.max(2, s * 0.08);
      ctx.strokeRect(b.x * s + 1, b.y * s + 1, s - 2, s - 2);
    }
  }
  // smog drifting downwind from burning plants
  const [wx, wy] = WIND_DIR();
  for (const b of S.b) {
    const d = TECH[b.key];
    if (!d.air || b.online > S.day) continue;
    const sn = snap?.get(b.id);
    const p = sn ? Math.max(0, sn.now) / d.cap : (S.smog?.get(b.id) ?? 0.4);
    const strength = d.air * p * (S.proj?.disperse || 1);
    if (strength < 0.02) continue;
    for (let i = 0; i < 5; i++) {
      const k = (time * 0.06 + i / 5) % 1,
        cx = (b.x + 0.5 + wx * k * 5) * s,
        cy = (b.y + 0.3 + wy * k * 5) * s,
        rad = s * (0.6 + k * 2.2);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      const a = Math.min(0.42, strength * 0.55) * (1 - k);
      g.addColorStop(0, `rgba(${b.key === 'coal' ? '70,64,58' : '130,122,108'},${a})`);
      g.addColorStop(1, 'rgba(120,110,95,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, 7);
      ctx.fill();
    }
  }
  // sold buildings shrink away in a puff of dust
  ghosts = ghosts.filter(g => ms - g.t0 < 600);
  for (const g of ghosts) {
    const k = Math.max(0, (ms - g.t0) / 600),
      cx = g.x * s + s / 2,
      cy = g.y * s + s * 0.8;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.translate(cx, cy);
    ctx.scale(1 - k * 0.7, 1 - k * 0.9);
    ctx.translate(-cx, -cy);
    drawSprite(ctx, g.key, g.x * s, g.y * s, s, time, 0, 0);
    ctx.restore();
    drawDust(g.x, g.y, k, s);
  }
  if (motion) drawWeather(wxId, time, s, dark);
  // recommended sites
  if (S.highlights.length && ms < S.highlightUntil) {
    const k = (time * 1.5) % 1;
    for (const t of S.highlights) {
      ctx.strokeStyle = `rgba(255,107,44,${1 - k})`;
      ctx.lineWidth = Math.max(2, s * 0.1);
      ctx.beginPath();
      ctx.arc(t.x * s + s / 2, t.y * s + s / 2, s * (0.5 + k * 0.6), 0, 7);
      ctx.stroke();
      ctx.strokeStyle = '#ff6b2c';
      ctx.lineWidth = Math.max(2, s * 0.08);
      ctx.strokeRect(t.x * s + 1, t.y * s + 1, s - 2, s - 2);
    }
  }
  // hover
  if (S.hover && !S.running) {
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.lineWidth = Math.max(1.5, s * 0.06);
    ctx.strokeRect(S.hover.x * s + 1, S.hover.y * s + 1, s - 2, s - 2);
    if (key && canPlace(S.city, key, S.hover).ok) {
      drawSprite(ctx, key, S.hover.x * s, S.hover.y * s, s, time, 0.6, 0.5, true);
    }
  }
  // floating feedback text
  S.floats = S.floats.filter(f => ms - f.t0 < 1600);
  for (const f of S.floats) {
    const k = (ms - f.t0) / 1600;
    ctx.globalAlpha = 1 - k * k;
    ctx.font = `700 ${Math.max(12, s * 0.55)}px Chakra Petch, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = Math.max(2, s * 0.14);
    ctx.strokeStyle = 'rgba(8,20,28,.85)';
    ctx.strokeText(f.text, f.x * s + s / 2, f.y * s - k * s * 1.4);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x * s + s / 2, f.y * s - k * s * 1.4);
  }
  ctx.globalAlpha = 1;
}
