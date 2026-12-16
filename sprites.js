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

function drawTerrain(ctx, city, s) {
  const plains = CLIMATES[city.climate].plains;
  for (const t of city.tiles) {
    const x = t.x * s,
      y = t.y * s,
      base = t.type === 'plains' ? plains : TERRAIN_COL[t.type];
    const river = t.type === 'river';
    ctx.fillStyle = shade(river ? plains : base, (t.e - 0.5) * 0.22 + (hash(t.x, t.y) - 0.5) * 0.06);
    ctx.fillRect(x, y, s + 1, s + 1);
    const h1 = hash(t.x, t.y, 1),
      h2 = hash(t.x, t.y, 2);
    switch (t.type) {
      case 'deep':
      case 'shallow':
      case 'lake':
        ctx.strokeStyle = 'rgba(255,255,255,.14)';
        ctx.lineWidth = Math.max(1, s * 0.05);
        ctx.beginPath();
        ctx.moveTo(x + s * (0.15 + h1 * 0.3), y + s * (0.35 + h2 * 0.3));
        ctx.quadraticCurveTo(
          x + s * (0.3 + h1 * 0.3),
          y + s * (0.25 + h2 * 0.3),
          x + s * (0.45 + h1 * 0.3),
          y + s * (0.35 + h2 * 0.3)
        );
        ctx.stroke();
        break;
      case 'forest':
        for (let i = 0; i < 3; i++) {
          const px = x + s * (0.2 + ((i * 0.33 + h1) % 1) * 0.6),
            py = y + s * (0.3 + ((i * 0.41 + h2) % 1) * 0.5);
          ctx.fillStyle = 'rgba(0,0,0,.18)';
          ctx.beginPath();
          ctx.ellipse(px + s * 0.04, py + s * 0.1, s * 0.15, s * 0.08, 0, 0, 7);
          ctx.fill();
          ctx.fillStyle = shade('#3d7a3c', (h1 - 0.5) * 0.2);
          ctx.beginPath();
          ctx.arc(px, py, s * 0.16, 0, 7);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.12)';
          ctx.beginPath();
          ctx.arc(px - s * 0.05, py - s * 0.05, s * 0.07, 0, 7);
          ctx.fill();
        }
        break;
      case 'mountain': {
        ctx.fillStyle = 'rgba(0,0,0,.22)';
        ctx.beginPath();
        ctx.moveTo(x + s * 0.5, y + s * 0.12);
        ctx.lineTo(x + s * 0.92, y + s * 0.88);
        ctx.lineTo(x + s * 0.5, y + s * 0.88);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.16)';
        ctx.beginPath();
        ctx.moveTo(x + s * 0.5, y + s * 0.12);
        ctx.lineTo(x + s * 0.08, y + s * 0.88);
        ctx.lineTo(x + s * 0.5, y + s * 0.88);
        ctx.fill();
        if (t.e > 0.9 || city.climate === 'northern') {
          ctx.fillStyle = '#f3f4f1';
          ctx.beginPath();
          ctx.moveTo(x + s * 0.5, y + s * 0.12);
          ctx.lineTo(x + s * 0.64, y + s * 0.38);
          ctx.lineTo(x + s * 0.36, y + s * 0.38);
          ctx.fill();
        }
        break;
      }
      case 'hills':
        ctx.strokeStyle = 'rgba(60,50,20,.3)';
        ctx.lineWidth = Math.max(1, s * 0.06);
        ctx.beginPath();
        ctx.arc(x + s * (0.35 + h1 * 0.2), y + s * 0.72, s * 0.26, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
        break;
      case 'desert':
        ctx.strokeStyle = 'rgba(150,110,40,.25)';
        ctx.lineWidth = Math.max(1, s * 0.05);
        ctx.beginPath();
        ctx.moveTo(x + s * 0.1, y + s * (0.5 + h1 * 0.3));
        ctx.quadraticCurveTo(x + s * 0.5, y + s * (0.3 + h1 * 0.3), x + s * 0.9, y + s * (0.5 + h1 * 0.3));
        ctx.stroke();
        break;
      case 'hotspot':
        ctx.fillStyle = '#7a3a22';
        ctx.beginPath();
        ctx.ellipse(x + s * 0.5, y + s * 0.55, s * 0.2, s * 0.12, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#f08a3c';
        ctx.beginPath();
        ctx.ellipse(x + s * 0.5, y + s * 0.55, s * 0.1, s * 0.06, 0, 0, 7);
        ctx.fill();
        break;
      case 'residential':
        for (let i = 0; i < 4; i++) {
          const px = x + s * (0.12 + (i % 2) * 0.44),
            py = y + s * (0.14 + (i >> 1) * 0.42);
          ctx.fillStyle = 'rgba(0,0,0,.15)';
          ctx.fillRect(px + s * 0.04, py + s * 0.06, s * 0.32, s * 0.28);
          ctx.fillStyle = ['#efe9dc', '#e6dccb', '#f3efe6'][(i + t.x) % 3];
          ctx.fillRect(px, py + s * 0.1, s * 0.3, s * 0.22);
          ctx.fillStyle = ['#b4553c', '#8c5a46', '#6d7a8a'][(i + t.y) % 3];
          ctx.beginPath();
          ctx.moveTo(px - s * 0.02, py + s * 0.11);
          ctx.lineTo(px + s * 0.15, py);
          ctx.lineTo(px + s * 0.32, py + s * 0.11);
          ctx.fill();
        }
        break;
      case 'commercial':
        for (let i = 0; i < 3; i++) {
          const bw = s * 0.24,
            bh = s * (0.45 + hash(t.x, t.y, i + 3) * 0.35),
            px = x + s * (0.08 + i * 0.3),
            py = y + s * 0.92 - bh;
          ctx.fillStyle = 'rgba(0,0,0,.2)';
          ctx.fillRect(px + s * 0.05, py + s * 0.04, bw, bh);
          ctx.fillStyle = shade('#6f8296', (i - 1) * 0.12);
          ctx.fillRect(px, py, bw, bh);
          ctx.fillStyle = 'rgba(255,255,255,.35)';
          ctx.fillRect(px, py, bw * 0.25, bh);
        }
        break;
      case 'industrial':
        ctx.fillStyle = 'rgba(0,0,0,.18)';
        ctx.fillRect(x + s * 0.14, y + s * 0.38, s * 0.78, s * 0.5);
        ctx.fillStyle = '#8f8578';
        ctx.fillRect(x + s * 0.1, y + s * 0.34, s * 0.76, s * 0.48);
        ctx.fillStyle = '#776d62';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(x + s * (0.1 + i * 0.253), y + s * 0.34);
          ctx.lineTo(x + s * (0.1 + i * 0.253), y + s * 0.2);
          ctx.lineTo(x + s * (0.35 + i * 0.253), y + s * 0.34);
          ctx.fill();
        }
        break;
    }
  }
  // rivers as connected strokes
  ctx.lineCap = 'round';
  ctx.strokeStyle = TERRAIN_COL.river;
  for (const t of city.tiles) {
    if (t.type !== 'river') continue;
    ctx.lineWidth = s * (0.28 + Math.min(0.2, (t.flow || 0) * 0.01));
    // follow the river's own course downstream; only the mouth reaches into open water
    const targets = t.next
      ? [tileAt(city, t.next.x, t.next.y)]
      : [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1]
        ]
          .map(([dx, dy]) => tileAt(city, t.x + dx, t.y + dy))
          .filter(n => n && ['shallow', 'deep', 'lake'].includes(n.type))
          .slice(0, 1);
    ctx.beginPath();
    ctx.arc(t.x * s + s / 2, t.y * s + s / 2, ctx.lineWidth / 2, 0, 7);
    ctx.fillStyle = TERRAIN_COL.river;
    ctx.fill();
    for (const n of targets) {
      if (!n) continue;
      ctx.beginPath();
      ctx.moveTo(t.x * s + s / 2, t.y * s + s / 2);
      ctx.lineTo(n.x * s + s / 2, n.y * s + s / 2);
      ctx.stroke();
    }
    if (t.x === 0 || t.y === 0 || t.x === MAP_W - 1 || t.y === MAP_H - 1) {
      ctx.beginPath();
      ctx.arc(t.x * s + s / 2, t.y * s + s / 2, ctx.lineWidth / 2, 0, 7);
      ctx.fillStyle = TERRAIN_COL.river;
      ctx.fill();
    }
  }
  // coastline foam
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.lineWidth = Math.max(1, s * 0.06);
  for (const t of city.tiles) {
    if (!['shallow', 'lake'].includes(t.type)) continue;
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1]
    ]) {
      const n = tileAt(city, t.x + dx, t.y + dy);
      if (n && !WATERS.includes(n.type)) {
        ctx.beginPath();
        const x = t.x * s,
          y = t.y * s;
        if (dx === 1) {
          ctx.moveTo(x + s, y);
          ctx.lineTo(x + s, y + s);
        }
        if (dx === -1) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + s);
        }
        if (dy === 1) {
          ctx.moveTo(x, y + s);
          ctx.lineTo(x + s, y + s);
        }
        if (dy === -1) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + s, y);
        }
        ctx.stroke();
      }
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
