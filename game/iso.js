/* ENERGIA: the 3D view. The same map drawn as a block diorama seen from above at an angle (isometric), on the
   same 2D canvas, with no WebGL. Each tile is a column of earth whose height follows the land; trees, houses,
   towers and factories are little blocks on top. The terrain is drawn once into a cache, and each frame only
   draws the cache, the producers and the animations, so the 3D view costs about the same as the 2D one.
   In 3D you can drag to move around, scroll or pinch to zoom, and turn the map a quarter at a time. */
'use strict';
const VIEW = {
  three: store.get('energia-view') === '3d',
  rot: 0, // quarter turns
  zoom: 1,
  cx: null, // world point at the centre of the screen (null: the middle of the map)
  cy: null,
  cache: null,
  sig: '',
  pending: 0,
  pan: null,
  pinch: null,
  swallowClick: false,
  pointers: new Map()
};
const ISO_LZ = 0.2; // height of one level, in tile widths
const ISO_BASE = -1.1; // the bottom of the diorama's soil
// grid tile -> rotated grid position
function isoUV(x, y) {
  switch (VIEW.rot) {
    case 1:
      return [MAP_H - 1 - y, x];
    case 2:
      return [MAP_W - 1 - x, MAP_H - 1 - y];
    case 3:
      return [y, MAP_W - 1 - x];
    default:
      return [x, y];
  }
}
const isoDims = () => (VIEW.rot % 2 ? [MAP_H, MAP_W] : [MAP_W, MAP_H]);
// how high each tile stands, in levels
function isoLevel(t) {
  switch (t.type) {
    case 'deep':
      return 0;
    case 'shallow':
      return 0.25;
    case 'lake':
      return 0.45;
    case 'beach':
      return 0.85;
    case 'river':
      return 0.8;
  }
  let l = 1 + Math.floor(t.e * 4) * 0.35;
  if (t.type === 'hills') l += 0.8;
  if (t.type === 'mountain') l += 2.2;
  if (CITY.includes(t.type)) l = Math.min(l, 1.7);
  return l;
}
// world position (tile widths) of a tile's top corner
function isoWorld(x, y, lvl) {
  const [u, v] = isoUV(x, y);
  return [(u - v) / 2, (u + v) / 4 - lvl * ISO_LZ];
}
function isoBounds() {
  const [w, h] = isoDims();
  let top = 0;
  for (const t of S.city.tiles) top = Math.max(top, isoLevel(t));
  return { x0: -h / 2 - 0.1, x1: w / 2 + 0.1, y0: -(top + 1.4) * ISO_LZ, y1: (w + h) / 4 - ISO_BASE * ISO_LZ + 0.1 };
}
function isoFit(B) {
  return Math.min((canvas.width * 0.94) / (B.x1 - B.x0), (canvas.height * 0.9) / (B.y1 - B.y0));
}
function isoCam() {
  const B = (VIEW.bounds = VIEW.bounds || isoBounds()),
    scale = isoFit(B) * VIEW.zoom;
  if (VIEW.cx === null) {
    VIEW.cx = (B.x0 + B.x1) / 2;
    VIEW.cy = (B.y0 + B.y1) / 2;
  }
  return { B, scale, ox: canvas.width / 2 - VIEW.cx * scale, oy: canvas.height / 2 - VIEW.cy * scale };
}
// screen point (canvas pixels) of the middle of a tile's top
function isoPt(x, y, cam, up = 0) {
  const t = tileAt(S.city, Math.round(x), Math.round(y)),
    [wx, wy] = isoWorld(x, y, (t ? isoLevel(t) : 1) + up);
  return [wx * cam.scale + cam.ox, (wy + 0.25) * cam.scale + cam.oy];
}

/* ---------- drawing helpers ---------- */
function isoColumn(g, cx, ty, k, h0, h1, top, side) {
  // a block column: top diamond at h1, faces down to h0; (cx, ty) is the top corner at h1
  const hw = k / 2,
    hh = k / 4,
    d = (h1 - h0) * ISO_LZ * k;
  g.fillStyle = rgbStr(tintRGB(side, -0.18));
  g.beginPath();
  g.moveTo(cx - hw, ty + hh);
  g.lineTo(cx, ty + hh * 2);
  g.lineTo(cx, ty + hh * 2 + d);
  g.lineTo(cx - hw, ty + hh + d);
  g.fill();
  g.fillStyle = rgbStr(tintRGB(side, -0.38));
  g.beginPath();
  g.moveTo(cx + hw, ty + hh);
  g.lineTo(cx, ty + hh * 2);
  g.lineTo(cx, ty + hh * 2 + d);
  g.lineTo(cx + hw, ty + hh + d);
  g.fill();
  g.fillStyle = rgbStr(top);
  g.beginPath();
  g.moveTo(cx, ty);
  g.lineTo(cx + hw, ty + hh);
  g.lineTo(cx, ty + hh * 2);
  g.lineTo(cx - hw, ty + hh);
  g.closePath();
  g.fill();
}
// a small block standing on a tile: footprint f (share of the tile), height hgt (in tile widths)
function isoBlock(g, cx, cy, k, f, hgt, col, roof) {
  const hw = (k / 2) * f,
    hh = (k / 4) * f,
    d = hgt * k;
  g.fillStyle = rgbStr(tintRGB(col, -0.15));
  g.beginPath();
  g.moveTo(cx - hw, cy);
  g.lineTo(cx, cy + hh);
  g.lineTo(cx, cy + hh - d);
  g.lineTo(cx - hw, cy - d);
  g.fill();
  g.fillStyle = rgbStr(tintRGB(col, -0.35));
  g.beginPath();
  g.moveTo(cx + hw, cy);
  g.lineTo(cx, cy + hh);
  g.lineTo(cx, cy + hh - d);
  g.lineTo(cx + hw, cy - d);
  g.fill();
  g.fillStyle = rgbStr(roof || tintRGB(col, 0.15));
  g.beginPath();
  g.moveTo(cx, cy - hh - d);
  g.lineTo(cx + hw, cy - d);
  g.lineTo(cx, cy + hh - d);
  g.lineTo(cx - hw, cy - d);
  g.closePath();
  g.fill();
}
function isoRoof(g, cx, cy, k, f, wallH, peak, col) {
  // a pyramid roof on a block of footprint f and wall height wallH
  const hw = (k / 2) * f * 1.1,
    hh = (k / 4) * f * 1.1,
    base = cy - wallH * k,
    tip = base - peak * k;
  g.fillStyle = rgbStr(tintRGB(col, -0.05));
  g.beginPath();
  g.moveTo(cx - hw, base);
  g.lineTo(cx, base + hh);
  g.lineTo(cx, tip);
  g.fill();
  g.fillStyle = rgbStr(tintRGB(col, -0.35));
  g.beginPath();
  g.moveTo(cx + hw, base);
  g.lineTo(cx, base + hh);
  g.lineTo(cx, tip);
  g.fill();
  g.fillStyle = rgbStr(tintRGB(col, 0.15));
  g.beginPath();
  g.moveTo(cx - hw, base);
  g.lineTo(cx, base - hh);
  g.lineTo(cx + hw, base);
  g.lineTo(cx, tip);
  g.fill();
}
// blocky decorations on a tile top; (cx, cy) is the middle of the top diamond
function isoDecor(g, city, t, cx, cy, k) {
  const h1 = hash(t.x, t.y, 1),
    h2 = hash(t.x, t.y, 2),
    at = (a, b) => [cx + (a - b) * k * 0.5, cy + (a + b) * k * 0.25]; // offsets within the tile, -0.5..0.5
  switch (t.type) {
    case 'forest': {
      const conifer = city.climate === 'northern';
      const spots = [
        [-0.22, -0.2],
        [0.2, -0.15],
        [-0.12, 0.22],
        [0.24, 0.2]
      ].filter((_, i) => hash(t.x, t.y, 50 + i) < 0.8);
      spots.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
      for (const [a, b] of spots) {
        const [px, py] = at(a, b),
          leaf = tintRGB(rgbOf(conifer ? '#2f6a45' : '#3f8a3a'), (hash(t.x + a * 9, t.y, 3) - 0.5) * 0.3);
        isoBlock(g, px, py, k, 0.1, 0.12, rgbOf('#6b4a2e'));
        isoBlock(g, px, py - k * 0.1, k, conifer ? 0.26 : 0.34, conifer ? 0.16 : 0.22, leaf);
        if (conifer) isoBlock(g, px, py - k * 0.25, k, 0.16, 0.12, leaf);
      }
      break;
    }
    case 'residential': {
      const spots = [
        [-0.2, -0.2],
        [0.2, -0.2],
        [-0.2, 0.2],
        [0.2, 0.2]
      ];
      spots.forEach(([a, b], i) => {
        if (hash(t.x, t.y, 60 + i) > 0.85) return;
        const [px, py] = at(a, b),
          wall = rgbOf(['#efe9dc', '#e6dccb', '#f3efe6'][(i + t.x) % 3]),
          roof = rgbOf(['#b4553c', '#8c5a46', '#6d7a8a'][(i + t.y) % 3]);
        isoBlock(g, px, py, k, 0.34, 0.12, wall);
        isoRoof(g, px, py, k, 0.34, 0.12, 0.1, roof);
      });
      break;
    }
    case 'commercial': {
      const spots = [
        [-0.2, -0.2],
        [0.2, -0.15],
        [-0.15, 0.2],
        [0.2, 0.22]
      ];
      spots.forEach(([a, b], i) => {
        const [px, py] = at(a, b),
          hgt = 0.3 + hash(t.x, t.y, 70 + i) * 0.5,
          col = tintRGB(rgbOf('#6f8296'), (i - 1.5) * 0.08);
        isoBlock(g, px, py, k, 0.36, hgt, col, tintRGB(col, 0.3));
        if (k >= 18) {
          // window bands on the lit side
          g.fillStyle = 'rgba(200,230,255,.35)';
          for (let z = 0.08; z < hgt - 0.04; z += 0.09) {
            g.beginPath();
            g.moveTo(px - k * 0.08, py - z * k);
            g.lineTo(px - k * 0.02, py + k * 0.03 - z * k);
            g.lineTo(px - k * 0.02, py + k * 0.045 - z * k);
            g.lineTo(px - k * 0.08, py + k * 0.015 - z * k);
            g.fill();
          }
        }
      });
      break;
    }
    case 'industrial': {
      const [px, py] = at(0, 0.05);
      isoBlock(g, px, py, k, 0.78, 0.18, rgbOf('#8f8578'), rgbOf('#7c7368'));
      const [qx, qy] = at(0.28, -0.24);
      isoBlock(g, qx, qy - k * 0.18, k, 0.1, 0.32, rgbOf('#7d746a'), rgbOf('#3a3430'));
      break;
    }
    case 'desert':
      if (h1 < 0.3) {
        const [px, py] = at(h2 - 0.5, h1 - 0.15);
        isoBlock(g, px, py, k, 0.07, 0.16, rgbOf('#4f8a3c'));
      }
      break;
    case 'plains':
      if (h1 < 0.18) {
        const [px, py] = at(h2 - 0.5, 0.1);
        isoBlock(g, px, py, k, 0.08, 0.06, rgbOf('#6b4a2e'));
        isoBlock(g, px, py - k * 0.06, k, 0.26, 0.18, tintRGB(rgbOf('#4c8a3c'), (h2 - 0.5) * 0.3));
      }
      break;
    case 'mountain': {
      // a rocky peak, snow-capped up high or in the north
      const snow = t.e > 0.82 || city.climate === 'northern',
        rockC = tintRGB(rgbOf('#8d867a'), (h1 - 0.5) * 0.15),
        [px, py] = at(0, 0),
        h = 0.18 + h2 * 0.22;
      isoBlock(g, px, py, k, 0.78, h, rockC, snow ? rgbOf('#eef1f0') : tintRGB(rockC, 0.15));
      isoBlock(g, px, py - h * k, k, 0.42, 0.12 + h1 * 0.14, rockC, snow ? rgbOf('#f6f8f7') : tintRGB(rockC, 0.2));
      break;
    }
    case 'hotspot': {
      const [px, py] = at(0, 0);
      g.fillStyle = '#f08a3c';
      g.beginPath();
      g.ellipse(px, py, k * 0.18, k * 0.09, 0, 0, 7);
      g.fill();
      g.fillStyle = '#ffd27a';
      g.beginPath();
      g.ellipse(px, py, k * 0.08, k * 0.04, 0, 0, 7);
      g.fill();
      break;
    }
  }
}

/* ---------- the terrain cache ---------- */
function isoTopColor(t, plains) {
  let c;
  c = rgbOf(t.type === 'plains' ? plains : TERRAIN_COL[t.type]);
  return tintRGB(c, (hash(t.x, t.y) - 0.5) * 0.08);
}
function isoBuildCache(cam) {
  const city = S.city,
    B = cam.B,
    plains = CLIMATES[city.climate].plains;
  // draw the cache sharp at the current zoom, but never bigger than about 9 million pixels
  let cs = cam.scale;
  const area = (B.x1 - B.x0) * (B.y1 - B.y0);
  cs = Math.min(cs, Math.sqrt(isoMaxPx() / area), 4096 / (B.x1 - B.x0));
  const c = (VIEW.cache = VIEW.cache || document.createElement('canvas'));
  c.width = Math.ceil((B.x1 - B.x0) * cs);
  c.height = Math.ceil((B.y1 - B.y0) * cs);
  VIEW.cs = cs;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  // tops blend a little with their land neighbours so biomes still fade into each other
  const top = city.tiles.map(t => isoTopColor(t, plains)),
    open = t => OPEN_WATER.includes(t.type);
  const blended = city.tiles.map((t, i) => {
    if (open(t) || t.type === 'river') return top[i];
    let r = top[i].map(v => v * 4),
      w = 4;
    for (const [dx, dy] of N4_DIRS) {
      const n = tileAt(city, t.x + dx, t.y + dy);
      if (!n || open(n) || n.type === 'mountain' || CITY.includes(n.type) !== CITY.includes(t.type)) continue;
      const q = top[n.y * MAP_W + n.x];
      r = r.map((v, j) => v + q[j]);
      w++;
    }
    return r.map(v => v / w);
  });
  // overlays (sun, wind, water...) tint the tops
  const air = S.layer === 'air',
    src = air ? airSources() : null,
    always = air || S.layer === 'sun' || S.layer === 'wind';
  const order = city.tiles
    .map(t => {
      const [u, v] = isoUV(t.x, t.y);
      return { t, u, v };
    })
    .sort((a, b) => a.u + a.v - (b.u + b.v) || a.u - b.u);
  const soil = rgbOf('#7a5a3c'),
    rock = rgbOf('#5f5145');
  for (const { t, u, v } of order) {
    const lvl = isoLevel(t),
      cx = ((u - v) / 2 - B.x0) * cs,
      ty = ((u + v) / 4 - lvl * ISO_LZ - B.y0) * cs,
      i = t.y * MAP_W + t.x;
    let tc = blended[i];
    if (S.layer !== 'none') {
      const val = air ? airAt(t, src) : t[S.layer];
      if (always || !(val <= 0)) {
        const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(heatColor(val)).slice(1).map(Number);
        tc = tc.map((x, j) => x * 0.38 + m[j] * 0.62);
      } else tc = tintRGB(tc, -0.45);
    }
    const water = open(t) || t.type === 'river';
    // soil and rock below, then the tile's own material for its top layer
    const groundTop = water ? lvl - 0.15 : lvl - 0.35;
    isoColumn(
      g,
      cx,
      ((u + v) / 4 - groundTop * ISO_LZ - B.y0) * cs,
      cs,
      ISO_BASE,
      groundTop,
      rgbOf('#6e5136'),
      t.e > 0.7 ? rock : soil
    );
    isoColumn(g, cx, ty, cs, groundTop, lvl, tc, water ? rgbOf('#2f6f99') : tc);
    if (S.layer === 'none') isoDecor(g, city, t, cx, ty + cs * 0.25, cs);
  }
  // a thin dark edge round the bottom of the diorama
  VIEW.sig = isoSig();
}
// the animation slider also sets how sharp the 3D terrain is: Low and Still keep a smaller cache for slow devices
const isoMaxPx = () => (fxLevel() <= 1 ? 3e6 : 9e6);
const isoSig = () =>
  [cacheGen, VIEW.rot, S.layer, MAP_W, S.city.seed, canvas.width, canvas.height, fxLevel() <= 1].join('|');

/* ---------- picking: which tile is under a screen point ---------- */
function isoPick(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  if (clientX < r.left || clientY < r.top || clientX > r.right || clientY > r.bottom) return null;
  const px = ((clientX - r.left) / r.width) * canvas.width,
    py = ((clientY - r.top) / r.height) * canvas.height,
    cam = isoCam(),
    k = cam.scale;
  // nearest tiles first: the first column whose outline holds the point wins
  let best = null,
    bestD = -1;
  for (const t of S.city.tiles) {
    const [u, v] = isoUV(t.x, t.y),
      lvl = isoLevel(t),
      cx = ((u - v) / 2) * k + cam.ox,
      ty = ((u + v) / 4 - lvl * ISO_LZ) * k + cam.oy,
      dx = Math.abs(px - cx) / (k / 2),
      depth = (lvl - ISO_BASE) * ISO_LZ * k;
    if (dx > 1) continue;
    // the column's outline: the top diamond's upper edges, down its sides to the bottom of the soil
    const yTop = ty + (k / 4) * dx,
      yBot = ty + k / 2 - (k / 4) * dx + depth;
    if (py < yTop || py > yBot) continue;
    const d = u + v;
    if (d > bestD) ((bestD = d), (best = t));
  }
  return best;
}
// client position of a tile, for the tooltip when moving with the keyboard
function isoClientPos(t) {
  const r = canvas.getBoundingClientRect(),
    [x, y] = isoPt(t.x, t.y, isoCam());
  return [r.left + (x / canvas.width) * r.width, r.top + (y / canvas.height) * r.height];
}

/* ---------- the frame ---------- */
function isoDiamond(cx, cy, k, f = 1) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - (k / 4) * f);
  ctx.lineTo(cx + (k / 2) * f, cy);
  ctx.lineTo(cx, cy + (k / 4) * f);
  ctx.lineTo(cx - (k / 2) * f, cy);
  ctx.closePath();
}
function frameIso(ms, time, fx, motion) {
  const cam = isoCam(),
    k = cam.scale,
    W = canvas.width,
    H = canvas.height;
  // rebuild the terrain when the map changes, and redraw it sharper a moment after zooming in
  const need = !VIEW.cache || VIEW.sig !== isoSig();
  const blurry =
    VIEW.cache &&
    k > VIEW.cs * 1.3 &&
    VIEW.cs < Math.sqrt(isoMaxPx() / ((cam.B.x1 - cam.B.x0) * (cam.B.y1 - cam.B.y0))) * 0.98;
  if (need) isoBuildCache(cam);
  else if (blurry && !VIEW.pending)
    VIEW.pending = setTimeout(() => {
      VIEW.pending = 0;
      VIEW.sig = '';
    }, 180);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1d4f6b');
  bg.addColorStop(1, '#0d2533');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const f = k / VIEW.cs;
  ctx.drawImage(VIEW.cache, cam.B.x0 * k + cam.ox, cam.B.y0 * k + cam.oy, VIEW.cache.width * f, VIEW.cache.height * f);
  const P = (x, y, up = 0) => isoPt(x, y, cam, up);
  const s = k * 0.85; // size used for lines, dots and sprites
  // where the held producer can go
  const key = S.drag?.key || S.armed;
  if (key) {
    const sig = key + '|' + cacheGen + '|' + S.b.map(b => b.id).join(',');
    if (VIEW.placeSig !== sig) {
      VIEW.placeSig = sig;
      VIEW.placeOk = S.city.tiles.filter(t => canPlace(S.city, key, t).ok);
    }
    ctx.fillStyle = 'rgba(80,230,140,.4)';
    ctx.strokeStyle = 'rgba(255,255,255,.6)';
    ctx.lineWidth = Math.max(1, k * 0.02);
    for (const t of VIEW.placeOk) {
      const [x, y] = P(t.x, t.y);
      isoDiamond(x, y, k, 0.92);
      ctx.fill();
      ctx.stroke();
    }
  }
  const h = S.hour,
    dark = S.running ? Math.max(0, 1 - Math.min(1, sunShape(h) * 2.2)) : 0,
    hr = S.live && S.running ? S.live.hours[Math.min(23, Math.floor(h))] : null,
    outFrac = hr ? hr.unmet / hr.demand : 0;
  if (S.running) {
    const warm = Math.max(0, 1 - Math.abs(h - 6.6) / 1.5) + Math.max(0, 1 - Math.abs(h - 18.8) / 1.5);
    if (warm > 0) {
      ctx.fillStyle = `rgba(255,132,60,${0.2 * warm})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  if (dark > 0) {
    ctx.fillStyle = `rgba(8,18,48,${0.55 * dark})`;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(255,214,120,${0.85 * dark})`;
    ctx.beginPath();
    const z = Math.max(1.5, k * 0.05);
    for (const t of S.city.cityTiles) {
      const edge = outFrac > 0 && motion ? 0.09 * Math.sin(time * 17 + t.x * 7.3 + t.y * 3.1) : 0;
      if (hash(t.x, t.y, 9) < outFrac * 1.3 + edge) continue;
      const [x, y] = P(t.x, t.y, 0.4);
      for (let i = 0; i < 4; i++)
        ctx.rect(x + (hash(t.x, t.y, i) - 0.5) * k * 0.6, y + (hash(t.y, t.x, i) - 0.6) * k * 0.3, z, z);
    }
    ctx.fill();
  }
  if (outFrac > 0 && S.running) {
    ctx.fillStyle = `rgba(217,71,58,${0.2 + 0.12 * Math.sin(time * 8)})`;
    for (const t of S.city.cityTiles)
      if (hash(t.x, t.y, 9) < outFrac * 1.3) {
        const [x, y] = P(t.x, t.y);
        isoDiamond(x, y, k);
        ctx.fill();
      }
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
    g.addColorStop(0, 'rgba(217,50,40,0)');
    g.addColorStop(1, `rgba(217,50,40,${Math.min(0.45, 0.12 + outFrac * 1.5) * (0.75 + 0.25 * Math.sin(time * 6))})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // reservoirs flooded by dams
  ctx.fillStyle = 'rgba(47,120,171,.92)';
  for (const b of S.b)
    for (const t of b.flood || []) {
      const [x, y] = P(t.x, t.y);
      isoDiamond(x, y, k, 0.96);
      ctx.fill();
    }
  const snap = hr ? new Map(hr.snap.map(x => [x.id, x])) : null;
  mapPt = (x, y) => P(x, y);
  drawPowerFlow(snap, time, s, dark, fx);
  mapPt = null;
  syncFlowKey();
  // producers, back to front
  const depth = b => {
    const [u, v] = isoUV(b.x, b.y);
    return u + v;
  };
  for (const b of [...S.b].sort((p, q) => depth(p) - depth(q))) {
    const d = TECH[b.key],
      sn = snap?.get(b.id),
      [x, y] = P(b.x, b.y),
      bx = x - s / 2,
      by = y - s * 0.86;
    const p = sn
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
      ctx.globalAlpha = 0.5;
      drawSprite(ctx, b.key, bx, by, s, time, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffd24a';
      ctx.font = `700 ${Math.max(9, s * 0.32)}px Chakra Petch, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(b.online - S.day + 'd', x, y - s * 0.2);
      continue;
    }
    if (S.running && S.live && S.live.trips.includes(b.id)) {
      ctx.globalAlpha = 0.45;
      drawSprite(ctx, b.key, bx, by, s, time, 0, 0);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ff5a4a';
      ctx.lineWidth = Math.max(2, s * 0.1);
      ctx.beginPath();
      ctx.moveTo(x - s * 0.3, y - s * 0.5);
      ctx.lineTo(x + s * 0.3, y);
      ctx.moveTo(x + s * 0.3, y - s * 0.5);
      ctx.lineTo(x - s * 0.3, y);
      ctx.stroke();
      continue;
    }
    if (dark > 0.2 && p > 0.05 && d.kind !== 'variable') {
      ctx.fillStyle = `rgba(255,200,90,${0.25 * dark})`;
      isoDiamond(x, y, k, 1.3);
      ctx.fill();
    }
    const age = motion ? (ms - (b.t0 || 0)) / 350 : 1;
    if (age < 1) {
      const kk = 0.4 + 0.6 * (1 - (1 - age) ** 3) + Math.sin(age * Math.PI) * 0.12;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(kk, kk);
      ctx.translate(-x, -y);
      drawSprite(ctx, b.key, bx, by, s, time, p, soc);
      ctx.restore();
    } else drawSprite(ctx, b.key, bx, by, s, time, p, soc);
    if (S.selected === b) {
      ctx.strokeStyle = '#ff6b2c';
      ctx.lineWidth = Math.max(2, k * 0.05);
      isoDiamond(x, y, k, 0.95);
      ctx.stroke();
    }
  }
  // smog drifting downwind
  const [wx, wy] = WIND_DIR();
  for (const b of S.b) {
    const d = TECH[b.key];
    if (!d.air || b.online > S.day) continue;
    const sn = snap?.get(b.id),
      p = sn ? Math.max(0, sn.now) / d.cap : (S.smog?.get(b.id) ?? 0.4),
      strength = d.air * p * (S.proj?.disperse || 1);
    if (strength < 0.02) continue;
    const puffs = fx <= 1 ? 3 : 5;
    for (let i = 0; i < puffs; i++) {
      const kk = (time * 0.06 + i / puffs) % 1,
        [cx, cy] = P(b.x + wx * kk * 5, b.y + wy * kk * 5, 1.5 + kk * 2),
        rad = s * (0.6 + kk * 2.2),
        g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad),
        a = Math.min(0.42, strength * 0.55) * (1 - kk);
      g.addColorStop(0, `rgba(${b.key === 'coal' ? '70,64,58' : '130,122,108'},${a})`);
      g.addColorStop(1, 'rgba(120,110,95,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, 7);
      ctx.fill();
    }
  }
  // sold buildings fade away
  ghosts = ghosts.filter(g => ms - g.t0 < 600);
  for (const g of ghosts) {
    const kk = Math.max(0, (ms - g.t0) / 600),
      [x, y] = P(g.x, g.y);
    ctx.globalAlpha = 1 - kk;
    drawSprite(ctx, g.key, x - s / 2, y - s * 0.86, s, time, 0, 0);
    ctx.globalAlpha = 1;
  }
  if (fx >= 2) drawWeather(S.city.forecast[S.day] || 'clear', time, s, dark, fx);
  // recommended sites
  if (S.highlights.length && ms < S.highlightUntil) {
    const kk = (time * 1.5) % 1;
    for (const t of S.highlights) {
      const [x, y] = P(t.x, t.y);
      ctx.strokeStyle = `rgba(255,107,44,${1 - kk})`;
      ctx.lineWidth = Math.max(2, k * 0.06);
      isoDiamond(x, y, k, 1 + kk * 0.8);
      ctx.stroke();
      ctx.strokeStyle = '#ff6b2c';
      isoDiamond(x, y, k, 0.95);
      ctx.stroke();
    }
  }
  if (S.hover && !S.running) {
    const [x, y] = P(S.hover.x, S.hover.y);
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.lineWidth = Math.max(1.5, k * 0.04);
    isoDiamond(x, y, k, 0.95);
    ctx.stroke();
    if (key && canPlace(S.city, key, S.hover).ok)
      drawSprite(ctx, key, x - s / 2, y - s * 0.86, s, time, 0.6, 0.5, true);
  }
  S.floats = S.floats.filter(f => ms - f.t0 < 1600);
  for (const f of S.floats) {
    const kk = (ms - f.t0) / 1600,
      [x, y] = P(f.x, f.y + 0.5, 1);
    ctx.globalAlpha = 1 - kk * kk;
    ctx.font = `700 ${Math.max(12, s * 0.55)}px Chakra Petch, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = Math.max(2, s * 0.14);
    ctx.strokeStyle = 'rgba(8,20,28,.85)';
    ctx.strokeText(f.text, x, y - kk * s * 1.4);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, x, y - kk * s * 1.4);
  }
  ctx.globalAlpha = 1;
}

/* ---------- camera controls ---------- */
function isoClamp() {
  const B = VIEW.bounds;
  if (!B) return;
  VIEW.zoom = clamp(VIEW.zoom, 1, 5);
  VIEW.cx = clamp(VIEW.cx, B.x0, B.x1);
  VIEW.cy = clamp(VIEW.cy, B.y0, B.y1);
}
function isoZoomAt(factor, px, py) {
  const cam = isoCam(),
    wx = (px - cam.ox) / cam.scale,
    wy = (py - cam.oy) / cam.scale;
  VIEW.zoom = clamp(VIEW.zoom * factor, 1, 5);
  const scale = isoFit(cam.B) * VIEW.zoom;
  // keep the point under the cursor where it is
  VIEW.cx = wx - (px - canvas.width / 2) / scale;
  VIEW.cy = wy - (py - canvas.height / 2) / scale;
  isoClamp();
}
function isoRotate(dir) {
  // turn round the tile at the middle of the screen
  const mid = isoPick(...isoCanvasToClient(canvas.width / 2, canvas.height / 2)) || S.city.center;
  VIEW.rot = (VIEW.rot + dir + 4) % 4;
  VIEW.bounds = isoBounds();
  const [wx, wy] = isoWorld(mid.x, mid.y, isoLevel(mid));
  VIEW.cx = wx;
  VIEW.cy = wy + 0.25;
  isoClamp();
}
function isoCanvasToClient(x, y) {
  const r = canvas.getBoundingClientRect();
  return [r.left + (x / canvas.width) * r.width, r.top + (y / canvas.height) * r.height];
}
function isoResetView() {
  VIEW.zoom = 1;
  VIEW.cx = VIEW.cy = null;
  VIEW.bounds = null;
}
function setView(three) {
  VIEW.three = !!three;
  store.set('energia-view', three ? '3d' : '2d');
  document.querySelectorAll('#viewToggle button').forEach(b => {
    const on = (b.dataset.view === '3d') === VIEW.three;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
  $('isoCtl').hidden = !VIEW.three;
  $('view3dBtn').querySelector('.vlong').textContent = VIEW.three ? 'Back to 2D' : 'View in 3D';
  $('view3dBtn').querySelector('.vshort').textContent = VIEW.three ? '2D' : '3D';
  wrap.classList.toggle('iso', VIEW.three);
  VIEW.bounds = null;
  VIEW.sig = '';
  placeSig = '';
  if (typeof hideTip === 'function') hideTip(); // not loaded yet on the first call
}
$('viewToggle').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.view === '3d' && S.editing) setEditing(false); // the map editor paints in 2D
  setView(b.dataset.view === '3d');
});
$('view3dBtn').onclick = () => {
  if (!VIEW.three && S.editing) setEditing(false);
  setView(!VIEW.three);
};
$('isoCtl').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !S.city) return;
  const a = b.dataset.act;
  if (a === 'in') isoZoomAt(1.35, canvas.width / 2, canvas.height / 2);
  else if (a === 'out') isoZoomAt(1 / 1.35, canvas.width / 2, canvas.height / 2);
  else if (a === 'left') isoRotate(-1);
  else if (a === 'right') isoRotate(1);
  else if (a === 'home') isoResetView();
});
// drag to move, wheel or pinch to zoom. A press that moves more than a few pixels is a drag, not a click.
const toCanvas = e => {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * canvas.width, ((e.clientY - r.top) / r.height) * canvas.height];
};
canvas.addEventListener('pointerdown', e => {
  if (!VIEW.three || S.drag || S.editing || !S.city) return;
  VIEW.pointers.set(e.pointerId, toCanvas(e));
  VIEW.swallowClick = false;
  if (VIEW.pointers.size === 1) VIEW.pan = { start: toCanvas(e), cx: VIEW.cx, cy: VIEW.cy, moved: false };
  else if (VIEW.pointers.size === 2) {
    const [a, b] = [...VIEW.pointers.values()];
    VIEW.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), zoom: VIEW.zoom };
    VIEW.pan = null;
  }
});
canvas.addEventListener('pointermove', e => {
  if (!VIEW.three || !VIEW.pointers.has(e.pointerId)) return;
  VIEW.pointers.set(e.pointerId, toCanvas(e));
  if (VIEW.pinch && VIEW.pointers.size === 2) {
    const [a, b] = [...VIEW.pointers.values()],
      d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    isoZoomAt((VIEW.pinch.zoom * d) / VIEW.pinch.d / VIEW.zoom, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    VIEW.swallowClick = true;
    return;
  }
  const p = VIEW.pan;
  if (!p) return;
  const [x, y] = toCanvas(e),
    dx = x - p.start[0],
    dy = y - p.start[1];
  if (!p.moved && Math.hypot(dx, dy) < 8 * dpr) return;
  if (!p.moved) {
    p.moved = true;
    canvas.setPointerCapture?.(e.pointerId);
    hideTip();
  }
  const scale = isoCam().scale;
  VIEW.cx = p.cx - dx / scale;
  VIEW.cy = p.cy - dy / scale;
  isoClamp();
  VIEW.swallowClick = true;
});
for (const ev of ['pointerup', 'pointercancel'])
  canvas.addEventListener(ev, e => {
    VIEW.pointers.delete(e.pointerId);
    if (VIEW.pointers.size < 2) VIEW.pinch = null;
    if (!VIEW.pointers.size) VIEW.pan = null;
  });
canvas.addEventListener(
  'wheel',
  e => {
    if (!VIEW.three || !S.city) return;
    e.preventDefault();
    const [x, y] = toCanvas(e);
    isoZoomAt(Math.exp(-e.deltaY * 0.0015), x, y);
  },
  { passive: false }
);
// a click that ends a drag or pinch doesn't build or inspect
function isoSwallowClick() {
  if (!VIEW.three || !VIEW.swallowClick) return false;
  VIEW.swallowClick = false;
  return true;
}
let mapPt = null; // set while the 3D view draws the power flow, so it follows the blocks
setView(VIEW.three);
