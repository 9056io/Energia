/* ENERGIA: the map canvas, its cached layers and the per-frame drawing. */
'use strict';
/* ---------- canvas sizing & caches ---------- */
function resize() {
  const w = wrap.clientWidth,
    h = wrap.clientHeight;
  // sharp on retina screens, but capped at about 1.2 million pixels so big tablets don't redraw a huge canvas
  // Low and Still animation quality draw at 1x to save work on slow devices
  dpr = Math.max(
    1,
    Math.min(2, qualityCap, fxLevel() <= 1 ? 1 : 2, window.devicePixelRatio || 1, Math.sqrt(1.2e6 / Math.max(1, w * h)))
  );
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  tileS = canvas.width / MAP_W;
  rebuildCaches();
}
// a building went up or came down: redraw the terrain once, next frame, without the houses or trees under it
let terrainPending = false;
function terrainDirty() {
  if (terrainPending) return;
  terrainPending = true;
  requestAnimationFrame(() => {
    terrainPending = false;
    rebuildCaches();
  });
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
  if (avg <= 20) return;
  if (dpr > 1) {
    qualityCap = Math.max(1, dpr - 0.5);
    resize();
  } else if (fxAuto && fxQ > 1) {
    // already at 1x and still slow: play fewer animations (only while the player hasn't picked a level)
    fxQ--;
    syncFxUI();
  }
}

/* ---------- power flow: homes vs industry ----------
   Each plant's line runs to a substation at the edge of the city (b.link). From there short feeders carry
   the power on to the nearest homes and shops, and to the nearest industry. Power bound for homes travels
   as round cyan pulses on thin lines; power for industry travels as bigger magenta blocks on heavy lines. */
const FLOW_HOME = '#5ff2ff',
  FLOW_IND = '#ff4fd8';
const feedCache = new WeakMap();
function feedersOf(b) {
  const sig = cacheGen + ':' + S.city.cityTiles.length + ':' + b.link.x + ',' + b.link.y;
  let f = feedCache.get(b);
  if (f && f.sig === sig) return f;
  const L = b.link,
    C = S.city.center || L;
  let ind = null,
    home = null,
    mi = 1e9,
    mh = 1e9;
  for (const c of S.city.cityTiles) {
    const d = Math.hypot(c.x - L.x, c.y - L.y);
    if (c.type === 'industrial') {
      if (d < mi) ((mi = d), (ind = c));
    } else if (d >= 1.5 && d <= 4) {
      // homes: a street a few tiles further into town, so the household feeder is visible too
      const score = Math.hypot(c.x - C.x, c.y - C.y) + d * 0.3;
      if (score < mh) ((mh = score), (home = c));
    }
  }
  if (!home) home = S.city.cityTiles.find(c => c.type !== 'industrial' && c.x === L.x && c.y === L.y) || null;
  f = { sig, home, ind };
  feedCache.set(b, f);
  return f;
}
// share of the city's power going to industry this hour: factories draw steadily day and night, while
// homes follow the daily demand curve, so industry's share rises at night and falls at the evening peak
function industryShare(h) {
  const ind = S.city.ind || 0;
  if (!ind || !S.city.cityTiles.some(t => t.type === 'industrial')) return 0;
  const v = DEMAND_SHAPE[Math.floor(h) % 24] || 0.8,
    i = ind * 1.6;
  return Math.min(0.85, i / (i + (1 - ind) * v));
}
function flowDot(x, y, ind, r) {
  if (ind) {
    // a chunky diamond for heavy industrial load
    const z = r * 1.35;
    ctx.fillStyle = FLOW_IND;
    ctx.beginPath();
    ctx.moveTo(x, y - z);
    ctx.lineTo(x + z, y);
    ctx.lineTo(x, y + z);
    ctx.lineTo(x - z, y);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = FLOW_HOME;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.45, 0, 7);
    ctx.fill();
  }
}
function drawPowerFlow(snap, time, s, dark, fx) {
  // where a tile's middle is on screen: the 2D grid, or the 3D view's projection while it draws
  const pt = mapPt || ((x, y) => [x * s + s / 2, y * s + s / 2]);
  const share = industryShare(S.running ? S.hour : 18),
    feeders = new Map(),
    subs = new Map(),
    sparse = fx <= 1 ? 2 : 1; // Low quality: half as many pulses
  for (const b of S.b) {
    if (!b.link || b.online > S.day) continue;
    const d = TECH[b.key],
      sn = snap?.get(b.id),
      flow = sn ? Math.max(0, sn.now) / d.cap : S.running ? 0 : 0.35;
    const [x1, y1] = pt(b.x, b.y),
      [x2, y2] = pt(b.link.x, b.link.y),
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
      // the main line carries both kinds of power, mixed in proportion
      const n = Math.max(1, Math.floor(len / (s * 1.2 * sparse)));
      for (let i = 0; i < n; i++) {
        const k = (time * (0.25 + flow * 0.6) + i / n) % 1;
        flowDot(
          x1 + (x2 - x1) * k,
          y1 + (y2 - y1) * k,
          Math.floor((i + 1) * share) > Math.floor(i * share),
          Math.max(1.5, s * (0.05 + flow * 0.05))
        );
      }
    }
    // collect the feeders out of each substation, adding up what flows through them
    const f = feedersOf(b),
      mw = flow * d.cap;
    subs.set(b.link.x + ',' + b.link.y, b.link);
    for (const [to, ind, part] of [
      [f.home, false, 1 - share],
      [f.ind, true, share]
    ]) {
      if (!to || part <= 0) continue;
      const key = b.link.x + ',' + b.link.y + '>' + to.x + ',' + to.y;
      const e = feeders.get(key) || { from: b.link, to, ind, mw: 0 };
      e.mw += mw * part;
      feeders.set(key, e);
    }
  }
  if (!subs.size) return;
  const peak = Math.max(1, ...[...feeders.values()].map(e => e.mw));
  for (const e of feeders.values()) {
    const [x1, y1] = pt(e.from.x, e.from.y),
      [x2, y2] = pt(e.to.x, e.to.y),
      len = Math.hypot(x2 - x1, y2 - y1),
      load = e.mw / peak;
    if (len > s * 0.5) {
      // heavy industrial cable vs light street line
      ctx.strokeStyle = 'rgba(20,26,32,.6)';
      ctx.lineWidth = Math.max(1, s * (e.ind ? 0.11 : 0.05));
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = e.ind ? 'rgba(255,79,216,.55)' : 'rgba(95,242,255,.5)';
      ctx.lineWidth = Math.max(0.6, s * (e.ind ? 0.04 : 0.022));
      if (!e.ind) ctx.setLineDash([s * 0.18, s * 0.1]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (e.mw > 0.5) {
        const n = Math.max(1, Math.floor(len / (s * (e.ind ? 1.1 : 0.8) * sparse)));
        for (let i = 0; i < n; i++) {
          // industrial power moves at a steady trudge; household power zips along
          const k = (time * (e.ind ? 0.3 : 0.55 + load * 0.4) + i / n) % 1;
          flowDot(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, e.ind, Math.max(1.4, s * (0.05 + load * 0.04)));
        }
      }
    }
    // where the power arrives: a soft ring that pulses while it is being fed
    if (e.mw > 0.5) {
      const k = fx >= 2 ? (time * (e.ind ? 0.6 : 0.9) + hash(e.to.x, e.to.y, 52)) % 1 : 0.4;
      ctx.strokeStyle = e.ind ? `rgba(255,79,216,${0.9 * (1 - k)})` : `rgba(95,242,255,${0.9 * (1 - k)})`;
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      if (e.ind)
        ctx.rect(x2 - s * (0.15 + k * 0.3), y2 - s * (0.15 + k * 0.3), s * (0.3 + k * 0.6), s * (0.3 + k * 0.6));
      else ctx.arc(x2, y2, s * (0.15 + k * 0.3), 0, 7);
      ctx.stroke();
    }
  }
  // substations: little grey boxes where plant lines meet the city, crackling now and then at High quality
  for (const t of subs.values()) {
    const [cx, cy] = pt(t.x, t.y),
      z = s * 0.2;
    ctx.fillStyle = '#39444c';
    ctx.fillRect(cx - z, cy - z, z * 2, z * 2);
    ctx.strokeStyle = 'rgba(255,255,255,.8)';
    ctx.lineWidth = Math.max(0.8, s * 0.03);
    ctx.strokeRect(cx - z, cy - z, z * 2, z * 2);
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath();
    ctx.moveTo(cx + z * 0.15, cy - z * 0.75);
    ctx.lineTo(cx - z * 0.4, cy + z * 0.1);
    ctx.lineTo(cx, cy + z * 0.1);
    ctx.lineTo(cx - z * 0.15, cy + z * 0.75);
    ctx.lineTo(cx + z * 0.4, cy - z * 0.1);
    ctx.lineTo(cx, cy - z * 0.1);
    ctx.closePath();
    ctx.fill();
    if (fx >= 3) {
      const cyc = Math.floor(time * 1.3 + hash(t.x, t.y, 53) * 7),
        f = time * 1.3 + hash(t.x, t.y, 53) * 7 - cyc;
      if (f < 0.18 && hash(cyc, t.x, t.y) < 0.4) {
        ctx.strokeStyle = `rgba(190,240,255,${1 - f / 0.18})`;
        ctx.lineWidth = Math.max(0.8, s * 0.025);
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = hash(cyc, i, t.x + t.y) * Math.PI * 2;
          ctx.moveTo(cx + Math.cos(a) * z, cy + Math.sin(a) * z);
          ctx.lineTo(cx + Math.cos(a) * z * 2.2, cy + Math.sin(a) * z * 2.2);
        }
        ctx.stroke();
      }
    }
  }
}
// small legend under the map's corner, shown once power is flowing into a city with industry
function syncFlowKey() {
  const el = $('flowKey');
  if (!el) return;
  const show = S.layer === 'none' && S.b.some(b => b.link && b.online <= S.day) && industryShare(12) > 0;
  if (el.hidden === !show) return;
  el.hidden = !show;
}

/* ---------- ambient life (High quality) ---------- */
// fishing boats bobbing at anchor out at sea, each trailing a little wake
function drawBoats(time, s) {
  const sea = fxWater.filter(t => t.type === 'deep' || t.type === 'shallow');
  if (!sea.length) return;
  for (let i = 0; i < Math.min(5, Math.ceil(sea.length / 30)); i++) {
    const t = sea[Math.floor(hash(i, sea.length, 61) * sea.length)],
      drift = Math.sin(time * 0.15 + i * 2) * s * 0.6,
      bx = t.x * s + s / 2 + drift,
      by = t.y * s + s / 2 + Math.sin(time * 1.6 + i) * s * 0.04,
      dir = Math.cos(time * 0.15 + i * 2) >= 0 ? 1 : -1;
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = Math.max(0.8, s * 0.03);
    ctx.beginPath();
    ctx.moveTo(bx - dir * s * 0.2, by + s * 0.05);
    ctx.lineTo(bx - dir * s * 0.55, by + s * 0.12);
    ctx.moveTo(bx - dir * s * 0.2, by + s * 0.05);
    ctx.lineTo(bx - dir * s * 0.55, by - s * 0.02);
    ctx.stroke();
    ctx.fillStyle = '#f4efe4';
    ctx.beginPath();
    ctx.moveTo(bx - s * 0.22, by);
    ctx.lineTo(bx + s * 0.22, by);
    ctx.lineTo(bx + dir * s * 0.14, by + s * 0.1);
    ctx.lineTo(bx - dir * s * 0.18, by + s * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c9523a';
    ctx.fillRect(bx - s * 0.06, by - s * 0.12, s * 0.12, s * 0.12);
  }
}
// car headlights creeping along the city's streets after dark, unless the district is blacked out
function drawTraffic(time, s, dark, outFrac) {
  const ct = S.city.cityTiles,
    step = Math.max(1, Math.ceil(ct.length / 70)),
    z = Math.max(1.2, s * 0.06);
  ctx.globalAlpha = Math.min(1, dark * 1.4);
  for (let i = 0; i < ct.length; i += step) {
    const t = ct[i];
    if (hash(t.x, t.y, 9) < outFrac * 1.3 || hash(t.x, t.y, 62) > 0.55) continue;
    const across = hash(t.x, t.y, 63) < 0.5,
      k = (time * (0.25 + hash(t.x, t.y, 64) * 0.3) + hash(t.y, t.x, 65)) % 1,
      x = t.x * s + (across ? k * s : s * 0.92),
      y = t.y * s + (across ? s * 0.92 : k * s);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(x - z / 2, y - z / 2, z, z);
    ctx.fillStyle = '#ff4a3a';
    ctx.fillRect(x - z / 2 - (across ? z * 1.6 : 0), y - z / 2 - (across ? 0 : z * 1.6), z * 0.8, z * 0.8);
  }
  ctx.globalAlpha = 1;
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
  const fx = fxLevel(),
    motion = fx > 0,
    // Still quality or reduced motion: freeze the map's moving parts (turbines, smoke, power flow, pulses) in place
    time = motion ? ms / 1000 : 0;
  spriteFx = fx;
  if (VIEW.three) {
    frameIso(ms, time, fx, motion);
    return;
  }
  const s = tileS;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(terrainCache, 0, 0);
  if (overlayCache) ctx.drawImage(overlayCache, 0, 0);
  const wxId = S.city.forecast[S.day] || 'clear';
  if (fx >= 2 && S.layer === 'none') drawWaterGlints(time, s);
  if (fx >= 3 && S.layer === 'none') drawBoats(time, s);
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
    // every lit window goes into one path and is filled once, which keeps big cities cheap to draw
    ctx.fillStyle = `rgba(255,214,120,${0.85 * dark})`;
    ctx.beginPath();
    const wz = Math.max(1.5, s * 0.07);
    for (const t of S.city.cityTiles) {
      // tiles at the edge of a blackout flicker before they go dark
      const edge = outFrac > 0 && motion ? 0.09 * Math.sin(time * 17 + t.x * 7.3 + t.y * 3.1) : 0;
      const off = hash(t.x, t.y, 9) < outFrac * 1.3 + edge;
      if (off) continue;
      for (let i = 0; i < 4; i++)
        ctx.rect(t.x * s + s * (0.18 + hash(t.x, t.y, i) * 0.6), t.y * s + s * (0.2 + hash(t.y, t.x, i) * 0.6), wz, wz);
    }
    ctx.fill();
  }
  if (outFrac > 0 && S.running) {
    ctx.fillStyle = `rgba(217,71,58,${0.12 + 0.1 * Math.sin(time * 8)})`;
    ctx.beginPath();
    for (const t of S.city.cityTiles) if (hash(t.x, t.y, 9) < outFrac * 1.3) ctx.rect(t.x * s, t.y * s, s, s);
    ctx.fill();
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
  // power lines carrying electricity into the city, then on to homes and industry
  drawPowerFlow(snap, time, s, dark, fx);
  syncFlowKey();
  // back rows first, so taller plants overlap the ones behind them
  for (const b of S.b.length > 1 ? [...S.b].sort((p, q) => p.y - q.y || p.x - q.x) : S.b) {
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
      drawSprite(ctx, b.key, ...plantBox(b, b.x * s, b.y * s, s), time, 0, 0);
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
      drawSprite(ctx, b.key, ...plantBox(b, b.x * s, b.y * s, s), time, 0, 0);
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
      drawSprite(ctx, b.key, ...plantBox(b, b.x * s, b.y * s, s), time, p, soc);
      ctx.restore();
    } else drawSprite(ctx, b.key, ...plantBox(b, b.x * s, b.y * s, s), time, p, soc);
    if (fx >= 2 && ms - (b.t0 || 0) < 900) drawBuildBurst(b, Math.max(0, (ms - b.t0) / 900), s);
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
    const puffs = fx <= 1 ? 3 : 5;
    for (let i = 0; i < puffs; i++) {
      const k = (time * 0.06 + i / puffs) % 1,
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
  if (fx >= 3 && dark > 0.3) drawTraffic(time, s, dark, outFrac);
  if (fx >= 2) drawWeather(wxId, time, s, dark, fx);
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
