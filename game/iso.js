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

/* ---------- 3D power plants ----------
   Each producer is a little block model standing on its tile, lit from the top left like the rest of the
   diorama. (cx, cy) is the middle of the tile top, k the tile width, p the plant's output share (0..1),
   soc the battery's charge share. Moving parts follow the Animations slider: at Still, time is 0. */
function isoPuffs(g, x, y, k, time, col, p, fx, size = 0.07) {
  const n = fx <= 1 ? 2 : 4;
  for (let i = 0; i < n; i++) {
    const kk = (time * 0.5 + i / n) % 1;
    g.globalAlpha = (1 - kk) * 0.7 * Math.min(1, p * 2 + 0.15) * (g.baseAlpha || 1);
    g.fillStyle = col;
    g.beginPath();
    g.arc(x + kk * k * 0.2, y - kk * k * 0.55, k * size * (0.6 + kk), 0, 7);
    g.fill();
  }
  g.globalAlpha = g.baseAlpha || 1;
}
function drawPlant3D(g, key, cx, cy, k, time, p = 1, soc = 0.5, fx = 3, on = '') {
  // on a city tile the plant becomes part of the neighbourhood instead of standing in an empty lot
  const mix = isoMixed(g, key, cx, cy, k, soc, on);
  if (mix === true) return;
  const onRoof = typeof mix === 'number';
  if (onRoof) cy = mix;
  const at = (a, b) => [cx + (a - b) * k * 0.5, cy + (a + b) * k * 0.25],
    C = rgbOf;
  // a soft shadow under every plant (not on a roof)
  if (!onRoof) {
    g.fillStyle = 'rgba(10,20,20,.25)';
    g.beginPath();
    g.ellipse(cx + k * 0.06, cy + k * 0.04, k * 0.4, k * 0.17, 0, 0, 7);
    g.fill();
  }
  switch (key) {
    case 'solar': {
      for (const [a, b] of [
        [-0.2, -0.2],
        [0.2, -0.2],
        [-0.2, 0.2],
        [0.2, 0.2]
      ]) {
        const [px, py] = at(a, b);
        isoBlock(g, px, py, k, 0.05, 0.06, C('#9aa3ad'));
        // the panel: a dark blue slab tilted towards the sun
        const hw = k * 0.17,
          hh = k * 0.085,
          top = py - k * 0.06;
        g.fillStyle = '#1d3d6b';
        g.beginPath();
        g.moveTo(px - hw, top);
        g.lineTo(px, top - hh - k * 0.05);
        g.lineTo(px + hw, top - k * 0.05);
        g.lineTo(px, top + hh);
        g.closePath();
        g.fill();
        g.fillStyle = `rgba(160,200,255,${0.25 + 0.3 * p})`;
        g.beginPath();
        g.moveTo(px - hw, top);
        g.lineTo(px, top - hh - k * 0.05);
        g.lineTo(px - hw * 0.4, top - hh * 0.6 - k * 0.03);
        g.closePath();
        g.fill();
        if (fx >= 2 && p > 0.2) {
          const kk = (time * 0.4 + hash(Math.round(px), Math.round(py), 3)) % 1;
          if (kk < 0.15) {
            g.fillStyle = `rgba(255,255,230,${Math.sin((kk / 0.15) * Math.PI) * 0.8})`;
            g.beginPath();
            g.arc(px - hw * 0.3, top - hh * 0.4, k * 0.04, 0, 7);
            g.fill();
          }
        }
      }
      break;
    }
    case 'wind':
    case 'offshore': {
      if (key === 'offshore') isoBlock(g, cx, cy, k, 0.3, 0.08, C('#e8c547'));
      const base = key === 'offshore' ? cy - k * 0.08 : cy,
        h = 0.95;
      isoBlock(g, cx, base, k, 0.08, h, C('#eef1f1'));
      const hx = cx,
        hy = base - h * k;
      isoBlock(g, hx + k * 0.02, hy + k * 0.03, k, 0.14, 0.07, C('#d9dede'));
      const a = time * (1 + p * 9);
      g.fillStyle = '#ffffff';
      g.strokeStyle = 'rgba(0,0,0,.25)';
      g.lineWidth = Math.max(0.5, k * 0.012);
      for (let i = 0; i < 3; i++) {
        const ang = a + i * 2.094;
        g.save();
        g.translate(hx - k * 0.04, hy - k * 0.02);
        g.rotate(ang);
        g.beginPath();
        g.moveTo(-k * 0.025, 0);
        g.lineTo(0, -k * 0.42);
        g.lineTo(k * 0.025, 0);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      }
      if (fx >= 2 && Math.floor(time * 1.2) % 2 === 0) {
        g.fillStyle = '#ff3b30';
        g.beginPath();
        g.arc(hx + k * 0.04, hy - k * 0.03, Math.max(1, k * 0.018), 0, 7);
        g.fill();
      }
      break;
    }
    case 'hydro': {
      // the reservoir behind, the concrete dam wall in front, white water below
      isoBlock(g, ...at(-0.15, -0.15), k, 0.6, 0.22, C('#2f78ab'), C('#3b8fc4'));
      isoBlock(g, ...at(0.1, 0.1), k, 0.82, 0.3, C('#a4abb0'), C('#c9cfd2'));
      if (p > 0.02) {
        g.fillStyle = 'rgba(255,255,255,.85)';
        for (let i = 0; i < (fx <= 1 ? 3 : 6); i++) {
          const kk = (time * 1.4 + i / 6) % 1,
            [px, py] = at(0.3, 0.3);
          g.beginPath();
          g.arc(px - k * 0.12 + i * k * 0.04, py - k * 0.2 + kk * k * 0.22, k * 0.03 * (1 - kk * 0.5), 0, 7);
          g.fill();
        }
      }
      break;
    }
    case 'gas': {
      isoBlock(g, ...at(-0.08, 0.08), k, 0.6, 0.24, C('#c4c8cb'), C('#dfe2e4'));
      const [sx, sy] = at(0.25, -0.22);
      isoBlock(g, sx, sy, k, 0.12, 0.7, C('#9ea2a6'), C('#5c6064'));
      g.fillStyle = '#d46a3c';
      g.fillRect(sx - k * 0.06, sy - k * 0.62, k * 0.06, k * 0.04);
      if (p > 0.02) isoPuffs(g, sx, sy - k * 0.74, k, time, '#f2f2f2', p, fx);
      break;
    }
    case 'coal': {
      const [mx, my] = at(-0.25, 0.25);
      g.fillStyle = '#2e2b28';
      g.beginPath();
      g.ellipse(mx, my, k * 0.16, k * 0.08, 0, Math.PI, 0);
      g.lineTo(mx + k * 0.16, my);
      g.fill();
      isoBlock(g, ...at(0, -0.05), k, 0.56, 0.22, C('#5c5651'), C('#7a736c'));
      for (const [a, b] of [
        [0.18, -0.3],
        [0.32, -0.12]
      ]) {
        const [sx, sy] = at(a, b);
        isoBlock(g, sx, sy, k, 0.11, 0.8, C('#6b6560'), C('#2e2b28'));
        g.fillStyle = '#c74b3a';
        g.fillRect(sx - k * 0.055, sy - k * 0.7, k * 0.055, k * 0.04);
        isoPuffs(g, sx, sy - k * 0.84, k, time, '#5d5a57', p, fx, 0.09);
      }
      break;
    }
    case 'nuclear': {
      // a cooling tower (a curved, waisted cylinder) and a domed reactor
      const [tx, ty] = at(-0.12, -0.12),
        r0 = k * 0.24,
        r1 = k * 0.15,
        r2 = k * 0.18,
        hgt = k * 0.75;
      const body = g.createLinearGradient(tx - r0, 0, tx + r0, 0);
      body.addColorStop(0, '#f1f2ef');
      body.addColorStop(0.55, '#cfd2cd');
      body.addColorStop(1, '#9ea29c');
      g.fillStyle = body;
      g.beginPath();
      g.moveTo(tx - r0, ty);
      g.quadraticCurveTo(tx - r1 * 0.85, ty - hgt * 0.6, tx - r2, ty - hgt);
      g.lineTo(tx + r2, ty - hgt);
      g.quadraticCurveTo(tx + r1 * 0.85, ty - hgt * 0.6, tx + r0, ty);
      g.ellipse(tx, ty, r0, r0 * 0.45, 0, 0, Math.PI);
      g.fill();
      g.fillStyle = '#6f736e';
      g.beginPath();
      g.ellipse(tx, ty - hgt, r2, r2 * 0.4, 0, 0, 7);
      g.fill();
      const [rx, ry] = at(0.25, 0.22);
      isoBlock(g, rx, ry, k, 0.3, 0.14, C('#d8dbd6'));
      g.fillStyle = '#e9ebe7';
      g.beginPath();
      g.arc(rx, ry - k * 0.18, k * 0.1, Math.PI, 0);
      g.fill();
      g.fillStyle = 'rgba(0,0,0,.15)';
      g.beginPath();
      g.arc(rx, ry - k * 0.18, k * 0.1, -Math.PI / 2, 0);
      g.lineTo(rx, ry - k * 0.18);
      g.fill();
      if (p > 0.02) isoPuffs(g, tx, ty - hgt - k * 0.04, k, time, '#ffffff', p, fx, 0.13);
      break;
    }
    case 'biomass': {
      isoBlock(g, ...at(-0.1, 0.05), k, 0.52, 0.2, C('#8a6f4a'), C('#5f8a3c'));
      // a round silo and a stack
      const [sx, sy] = at(0.22, 0.2);
      g.fillStyle = '#c9b98f';
      g.fillRect(sx - k * 0.08, sy - k * 0.34, k * 0.16, k * 0.34);
      g.fillStyle = '#a8986f';
      g.fillRect(sx, sy - k * 0.34, k * 0.08, k * 0.34);
      g.fillStyle = '#e2d4ab';
      g.beginPath();
      g.ellipse(sx, sy - k * 0.34, k * 0.08, k * 0.035, 0, 0, 7);
      g.fill();
      const [tx, ty] = at(0.15, -0.3);
      isoBlock(g, tx, ty, k, 0.09, 0.6, C('#7d746a'), C('#3a3430'));
      if (p > 0.02) isoPuffs(g, tx, ty - k * 0.64, k, time, '#d8d2c2', p, fx);
      break;
    }
    case 'geothermal': {
      isoBlock(g, ...at(0.1, 0.1), k, 0.46, 0.2, C('#b9bfc2'), C('#d7dcde'));
      // pipes from the wells
      g.strokeStyle = '#8e959a';
      g.lineWidth = Math.max(1, k * 0.04);
      g.beginPath();
      const [w1x, w1y] = at(-0.3, -0.25),
        [hx, hy] = at(0.05, 0.05);
      g.moveTo(w1x, w1y - k * 0.06);
      g.lineTo(hx, hy - k * 0.1);
      g.stroke();
      isoBlock(g, w1x, w1y, k, 0.12, 0.1, C('#7a3a22'), C('#f08a3c'));
      if (p > 0.02) {
        isoPuffs(g, w1x, w1y - k * 0.12, k, time, '#ffffff', p, fx, 0.1);
        isoPuffs(g, hx + k * 0.1, hy - k * 0.25, k, time + 0.4, '#f4f4f4', p, fx, 0.08);
      }
      break;
    }
    case 'battery': {
      for (const [a, b] of [
        [-0.22, -0.05],
        [0, 0.08],
        [0.22, 0.21]
      ]) {
        const [px, py] = at(a - 0.05, b - 0.1);
        isoBlock(g, px, py, k, 0.3, 0.2, C('#e3e7ea'), C('#f4f6f7'));
        // charge level on the side
        g.fillStyle = soc > 0.15 ? '#3fbf7f' : '#d9473a';
        g.fillRect(px - k * 0.13, py - k * 0.03 - k * 0.14 * soc, k * 0.03, k * 0.14 * soc);
      }
      break;
    }
    default:
      drawSprite(g, key, cx - k * 0.42, cy - k * 0.72, k * 0.85, time, p, soc);
  }
}

// Plants that can be built on city tiles blend in with what was there:
//   solar on a factory: panels cover the factory roof;
//   batteries among homes, shops or factories: containers in the yard beside the remaining buildings;
//   gas, coal or nuclear on industry: the plant joins the factory estate, with a warehouse kept at the back.
// Returns true when it drew the whole plant, a new base height when the plant sits on a roof, or nothing.
function isoMixed(g, key, cx, cy, k, soc, on) {
  const at = (a, b) => [cx + (a - b) * k * 0.5, cy + (a + b) * k * 0.25],
    C = rgbOf;
  if (!CITY.includes(on)) return null;
  const containers = spots =>
    spots.forEach(([a, b]) => {
      const [px, py] = at(a, b);
      isoBlock(g, px, py, k, 0.26, 0.16, C('#e3e7ea'), C('#f4f6f7'));
      g.fillStyle = soc > 0.15 ? '#3fbf7f' : '#d9473a';
      g.fillRect(px - k * 0.11, py - k * 0.02 - k * 0.11 * soc, k * 0.025, k * 0.11 * soc);
    });
  if (key === 'battery') {
    if (on === 'residential') {
      for (const [a, b, i] of [
        [-0.22, -0.2, 0],
        [0.2, -0.22, 1]
      ]) {
        const [px, py] = at(a, b),
          roof = C(['#b4553c', '#8c5a46'][i]);
        isoBlock(g, px, py, k, 0.32, 0.12, C('#efe9dc'));
        isoRoof(g, px, py, k, 0.32, 0.12, 0.1, roof);
      }
      containers([
        [-0.12, 0.2],
        [0.22, 0.16]
      ]);
    } else if (on === 'commercial') {
      const [px, py] = at(-0.18, -0.18),
        col = C('#6f8296');
      isoBlock(g, px, py, k, 0.4, 0.62, col, tintRGB(col, 0.3));
      containers([
        [-0.1, 0.24],
        [0.24, 0.12]
      ]);
    } else {
      isoBlock(g, ...at(-0.15, -0.2), k, 0.5, 0.18, C('#8f8578'), C('#7c7368'));
      containers([
        [-0.12, 0.24],
        [0.24, 0.12]
      ]);
    }
    return true;
  }
  if (on !== 'industrial') return null;
  if (key === 'solar') {
    // the factory stays, and the panels go on its roof
    const [px, py] = at(0, 0.05);
    isoBlock(g, px, py, k, 0.86, 0.16, C('#8f8578'), C('#7c7368'));
    return cy - k * 0.16;
  }
  // heavy plants join the estate: a warehouse at the back corner
  isoBlock(g, ...at(-0.32, -0.32), k, 0.28, 0.16, C('#8f8578'), C('#7c7368'));
  return null;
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
  VIEW.tops = blended;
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
    if (S.layer === 'none' && !t.b) isoDecor(g, city, t, cx, ty + cs * 0.25, cs);
  }
  // a thin dark edge round the bottom of the diorama
  VIEW.sig = isoSig();
}
// the animation slider also sets how sharp the 3D terrain is: Low and Still keep a smaller cache for slow devices
const isoMaxPx = () => (fxLevel() <= 1 ? 3e6 : 9e6);
const isoSig = () =>
  [cacheGen, VIEW.rot, S.layer, MAP_W, S.city.seed, canvas.width, canvas.height, fxLevel() <= 1].join('|');

// the tile at a rotated grid position
function isoTileAtUV(u, v) {
  switch (VIEW.rot) {
    case 1:
      return tileAt(S.city, v, MAP_H - 1 - u);
    case 2:
      return tileAt(S.city, MAP_W - 1 - u, MAP_H - 1 - v);
    case 3:
      return tileAt(S.city, MAP_W - 1 - v, u);
    default:
      return tileAt(S.city, u, v);
  }
}
// draw one tile's top layer and its blocks again, on screen, over whatever was drawn behind it
function isoRedrawTile(g, t, k, ox, oy) {
  const [u, v] = isoUV(t.x, t.y),
    lvl = isoLevel(t),
    cx = ((u - v) / 2) * k + ox,
    ty = ((u + v) / 4 - lvl * ISO_LZ) * k + oy,
    water = OPEN_WATER.includes(t.type) || t.type === 'river',
    groundTop = water ? lvl - 0.15 : lvl - 0.35,
    tc = (VIEW.tops && VIEW.tops[t.y * MAP_W + t.x]) || isoTopColor(t, CLIMATES[S.city.climate].plains);
  // Each side face shows only down to the top of the tile in front of it on that side: below that, the nearer
  // tile hides it. Clip to that outline and draw the full column, so the cliff reaches the lower ground exactly
  // instead of ending in a floating slab or painting over the nearer tiles.
  const hw = k / 2,
    hh = k / 4,
    nl = n => (n ? isoLevel(n) : ISO_BASE),
    dL = Math.max(0, lvl - nl(isoTileAtUV(u, v + 1))) * ISO_LZ * k,
    dR = Math.max(0, lvl - nl(isoTileAtUV(u + 1, v))) * ISO_LZ * k;
  g.save();
  g.beginPath();
  g.moveTo(cx, ty);
  g.lineTo(cx + hw, ty + hh);
  g.lineTo(cx + hw, ty + hh + dR);
  g.lineTo(cx, ty + hh * 2 + dR);
  g.lineTo(cx, ty + hh * 2 + dL);
  g.lineTo(cx - hw, ty + hh + dL);
  g.lineTo(cx - hw, ty + hh);
  g.closePath();
  g.clip();
  isoColumn(
    g,
    cx,
    ((u + v) / 4 - groundTop * ISO_LZ) * k + oy,
    k,
    ISO_BASE,
    groundTop,
    rgbOf('#6e5136'),
    t.e > 0.7 ? rgbOf('#5f5145') : rgbOf('#7a5a3c')
  );
  isoColumn(g, cx, ty, k, groundTop, lvl, tc, water ? rgbOf('#2f6f99') : tc);
  g.restore();
  if (!t.b) isoDecor(g, S.city, t, cx, ty + k * 0.25, k);
}

// which tiles stand in front of a plant, and the overlay of those that can be drawn once
function isoBuildFront(cam, fsig) {
  VIEW.frontSig = fsig;
  const plants = new Map(S.b.map(b => [b.x + ',' + b.y, b])),
    plain = new Set(['deep', 'shallow', 'lake', 'river', 'beach']),
    front = new Set(),
    uv = new Map(S.b.map(b => [b, isoUV(b.x, b.y)]));
  for (const b of S.b) {
    const [u, v] = uv.get(b),
      base = isoLevel(tileAt(S.city, b.x, b.y));
    for (let du = 0; du <= 2; du++)
      for (let dv = 0; dv <= 2; dv++) {
        if (!du && !dv) continue;
        const t = isoTileAtUV(u + du, v + dv);
        if (!t || front.has(t) || plants.has(t.x + ',' + t.y)) continue;
        // only tiles that stand up into the plant's picture: higher ground, or houses, trees and the like
        if (plain.has(t.type) && isoLevel(t) <= base + 0.01) continue;
        if (du + dv > 2 && t.type !== 'mountain' && t.type !== 'hills' && t.type !== 'commercial') continue;
        front.add(t);
      }
  }
  // a front tile with another plant close in front of it must be drawn in turn, not on top of everything
  VIEW.frontLive = [];
  const still = [];
  for (const t of front) {
    const [u, v] = isoUV(t.x, t.y);
    const behind = S.b.some(b => {
      const [bu, bv] = uv.get(b);
      return bu + bv > u + v && Math.abs(bu - u) <= 4 && Math.abs(bv - v) <= 4;
    });
    (behind ? VIEW.frontLive : still).push(t);
  }
  still.sort((a, b) => {
    const [au, av] = isoUV(a.x, a.y),
      [bu, bv] = isoUV(b.x, b.y);
    return au + av - (bu + bv);
  });
  if (!still.length || !VIEW.cache) {
    VIEW.front = null;
    return;
  }
  const c = (VIEW.front = VIEW.front || document.createElement('canvas'));
  c.width = VIEW.cache.width;
  c.height = VIEW.cache.height;
  const g = c.getContext('2d'),
    cs = VIEW.cs;
  g.clearRect(0, 0, c.width, c.height);
  for (const t of still) isoRedrawTile(g, t, cs, -cam.B.x0 * cs, -cam.B.y0 * cs);
}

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

/* ---------- the 3D cursor ----------
   A glass box around the whole tile, from its surface up past whatever stands on it, so the cursor wraps
   the houses, trees or plant instead of floating flat through them. Back edges are faint, front edges bright. */
const PLANT_H = {
  wind: 1.15,
  offshore: 1.2,
  nuclear: 0.9,
  coal: 0.95,
  gas: 0.82,
  biomass: 0.7,
  hydro: 0.4,
  geothermal: 0.45
};
function isoContentHeight(t) {
  if (!t) return 0.05;
  if (t.b) return PLANT_H[t.b.key] || 0.35;
  return (
    { industrial: 0.55, commercial: 0.85, residential: 0.3, forest: 0.5, mountain: 0.72, hills: 0.12 }[t.type] || 0.06
  );
}
function isoCursor(c, cx, cy, k, h, r, g, b) {
  const hw = k / 2,
    hh = k / 4,
    d = h * k,
    L = [cx - hw, cy],
    R = [cx + hw, cy],
    T = [cx, cy - hh],
    B = [cx, cy + hh],
    up = ([x, y]) => [x, y - d],
    line = (a, z) => (c.moveTo(a[0], a[1]), c.lineTo(z[0], z[1]));
  // a soft glow on the tile's surface
  c.fillStyle = `rgba(${r},${g},${b},.22)`;
  c.beginPath();
  (c.moveTo(...T), c.lineTo(...R), c.lineTo(...B), c.lineTo(...L));
  c.closePath();
  c.fill();
  c.lineWidth = Math.max(1, k * 0.025);
  c.strokeStyle = `rgba(${r},${g},${b},.35)`;
  c.beginPath();
  (line(L, T), line(T, R), line(T, up(T))); // edges at the back
  c.stroke();
  // the box's two front faces, lightly tinted
  c.fillStyle = `rgba(${r},${g},${b},.08)`;
  c.beginPath();
  c.moveTo(...L);
  c.lineTo(...B);
  c.lineTo(...R);
  c.lineTo(...up(R));
  c.lineTo(...up(B));
  c.lineTo(...up(L));
  c.closePath();
  c.fill();
  c.lineWidth = Math.max(1.5, k * 0.04);
  c.strokeStyle = `rgba(${r},${g},${b},.95)`;
  c.beginPath();
  (line(L, B), line(B, R)); // front edges on the ground
  (line(L, up(L)), line(B, up(B)), line(R, up(R))); // the uprights
  (line(up(L), up(T)), line(up(T), up(R)), line(up(R), up(B)), line(up(B), up(L))); // the lid
  c.stroke();
}

/* Is a map point (tile units, corner origin) hidden from view by something tall in front of it? The terrain
   is one cached picture, so cars, people and animals are drawn over it; this keeps them from showing through
   office towers, mountains and big plants that stand between them and the camera. */
function isoLifeHidden(x, y) {
  const tx = Math.floor(x),
    ty = Math.floor(y),
    t = tileAt(S.city, tx, ty);
  if (!t) return true;
  const [u, v] = isoUV(tx, ty),
    [pu, pv] = isoUV(x - 0.5, y - 0.5),
    tall = n => n && (n.type === 'commercial' || n.type === 'mountain' || (n.b && (PLANT_H[n.b.key] || 0) > 0.6));
  // the back half of a tile of towers is behind its own towers
  if (t.type === 'commercial' && pu - u + (pv - v) < 0.1) return true;
  return tall(isoTileAtUV(u + 1, v)) || tall(isoTileAtUV(u, v + 1)) || tall(isoTileAtUV(u + 1, v + 1));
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
  isoScene(ms, time, fx, motion);
  if (VIEW.turn) isoTurnFrame(ms, motion);
}
function isoScene(ms, time, fx, motion) {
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
  // while the map turns, the scene is drawn on a clear canvas and then swung into place (isoTurnFrame)
  if (VIEW.turn) ctx.clearRect(0, 0, W, H);
  else isoSky(W, H);
  const f = k / VIEW.cs;
  ctx.drawImage(VIEW.cache, cam.B.x0 * k + cam.ox, cam.B.y0 * k + cam.oy, VIEW.cache.width * f, VIEW.cache.height * f);
  const P = (x, y, up = 0) => isoPt(x, y, cam, up);
  const s = k * 0.85; // size used for lines, dots and sprites
  // cars, people and animals, under the night shade and behind the plants
  drawLife(time, fx, k, (x, y) => P(x - 0.5, y - 0.5), S.city.forecast[S.day] || 'clear', isoLifeHidden);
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
  const drawOne = b => {
    const on = tileAt(S.city, b.x, b.y).type,
      d = TECH[b.key],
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
      ctx.baseAlpha = 0.5;
      drawPlant3D(ctx, b.key, x, y, k, time, 0, 0, fx, on);
      ctx.baseAlpha = 1;
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffd24a';
      ctx.font = `700 ${Math.max(9, s * 0.32)}px Chakra Petch, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(b.online - S.day + 'd', x, y - s * 0.2);
      return;
    }
    if (S.running && S.live && S.live.trips.includes(b.id)) {
      ctx.globalAlpha = ctx.baseAlpha = 0.45;
      drawPlant3D(ctx, b.key, x, y, k, time, 0, 0, fx, on);
      ctx.baseAlpha = 1;
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ff5a4a';
      ctx.lineWidth = Math.max(2, s * 0.1);
      ctx.beginPath();
      ctx.moveTo(x - s * 0.3, y - s * 0.5);
      ctx.lineTo(x + s * 0.3, y);
      ctx.moveTo(x + s * 0.3, y - s * 0.5);
      ctx.lineTo(x - s * 0.3, y);
      ctx.stroke();
      return;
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
      drawPlant3D(ctx, b.key, x, y, k, time, p, soc, fx, on);
      ctx.restore();
    } else drawPlant3D(ctx, b.key, x, y, k, time, p, soc, fx, on);
    if (S.selected === b) isoCursor(ctx, x, y, k, isoContentHeight(tileAt(S.city, b.x, b.y)), 255, 107, 44);
  };
  // tiles just in front of a plant are drawn again after it, so a plant never shows through the houses,
  // factories, trees or hills that stand in front of it (and a plant never sits inside a building: the
  // terrain leaves out the houses or factory on a tile once a plant is built there)
  // Tiles just in front of a plant are drawn again over it, so a plant never shows through the houses,
  // factories, trees or hills that stand in front of it. Those tiles don't change, so they are drawn once
  // into an overlay at the terrain's resolution; only a tile that is itself behind another plant nearby
  // has to be drawn in turn, every frame.
  const fsig = VIEW.sig + '|' + VIEW.cs + '|' + S.b.map(b => b.id + ':' + b.x + ',' + b.y).join(';');
  if (VIEW.frontSig !== fsig) isoBuildFront(cam, fsig);
  const items = S.b.map(b => {
    const [u, v] = isoUV(b.x, b.y);
    return { d: u + v, z: 0, b };
  });
  for (const t of VIEW.frontLive) {
    const [u, v] = isoUV(t.x, t.y);
    items.push({ d: u + v, z: 1, t });
  }
  items.sort((a, b) => a.d - b.d || a.z - b.z);
  for (const it of items) {
    if (it.b) drawOne(it.b);
    else if (S.layer === 'none') isoRedrawTile(ctx, it.t, k, cam.ox, cam.oy);
  }
  if (VIEW.front && S.layer === 'none')
    ctx.drawImage(
      VIEW.front,
      cam.B.x0 * k + cam.ox,
      cam.B.y0 * k + cam.oy,
      VIEW.front.width * f,
      VIEW.front.height * f
    );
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
    ctx.baseAlpha = 1 - kk;
    drawPlant3D(ctx, g.key, x, y, k, time, 0, 0, fx, tileAt(S.city, g.x, g.y)?.type);
    ctx.baseAlpha = 1;
    ctx.globalAlpha = 1;
  }
  drawLifeLights();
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
    // The box goes on a small layer of its own, and whatever stands in front of the tile is cut out of
    // that layer, so the box tucks behind houses, trees, hills and plants like a real object. Nothing on
    // the map itself is drawn again, so no tile can change as the cursor moves over it.
    const h = isoContentHeight(S.hover),
      pad = Math.ceil(Math.max(4, k * 0.08)),
      x0 = Math.floor(x - k / 2) - pad,
      y0 = Math.floor(y - k / 4 - h * k) - pad,
      w = Math.ceil(k) + pad * 2,
      hgt = Math.ceil(k / 2 + h * k) + pad * 2,
      L = VIEW.cursorLayer || (VIEW.cursorLayer = document.createElement('canvas'));
    if (L.width < w || L.height < hgt) {
      L.width = Math.max(L.width, w);
      L.height = Math.max(L.height, hgt);
    }
    const g = L.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, hgt);
    g.translate(-x0, -y0);
    isoCursor(g, x, y, k, h, 255, 255, 255);
    if (S.layer === 'none') {
      const [hu, hv] = isoUV(S.hover.x, S.hover.y),
        hide = [];
      for (let du = 0; du <= 3; du++)
        for (let dv = 0; dv <= 3; dv++) {
          if (!du && !dv) continue;
          const t = isoTileAtUV(hu + du, hv + dv);
          if (!t) continue;
          const rise = isoLevel(t) - isoLevel(S.hover);
          if (t.b || rise > 0.2 || (isoContentHeight(t) > 0.1 && du + dv <= 2)) hide.push(t);
        }
      g.globalCompositeOperation = 'destination-out';
      g.baseAlpha = 1;
      for (const t of hide) {
        if (t.b && t.b.online <= S.day) {
          const [px, py] = P(t.x, t.y);
          drawPlant3D(g, t.b.key, px, py, k, time, 0.6, 0.5, fx, t.type);
        }
        // a plant's tile still has its ground, which can stand higher than the hovered tile
        isoRedrawTile(g, t, k, cam.ox, cam.oy);
      }
      g.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(L, 0, 0, w, hgt, x0, y0, w, hgt);
    if (key && canPlace(S.city, key, S.hover).ok) {
      ctx.globalAlpha = ctx.baseAlpha = 0.7;
      drawPlant3D(ctx, key, x, y, k, time, 0.6, 0.5, fx, S.hover.type);
      ctx.globalAlpha = ctx.baseAlpha = 1;
    }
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
function isoSky(W, H) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1d4f6b');
  bg.addColorStop(1, '#0d2533');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
}
/* Turning the map. The view jumps a quarter turn in one step, but the eye sees a smooth swing: the last frame
   before the turn and the live frames after it are drawn flat, then each is swung round the middle of the
   screen. Spinning a flat iso picture round its centre means warping it by A·R(a)·A⁻¹, where A takes the
   ground grid to the screen (half a tile across, a quarter down) and R turns the grid by a. The old picture
   swings from 0 to a quarter turn and fades out; the new one swings in from a quarter turn back and fades in.
   Heights lean a little during the swing, which reads as motion; it lasts well under half a second. */
const ISO_TURN_MS = 420;
function isoRotate(dir) {
  if (VIEW.turn && VIEW.turn.from) VIEW.turn = null; // a second press finishes the first turn at once
  // Still quality or reduced motion: turn at once
  if (typeof fxLevel === 'function' && fxLevel() === 0) return isoTurnNow(dir);
  VIEW.turn = { dir, from: null, t0: 0 };
}
function isoTurnNow(dir) {
  // turn round the tile at the middle of the screen
  const mid = isoPick(...isoCanvasToClient(canvas.width / 2, canvas.height / 2)) || S.city.center;
  VIEW.rot = (VIEW.rot + dir + 4) % 4;
  VIEW.bounds = isoBounds();
  const [wx, wy] = isoWorld(mid.x, mid.y, isoLevel(mid));
  VIEW.cx = wx;
  VIEW.cy = wy + 0.25;
  isoClamp();
}
function isoTurnFrame(ms, motion) {
  const T = VIEW.turn,
    W = canvas.width,
    H = canvas.height;
  if (!T.from) {
    // the first frame: keep the view as it was, then turn
    T.from = document.createElement('canvas');
    T.from.width = W;
    T.from.height = H;
    T.from.getContext('2d').drawImage(canvas, 0, 0);
    T.now = document.createElement('canvas');
    T.t0 = ms;
    isoTurnNow(T.dir);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    isoSky(W, H);
    ctx.drawImage(T.from, 0, 0);
    return;
  }
  const e = Math.min(1, (ms - T.t0) / ISO_TURN_MS);
  if (e >= 1 || !motion || T.from.width !== W || T.from.height !== H) {
    // done: the scene already on the canvas is the turned view; put the sky behind it
    VIEW.turn = null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-over';
    isoSky(W, H);
    ctx.globalCompositeOperation = 'source-over';
    return;
  }
  if (T.now.width !== W || T.now.height !== H) {
    T.now.width = W;
    T.now.height = H;
  }
  const g = T.now.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.drawImage(canvas, 0, 0);
  const q = e < 0.5 ? 4 * e * e * e : 1 - (-2 * e + 2) ** 3 / 2, // ease in and out
    full = (T.dir * Math.PI) / 2,
    // A·R(a)·A⁻¹ with A = [[1/2,-1/2],[1/4,1/4]], turning round the middle of the screen
    warp = a => {
      const c = Math.cos(a),
        sn = Math.sin(a),
        m = [c, -2 * sn, sn / 2, c]; // in screen space: x' = c·x - 2s·y, y' = s/2·x + c·y
      return [m[0], m[2], m[1], m[3], W / 2 - m[0] * (W / 2) - m[1] * (H / 2), H / 2 - m[2] * (W / 2) - m[3] * (H / 2)];
    };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  isoSky(W, H);
  const fade = Math.min(1, Math.max(0, (q - 0.3) / 0.4));
  ctx.globalAlpha = 1 - fade;
  ctx.setTransform(...warp(full * q));
  ctx.drawImage(T.from, 0, 0);
  ctx.globalAlpha = fade;
  ctx.setTransform(...warp(full * (q - 1)));
  ctx.drawImage(T.now, 0, 0);
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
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
