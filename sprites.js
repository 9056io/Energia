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
  ctx.restore();
}
