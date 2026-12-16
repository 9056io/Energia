/* ENERGIA — procedural terrain and producer sprites drawn on canvas. */
'use strict';
const TERRAIN_COL = {
  deep: '#1c5577',
  shallow: '#3a86ad',
  beach: '#e9d6a4',
  forest: '#4c8748',
  hills: '#a89f6b',
  mountain: '#8d867a',
  desert: '#e3c589',
  river: '#3b8fc4',
  lake: '#3a82b2',
  hotspot: '#b5683f',
  residential: '#d8d2c4',
  commercial: '#c4cbd3',
  industrial: '#ada194'
};
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16,
    g = (n >> 8) & 255,
    b = n & 255;
  if (f > 0) {
    r += (255 - r) * f;
    g += (255 - g) * f;
    b += (255 - b) * f;
  } else {
    r *= 1 + f;
    g *= 1 + f;
    b *= 1 + f;
  }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function hash(x, y, k = 0) {
  let h = (x * 374761393 + y * 668265263 + k * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* ---------- terrain: a pseudo-3D map drawn once into a cache ----------
   The light comes from the top left (north-west). Land colours blend smoothly from tile to tile so biomes fade
   into each other, hill-shading from each tile's height gives the land relief, the coast stands above the water
   on a little cliff, and trees, hills, mountains and buildings are drawn with lit and shaded faces and shadows
   falling to the bottom right. It is only redrawn when the map changes or the window resizes. */
const OPEN_WATER = ['deep', 'shallow', 'lake'];
const SHORE_RGB = [205, 190, 142]; // damp sand where land meets water
const rgbOf = hex => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
function tintRGB(c, f) {
  return f > 0 ? c.map(v => v + (255 - v) * f) : c.map(v => v * (1 + f));
}
const rgbStr = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const RELIEF = { mountain: 0.32, hills: 0.13, hotspot: 0.06 };
function drawTerrain(ctx, city, s) {
  const plainsHex = CLIMATES[city.climate].plains,
    W = MAP_W,
    H = MAP_H,
    tiles = city.tiles,
    open = t => t && OPEN_WATER.includes(t.type),
    T = (x, y) => tileAt(city, x, y),
    baseHex = t => (t.type === 'plains' || t.type === 'river' ? plainsHex : TERRAIN_COL[t.type]),
    tileRGB = t => tintRGB(rgbOf(baseHex(t)), (t.e - 0.5) * 0.22 + (hash(t.x, t.y) - 0.5) * 0.06);
  const fullW = W * s,
    fullH = H * s;
  // 1. land: one pixel per tile, lightly mixed with its land neighbours, then stretched smoothly over the map
  const land = tiles.map(t => (open(t) ? SHORE_RGB : tileRGB(t)));
  const field = document.createElement('canvas');
  field.width = W;
  field.height = H;
  const fc = field.getContext('2d'),
    img = fc.createImageData(W, H);
  for (const t of tiles) {
    const i = t.y * W + t.x;
    let r = 0,
      g = 0,
      b = 0,
      wsum = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const n = T(t.x + dx, t.y + dy);
        if (!n || (open(n) && !(dx === 0 && dy === 0))) continue;
        const w = dx === 0 && dy === 0 ? 10 : dx === 0 || dy === 0 ? 1 : 0.5,
          c = land[n.y * W + n.x];
        r += c[0] * w;
        g += c[1] * w;
        b += c[2] * w;
        wsum += w;
      }
    img.data.set([r / wsum, g / wsum, b / wsum, 255], i * 4);
  }
  fc.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(field, 0, 0, W, H, 0, 0, fullW, fullH);
  // 2. a little texture so the land isn't flat colour: light and dark flecks, grass tufts on plains
  for (const t of tiles) {
    if (open(t)) continue;
    const x = t.x * s,
      y = t.y * s,
      z = Math.max(1, s * 0.07);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = hash(t.x, t.y, 70 + i) < 0.5 ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.07)';
      ctx.fillRect(x + hash(t.x, t.y, 80 + i) * s, y + hash(t.y, t.x, 90 + i) * s, z, z);
    }
  }
  // 3. hill-shading: slopes facing the light are brighter, slopes facing away darker
  const height = t => (open(t) ? 0 : t.e + (RELIEF[t.type] || 0));
  const shadeImg = fc.createImageData(W, H);
  for (const t of tiles) {
    if (open(t)) continue;
    const hx = height(T(t.x + 1, t.y) || t) - height(T(t.x - 1, t.y) || t),
      hy = height(T(t.x, t.y + 1) || t) - height(T(t.x, t.y - 1) || t),
      v = Math.max(-0.4, Math.min(0.4, (hx + hy) * 1.1)),
      i = (t.y * W + t.x) * 4;
    if (v > 0) shadeImg.data.set([255, 248, 225, v * 150], i);
    else shadeImg.data.set([8, 20, 34, -v * 160], i);
  }
  fc.clearRect(0, 0, W, H);
  fc.putImageData(shadeImg, 0, 0);
  ctx.drawImage(field, 0, 0, W, H, 0, 0, fullW, fullH);
  // 4. water: deep and shallow blend into each other too, clipped to the water tiles
  const water = tiles.filter(open);
  if (water.length) {
    const wimg = fc.createImageData(W, H),
      shallow = rgbOf(TERRAIN_COL.shallow);
    for (const t of tiles) {
      const c = open(t) ? tintRGB(rgbOf(TERRAIN_COL[t.type]), (hash(t.x, t.y) - 0.5) * 0.06) : shallow;
      wimg.data.set([c[0], c[1], c[2], 255], (t.y * W + t.x) * 4);
    }
    fc.putImageData(wimg, 0, 0);
    ctx.save();
    ctx.beginPath();
    for (const t of water) ctx.rect(t.x * s - 0.5, t.y * s - 0.5, s + 1, s + 1);
    ctx.clip();
    ctx.drawImage(field, 0, 0, W, H, 0, 0, fullW, fullH);
    // ripples
    ctx.strokeStyle = 'rgba(255,255,255,.14)';
    ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.beginPath();
    for (const t of water) {
      const x = t.x * s,
        y = t.y * s,
        h1 = hash(t.x, t.y, 1),
        h2 = hash(t.x, t.y, 2);
      ctx.moveTo(x + s * (0.15 + h1 * 0.3), y + s * (0.35 + h2 * 0.3));
      ctx.quadraticCurveTo(
        x + s * (0.3 + h1 * 0.3),
        y + s * (0.25 + h2 * 0.3),
        x + s * (0.45 + h1 * 0.3),
        y + s * (0.35 + h2 * 0.3)
      );
    }
    ctx.stroke();
    // the land stands above the water: a sunlit-earth cliff face where land is to the north, a soft shadow
    // where land is to the west, and surf where the waves meet the foot of the cliff
    const face = s * 0.17;
    for (const t of water) {
      const x = t.x * s,
        y = t.y * s,
        up = T(t.x, t.y - 1),
        left = T(t.x - 1, t.y);
      if (left && !open(left)) {
        const g = ctx.createLinearGradient(x, 0, x + s * 0.28, 0);
        g.addColorStop(0, 'rgba(6,24,40,.38)');
        g.addColorStop(1, 'rgba(6,24,40,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, s * 0.28, s);
      }
      if (up && !open(up)) {
        const c = up.type === 'beach' ? rgbOf('#c9ae74') : tintRGB(rgbOf('#8a6a48'), (hash(up.x, up.y) - 0.5) * 0.2);
        const g = ctx.createLinearGradient(0, y, 0, y + face);
        g.addColorStop(0, rgbStr(tintRGB(c, 0.1)));
        g.addColorStop(1, rgbStr(tintRGB(c, -0.35)));
        ctx.fillStyle = g;
        ctx.fillRect(x - 0.5, y, s + 1, face);
        const sh = ctx.createLinearGradient(0, y + face, 0, y + face + s * 0.22);
        sh.addColorStop(0, 'rgba(6,24,40,.32)');
        sh.addColorStop(1, 'rgba(6,24,40,0)');
        ctx.fillStyle = sh;
        ctx.fillRect(x, y + face, s, s * 0.22);
      }
    }
    ctx.restore();
    // surf along the shore
    ctx.strokeStyle = 'rgba(255,255,255,.38)';
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath();
    for (const t of water) {
      if (t.type === 'deep') continue;
      const x = t.x * s,
        y = t.y * s;
      for (const [dx, dy] of N4_DIRS) {
        const n = T(t.x + dx, t.y + dy);
        if (!n || open(n)) continue;
        if (dx === 1) (ctx.moveTo(x + s, y), ctx.lineTo(x + s, y + s));
        if (dx === -1) (ctx.moveTo(x, y), ctx.lineTo(x, y + s));
        if (dy === 1) (ctx.moveTo(x, y + s), ctx.lineTo(x + s, y + s));
        if (dy === -1) (ctx.moveTo(x, y + face), ctx.lineTo(x + s, y + face));
      }
    }
    ctx.stroke();
  }
  // 5. rivers: a darker bank, the stream, then a glint of light on the water
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const riverTiles = tiles.filter(t => t.type === 'river');
  const riverPass = (col, widen, dx, dy) => {
    ctx.strokeStyle = ctx.fillStyle = col;
    for (const t of riverTiles) {
      const lw = s * (0.28 + Math.min(0.2, (t.flow || 0) * 0.01)) * widen;
      ctx.lineWidth = lw;
      // follow the river's own course downstream; only the mouth reaches into open water
      const targets = t.next
        ? [T(t.next.x, t.next.y)]
        : N4_DIRS.map(([ax, ay]) => T(t.x + ax, t.y + ay))
            .filter(open)
            .slice(0, 1);
      const cx = t.x * s + s / 2 + dx * s,
        cy = t.y * s + s / 2 + dy * s;
      ctx.beginPath();
      ctx.arc(cx, cy, lw / 2, 0, 7);
      ctx.fill();
      for (const n of targets) {
        if (!n) continue;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(n.x * s + s / 2 + dx * s, n.y * s + s / 2 + dy * s);
        ctx.stroke();
      }
    }
  };
  if (riverTiles.length) {
    riverPass('rgba(60,70,40,.35)', 1.55, 0.02, 0.03);
    riverPass(TERRAIN_COL.river, 1, 0, 0);
    riverPass('rgba(190,230,255,.3)', 0.3, -0.04, -0.04);
  }
  // 6. features, row by row from the back so nearer things overlap farther ones
  for (const t of tiles) {
    drawSpill(ctx, city, t, s);
    drawFeature(ctx, city, t, s);
  }
  // 7. a gentle wash of light from the top-left corner
  const lg = ctx.createLinearGradient(0, 0, fullW, fullH);
  lg.addColorStop(0, 'rgba(255,240,210,.07)');
  lg.addColorStop(0.55, 'rgba(255,240,210,0)');
  lg.addColorStop(1, 'rgba(10,20,40,.1)');
  ctx.fillStyle = lg;
  ctx.fillRect(0, 0, fullW, fullH);
}
const N4_DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1]
];
// a small shadow falling to the bottom right of a feature
function groundShadow(ctx, cx, cy, rx, ry, a = 0.22) {
  ctx.fillStyle = `rgba(10,20,20,${a})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, 7);
  ctx.fill();
}
function drawTree(ctx, px, py, r, h, conifer) {
  groundShadow(ctx, px + r * 0.7, py + r * 0.55, r * 1.05, r * 0.45);
  ctx.fillStyle = '#5d4630';
  ctx.fillRect(px - r * 0.12, py, r * 0.24, r * 0.5);
  if (conifer) {
    const c = rgbOf('#2f6a45');
    for (let k = 0; k < 2; k++) {
      const top = py - r * (1.6 - k * 0.55),
        base = py + r * (0.15 - k * 0.45),
        w = r * (1 - k * 0.25);
      ctx.fillStyle = rgbStr(tintRGB(c, (h - 0.5) * 0.2));
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px + w, base);
      ctx.lineTo(px - w, base);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px - w, base);
      ctx.lineTo(px - w * 0.1, base);
      ctx.fill();
    }
    return;
  }
  const c = tintRGB(rgbOf('#3d7a3c'), (h - 0.5) * 0.25);
  ctx.fillStyle = rgbStr(tintRGB(c, -0.25));
  ctx.beginPath();
  ctx.arc(px, py - r * 0.35, r, 0, 7);
  ctx.fill();
  ctx.fillStyle = rgbStr(c);
  ctx.beginPath();
  ctx.arc(px - r * 0.18, py - r * 0.55, r * 0.78, 0, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,230,.2)';
  ctx.beginPath();
  ctx.arc(px - r * 0.38, py - r * 0.75, r * 0.34, 0, 7);
  ctx.fill();
}
// an extruded box: front face, a darker right side and a lit roof, with a shadow on the ground
function drawBox(ctx, px, py, w, h, d, col, roof) {
  ctx.fillStyle = 'rgba(10,20,20,.24)';
  ctx.beginPath();
  ctx.moveTo(px + w, py + h);
  ctx.lineTo(px + w + d, py + h - d);
  ctx.lineTo(px + w + d + h * 0.55, py + h - d + h * 0.3);
  ctx.lineTo(px + w * 0.4 + h * 0.55, py + h + h * 0.3);
  ctx.lineTo(px + w * 0.4, py + h);
  ctx.fill();
  ctx.fillStyle = rgbStr(col);
  ctx.fillRect(px, py, w, h);
  ctx.fillStyle = rgbStr(tintRGB(col, -0.32));
  ctx.beginPath();
  ctx.moveTo(px + w, py);
  ctx.lineTo(px + w + d, py - d);
  ctx.lineTo(px + w + d, py + h - d);
  ctx.lineTo(px + w, py + h);
  ctx.fill();
  ctx.fillStyle = rgbStr(roof || tintRGB(col, 0.25));
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px + d, py - d);
  ctx.lineTo(px + w + d, py - d);
  ctx.lineTo(px + w, py);
  ctx.fill();
}
// biomes cross into each other: a few trees, sand or grass from a neighbouring biome spill over the border
function drawSpill(ctx, city, t, s) {
  if (t.b || OPEN_WATER.includes(t.type) || CITY.includes(t.type) || t.type === 'mountain') return;
  const x = t.x * s,
    y = t.y * s,
    conifer = city.climate === 'northern';
  N4_DIRS.forEach(([dx, dy], k) => {
    const n = tileAt(city, t.x + dx, t.y + dy);
    if (!n || n.type === t.type || hash(t.x, t.y, 100 + k) > 0.7) return;
    // a point near the shared edge, inside this tile
    const along = 0.2 + hash(t.x, t.y, 110 + k) * 0.6,
      inset = 0.1 + hash(t.x, t.y, 120 + k) * 0.12,
      px = x + s * (dx === 0 ? along : dx > 0 ? 1 - inset : inset),
      py = y + s * (dy === 0 ? along : dy > 0 ? 1 - inset : inset + 0.12);
    if (n.type === 'forest' && t.type !== 'desert') drawTree(ctx, px, py, s * 0.1, hash(n.x, n.y, 1), conifer);
    else if (n.type === 'desert' || n.type === 'beach') {
      ctx.fillStyle = rgbStr(rgbOf(TERRAIN_COL[n.type]), 0.55);
      for (let i = 0; i < 4; i++)
        ctx.fillRect(
          px + (hash(t.x, i, k) - 0.5) * s * 0.3,
          py + (hash(i, t.y, k) - 0.5) * s * 0.3,
          s * 0.06,
          s * 0.05
        );
    } else if (n.type === 'plains' && (t.type === 'desert' || t.type === 'beach' || t.type === 'hills')) {
      ctx.strokeStyle = rgbStr(tintRGB(rgbOf(CLIMATES[city.climate].plains), -0.25), 0.7);
      ctx.lineWidth = Math.max(0.8, s * 0.025);
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const gx = px + (i - 1) * s * 0.06;
        ctx.moveTo(gx, py);
        ctx.lineTo(gx + (i - 1) * s * 0.025, py - s * 0.08);
      }
      ctx.stroke();
    }
  });
}
// how a plant shares a city tile in 2D: 'roof' (solar on a factory), 'corner' (a battery among homes or
// shops, drawn smaller in the bottom-right corner), or null (the plant takes the whole tile)
function plantMix2D(t) {
  const k = t.b && t.b.key;
  if (k === 'solar' && t.type === 'industrial') return 'roof';
  if (k === 'battery' && (t.type === 'residential' || t.type === 'commercial')) return 'corner';
  return null;
}
// where a plant's sprite goes in its tile (x, y = the tile's top-left corner in pixels)
function plantBox(b, x, y, s) {
  const t = typeof S !== 'undefined' && S.city ? tileAt(S.city, b.x, b.y) : null;
  return t && t.b === b && plantMix2D(t) === 'corner' ? [x + s * 0.46, y + s * 0.46, s * 0.56] : [x, y, s];
}
function drawFeature(ctx, city, t, s) {
  // a power plant stands here instead of the houses, trees or factory, except where the two combine:
  // solar panels on a factory roof, or a battery yard in the corner of a block of homes or shops
  const mixed = t.b && plantMix2D(t);
  if (t.b && !mixed) return;
  const x = t.x * s,
    y = t.y * s,
    h1 = hash(t.x, t.y, 1),
    h2 = hash(t.x, t.y, 2);
  switch (t.type) {
    case 'plains': {
      ctx.strokeStyle = rgbStr(tintRGB(rgbOf(CLIMATES[city.climate].plains), -0.22), 0.55);
      ctx.lineWidth = Math.max(0.8, s * 0.025);
      ctx.beginPath();
      for (let i = 0; i < 2; i++) {
        const gx = x + s * (0.2 + hash(t.x, t.y, 30 + i) * 0.6),
          gy = y + s * (0.3 + hash(t.y, t.x, 30 + i) * 0.6);
        ctx.moveTo(gx - s * 0.04, gy);
        ctx.lineTo(gx - s * 0.06, gy - s * 0.07);
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx, gy - s * 0.09);
        ctx.moveTo(gx + s * 0.04, gy);
        ctx.lineTo(gx + s * 0.06, gy - s * 0.07);
      }
      ctx.stroke();
      if (h2 < 0.22) {
        ctx.fillStyle = ['#f5e27a', '#f2f2f2', '#e98fb0'][Math.floor(h1 * 3)];
        ctx.beginPath();
        ctx.arc(x + s * (0.3 + h1 * 0.4), y + s * (0.3 + h2 * 1.5), Math.max(0.8, s * 0.035), 0, 7);
        ctx.fill();
      }
      break;
    }
    case 'forest': {
      const conifer = city.climate === 'northern',
        pts = [];
      for (let i = 0; i < 4; i++)
        pts.push([
          x + s * (0.18 + ((i * 0.37 + h1) % 1) * 0.64),
          y + s * (0.34 + ((i * 0.53 + h2) % 1) * 0.56),
          hash(t.x, t.y, 40 + i)
        ]);
      pts.sort((a, b) => a[1] - b[1]);
      for (const [px, py, h] of pts) drawTree(ctx, px, py, s * (0.13 + h * 0.05), h, conifer);
      break;
    }
    case 'mountain': {
      const c = tintRGB(rgbOf(TERRAIN_COL.mountain), (h1 - 0.5) * 0.12),
        px = x + s * (0.45 + h1 * 0.1),
        top = y - s * (0.2 + t.e * 0.15),
        base = y + s * 0.92,
        fx = x + s * (0.55 + h2 * 0.08);
      ctx.fillStyle = 'rgba(10,20,20,.25)';
      ctx.beginPath();
      ctx.moveTo(fx, base);
      ctx.lineTo(x + s * 1.06, base);
      ctx.lineTo(x + s * 1.3, base + s * 0.14);
      ctx.lineTo(fx + s * 0.2, base + s * 0.12);
      ctx.fill();
      ctx.fillStyle = rgbStr(tintRGB(c, 0.16));
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(x - s * 0.06, base);
      ctx.lineTo(fx, base);
      ctx.fill();
      ctx.fillStyle = rgbStr(tintRGB(c, -0.32));
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(fx, base);
      ctx.lineTo(x + s * 1.06, base);
      ctx.fill();
      if (t.e > 0.82 || city.climate === 'northern') {
        const k = 0.34;
        ctx.fillStyle = '#f4f6f3';
        ctx.beginPath();
        ctx.moveTo(px, top);
        ctx.lineTo(px + (x - s * 0.06 - px) * k, top + (base - top) * k);
        ctx.lineTo(px + (fx - px) * k * 0.8, top + (base - top) * k * 0.85);
        ctx.fill();
        ctx.fillStyle = '#c9d2d8';
        ctx.beginPath();
        ctx.moveTo(px, top);
        ctx.lineTo(px + (fx - px) * k * 0.8, top + (base - top) * k * 0.85);
        ctx.lineTo(px + (x + s * 1.06 - px) * k, top + (base - top) * k);
        ctx.fill();
      }
      break;
    }
    case 'hills': {
      for (let i = 0; i < 2; i++) {
        const cx = x + s * (0.32 + i * 0.36 + (h1 - 0.5) * 0.1),
          cy = y + s * (0.52 + i * 0.22 + (h2 - 0.5) * 0.1),
          rx = s * (0.3 - i * 0.05),
          ry = s * (0.2 - i * 0.03),
          c = rgbOf(TERRAIN_COL.hills);
        groundShadow(ctx, cx + rx * 0.25, cy + ry * 0.35, rx * 1.05, ry * 0.8, 0.2);
        ctx.fillStyle = rgbStr(tintRGB(c, -0.18));
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = rgbStr(tintRGB(c, 0.14));
        ctx.beginPath();
        ctx.ellipse(cx - rx * 0.22, cy, rx * 0.74, ry * 0.86, 0, Math.PI, 0);
        ctx.fill();
      }
      break;
    }
    case 'desert': {
      const cy = y + s * (0.45 + h1 * 0.25);
      ctx.fillStyle = 'rgba(150,105,40,.22)';
      ctx.beginPath();
      ctx.moveTo(x + s * 0.08, cy + s * 0.06);
      ctx.quadraticCurveTo(x + s * 0.5, cy - s * 0.2, x + s * 0.92, cy + s * 0.06);
      ctx.quadraticCurveTo(x + s * 0.6, cy + s * 0.02, x + s * 0.08, cy + s * 0.06);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,246,215,.45)';
      ctx.lineWidth = Math.max(0.8, s * 0.03);
      ctx.beginPath();
      ctx.moveTo(x + s * 0.08, cy + s * 0.06);
      ctx.quadraticCurveTo(x + s * 0.5, cy - s * 0.2, x + s * 0.92, cy + s * 0.06);
      ctx.stroke();
      break;
    }
    case 'hotspot': {
      const cx = x + s * 0.5,
        cy = y + s * 0.58;
      ctx.fillStyle = '#5e2d1b';
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.3, s * 0.18, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#c98a5c';
      ctx.beginPath();
      ctx.ellipse(cx - s * 0.02, cy - s * 0.03, s * 0.28, s * 0.14, 0, Math.PI, 0);
      ctx.fill();
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.16);
      g.addColorStop(0, '#ffd27a');
      g.addColorStop(0.6, '#f0782c');
      g.addColorStop(1, '#7a3a22');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.17, s * 0.09, 0, 0, 7);
      ctx.fill();
      break;
    }
    case 'residential': {
      // four little houses with walls, a shaded side and a pitched roof
      const order = [0, 1, 2, 3];
      for (const i of order) {
        if (mixed && i === 3) continue; // the battery yard takes this corner
        const w = s * 0.27,
          wall = s * 0.16,
          d = s * 0.07,
          px = x + s * (0.1 + (i % 2) * 0.45) + (hash(t.x, t.y, 20 + i) - 0.5) * s * 0.04,
          py = y + s * (0.3 + (i >> 1) * 0.42),
          wc = rgbOf(['#efe9dc', '#e6dccb', '#f3efe6'][(i + t.x) % 3]),
          rc = rgbOf(['#b4553c', '#8c5a46', '#6d7a8a'][(i + t.y) % 3]);
        drawBox(ctx, px, py, w, wall, d, wc, rc);
        // pitched roof over the box
        ctx.fillStyle = rgbStr(tintRGB(rc, 0.12));
        ctx.beginPath();
        ctx.moveTo(px - s * 0.02, py);
        ctx.lineTo(px + d * 0.5, py - d * 0.5 - s * 0.09);
        ctx.lineTo(px + w + d * 0.5, py - d * 0.5 - s * 0.09);
        ctx.lineTo(px + w + s * 0.02, py);
        ctx.fill();
        ctx.fillStyle = rgbStr(tintRGB(rc, -0.3));
        ctx.beginPath();
        ctx.moveTo(px + w + s * 0.02, py);
        ctx.lineTo(px + w + d * 0.5, py - d * 0.5 - s * 0.09);
        ctx.lineTo(px + w + d, py - d);
        ctx.fill();
        if (s >= 14) {
          ctx.fillStyle = 'rgba(60,70,80,.55)';
          ctx.fillRect(px + w * 0.14, py + wall * 0.3, w * 0.22, wall * 0.3);
          ctx.fillRect(px + w * 0.6, py + wall * 0.3, w * 0.22, wall * 0.3);
        }
      }
      break;
    }
    case 'commercial': {
      for (let i = 0; i < (mixed ? 2 : 3); i++) {
        const bw = s * 0.2,
          bh = s * (0.42 + hash(t.x, t.y, i + 3) * 0.38),
          d = s * 0.07,
          px = x + s * (0.06 + i * 0.29),
          py = y + s * 0.95 - bh,
          c = tintRGB(rgbOf('#6f8296'), (i - 1) * 0.12);
        drawBox(ctx, px, py, bw, bh, d, c);
        ctx.fillStyle = 'rgba(255,255,255,.3)';
        ctx.fillRect(px, py, bw * 0.22, bh);
        if (s >= 14) {
          ctx.fillStyle = 'rgba(200,230,255,.35)';
          for (let r = py + s * 0.06; r < py + bh - s * 0.06; r += s * 0.09)
            ctx.fillRect(px + bw * 0.32, r, bw * 0.56, Math.max(1, s * 0.025));
        }
      }
      break;
    }
    case 'industrial': {
      const px = x + s * 0.1,
        py = y + s * 0.42,
        w = s * 0.66,
        hgt = s * 0.4,
        d = s * 0.1,
        c = rgbOf('#8f8578');
      drawBox(ctx, px, py, w, hgt, d, c, tintRGB(c, 0.1));
      // saw-tooth roof
      ctx.fillStyle = '#6f665c';
      for (let i = 0; i < 3; i++) {
        const sx = px + (i * w) / 3;
        ctx.beginPath();
        ctx.moveTo(sx, py);
        ctx.lineTo(sx + d * 0.5, py - s * 0.16);
        ctx.lineTo(sx + w / 3, py);
        ctx.fill();
      }
      // chimney
      ctx.fillStyle = '#7d746a';
      ctx.fillRect(x + s * 0.8, y + s * 0.12, s * 0.09, s * 0.62);
      ctx.fillStyle = '#5c544b';
      ctx.fillRect(x + s * 0.86, y + s * 0.12, s * 0.03, s * 0.62);
      ctx.fillStyle = '#c74b3a';
      ctx.fillRect(x + s * 0.8, y + s * 0.16, s * 0.09, s * 0.04);
      break;
    }
  }
}

/* How much extra detail sprites animate: 0 Still, 1 Low, 2 Medium, 3 High. The game sets it from the
   animation-quality slider every frame; 2+ adds glints, lights and plant details, 3 adds the busiest effects. */
let spriteFx = 3;

/* Sprite for a producer centred in a tile box (x,y = top-left, s = size). p = output share 0..1, soc = battery share */
function drawSprite(ctx, key, x, y, s, time, p = 1, soc = 0.5, ghost = false) {
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.7;
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  ctx.beginPath();
  ctx.ellipse(x + s * 0.55, y + s * 0.86, s * 0.38, s * 0.1, 0, 0, 7);
  ctx.fill();
  const puff = (px, py, col, n, size) => {
    for (let i = 0; i < n; i++) {
      const k = (time * 0.5 + i / n) % 1;
      ctx.globalAlpha = (ghost ? 0.5 : 1) * (1 - k) * 0.75 * Math.min(1, p * 2 + 0.15);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(px + k * s * 0.25, py - k * s * 0.6, size * (0.6 + k), 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = ghost ? 0.7 : 1;
  };
  switch (key) {
    case 'solar': {
      for (let r = 0; r < 2; r++)
        for (let q = 0; q < 2; q++) {
          const px = x + s * (0.1 + q * 0.42),
            py = y + s * (0.2 + r * 0.34);
          ctx.fillStyle = '#9aa3ad';
          ctx.fillRect(px + s * 0.02, py + s * 0.24, s * 0.03, s * 0.08);
          ctx.fillStyle = '#1d3d6b';
          ctx.beginPath();
          ctx.moveTo(px, py + s * 0.26);
          ctx.lineTo(px + s * 0.08, py);
          ctx.lineTo(px + s * 0.4, py);
          ctx.lineTo(px + s * 0.34, py + s * 0.26);
          ctx.fill();
          ctx.strokeStyle = 'rgba(160,200,255,.55)';
          ctx.lineWidth = Math.max(0.6, s * 0.02);
          ctx.beginPath();
          ctx.moveTo(px + s * 0.04, py + s * 0.13);
          ctx.lineTo(px + s * 0.37, py + s * 0.13);
          ctx.moveTo(px + s * 0.21, py);
          ctx.lineTo(px + s * 0.17, py + s * 0.26);
          ctx.stroke();
          ctx.fillStyle = `rgba(255,240,180,${0.15 + 0.35 * p})`;
          ctx.beginPath();
          ctx.moveTo(px + s * 0.08, py);
          ctx.lineTo(px + s * 0.2, py);
          ctx.lineTo(px + s * 0.12, py + s * 0.12);
          ctx.fill();
        }
      break;
    }
    case 'wind':
    case 'offshore': {
      if (key === 'offshore') {
        ctx.fillStyle = '#e8c547';
        ctx.fillRect(x + s * 0.36, y + s * 0.76, s * 0.28, s * 0.08);
        ctx.strokeStyle = 'rgba(255,255,255,.6)';
        ctx.lineWidth = Math.max(1, s * 0.04);
        ctx.beginPath();
        ctx.moveTo(x + s * 0.2, y + s * 0.9);
        ctx.quadraticCurveTo(x + s * 0.3, y + s * 0.84, x + s * 0.4, y + s * 0.9);
        ctx.moveTo(x + s * 0.6, y + s * 0.9);
        ctx.quadraticCurveTo(x + s * 0.7, y + s * 0.84, x + s * 0.8, y + s * 0.9);
        ctx.stroke();
      }
      ctx.strokeStyle = '#f4f6f6';
      ctx.lineWidth = Math.max(1.2, s * 0.07);
      ctx.beginPath();
      ctx.moveTo(x + s * 0.5, y + s * 0.82);
      ctx.lineTo(x + s * 0.5, y + s * 0.3);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.15)';
      ctx.lineWidth = Math.max(0.6, s * 0.025);
      ctx.beginPath();
      ctx.moveTo(x + s * 0.52, y + s * 0.82);
      ctx.lineTo(x + s * 0.52, y + s * 0.32);
      ctx.stroke();
      const a = time * (1 + p * 9);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,.25)';
      ctx.lineWidth = Math.max(0.5, s * 0.015);
      for (let i = 0; i < 3; i++) {
        const ang = a + i * 2.094;
        ctx.save();
        ctx.translate(x + s * 0.5, y + s * 0.3);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(-s * 0.035, 0);
        ctx.lineTo(0, -s * 0.33);
        ctx.lineTo(s * 0.035, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#d9dede';
      ctx.beginPath();
      ctx.arc(x + s * 0.5, y + s * 0.3, s * 0.055, 0, 7);
      ctx.fill();
      break;
    }
    case 'hydro': {
      ctx.fillStyle = '#8e959a';
      ctx.beginPath();
      ctx.moveTo(x + s * 0.06, y + s * 0.3);
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.48, x + s * 0.94, y + s * 0.3);
      ctx.lineTo(x + s * 0.94, y + s * 0.52);
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.7, x + s * 0.06, y + s * 0.52);
      ctx.fill();
      ctx.fillStyle = '#c9cfd2';
      ctx.beginPath();
      ctx.moveTo(x + s * 0.06, y + s * 0.3);
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.48, x + s * 0.94, y + s * 0.3);
      ctx.lineTo(x + s * 0.94, y + s * 0.36);
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.54, x + s * 0.06, y + s * 0.36);
      ctx.fill();
      ctx.fillStyle = '#2f78ab';
      ctx.fillRect(x + s * 0.1, y + s * 0.06, s * 0.8, s * 0.2);
      if (p > 0.02) {
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        for (let i = 0; i < 5; i++) {
          const k = (time * 1.4 + i / 5) % 1;
          ctx.beginPath();
          ctx.arc(x + s * (0.35 + i * 0.07), y + s * (0.62 + k * 0.28), s * 0.035 * (1 - k * 0.5), 0, 7);
          ctx.fill();
        }
      }
      break;
    }
    case 'gas': {
      ctx.fillStyle = '#b9bcbf';
      ctx.fillRect(x + s * 0.12, y + s * 0.48, s * 0.5, s * 0.34);
      ctx.fillStyle = '#dfe2e4';
      ctx.fillRect(x + s * 0.12, y + s * 0.48, s * 0.5, s * 0.07);
      ctx.fillStyle = '#e0784a';
      ctx.fillRect(x + s * 0.16, y + s * 0.6, s * 0.12, s * 0.06);
      ctx.fillStyle = '#9ea2a6';
      ctx.fillRect(x + s * 0.66, y + s * 0.18, s * 0.1, s * 0.64);
      ctx.fillStyle = '#d46a3c';
      ctx.fillRect(x + s * 0.66, y + s * 0.2, s * 0.1, s * 0.04);
      ctx.fillStyle = '#8a9096';
      ctx.beginPath();
      ctx.arc(x + s * 0.42, y + s * 0.66, s * 0.08, 0, 7);
      ctx.fill();
      if (p > 0.02) puff(x + s * 0.71, y + s * 0.14, '#f2f2f2', 4, s * 0.06);
      break;
    }
    case 'coal': {
      ctx.fillStyle = '#5c5651';
      ctx.fillRect(x + s * 0.08, y + s * 0.5, s * 0.56, s * 0.32);
      ctx.fillStyle = '#7a736c';
      ctx.fillRect(x + s * 0.08, y + s * 0.5, s * 0.56, s * 0.06);
      ctx.fillStyle = '#2e2b28';
      ctx.beginPath();
      ctx.arc(x + s * 0.22, y + s * 0.86, s * 0.1, Math.PI, 0);
      ctx.fill();
      for (const sx of [0.68, 0.82]) {
        ctx.fillStyle = '#6b6560';
        ctx.fillRect(x + s * sx, y + s * 0.14, s * 0.09, s * 0.68);
        ctx.fillStyle = '#c74b3a';
        ctx.fillRect(x + s * sx, y + s * 0.18, s * 0.09, s * 0.04);
      }
      puff(x + s * 0.72, y + s * 0.1, '#5d5a57', 4, s * 0.08);
      puff(x + s * 0.86, y + s * 0.1, '#6e6a66', 4, s * 0.07);
      break;
    }
    case 'nuclear': {
      ctx.fillStyle = '#dcdfe0';
      ctx.beginPath();
      ctx.moveTo(x + s * 0.18, y + s * 0.86);
      ctx.quadraticCurveTo(x + s * 0.34, y + s * 0.5, x + s * 0.24, y + s * 0.22);
      ctx.lineTo(x + s * 0.6, y + s * 0.22);
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.5, x + s * 0.66, y + s * 0.86);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.12)';
      ctx.beginPath();
      ctx.moveTo(x + s * 0.46, y + s * 0.86);
      ctx.quadraticCurveTo(x + s * 0.44, y + s * 0.5, x + s * 0.52, y + s * 0.22);
      ctx.lineTo(x + s * 0.6, y + s * 0.22);
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.5, x + s * 0.66, y + s * 0.86);
      ctx.fill();
      ctx.fillStyle = '#b38ce6';
      ctx.fillRect(x + s * 0.27, y + s * 0.32, s * 0.3, s * 0.04);
      ctx.fillStyle = '#a8adb0';
      ctx.beginPath();
      ctx.arc(x + s * 0.8, y + s * 0.74, s * 0.13, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(x + s * 0.67, y + s * 0.74, s * 0.26, s * 0.1);
      puff(x + s * 0.42, y + s * 0.2, '#ffffff', 5, s * 0.1);
      break;
    }
    case 'geothermal': {
      ctx.fillStyle = '#d9d3c9';
      ctx.fillRect(x + s * 0.14, y + s * 0.5, s * 0.42, s * 0.32);
      ctx.fillStyle = '#d0603c';
      ctx.fillRect(x + s * 0.14, y + s * 0.5, s * 0.42, s * 0.06);
      ctx.strokeStyle = '#9aa0a4';
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      ctx.moveTo(x + s * 0.56, y + s * 0.66);
      ctx.lineTo(x + s * 0.78, y + s * 0.66);
      ctx.lineTo(x + s * 0.78, y + s * 0.84);
      ctx.stroke();
      ctx.fillStyle = '#b8bdc0';
      ctx.fillRect(x + s * 0.7, y + s * 0.36, s * 0.14, s * 0.24);
      puff(x + s * 0.77, y + s * 0.32, '#ffffff', 5, s * 0.07);
      break;
    }
    case 'biomass': {
      ctx.fillStyle = '#a5845a';
      ctx.fillRect(x + s * 0.1, y + s * 0.5, s * 0.46, s * 0.32);
      ctx.fillStyle = '#6f4f2c';
      ctx.beginPath();
      ctx.moveTo(x + s * 0.06, y + s * 0.52);
      ctx.lineTo(x + s * 0.33, y + s * 0.36);
      ctx.lineTo(x + s * 0.6, y + s * 0.52);
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#8b6a3e';
        ctx.beginPath();
        ctx.arc(x + s * (0.66 + i * 0.09), y + s * 0.8, s * 0.05, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#c9a675';
        ctx.beginPath();
        ctx.arc(x + s * (0.66 + i * 0.09), y + s * 0.8, s * 0.025, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#8a8580';
      ctx.fillRect(x + s * 0.62, y + s * 0.24, s * 0.08, s * 0.46);
      if (p > 0.02) puff(x + s * 0.66, y + s * 0.2, '#e7e2d8', 4, s * 0.06);
      break;
    }
    case 'battery': {
      for (let i = 0; i < 2; i++) {
        const py = y + s * (0.3 + i * 0.28);
        ctx.fillStyle = 'rgba(0,0,0,.18)';
        ctx.fillRect(x + s * 0.14, py + s * 0.04, s * 0.76, s * 0.2);
        ctx.fillStyle = '#f1f4f3';
        ctx.fillRect(x + s * 0.1, py, s * 0.76, s * 0.2);
        ctx.fillStyle = '#c9d1cf';
        for (let k = 1; k < 4; k++) ctx.fillRect(x + s * (0.1 + k * 0.19), py, s * 0.015, s * 0.2);
      }
      ctx.fillStyle = '#253238';
      ctx.fillRect(x + s * 0.1, y + s * 0.12, s * 0.76, s * 0.1);
      ctx.fillStyle = soc > 0.15 ? '#3fc07a' : '#e0584a';
      ctx.fillRect(x + s * 0.11, y + s * 0.13, s * 0.74 * Math.max(0.02, soc), s * 0.08);
      break;
    }
  }
  if (!ghost && time && spriteFx >= 2) drawSpriteFx(ctx, key, x, y, s, time, p, soc);
  ctx.restore();
}

/* Extra life on top of each producer at Medium and High animation quality. Every tile gets its own
   phase so a field of identical plants doesn't blink in lockstep. */
function drawSpriteFx(ctx, key, x, y, s, time, p, soc) {
  const ph = hash(Math.round(x / s), Math.round(y / s), 31),
    hi = spriteFx >= 3,
    lw = v => Math.max(0.6, s * v);
  // a small blinking light, e.g. an aviation beacon or a status LED
  const blink = (bx, by, col, rate, r = 0.035) => {
    const k = (time * rate + ph) % 1;
    if (k > 0.35) return;
    const a = Math.sin((k / 0.35) * Math.PI);
    ctx.globalAlpha = a * 0.35;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(bx, by, s * r * 3, 0, 7);
    ctx.fill();
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(bx, by, Math.max(1, s * r), 0, 7);
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  // a four-point twinkle star
  const star = (sx, sy, r, a) => {
    ctx.globalAlpha = a;
    ctx.fillStyle = '#fffbe8';
    ctx.beginPath();
    ctx.moveTo(sx, sy - r);
    ctx.quadraticCurveTo(sx, sy, sx + r, sy);
    ctx.quadraticCurveTo(sx, sy, sx, sy + r);
    ctx.quadraticCurveTo(sx, sy, sx - r, sy);
    ctx.quadraticCurveTo(sx, sy, sx, sy - r);
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  switch (key) {
    case 'solar': {
      if (p < 0.05) break;
      // a band of sunlight sweeps across each panel, then a sparkle flashes on its corner
      for (let r = 0; r < 2; r++)
        for (let q = 0; q < 2; q++) {
          const px = x + s * (0.1 + q * 0.42),
            py = y + s * (0.2 + r * 0.34),
            k = (time * 0.32 + ph + (q + r) * 0.09) % 1;
          if (k < 0.3) {
            const f = k / 0.3;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(px, py + s * 0.26);
            ctx.lineTo(px + s * 0.08, py);
            ctx.lineTo(px + s * 0.4, py);
            ctx.lineTo(px + s * 0.34, py + s * 0.26);
            ctx.clip();
            const bx = px - s * 0.15 + f * s * 0.6;
            ctx.globalAlpha = Math.min(1, p * 1.4) * Math.sin(f * Math.PI) * 0.75;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(bx, py + s * 0.26);
            ctx.lineTo(bx + s * 0.1, py);
            ctx.lineTo(bx + s * 0.16, py);
            ctx.lineTo(bx + s * 0.06, py + s * 0.26);
            ctx.fill();
            ctx.restore();
          }
          if (k > 0.24 && k < 0.36 && p > 0.3) {
            const f = (k - 0.24) / 0.12;
            star(px + s * 0.38, py + s * 0.02, s * 0.11 * Math.sin(f * Math.PI), Math.min(1, p * 1.2));
          }
        }
      break;
    }
    case 'wind':
    case 'offshore': {
      const hx = x + s * 0.5,
        hy = y + s * 0.3;
      // faint rotor disc: the blur of fast-turning blades
      if (p > 0.15) {
        ctx.globalAlpha = Math.min(0.16, p * 0.18);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(hx, hy, s * 0.33, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      // red aviation beacon on the nacelle
      blink(hx, hy - s * 0.06, '#ff3b30', 0.8, 0.028);
      if (hi && p > 0.25) {
        // gusts streaking past the tower
        ctx.strokeStyle = 'rgba(255,255,255,.55)';
        ctx.lineWidth = lw(0.022);
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const k = (time * (0.6 + p) + ph + i / 3) % 1,
            gy = y + s * (0.12 + i * 0.24 + hash(i, 1, Math.floor(time * (0.6 + p) + ph + i / 3)) * 0.1),
            gx = x - s * 0.2 + k * s * 1.4,
            len = s * 0.22 * Math.sin(k * Math.PI);
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + len, gy);
        }
        ctx.stroke();
      }
      if (key === 'offshore') {
        // swell rolling round the foundation
        ctx.strokeStyle = 'rgba(255,255,255,.7)';
        ctx.lineWidth = lw(0.03);
        ctx.beginPath();
        const bob = Math.sin(time * 2 + ph * 6) * s * 0.03;
        for (const sx of [0.18, 0.58]) {
          const ox = Math.sin(time * 0.9 + sx * 9) * s * 0.04;
          ctx.moveTo(x + s * sx + ox, y + s * 0.95 + bob);
          ctx.quadraticCurveTo(
            x + s * (sx + 0.1) + ox,
            y + s * 0.89 + bob,
            x + s * (sx + 0.2) + ox,
            y + s * 0.95 + bob
          );
        }
        ctx.stroke();
      }
      break;
    }
    case 'hydro': {
      // ripples crossing the reservoir behind the dam
      ctx.strokeStyle = 'rgba(255,255,255,.4)';
      ctx.lineWidth = lw(0.02);
      ctx.beginPath();
      for (let i = 0; i < 2; i++) {
        const k = (time * 0.25 + ph + i / 2) % 1,
          rx = x + s * (0.12 + k * 0.6),
          ry = y + s * (0.1 + i * 0.08);
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + s * 0.14, ry);
      }
      ctx.stroke();
      if (hi && p > 0.02) {
        // mist rising from the spillway
        for (let i = 0; i < 4; i++) {
          const k = (time * 0.7 + ph + i / 4) % 1;
          ctx.fillStyle = `rgba(235,245,255,${0.35 * (1 - k)})`;
          ctx.beginPath();
          ctx.arc(x + s * (0.4 + (hash(i, 2, 31) - 0.5) * 0.3), y + s * (0.9 - k * 0.2), s * (0.04 + k * 0.08), 0, 7);
          ctx.fill();
        }
      }
      break;
    }
    case 'gas': {
      blink(x + s * 0.71, y + s * 0.19, '#ff7a3c', 0.6, 0.025);
      if (p > 0.05) {
        // the turbine hall window glows with the load
        ctx.fillStyle = `rgba(255,190,90,${0.35 + 0.35 * p + 0.15 * Math.sin(time * 9 + ph * 7)})`;
        ctx.fillRect(x + s * 0.32, y + s * 0.6, s * 0.12, s * 0.06);
      }
      if (hi && p > 0.05) {
        // heat shimmer above the stack
        ctx.strokeStyle = 'rgba(255,255,255,.28)';
        ctx.lineWidth = lw(0.02);
        ctx.beginPath();
        for (let i = 0; i < 2; i++) {
          const k = (time * 0.9 + ph + i / 2) % 1,
            yy = y + s * (0.12 - k * 0.3);
          ctx.moveTo(x + s * 0.64, yy);
          ctx.quadraticCurveTo(x + s * 0.71, yy - s * 0.05 * Math.sin(time * 6 + i), x + s * 0.78, yy);
        }
        ctx.stroke();
      }
      break;
    }
    case 'coal': {
      // furnace mouth flickering orange
      const f = 0.55 + 0.3 * Math.sin(time * 11 + ph * 5) + 0.15 * Math.sin(time * 23);
      ctx.fillStyle = `rgba(255,${120 + 60 * f},40,${0.5 + 0.4 * f})`;
      ctx.beginPath();
      ctx.arc(x + s * 0.22, y + s * 0.86, s * 0.07, Math.PI, 0);
      ctx.fill();
      blink(x + s * 0.725, y + s * 0.16, '#ff3b30', 0.7, 0.022);
      if (hi) {
        // coal wagons trundling in on the conveyor
        ctx.strokeStyle = '#4a4541';
        ctx.lineWidth = lw(0.03);
        ctx.beginPath();
        ctx.moveTo(x + s * 0.02, y + s * 0.62);
        ctx.lineTo(x + s * 0.08, y + s * 0.58);
        ctx.stroke();
        ctx.fillStyle = '#1e1c1a';
        for (let i = 0; i < 3; i++) {
          const k = (time * 0.4 + i / 3) % 1;
          ctx.fillRect(x - s * 0.06 + k * s * 0.14, y + s * (0.6 - k * 0.04) - s * 0.03, s * 0.04, s * 0.03);
        }
      }
      break;
    }
    case 'nuclear': {
      // the band round the cooling tower pulses
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(time * 2 + ph * 6);
      ctx.fillStyle = '#d7bcff';
      ctx.fillRect(x + s * 0.27, y + s * 0.32, s * 0.3, s * 0.04);
      ctx.globalAlpha = 1;
      blink(x + s * 0.8, y + s * 0.62, '#7bf0ff', 0.5, 0.025);
      if (hi && p > 0.05) {
        // extra plume billowing off the tower top
        for (let i = 0; i < 3; i++) {
          const k = (time * 0.22 + ph + i / 3) % 1;
          ctx.fillStyle = `rgba(255,255,255,${0.45 * (1 - k)})`;
          ctx.beginPath();
          ctx.arc(x + s * (0.42 + k * 0.35), y + s * (0.12 - k * 0.45), s * (0.08 + k * 0.16), 0, 7);
          ctx.fill();
        }
      }
      break;
    }
    case 'geothermal': {
      // a bubbling hot pool beside the plant
      ctx.fillStyle = '#5fb7c9';
      ctx.beginPath();
      ctx.ellipse(x + s * 0.24, y + s * 0.38, s * 0.12, s * 0.05, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      for (let i = 0; i < 3; i++) {
        const k = (time * 1.6 + ph + i / 3) % 1;
        ctx.beginPath();
        ctx.arc(x + s * (0.17 + i * 0.07), y + s * 0.38 - k * s * 0.03, s * 0.018 * (1 - k) + 0.4, 0, 7);
        ctx.fill();
      }
      if (hi) {
        // now and then a geyser shoots up from the pool
        const cyc = time / 6 + ph,
          k = (cyc - Math.floor(cyc)) / 0.25;
        if (k < 1) {
          const hgt = s * 0.45 * Math.sin(k * Math.PI);
          ctx.fillStyle = 'rgba(240,250,255,.85)';
          ctx.beginPath();
          ctx.moveTo(x + s * 0.2, y + s * 0.38);
          ctx.quadraticCurveTo(x + s * 0.24, y + s * 0.38 - hgt * 1.2, x + s * 0.28, y + s * 0.38);
          ctx.fill();
          ctx.fillStyle = `rgba(255,255,255,${0.5 * (1 - k)})`;
          ctx.beginPath();
          ctx.arc(x + s * 0.24, y + s * 0.38 - hgt, s * (0.05 + k * 0.08), 0, 7);
          ctx.fill();
        }
      }
      break;
    }
    case 'biomass': {
      if (p > 0.02) {
        const f = 0.6 + 0.4 * Math.sin(time * 13 + ph * 9);
        ctx.fillStyle = `rgba(255,${130 + 70 * f},50,${0.6 + 0.3 * f})`;
        ctx.fillRect(x + s * 0.27, y + s * 0.66, s * 0.1, s * 0.16);
      }
      if (hi && p > 0.02) {
        // embers drifting up from the chimney
        for (let i = 0; i < 4; i++) {
          const k = (time * 0.8 + ph + i / 4) % 1;
          ctx.fillStyle = `rgba(255,${150 + 80 * (1 - k)},60,${1 - k})`;
          ctx.fillRect(
            x + s * (0.66 + Math.sin(time * 3 + i) * 0.05),
            y + s * (0.2 - k * 0.35),
            Math.max(1, s * 0.03),
            Math.max(1, s * 0.03)
          );
        }
      }
      break;
    }
    case 'battery': {
      // energy shimmering along the charge bar, and a status light
      const w = s * 0.74 * Math.max(0.02, soc),
        k = (time * 0.7 + ph) % 1;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + s * 0.11, y + s * 0.13, w, s * 0.08);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fillRect(x + s * 0.11 + k * w - s * 0.06, y + s * 0.13, s * 0.06, s * 0.08);
      ctx.restore();
      for (let i = 0; i < 2; i++)
        blink(x + s * 0.8, y + s * (0.34 + i * 0.28), soc > 0.15 ? '#3fe08a' : '#ff5a4a', 0.9, 0.02);
      break;
    }
  }
}
