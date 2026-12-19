/* ENERGIA: the Power Arcade, seven short energy minigames with medals and best scores.
 *
 * Each game is one object in AR_GAMES with init, update and draw functions and optional pointer and key
 * handlers. The shell below runs them on one canvas: it picks a landscape or portrait layout to suit the
 * screen, draws the score and timer, and shows the result with a real-world fact. The arcade is separate
 * from the main game: it never touches the city, the funds or the game's seeded random numbers.
 */
'use strict';
const AR_HD = '"Chakra Petch", ui-sans-serif, system-ui, sans-serif';
const AR_BD = 'Manrope, ui-sans-serif, system-ui, sans-serif';
const arRand = (a, b) => a + Math.random() * (b - a);
const arClamp = (v, a, b) => Math.max(a, Math.min(b, v));
const arPick = a => a[Math.floor(Math.random() * a.length)];
const arBump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
function arShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function arRR(c, x, y, w, h, r) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
}
function arTxt(c, s, x, y, size, color, align = 'center', weight = 700, font = AR_HD) {
  c.font = `${weight} ${size}px ${font}`;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(s, x, y);
}
// wraps text to maxW and returns the height it used
function arWrap(c, s, x, y, maxW, size, color, align = 'center', weight = 600, font = AR_BD) {
  c.font = `${weight} ${size}px ${font}`;
  const words = String(s).split(' '),
    lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (c.measureText(t).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  const lh = size * 1.3;
  lines.forEach((l, i) => arTxt(c, l, x, y + i * lh, size, color, align, weight, font));
  return lines.length * lh;
}
// an on-canvas button: drawn each frame, and its hit box is kept for the pointer handlers
function arBtn(g, c, id, x, y, w, h, label, col, on = false) {
  arRR(c, x, y, w, h, 12);
  c.fillStyle = on ? col : 'rgba(255,255,255,.08)';
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = col;
  c.stroke();
  arTxt(c, label, x + w / 2, y + h / 2, Math.min(20, h * 0.36), on ? '#08202c' : '#fff');
  g.btns.push({ id, x, y, w, h });
}
function arSky(c, W, H, top, bottom) {
  const gr = c.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, top);
  gr.addColorStop(1, bottom);
  c.fillStyle = gr;
  c.fillRect(0, 0, W, H);
}
// a short note that floats up and fades, such as "+10"
function arFloat(g, x, y, s, col = '#ffd24a') {
  g.floats.push({ x, y, s, col, t: 0 });
}
function arBolt(c, x, y, s, col) {
  c.save();
  c.translate(x, y);
  c.scale(s / 24, s / 24);
  c.beginPath();
  c.moveTo(13, 2);
  c.lineTo(4, 14);
  c.lineTo(10, 14);
  c.lineTo(9, 22);
  c.lineTo(18, 10);
  c.lineTo(12, 10);
  c.closePath();
  c.fillStyle = col;
  c.fill();
  c.restore();
}

/* ---------- 1. Frequency Keeper ---------- */
const AR_FREQ_EVENTS = [
  ['A factory shift starts', 120],
  ['Clouds cover the solar farm', 100],
  ['Kettles on at half-time', 140],
  ['A factory shuts down', -110],
  ['A gust speeds up the turbines', -100],
  ['Street lights switch on', 80]
];
const AR_FREQ = {
  id: 'freq',
  title: 'Frequency Keeper',
  tag: 'Balance the grid',
  color: '#ff6b2c',
  time: 45,
  medals: [380, 560, 720],
  blurb: 'Supply must match demand every second. Ramp the gas plant up and down to hold the grid at 50 Hz.',
  how: 'Drag up and down on the game (or hold ↑ and ↓) to set the gas plant’s output. Its orange line follows at a limited ramp rate, so plan ahead. Keep the needle in the green. If the frequency stays more than 1 Hz off for 3 seconds, the city blacks out.',
  learn:
    'Grids run at 50 Hz (60 Hz in the Americas). When demand outruns supply the frequency falls, and if it falls too far, protection relays cut customers off to save the rest of the grid. That is why every grid needs plants or batteries that can ramp quickly.',
  init(g) {
    g.D = g.P = g.T = 480;
    g.f = 50;
    g.hist = [];
    g.histT = 0;
    g.ev = null;
    g.evAmt = 0;
    g.nextEv = 5;
    g.off = 0;
    g.ph = arRand(0, 6);
  },
  update(g, dt) {
    if (g.keys.ArrowUp || g.keys.w) g.T += 280 * dt;
    if (g.keys.ArrowDown || g.keys.s) g.T -= 280 * dt;
    g.T = arClamp(g.T, 150, 850);
    const amp = 1 + g.t / 40,
      base =
        480 + 85 * amp * Math.sin(g.t * 0.31 + g.ph) + 40 * amp * Math.sin(g.t * 0.97 + 1.3) + 15 * Math.sin(g.t * 3.1);
    g.nextEv -= dt;
    if (g.nextEv <= 0) {
      const [label, mw] = arPick(AR_FREQ_EVENTS);
      g.ev = { label, mw: mw * (0.9 + g.t / 90), until: g.t + arRand(3, 5) };
      g.nextEv = Math.max(3, arRand(5, 8) - g.t / 15);
      sfx('event');
    }
    const want = g.ev && g.t < g.ev.until ? g.ev.mw : 0;
    g.evAmt += (want - g.evAmt) * Math.min(1, dt * 4);
    if (g.ev && g.t > g.ev.until + 1) g.ev = null;
    g.D = base + g.evAmt;
    g.P += arClamp(g.T - g.P, -170 * dt, 170 * dt); // a gas plant ramps at a limited rate
    g.f += (50 + (g.P - g.D) / 110 - g.f) * Math.min(1, dt * 2.5);
    const dev = Math.abs(g.f - 50);
    g.band = dev < 0.1 ? 'Perfect' : dev < 0.25 ? 'Good' : dev < 0.5 ? 'Shaky' : 'Danger';
    g.score += (dev < 0.1 ? 30 : dev < 0.25 ? 16 : dev < 0.5 ? 6 : 0) * dt;
    if (dev > 1) {
      g.off += dt;
      if (g.off >= 3) arEnd('Blackout! The frequency stayed too far from 50 Hz, so the relays tripped.');
    } else g.off = Math.max(0, g.off - dt * 2);
    g.histT += dt;
    if (g.histT >= 0.1) {
      g.histT = 0;
      g.hist.push([g.D, g.P]);
      if (g.hist.length > 120) g.hist.shift();
    }
  },
  area(g) {
    return g.portrait
      ? { x: 54, y: 64, w: g.W - 84, h: g.H * 0.42 }
      : { x: 54, y: 64, w: g.W * 0.58 - 30, h: g.H - 100 };
  },
  setT(g, y) {
    const a = this.area(g);
    g.T = arClamp(850 - ((y - a.y) / a.h) * 700, 150, 850);
  },
  down(g, x, y) {
    this.setT(g, y);
  },
  move(g, x, y, pressed) {
    if (pressed) this.setT(g, y);
  },
  draw(g, c) {
    const { W, H } = g,
      a = this.area(g),
      Y = mw => a.y + ((850 - mw) / 700) * a.h;
    arSky(c, W, H, '#0b2f42', '#061a26');
    arRR(c, a.x, a.y, a.w, a.h, 10);
    c.fillStyle = 'rgba(255,255,255,.04)';
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,.08)';
    c.lineWidth = 1;
    for (let mw = 200; mw <= 800; mw += 200) {
      c.beginPath();
      c.moveTo(a.x, Y(mw));
      c.lineTo(a.x + a.w, Y(mw));
      c.stroke();
      arTxt(c, mw, a.x - 6, Y(mw), 11, 'rgba(255,255,255,.5)', 'right', 600, AR_BD);
    }
    arTxt(c, 'MW', a.x - 6, a.y + 8, 11, 'rgba(255,255,255,.5)', 'right', 600, AR_BD);
    const n = 120,
      step = (a.w - 28) / n;
    for (const [k, col, wd] of [
      [0, '#e8f4f8', 3],
      [1, '#ff8a50', 4]
    ]) {
      c.beginPath();
      g.hist.forEach((p, i) => {
        const x = a.x + (n - g.hist.length + i) * step,
          y = Y(p[k]);
        i ? c.lineTo(x, y) : c.moveTo(x, y);
      });
      c.strokeStyle = col;
      c.lineWidth = wd;
      c.stroke();
    }
    // the player's target, a handle on the right edge
    const ty = Y(g.T),
      hx = a.x + a.w - 22;
    c.setLineDash([5, 5]);
    c.strokeStyle = 'rgba(255,138,80,.6)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(a.x, ty);
    c.lineTo(hx, ty);
    c.stroke();
    c.setLineDash([]);
    arRR(c, hx, ty - 14, 20, 28, 6);
    c.fillStyle = '#ff6b2c';
    c.fill();
    arTxt(c, '≡', hx + 10, ty, 16, '#fff');
    // legend
    const lx = a.x + 10,
      ly = a.y + a.h - 14;
    c.fillStyle = '#e8f4f8';
    c.fillRect(lx, ly - 2, 18, 4);
    arTxt(c, 'Demand', lx + 24, ly, 12, '#e8f4f8', 'left', 600, AR_BD);
    c.fillStyle = '#ff8a50';
    c.fillRect(lx + 90, ly - 2, 18, 4);
    arTxt(c, 'Your gas plant', lx + 114, ly, 12, '#ff8a50', 'left', 600, AR_BD);
    // the frequency gauge
    const r = g.portrait ? Math.min(120, W * 0.3) : Math.min(112, W * 0.15),
      gx = g.portrait ? W / 2 : W * 0.8 + 4,
      gy = g.portrait ? a.y + a.h + r + 36 : H * 0.5,
      ang = f => Math.PI + ((arClamp(f, 48, 52) - 48) / 4) * Math.PI;
    for (const [lo, hi, col] of [
      [48, 49, '#c63a2d'],
      [49, 49.5, '#e0a43a'],
      [49.5, 49.75, '#9ccf5a'],
      [49.75, 50.25, '#3fbf7f'],
      [50.25, 50.5, '#9ccf5a'],
      [50.5, 51, '#e0a43a'],
      [51, 52, '#c63a2d']
    ]) {
      c.beginPath();
      c.arc(gx, gy, r, ang(lo), ang(hi));
      c.strokeStyle = col;
      c.lineWidth = 18;
      c.stroke();
    }
    for (let f = 48; f <= 52; f++)
      arTxt(
        c,
        f,
        gx + Math.cos(ang(f)) * (r + 22),
        gy + Math.sin(ang(f)) * (r + 22),
        12,
        'rgba(255,255,255,.7)',
        'center',
        600,
        AR_BD
      );
    const na = ang(g.f);
    c.beginPath();
    c.moveTo(gx, gy);
    c.lineTo(gx + Math.cos(na) * (r - 6), gy + Math.sin(na) * (r - 6));
    c.strokeStyle = '#fff';
    c.lineWidth = 4;
    c.stroke();
    c.beginPath();
    c.arc(gx, gy, 8, 0, Math.PI * 2);
    c.fillStyle = '#fff';
    c.fill();
    const bandCol = { Perfect: '#3fbf7f', Good: '#9ccf5a', Shaky: '#e0a43a', Danger: '#ff6f61' }[g.band] || '#fff';
    arTxt(c, g.f.toFixed(2) + ' Hz', gx, gy + 34, 30, '#fff');
    arTxt(c, g.band || 'Ready', gx, gy + 64, 18, bandCol);
    if (g.off > 0.2) arTxt(c, `Blackout in ${Math.max(0, 3 - g.off).toFixed(1)} s`, gx, gy + 92, 18, '#ff6f61');
    if (g.ev && g.t < g.ev.until) {
      const s = `${g.ev.label}: demand ${g.ev.mw > 0 ? '+' : '−'}${Math.round(Math.abs(g.ev.mw))} MW`;
      c.font = `700 15px ${AR_HD}`;
      const w = c.measureText(s).width + 28;
      arRR(c, a.x + a.w / 2 - w / 2, a.y + 10, w, 30, 15);
      c.fillStyle = g.ev.mw > 0 ? 'rgba(198,58,45,.85)' : 'rgba(35,128,79,.85)';
      c.fill();
      arTxt(c, s, a.x + a.w / 2, a.y + 25, 15, '#fff');
    }
  }
};

/* ---------- 2. Sun Catcher ---------- */
const AR_SUN = {
  id: 'sun',
  title: 'Sun Catcher',
  tag: 'Solar power',
  color: '#f2b632',
  time: 40,
  medals: [500, 900, 1400],
  blurb: 'Slide the solar panel to catch falling sunlight. Clouds block it and smog makes your panel dirty.',
  how: 'Move the pointer or your finger left and right (or hold ← and →) to slide the panel. Catch sunbeams to charge, and keep a streak going for a bigger multiplier. Golden suns are worth 50. Dodge grey smog: it breaks your streak and dirties the panel for a moment.',
  learn:
    'Solar panels turn sunlight straight into electricity, but clouds can cut their output by more than half, and dust or smog on the glass lowers it too. That is why solar farms are cleaned regularly and why grids pair solar with storage and other producers.',
  init(g) {
    g.px = g.tx = g.W / 2;
    g.items = [];
    g.combo = 0;
    g.spawn = 0.4;
    g.dirty = 0;
    g.clouds = [0, 1, 2].map(i => ({
      x: arRand(0, g.W),
      y: 92 + i * 34 + arRand(-8, 8),
      w: arRand(110, 160),
      vx: arRand(25, 55) * (i % 2 ? -1 : 1)
    }));
  },
  mult: g => Math.min(4, 1 + Math.floor(g.combo / 5)),
  update(g, dt) {
    const pw = Math.max(80, g.W * 0.16);
    if (g.keys.ArrowLeft || g.keys.a) g.tx -= 560 * dt;
    if (g.keys.ArrowRight || g.keys.d) g.tx += 560 * dt;
    g.tx = arClamp(g.tx, pw / 2, g.W - pw / 2);
    g.px += (g.tx - g.px) * Math.min(1, dt * 16);
    g.dirty = Math.max(0, g.dirty - dt);
    g.spawn -= dt;
    if (g.spawn <= 0) {
      const r = Math.random(),
        type = r < 0.16 + g.t / 220 ? 'smog' : r > 0.965 ? 'gold' : 'sun';
      g.items.push({ x: arRand(24, g.W - 24), y: 50, vy: arRand(150, 230) * (1 + g.t / 45), type, gone: false });
      g.spawn = arRand(0.25, 0.48) / (1 + g.t / 60);
    }
    for (const cl of g.clouds) {
      cl.x += cl.vx * dt;
      if (cl.x > g.W + cl.w) cl.x = -cl.w;
      if (cl.x < -cl.w) cl.x = g.W + cl.w;
    }
    const py = g.H - 52;
    for (const it of g.items) {
      const prevY = it.y;
      it.y += it.vy * dt;
      if (it.type !== 'smog')
        for (const cl of g.clouds)
          if (prevY < cl.y && it.y >= cl.y && Math.abs(it.x - cl.x) < cl.w / 2) {
            it.gone = true;
            arFloat(g, it.x, cl.y, 'blocked', 'rgba(255,255,255,.7)');
          }
      if (!it.gone && it.y >= py - 8 && it.y <= py + 14 && Math.abs(it.x - g.px) < pw / 2 + 10) {
        it.gone = true;
        if (it.type === 'smog') {
          g.combo = 0;
          g.dirty = 1.6;
          g.score = Math.max(0, g.score - 25);
          arFloat(g, it.x, py - 20, '−25 smog', '#ff6f61');
          sfx('error');
        } else {
          const v = it.type === 'gold' ? 50 : (g.dirty > 0 ? 5 : 10) * this.mult(g);
          g.combo++;
          g.score += v;
          arFloat(g, it.x, py - 20, '+' + v);
          sfx(it.type === 'gold' ? 'coin' : 'tick');
        }
      }
      if (!it.gone && it.y > g.H + 10) {
        it.gone = true;
        if (it.type !== 'smog') g.combo = 0;
      }
    }
    g.items = g.items.filter(i => !i.gone);
  },
  point(g, x) {
    g.tx = x;
  },
  down(g, x) {
    g.tx = x;
  },
  move(g, x) {
    g.tx = x;
  },
  draw(g, c) {
    const { W, H } = g;
    arSky(c, W, H, '#4fa6d8', '#bfe6f5');
    const sg = c.createRadialGradient(W - 70, 70, 10, W - 70, 70, 90);
    sg.addColorStop(0, 'rgba(255,240,170,1)');
    sg.addColorStop(1, 'rgba(255,240,170,0)');
    c.fillStyle = sg;
    c.fillRect(W - 170, 0, 170, 170);
    c.fillStyle = '#7bb661';
    c.fillRect(0, H - 26, W, 26);
    for (const it of g.items) {
      if (it.type === 'smog') {
        c.fillStyle = 'rgba(80,80,90,.85)';
        for (const [dx, dy, r] of [
          [-8, 0, 10],
          [6, -3, 12],
          [2, 6, 9]
        ]) {
          c.beginPath();
          c.arc(it.x + dx, it.y + dy, r, 0, Math.PI * 2);
          c.fill();
        }
      } else {
        const big = it.type === 'gold',
          r = big ? 13 : 8;
        c.strokeStyle = big ? 'rgba(255,190,40,.5)' : 'rgba(255,230,120,.55)';
        c.lineWidth = r;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(it.x, it.y - 30);
        c.lineTo(it.x, it.y);
        c.stroke();
        c.beginPath();
        c.arc(it.x, it.y, r, 0, Math.PI * 2);
        c.fillStyle = big ? '#ffb020' : '#ffe066';
        c.fill();
      }
    }
    for (const cl of g.clouds) {
      c.fillStyle = 'rgba(255,255,255,.93)';
      for (const [dx, dy, r] of [
        [-0.32, 0.08, 0.2],
        [-0.08, -0.12, 0.28],
        [0.2, 0, 0.24],
        [0.38, 0.1, 0.14]
      ]) {
        c.beginPath();
        c.arc(cl.x + dx * cl.w, cl.y + dy * cl.w, r * cl.w, 0, Math.PI * 2);
        c.fill();
      }
    }
    const pw = Math.max(80, W * 0.16),
      py = H - 52;
    c.fillStyle = '#56636b';
    c.fillRect(g.px - 4, py + 8, 8, 24);
    c.save();
    c.translate(g.px, py);
    c.transform(1, 0, -0.15, 1, 0, 0);
    arRR(c, -pw / 2, -8, pw, 18, 4);
    c.fillStyle = g.dirty > 0 ? '#5d6670' : '#1f4f8c';
    c.fill();
    c.strokeStyle = '#d9e6ee';
    c.lineWidth = 2;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.35)';
    c.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      c.beginPath();
      c.moveTo(-pw / 2 + (pw / 6) * i, -8);
      c.lineTo(-pw / 2 + (pw / 6) * i, 10);
      c.stroke();
    }
    c.restore();
    const m = this.mult(g);
    if (g.combo > 1) arTxt(c, `Streak ${g.combo} · ×${m}`, W / 2, 64, 18, '#0b2f42');
    if (g.dirty > 0) arTxt(c, 'Dirty panel: half power', g.px, py - 40, 14, '#3a3f44');
  }
};

/* ---------- 3. Wire Up ---------- */
// tile connections are bits: north 1, east 2, south 4, west 8
const AR_DIRS = [
  [1, 0, -1],
  [2, 1, 0],
  [4, 0, 1],
  [8, -1, 0]
];
const arRot = m => ((m << 1) | (m >> 3)) & 15;
const arOpp = d => ((d << 2) | (d >> 2)) & 15;
const AR_WIRE = {
  id: 'wire',
  title: 'Wire Up',
  tag: 'Connect the city',
  color: '#4fc1c6',
  time: 60,
  medals: [150, 300, 500],
  blurb: 'Turn the power line pieces to connect every home to the power station. Each board is bigger than the last.',
  how: 'Tap a tile to turn it a quarter turn (or move with the arrow keys and press Enter). Lit lines carry power from the station. Light every house to finish the board. Each solved board scores more and adds 8 seconds.',
  learn:
    'A power grid is a network of lines that links power stations to every home, school and factory. Hundreds of millions of people still live without a grid connection, and connecting them is target 7.1 of SDG 7: electricity for everyone by 2030.',
  init(g) {
    g.level = 0;
    g.cx = g.cy = 0;
    this.next(g);
  },
  next(g) {
    g.level++;
    const L = g.level;
    let cols = Math.min(9, 3 + L),
      rows = Math.min(6, 2 + Math.ceil(L / 2));
    if (g.portrait) [cols, rows] = [Math.min(6, rows + 1), Math.min(8, cols)];
    const n = cols * rows,
      m = new Array(n).fill(0),
      seen = new Array(n).fill(false),
      plant = Math.floor(rows / 2) * cols + (g.portrait ? Math.floor(cols / 2) : 0);
    // a random spanning tree from the power station (depth-first)
    const stack = [plant];
    seen[plant] = true;
    while (stack.length) {
      const i = stack[stack.length - 1],
        x = i % cols,
        y = Math.floor(i / cols),
        opts = arShuffle(AR_DIRS.slice()).filter(([, dx, dy]) => {
          const nx = x + dx,
            ny = y + dy;
          return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen[ny * cols + nx];
        });
      if (!opts.length) {
        stack.pop();
        continue;
      }
      const [d, dx, dy] = opts[0],
        j = (y + dy) * cols + x + dx;
      m[i] |= d;
      m[j] |= arOpp(d);
      seen[j] = true;
      stack.push(j);
    }
    const deg = v => AR_DIRS.reduce((s, [d]) => s + (v & d ? 1 : 0), 0),
      leaves = arShuffle([...m.keys()].filter(i => i !== plant && deg(m[i]) === 1)),
      houses = new Set(leaves.slice(0, Math.min(leaves.length, 2 + L)));
    // prune dead ends so every line leads to a house
    for (let changed = true; changed; ) {
      changed = false;
      for (let i = 0; i < n; i++)
        if (i !== plant && !houses.has(i) && deg(m[i]) === 1) {
          const [d, dx, dy] = AR_DIRS.find(([d]) => m[i] & d),
            j = i + dy * cols + dx;
          m[i] = 0;
          m[j] &= ~arOpp(d);
          changed = true;
        }
    }
    g.cols = cols;
    g.rows = rows;
    g.plant = plant;
    g.houses = houses;
    g.tiles = m.map(v => ({ m: v, spin: 0 }));
    do for (const t of g.tiles) for (let r = Math.floor(Math.random() * 4); r > 0; r--) t.m = arRot(t.m);
    while (this.solved(g));
    g.win = 0;
    this.flow(g);
  },
  flow(g) {
    const on = new Set([g.plant]),
      q = [g.plant];
    while (q.length) {
      const i = q.shift(),
        x = i % g.cols,
        y = Math.floor(i / g.cols);
      for (const [d, dx, dy] of AR_DIRS) {
        const nx = x + dx,
          ny = y + dy,
          j = ny * g.cols + nx;
        if (nx < 0 || ny < 0 || nx >= g.cols || ny >= g.rows || on.has(j)) continue;
        if (g.tiles[i].m & d && g.tiles[j].m & arOpp(d)) {
          on.add(j);
          q.push(j);
        }
      }
    }
    g.on = on;
    return on;
  },
  solved(g) {
    const on = this.flow(g);
    return [...g.houses].every(h => on.has(h));
  },
  rotate(g, i) {
    const t = g.tiles[i];
    if (!t || !t.m || g.win) return;
    t.m = arRot(t.m);
    t.spin = 1;
    sfx('tick');
    if (this.solved(g)) {
      const pts = 50 * g.level;
      g.score += pts;
      g.left += 8;
      g.win = 1;
      arFloat(g, g.W / 2, g.H / 2, `Board ${g.level} lit! +${pts} and +8 s`, '#ffd24a');
      sfx('dayEnd');
    }
  },
  layout(g) {
    const s = Math.min((g.W - 30) / g.cols, (g.H - 80) / g.rows, 86);
    return { s, ox: (g.W - s * g.cols) / 2, oy: 56 + (g.H - 66 - s * g.rows) / 2 };
  },
  down(g, x, y) {
    const { s, ox, oy } = this.layout(g),
      cx = Math.floor((x - ox) / s),
      cy = Math.floor((y - oy) / s);
    if (cx >= 0 && cy >= 0 && cx < g.cols && cy < g.rows) {
      g.kb = false;
      g.cx = cx;
      g.cy = cy;
      this.rotate(g, cy * g.cols + cx);
    }
  },
  key(g, k) {
    const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    if (mv) {
      g.kb = true;
      g.cx = arClamp(g.cx + mv[0], 0, g.cols - 1);
      g.cy = arClamp(g.cy + mv[1], 0, g.rows - 1);
    } else if (k === 'Enter' || k === ' ') {
      g.kb = true;
      this.rotate(g, g.cy * g.cols + g.cx);
    }
  },
  update(g, dt) {
    for (const t of g.tiles) t.spin = Math.max(0, t.spin - dt * 7);
    if (g.win) {
      g.win += dt;
      if (g.win > 1.4) this.next(g);
    }
  },
  draw(g, c) {
    const { W, H } = g,
      { s, ox, oy } = this.layout(g);
    arSky(c, W, H, '#123b2e', '#0a2219');
    g.tiles.forEach((t, i) => {
      const x = ox + (i % g.cols) * s,
        y = oy + Math.floor(i / g.cols) * s,
        lit = g.on.has(i) && t.m;
      arRR(c, x + 2, y + 2, s - 4, s - 4, 8);
      c.fillStyle = t.m ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.02)';
      c.fill();
      if (!t.m) return;
      c.save();
      c.translate(x + s / 2, y + s / 2);
      c.rotate((-t.spin * Math.PI) / 2);
      c.lineCap = 'round';
      for (const [d, dx, dy] of AR_DIRS)
        if (t.m & d) {
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo((dx * s) / 2, (dy * s) / 2);
          if (lit) {
            c.strokeStyle = 'rgba(255,210,74,.35)';
            c.lineWidth = s * 0.26;
            c.stroke();
          }
          c.strokeStyle = lit ? '#ffd24a' : '#5c6f68';
          c.lineWidth = s * 0.11;
          c.stroke();
        }
      c.beginPath();
      c.arc(0, 0, s * 0.08, 0, Math.PI * 2);
      c.fillStyle = lit ? '#ffd24a' : '#5c6f68';
      c.fill();
      c.restore();
      if (i === g.plant) {
        arRR(c, x + s * 0.22, y + s * 0.22, s * 0.56, s * 0.56, 8);
        c.fillStyle = '#ff6b2c';
        c.fill();
        arBolt(c, x + s * 0.3, y + s * 0.28, s * 0.42, '#fff');
      } else if (g.houses.has(i)) {
        const hx = x + s / 2,
          hy = y + s / 2,
          hw = s * 0.42;
        c.beginPath();
        c.moveTo(hx - hw / 2 - 4, hy - 2);
        c.lineTo(hx, hy - hw * 0.75);
        c.lineTo(hx + hw / 2 + 4, hy - 2);
        c.closePath();
        c.fillStyle = '#b5523b';
        c.fill();
        c.fillStyle = '#e8dcc6';
        c.fillRect(hx - hw / 2, hy - 3, hw, hw * 0.6);
        c.fillStyle = lit ? '#ffd24a' : '#34413d';
        c.fillRect(hx - hw * 0.3, hy + 2, hw * 0.22, hw * 0.22);
        c.fillRect(hx + hw * 0.08, hy + 2, hw * 0.22, hw * 0.22);
      }
    });
    if (g.kb) {
      arRR(c, ox + g.cx * s + 1, oy + g.cy * s + 1, s - 2, s - 2, 9);
      c.strokeStyle = '#ff6b2c';
      c.lineWidth = 3;
      c.stroke();
    }
    const lit = [...g.houses].filter(h => g.on.has(h)).length;
    arTxt(c, `Board ${g.level} · Homes lit ${lit}/${g.houses.size}`, W / 2, H - 14, 14, '#ffd24a');
  }
};

/* ---------- 4. Battery Trader ---------- */
const AR_TRADE = {
  id: 'trade',
  title: 'Battery Trader',
  tag: 'Storage',
  color: '#b38ce6',
  time: 48,
  medals: [8000, 12000, 16000],
  blurb: 'Charge a grid battery when power is cheap and sell it back when it is dear. Two days pass in 48 seconds.',
  how: 'Hold Charge (or ←) to buy power into the battery and hold Sell (or →) to sell it back. The battery holds 100 MWh and moves 25 MWh an hour. Selling returns 90% of what you stored. The dashed line is the forecast, but price spikes come without warning. When the price drops below zero, charging earns money.',
  learn:
    'Grid batteries earn money and help the grid by shifting energy in time: they soak up cheap midday solar and release it in the evening peak. On very sunny, windy days power can be so plentiful that prices briefly fall below zero.',
  price(g, t) {
    const i = Math.floor(t),
      f = t - i,
      a = g.prices[Math.min(i, g.prices.length - 1)],
      b = g.prices[Math.min(i + 1, g.prices.length - 1)];
    return a + (b - a) * f;
  },
  init(g) {
    g.soc = 0;
    g.cash = 0;
    g.prices = [];
    g.fore = [];
    g.spikes = [];
    const sunny = [arRand(0.6, 1.5), arRand(0.6, 1.5), 1];
    for (let h = 0; h <= 50; h++) {
      const hod = h % 24,
        day = Math.floor(h / 24),
        base =
          38 +
          28 * arBump(hod, 8, 2) +
          90 * arBump(hod, 19, 2.2) -
          45 * sunny[day] * arBump(hod, 13, 2.6) -
          12 * arBump(hod, 3, 3),
        spike = hod > 6 && hod < 23 && Math.random() < 0.09 ? arRand(60, 130) : 0;
      g.fore.push(base);
      g.prices.push(Math.max(-25, base + arRand(-9, 9) + spike));
      if (spike) g.spikes.push(h);
    }
    g.act = '';
  },
  update(g, dt) {
    const p = this.price(g, g.t),
      buy = g.keys.ArrowLeft || g.keys.c || g.hold.charge,
      sell = g.keys.ArrowRight || g.keys.x || g.hold.sell;
    g.act = '';
    if (buy && !sell && g.soc < 100) {
      const e = Math.min(25 * dt, 100 - g.soc);
      g.soc += e;
      g.cash -= e * p;
      g.act = 'charge';
    } else if (sell && !buy && g.soc > 0) {
      const e = Math.min(25 * dt, g.soc);
      g.soc -= e;
      g.cash += e * 0.9 * p;
      g.act = 'sell';
    }
    g.score = g.cash;
  },
  finish(g) {
    const left = Math.round(g.soc * 0.9 * 40);
    if (left > 0) {
      g.score += left;
      return `The ${Math.round(g.soc)} MWh left in the battery sold for $${fmt(left)} at the end.`;
    }
  },
  draw(g, c) {
    const { W, H } = g,
      p = this.price(g, g.t),
      hod = g.t % 24,
      night = hod < 6 || hod > 20;
    arSky(c, W, H, night ? '#0d1838' : '#173f63', '#081322');
    const a = g.portrait ? { x: 44, y: 70, w: W - 64, h: H * 0.34 } : { x: 50, y: 64, w: W * 0.66 - 50, h: H - 160 },
      t0 = g.t - 12,
      t1 = g.t + 6,
      X = t => a.x + ((t - t0) / (t1 - t0)) * a.w,
      Y = v => a.y + a.h - ((v + 40) / 260) * a.h;
    arRR(c, a.x, a.y, a.w, a.h, 10);
    c.fillStyle = 'rgba(255,255,255,.04)';
    c.fill();
    c.save();
    c.beginPath();
    c.rect(a.x, a.y, a.w, a.h);
    c.clip();
    for (let v = 0; v <= 200; v += 50) {
      c.strokeStyle = v === 0 ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.08)';
      c.beginPath();
      c.moveTo(a.x, Y(v));
      c.lineTo(a.x + a.w, Y(v));
      c.stroke();
    }
    // the forecast, dashed, then the real price so far
    c.setLineDash([6, 6]);
    c.beginPath();
    for (let t = Math.max(0, Math.floor(t0)); t <= Math.min(50, Math.ceil(t1)); t++)
      t === Math.max(0, Math.floor(t0)) ? c.moveTo(X(t), Y(g.fore[t])) : c.lineTo(X(t), Y(g.fore[t]));
    c.strokeStyle = 'rgba(255,255,255,.4)';
    c.lineWidth = 2;
    c.stroke();
    c.setLineDash([]);
    c.beginPath();
    for (let t = Math.max(0, t0), first = true; t <= g.t; t += 0.25, first = false)
      first ? c.moveTo(X(t), Y(this.price(g, t))) : c.lineTo(X(t), Y(this.price(g, t)));
    c.lineTo(X(g.t), Y(p));
    c.strokeStyle = '#ffd24a';
    c.lineWidth = 3;
    c.stroke();
    c.restore();
    for (let v = 0; v <= 200; v += 50)
      arTxt(c, '$' + v, a.x - 6, Y(v), 11, 'rgba(255,255,255,.5)', 'right', 600, AR_BD);
    c.strokeStyle = 'rgba(255,255,255,.6)';
    c.beginPath();
    c.moveTo(X(g.t), a.y);
    c.lineTo(X(g.t), a.y + a.h);
    c.stroke();
    c.beginPath();
    c.arc(X(g.t), Y(p), 6, 0, Math.PI * 2);
    c.fillStyle = '#ffd24a';
    c.fill();
    arTxt(c, 'now', X(g.t), a.y + a.h + 12, 11, 'rgba(255,255,255,.6)', 'center', 600, AR_BD);
    arTxt(c, 'forecast →', X(g.t) + 8, a.y + 14, 11, 'rgba(255,255,255,.55)', 'left', 600, AR_BD);
    // side panel: clock, price, battery
    const px = g.portrait ? W / 2 : W * 0.66 + (W * 0.34) / 2,
      py = g.portrait ? a.y + a.h + 46 : 96;
    arTxt(
      c,
      `Day ${Math.min(2, Math.floor(g.t / 24) + 1)} · ${hh(hod)} ${night ? '☾' : '☀'}`,
      px,
      py,
      16,
      'rgba(255,255,255,.8)'
    );
    const pc = p < 0 ? '#5fcf8e' : p < 40 ? '#9ccf5a' : p > 100 ? '#ff6f61' : '#fff';
    arTxt(c, `${p < 0 ? '−' : ''}$${Math.abs(Math.round(p))}/MWh`, px, py + 34, 28, pc);
    arTxt(
      c,
      p < 0 ? 'Below zero: get paid to charge!' : p < 40 ? 'Cheap' : p > 100 ? 'Expensive' : 'Normal',
      px,
      py + 62,
      14,
      pc,
      'center',
      600,
      AR_BD
    );
    const bw = g.portrait ? 150 : 120,
      bh = g.portrait ? 50 : 60,
      bx = px - bw / 2,
      by = py + 84;
    arRR(c, bx, by, bw, bh, 8);
    c.strokeStyle = '#fff';
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = '#fff';
    c.fillRect(bx + bw, by + bh * 0.3, 6, bh * 0.4);
    arRR(c, bx + 4, by + 4, Math.max(0, (bw - 8) * (g.soc / 100)), bh - 8, 5);
    c.fillStyle = g.act === 'charge' ? '#5fcf8e' : g.act === 'sell' ? '#ff8a50' : '#b38ce6';
    c.fill();
    arTxt(c, `${Math.round(g.soc)} MWh`, px, by + bh / 2, 16, '#fff');
    arTxt(
      c,
      `Profit ${g.cash < 0 ? '−' : ''}$${fmt(Math.abs(g.cash))}`,
      px,
      by + bh + 22,
      16,
      g.cash >= 0 ? '#5fcf8e' : '#ff6f61'
    );
    const bW = g.portrait ? (W - 60) / 2 : 170,
      bH = 56,
      byy = H - bH - 16,
      cx0 = g.portrait ? 20 : a.x + a.w / 2 - bW - 10;
    arBtn(g, c, 'charge', cx0, byy, bW, bH, '◀ Charge', '#5fcf8e', g.act === 'charge');
    arBtn(g, c, 'sell', cx0 + bW + 20, byy, bW, bH, 'Sell ▶', '#ff8a50', g.act === 'sell');
  }
};

/* ---------- 5. Lights Out ---------- */
const AR_LIGHTS = {
  id: 'lights',
  title: 'Lights Out',
  tag: 'Save energy',
  color: '#ffd24a',
  time: 45,
  medals: [400, 700, 1000],
  blurb: 'People keep leaving lights on in empty rooms. Switch them off before the wasted energy adds up.',
  how: 'Tap a lit window with nobody inside to switch it off (+10, or +15 if you are quick). Leave rooms with people in them alone, or you lose 15 points. If the wasted-energy meter fills up, the game ends.',
  learn:
    'The cheapest and cleanest energy is the energy you never use. Switching off lights in empty rooms and using LED bulbs, which use at least 75% less electricity than old bulbs, cuts bills and emissions. Using energy better is target 7.3 of SDG 7.',
  init(g) {
    const nb = g.portrait ? 2 : 3,
      cols = 4,
      rows = g.portrait ? 6 : 5,
      gap = 22,
      bw = (g.W - gap * (nb + 1)) / nb,
      top = 74,
      ww = (bw - 20) / cols,
      wh = Math.min(48, (g.H - top - 70) / rows);
    g.bld = [];
    g.win = [];
    for (let b = 0; b < nb; b++) {
      const bx = gap + b * (bw + gap),
        bh = rows * wh + 30,
        by = g.H - 44 - bh;
      g.bld.push({ x: bx, y: by, w: bw, h: bh });
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < cols; k++)
          g.win.push({
            x: bx + 10 + k * ww + 4,
            y: by + 16 + r * wh + 4,
            w: ww - 8,
            h: wh - 10,
            st: 'off',
            t: 0,
            fl: 0
          });
    }
    g.spawn = 0.6;
    g.waste = 0;
    g.stars = Array.from({ length: 40 }, () => [arRand(0, g.W), arRand(0, g.H * 0.4), arRand(0.5, 1.6)]);
  },
  update(g, dt) {
    g.spawn -= dt;
    if (g.spawn <= 0) {
      const free = g.win.filter(w => w.st === 'off');
      if (free.length) {
        const w = arPick(free);
        w.st = 'occ';
        w.t = arRand(1.4, 3.8);
      }
      g.spawn = arRand(0.35, 0.75) / (1 + g.t / 35);
    }
    let wasting = 0;
    for (const w of g.win) {
      w.fl = Math.max(0, w.fl - dt);
      if (w.st === 'occ' && (w.t -= dt) <= 0) {
        w.st = Math.random() < 0.75 ? 'waste' : 'off';
        w.t = 0;
      } else if (w.st === 'waste') {
        w.t += dt;
        wasting++;
      }
    }
    g.waste = Math.max(0, g.waste + (wasting * 1.6 - 1.2) * dt);
    if (g.waste >= 100) arEnd('The wasted-energy meter filled up: too many empty rooms were lit.');
  },
  down(g, x, y) {
    const w = g.win.find(w => x >= w.x - 3 && x <= w.x + w.w + 3 && y >= w.y - 3 && y <= w.y + w.h + 3);
    if (!w || w.st === 'off') return;
    if (w.st === 'waste') {
      const v = w.t < 1 ? 15 : 10;
      g.score += v;
      arFloat(g, w.x + w.w / 2, w.y, '+' + v);
      sfx('tick');
    } else {
      g.score = Math.max(0, g.score - 15);
      arFloat(g, w.x + w.w / 2, w.y, 'Hey! I’m in here! −15', '#ff6f61');
      sfx('error');
    }
    w.st = 'off';
    w.fl = 0.3;
  },
  draw(g, c) {
    const { W, H } = g;
    arSky(c, W, H, '#070c24', '#1b2550');
    for (const [x, y, r] of g.stars) {
      c.fillStyle = `rgba(255,255,255,${0.4 + 0.3 * Math.sin(g.t * 2 + x)})`;
      c.fillRect(x, y, r, r);
    }
    c.fillStyle = '#0d1424';
    c.fillRect(0, H - 44, W, 44);
    for (const b of g.bld) {
      c.fillStyle = '#26304d';
      c.fillRect(b.x, b.y, b.w, b.h);
      c.fillStyle = '#1c2440';
      c.fillRect(b.x - 4, b.y - 6, b.w + 8, 8);
    }
    for (const w of g.win) {
      arRR(c, w.x, w.y, w.w, w.h, 3);
      c.fillStyle = w.st === 'off' ? (w.fl ? '#55607e' : '#141b30') : w.st === 'occ' ? '#ffcf5a' : '#ffe680';
      c.fill();
      if (w.st === 'occ') {
        const cx = w.x + w.w / 2,
          s = Math.min(w.w, w.h);
        c.fillStyle = '#3a2a10';
        c.beginPath();
        c.arc(cx, w.y + w.h - s * 0.55, s * 0.16, 0, Math.PI * 2);
        c.fill();
        arRR(c, cx - s * 0.22, w.y + w.h - s * 0.36, s * 0.44, s * 0.36, [s * 0.2, s * 0.2, 0, 0]);
        c.fill();
      } else if (w.st === 'waste') {
        c.strokeStyle = `rgba(255,107,44,${0.5 + 0.5 * Math.sin(g.t * 8)})`;
        c.lineWidth = 2.5;
        c.stroke();
      }
    }
    const mw = Math.min(360, W - 60),
      mx = (W - mw) / 2,
      my = H - 30;
    if (W < 520) arTxt(c, 'Wasted energy', W / 2, my - 10, 12, '#fff', 'center', 600, AR_BD);
    else arTxt(c, 'Wasted energy', mx - 8, my + 6, 12, '#fff', 'right', 600, AR_BD);
    arRR(c, mx, my, mw, 12, 6);
    c.fillStyle = 'rgba(255,255,255,.15)';
    c.fill();
    arRR(c, mx, my, (mw * Math.min(100, g.waste)) / 100, 12, 6);
    c.fillStyle = g.waste > 70 ? '#ff6f61' : g.waste > 40 ? '#e0a43a' : '#5fcf8e';
    c.fill();
  }
};

/* ---------- 6. Storm Watch ---------- */
const AR_GUST = {
  id: 'gust',
  title: 'Storm Watch',
  tag: 'Wind power',
  color: '#7cc6e8',
  time: 45,
  medals: [450, 650, 800],
  blurb: 'Keep the wind farm spinning, but pause each turbine before a storm gust over 25 m/s breaks it.',
  how: 'Tap a turbine (or press its number) to pause or restart it. Running turbines earn points for the power they make. Red gusts are storms: pause the turbines in their path, then restart them once the gust has passed. A turbine left running in a storm breaks and needs 5 seconds of repair.',
  learn:
    'Wind turbines make the most power in strong, steady wind, but above about 25 m/s they turn their blades edge-on and stop, which is called cutting out, to avoid damage. Doubling the wind speed gives up to eight times the power, which is why sites with steady wind matter so much.',
  init(g) {
    const n = g.portrait ? 4 : 5;
    g.tur = Array.from({ length: n }, (_, i) => ({
      x: (g.W / n) * (i + 0.5),
      st: 'run',
      dmg: 0,
      fix: 0,
      ang: arRand(0, 6),
      w: 0
    }));
    g.gusts = [];
    g.spawn = 2.2;
  },
  power: w => (w < 3 ? 0 : w < 12 ? ((w - 3) / 9) ** 3 : w <= 25 ? 1 : 1),
  update(g, dt) {
    const base = 10 + 3.5 * Math.sin(g.t * 0.4) + 1.6 * Math.sin(g.t * 1.3 + 1);
    g.spawn -= dt;
    if (g.spawn <= 0) {
      const storm = Math.random() < 0.55 + g.t / 200;
      g.gusts.push({
        x: -160,
        v: arRand(120, 180) * (1 + g.t / 90),
        wd: arRand(110, 170),
        str: storm ? arRand(16, 22) : arRand(4, 8),
        dir: Math.random() < 0.5 ? 1 : -1
      });
      const gs = g.gusts[g.gusts.length - 1];
      if (gs.dir < 0) gs.x = g.W + 160;
      g.spawn = arRand(1.8, 3.2) / (1 + g.t / 70);
    }
    for (const gs of g.gusts) gs.x += gs.v * gs.dir * dt;
    g.gusts = g.gusts.filter(gs => gs.x > -260 && gs.x < g.W + 260);
    for (const t of g.tur) {
      t.w = base + g.gusts.reduce((s, gs) => s + gs.str * arBump(t.x, gs.x, gs.wd / 2), 0);
      if (t.st === 'broken') {
        if ((t.fix -= dt) <= 0) {
          t.st = 'run';
          t.dmg = 0;
        }
        continue;
      }
      if (t.st === 'run') {
        const p = this.power(t.w);
        g.score += p * 6 * dt;
        t.ang += (1 + p * 9) * dt;
        if (t.w > 25) {
          t.dmg += (t.w - 25) * dt * 0.45 + dt * 0.8;
          if (t.dmg >= 1) {
            t.st = 'broken';
            t.fix = 5;
            g.score = Math.max(0, g.score - 40);
            arFloat(g, t.x, g.H * 0.3, 'Broken! −40', '#ff6f61');
            sfx('blackout');
          }
        } else t.dmg = Math.max(0, t.dmg - dt * 0.25);
      } else t.dmg = Math.max(0, t.dmg - dt * 0.4);
    }
  },
  toggle(g, i) {
    const t = g.tur[i];
    if (!t || t.st === 'broken') return;
    t.st = t.st === 'run' ? 'pause' : 'run';
    sfx('tick');
  },
  down(g, x) {
    const n = g.tur.length;
    this.toggle(g, arClamp(Math.floor((x / g.W) * n), 0, n - 1));
  },
  key(g, k) {
    if (/^[1-5]$/.test(k)) this.toggle(g, +k - 1);
  },
  draw(g, c) {
    const { W, H } = g,
      ground = H - 70;
    arSky(c, W, H, '#5a7c96', '#c9dbe5');
    // gusts as streaks of wind
    for (const gs of g.gusts) {
      const storm = gs.str > 12;
      c.fillStyle = storm ? 'rgba(198,58,45,.18)' : 'rgba(255,255,255,.18)';
      c.fillRect(gs.x - gs.wd / 2, 50, gs.wd, ground - 50);
      c.strokeStyle = storm ? 'rgba(198,58,45,.7)' : 'rgba(255,255,255,.7)';
      c.lineWidth = 2;
      for (let k = 0; k < 6; k++) {
        const y = 80 + ((k * 53 + g.t * 40) % (ground - 100)),
          x = gs.x + (((k * 37) % gs.wd) - gs.wd / 2);
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 30 * gs.dir, y);
        c.stroke();
      }
      // a warning arrow at the edge while the gust is still off screen
      if (storm && (gs.x < 0 || gs.x > W)) {
        const ex = gs.x < 0 ? 26 : W - 26;
        arTxt(c, gs.dir > 0 ? '⟹' : '⟸', ex, H * 0.4, 34, '#c63a2d');
        arTxt(c, 'STORM', ex, H * 0.4 + 28, 12, '#c63a2d');
      }
    }
    c.fillStyle = '#6f9a58';
    c.beginPath();
    c.moveTo(0, ground);
    for (let x = 0; x <= W; x += 20) c.lineTo(x, ground - 8 * Math.sin(x / 70));
    c.lineTo(W, H);
    c.lineTo(0, H);
    c.fill();
    g.tur.forEach((t, i) => {
      const top = ground - Math.min(210, H * 0.42),
        bl = Math.min(70, W / g.tur.length / 2.4);
      c.fillStyle = '#e9eef1';
      c.beginPath();
      c.moveTo(t.x - 6, ground);
      c.lineTo(t.x - 3, top);
      c.lineTo(t.x + 3, top);
      c.lineTo(t.x + 6, ground);
      c.fill();
      c.fillStyle = t.st === 'broken' ? '#c63a2d' : '#cfd8dd';
      for (let b = 0; b < 3; b++) {
        const a = t.ang + (b * Math.PI * 2) / 3;
        c.save();
        c.translate(t.x, top);
        c.rotate(a);
        c.beginPath();
        c.moveTo(-4, 0);
        c.lineTo(0, -bl);
        c.lineTo(5, 0);
        c.fill();
        c.restore();
      }
      c.beginPath();
      c.arc(t.x, top, 6, 0, Math.PI * 2);
      c.fillStyle = '#fff';
      c.fill();
      const wc = t.w > 25 ? '#c63a2d' : t.w > 18 ? '#c27a12' : '#1f5f3a';
      arTxt(c, `${Math.round(t.w)} m/s`, t.x, top - bl - 18, 16, wc);
      if (t.dmg > 0.02 && t.st !== 'broken') {
        c.fillStyle = 'rgba(0,0,0,.25)';
        c.fillRect(t.x - 24, top - bl - 6, 48, 6);
        c.fillStyle = '#c63a2d';
        c.fillRect(t.x - 24, top - bl - 6, 48 * Math.min(1, t.dmg), 6);
      }
      const lab = t.st === 'run' ? 'Running' : t.st === 'pause' ? 'Paused' : `Repair ${Math.ceil(t.fix)} s`,
        lc = t.st === 'run' ? '#1f5f3a' : t.st === 'pause' ? '#2b4f6b' : '#c63a2d';
      arRR(c, t.x - 46, ground + 14, 92, 30, 15);
      c.fillStyle = 'rgba(255,255,255,.85)';
      c.fill();
      arTxt(c, `${i + 1} · ${lab}`, t.x, ground + 29, 13, lc);
    });
  }
};

/* ---------- 7. Energy Quiz Blitz ---------- */
const AR_TF = [
  ['Solar panels keep producing power at night.', false],
  ['Wind turbines shut down in very strong wind to protect themselves.', true],
  ['A battery creates new energy.', false],
  ['Electricity supply and demand must match every second.', true],
  ['A hydro dam can raise its output within minutes.', true],
  ['A running nuclear plant releases lots of CO₂.', false],
  ['Gas power makes roughly half the CO₂ of coal for each MWh.', true],
  ['Geothermal plants suit places with volcanoes or hot springs.', true],
  ['Wind out at sea is usually stronger and steadier than on land.', true],
  ['LED bulbs use at least 75% less electricity than old incandescent bulbs.', true],
  ['Doubling the wind speed only doubles a turbine’s power.', false],
  ['Heatwaves can cut the output of steam power plants.', true],
  ['Solar panels work better the hotter they get.', false],
  ['Curtailment means throwing away surplus power nobody can use or store.', true],
  ['The grid in Europe, Africa and most of Asia runs at 50 Hz.', true],
  ['Burning biomass for power produces smoke.', true],
  ['Coal is the most carbon-intensive common way to make electricity.', true],
  ['Long power lines lose some energy as heat.', true],
  ['Electricity demand usually peaks at around 4 am.', false],
  ['Pumped hydro is the world’s largest kind of grid energy storage.', true],
  ['Hundreds of millions of people still have no electricity at home.', true],
  ['A plant with a 100% capacity factor runs flat out all the time.', true],
  ['Solar output is highest around midday.', true],
  ['SDG 7 is about affordable, reliable, sustainable and modern energy for all.', true],
  ['Electricity prices can never fall below zero.', false],
  ['Batteries can respond to the grid in under a second.', true]
];
const AR_QUIZ = {
  id: 'quiz',
  title: 'Quiz Blitz',
  tag: 'Energy facts',
  color: '#5fcf8e',
  time: 45,
  medals: [100, 180, 260],
  blurb: 'Answer as many energy questions as you can in 45 seconds. Streaks score extra.',
  how: 'Tap an answer (or press 1, 2 or 3). A right answer scores 10 plus a streak bonus. A wrong one costs 5 and shows the right answer.',
  learn:
    'Every question here comes from the Energy Academy and the rules of ENERGIA. Open the Academy from Advanced Mode to read the full chapter behind each one.',
  init(g) {
    const multi = ACADEMY.map(ch => {
      const o = ch.q.options.map((s, i) => [s, i === ch.q.a]);
      arShuffle(o);
      return { q: ch.q.text, o: o.map(x => x[0]), a: o.findIndex(x => x[1]) };
    });
    g.qs = arShuffle([...multi, ...AR_TF.map(([q, t]) => ({ q, o: ['True', 'False'], a: t ? 0 : 1 }))]);
    g.qi = 0;
    g.streak = 0;
    g.fb = null;
  },
  answer(g, i) {
    const q = g.qs[g.qi % g.qs.length];
    if (g.fb || i >= q.o.length) return;
    const ok = i === q.a;
    if (ok) {
      const v = 10 + Math.min(10, g.streak * 2);
      g.score += v;
      g.streak++;
      arFloat(g, g.W / 2, 90, '+' + v, '#5fcf8e');
      sfx('tick');
    } else {
      g.score = Math.max(0, g.score - 5);
      g.streak = 0;
      sfx('error');
    }
    g.fb = { ok, pick: i, until: g.t + (ok ? 0.45 : 1.5) };
  },
  update(g) {
    if (g.fb && g.t >= g.fb.until) {
      g.fb = null;
      g.qi++;
    }
  },
  key(g, k) {
    if (/^[1-4]$/.test(k)) this.answer(g, +k - 1);
  },
  btn(g, id) {
    this.answer(g, +id.slice(1));
  },
  draw(g, c) {
    const { W, H } = g,
      q = g.qs[g.qi % g.qs.length];
    arSky(c, W, H, '#0f3a2c', '#082018');
    const cw = Math.min(W - 40, 620),
      cx = W / 2;
    arRR(c, cx - cw / 2, 60, cw, g.portrait ? 200 : 150, 14);
    c.fillStyle = 'rgba(255,255,255,.07)';
    c.fill();
    arTxt(c, `Question ${g.qi + 1}${g.streak > 1 ? ` · streak ${g.streak}` : ''}`, cx, 80, 13, '#9ccf5a');
    arWrap(c, q.q, cx, 112, cw - 40, g.portrait ? 18 : 20, '#fff');
    const top = g.portrait ? 280 : 228,
      bh = q.o.length > 2 ? 52 : 60,
      gap = 12;
    q.o.forEach((o, i) => {
      const y = top + i * (bh + gap);
      let col = '#4fc1c6',
        on = false;
      if (g.fb) {
        if (i === q.a) {
          col = '#5fcf8e';
          on = true;
        } else if (i === g.fb.pick) {
          col = '#ff6f61';
          on = true;
        }
      }
      arRR(c, cx - cw / 2, y, cw, bh, 12);
      c.fillStyle = on ? col : 'rgba(255,255,255,.08)';
      c.fill();
      c.strokeStyle = col;
      c.lineWidth = 2;
      c.stroke();
      arTxt(c, String(i + 1), cx - cw / 2 + 24, y + bh / 2, 16, on ? '#08202c' : col);
      arWrap(
        c,
        o,
        cx - cw / 2 + 48,
        y + bh / 2 - (c.measureText(o).width > cw - 70 ? 9 : 0),
        cw - 70,
        15,
        on ? '#08202c' : '#fff',
        'left'
      );
      g.btns.push({ id: 'o' + i, x: cx - cw / 2, y, w: cw, h: bh });
    });
  }
};

const AR_GAMES = [AR_FREQ, AR_SUN, AR_WIRE, AR_TRADE, AR_LIGHTS, AR_GUST, AR_QUIZ];
const AR_MEDALS = ['Bronze', 'Silver', 'Gold'];
const AR_MEDAL_COL = ['#c98a4b', '#b9c3cc', '#ffd24a'];

/* ---------- the arcade shell ---------- */
const AR = { def: null, g: null, raf: 0, last: 0, state: 'menu', ptr: null };
const arCanvas = $('arCanvas'),
  arCtx = arCanvas.getContext('2d');
const arSaved = () => store.json('energia-arcade', {});
const arMedal = (def, score) =>
  score >= def.medals[2] ? 2 : score >= def.medals[1] ? 1 : score >= def.medals[0] ? 0 : -1;
function openArcade(id) {
  $('arcade').hidden = false;
  if (id) arOpen(id);
  else arMenu();
}
function closeArcade() {
  arStop();
  $('arcade').hidden = true;
}
function arStop() {
  cancelAnimationFrame(AR.raf);
  AR.raf = 0;
  AR.g = null;
  AR.state = 'menu';
}
function arMenu() {
  arStop();
  $('arPlay').hidden = true;
  $('arMenu').hidden = false;
  const sv = arSaved(),
    golds = AR_GAMES.filter(d => (sv[d.id]?.medal ?? -1) >= 2).length;
  $('arGrid').innerHTML = AR_GAMES.map((d, i) => {
    const s = sv[d.id],
      m = s ? s.medal : -1;
    return `<button class="argame" data-g="${d.id}" style="--gc:${d.color}"><em>${i + 1} · ${esc(d.tag)}</em><b>${esc(d.title)}</b><span>${esc(d.blurb)}</span><small>${
      s
        ? `Best ${fmt(s.best)}${m >= 0 ? ` · <i class="medal" style="--mc:${AR_MEDAL_COL[m]}">${AR_MEDALS[m]}</i>` : ''}`
        : `Gold at ${fmt(d.medals[2])}`
    }</small></button>`;
  }).join('');
  $('arSum').textContent =
    `Gold medals: ${golds} of ${AR_GAMES.length}. Earn five to unlock the Arcade ace achievement.`;
  $('arGrid')
    .querySelectorAll('[data-g]')
    .forEach(b => (b.onclick = () => arOpen(b.dataset.g)));
  $('arGrid').querySelector('button').focus();
}
// a landscape layout on wide screens and a portrait one on phones, scaled to fit without scrolling
function arFit() {
  const g = AR.g;
  if (!g) return;
  const st = $('arStage'),
    cw = st.clientWidth,
    ch = Math.max(260, innerHeight - (innerWidth < 700 ? 150 : 210)),
    sc = Math.min(cw / g.W, ch / g.H),
    dpr = Math.min(2, devicePixelRatio || 1);
  arCanvas.style.width = Math.floor(g.W * sc) + 'px';
  arCanvas.style.height = Math.floor(g.H * sc) + 'px';
  arCanvas.width = Math.floor(g.W * sc * dpr);
  arCanvas.height = Math.floor(g.H * sc * dpr);
  AR.scale = sc * dpr;
}
function arOpen(id) {
  arStop();
  const def = AR_GAMES.find(d => d.id === id);
  if (!def) return arMenu();
  $('arMenu').hidden = true;
  $('arPlay').hidden = false;
  $('arEnd').hidden = true;
  $('arTitle').textContent = def.title;
  $('arHow').textContent = def.how;
  const portrait = $('arStage').clientWidth < 600;
  const g = {
    W: portrait ? 420 : 760,
    H: portrait ? 600 : 460,
    portrait,
    t: 0,
    left: def.time,
    score: 0,
    keys: {},
    hold: {},
    btns: [],
    floats: [],
    over: false
  };
  AR.def = def;
  AR.g = g;
  def.init(g);
  arFit();
  AR.state = 'ready';
  AR.last = 0;
  AR.raf = requestAnimationFrame(arLoop);
  arCanvas.focus();
}
function arBegin() {
  if (AR.state !== 'ready') return;
  AR.state = 'play';
  AR.last = 0;
  sfx('build');
}
function arLoop(ms) {
  const g = AR.g,
    def = AR.def;
  if (!g) return;
  AR.raf = requestAnimationFrame(arLoop);
  const dt = AR.last ? Math.min(0.05, (ms - AR.last) / 1000) : 0;
  AR.last = ms;
  if (AR.state === 'play') {
    g.t += dt;
    g.left -= dt;
    def.update(g, dt);
    if (g.left <= 0 && AR.state === 'play') arEnd();
  }
  for (const f of g.floats) f.t += dt;
  g.floats = g.floats.filter(f => f.t < 1.1);
  const c = arCtx;
  c.setTransform(AR.scale, 0, 0, AR.scale, 0, 0);
  g.btns = [];
  def.draw(g, c);
  for (const f of g.floats) {
    c.globalAlpha = Math.max(0, 1 - f.t);
    arTxt(c, f.s, f.x, f.y - f.t * 40, 18, f.col);
    c.globalAlpha = 1;
  }
  // score and timer
  c.fillStyle = 'rgba(0,0,0,.35)';
  c.fillRect(0, 0, g.W, 44);
  arTxt(
    c,
    `${AR.def.id === 'trade' ? 'Profit' : 'Score'} ${g.score < 0 ? '−' : ''}${fmt(Math.abs(g.score))}`,
    14,
    22,
    20,
    '#fff',
    'left'
  );
  const left = Math.max(0, g.left);
  arTxt(c, `${Math.ceil(left)} s`, g.W - 14, 22, 20, left < 6 ? '#ff6f61' : '#fff', 'right');
  const m = arMedal(def, g.score),
    nextM = def.medals[m + 1];
  if (!g.portrait || g.W > 380)
    arTxt(
      c,
      nextM ? `${AR_MEDALS[m + 1]} at ${fmt(nextM)}` : 'Gold!',
      g.W / 2,
      22,
      14,
      nextM ? 'rgba(255,255,255,.7)' : '#ffd24a',
      'center',
      600,
      AR_BD
    );
  if (AR.state === 'ready') {
    c.fillStyle = 'rgba(4,16,24,.72)';
    c.fillRect(0, 44, g.W, g.H - 44);
    arTxt(c, def.title, g.W / 2, g.H * 0.3, 34, def.color);
    arWrap(c, def.blurb, g.W / 2, g.H * 0.3 + 40, Math.min(520, g.W - 60), 16, '#fff');
    arRR(c, g.W / 2 - 120, g.H * 0.62, 240, 60, 30);
    c.fillStyle = '#ff6b2c';
    c.fill();
    arTxt(c, 'Tap to start', g.W / 2, g.H * 0.62 + 30, 22, '#fff');
    arTxt(c, 'or press Space', g.W / 2, g.H * 0.62 + 84, 14, 'rgba(255,255,255,.7)', 'center', 600, AR_BD);
  }
}
function arEnd(note) {
  const g = AR.g,
    def = AR.def;
  if (!g || AR.state !== 'play') return;
  AR.state = 'done';
  const extra = def.finish ? def.finish(g) : null;
  const score = Math.max(0, Math.round(g.score)),
    sv = arSaved(),
    prev = sv[def.id],
    best = Math.max(score, prev ? prev.best : 0),
    medal = arMedal(def, score),
    bestMedal = Math.max(medal, prev ? prev.medal : -1),
    isBest = !prev || score > prev.best;
  sv[def.id] = { best, medal: bestMedal };
  store.set('energia-arcade', JSON.stringify(sv));
  sfx(medal >= 0 ? 'win' : 'lose');
  if (medal === 2 && typeof confetti === 'function') confetti(80);
  const golds = AR_GAMES.filter(d => (sv[d.id]?.medal ?? -1) >= 2).length;
  let ach = '';
  if (golds >= 5 && !achGot().includes('arcade')) {
    const got = achGot();
    got.push('arcade');
    store.set('energia-ach', JSON.stringify(got));
    renderAchRow();
    ach = '<p class="arach"><b>Achievement unlocked: Arcade ace.</b> Gold medals in five minigames.</p>';
  }
  $('arEnd').innerHTML = `<div class="arres">
  <h3>${note ? 'Game over' : 'Time’s up!'}</h3>
  ${note ? `<p class="arnote">${esc(note)}</p>` : ''}
  <div class="arscore">${fmt(score)}</div>
  <p>${medal >= 0 ? `<i class="medal big" style="--mc:${AR_MEDAL_COL[medal]}">${AR_MEDALS[medal]} medal</i>` : `No medal yet: bronze is at ${fmt(def.medals[0])}.`} ${isBest ? '<b class="newbest">New best!</b>' : `Your best: ${fmt(best)}`}</p>
  ${extra ? `<p class="arnote">${esc(extra)}</p>` : ''}
  ${ach}
  <div class="arlearn"><b>Did you know?</b> ${esc(def.learn)}</div>
  <div class="btns"><button class="btn" id="arMore">All games</button><button class="btn primary" id="arAgain">Play again</button></div>
</div>`;
  $('arEnd').hidden = false;
  $('arAgain').onclick = () => arOpen(def.id);
  $('arMore').onclick = arMenu;
  $('arAgain').focus();
}
function arPos(e) {
  const r = arCanvas.getBoundingClientRect(),
    g = AR.g;
  return [((e.clientX - r.left) / r.width) * g.W, ((e.clientY - r.top) / r.height) * g.H];
}
arCanvas.addEventListener('pointerdown', e => {
  const g = AR.g;
  if (!g) return;
  e.preventDefault();
  arCanvas.focus();
  if (AR.state === 'ready') return arBegin();
  if (AR.state !== 'play') return;
  arCanvas.setPointerCapture?.(e.pointerId);
  const [x, y] = arPos(e);
  AR.ptr = e.pointerId;
  const b = g.btns.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (b) {
    g.hold[b.id] = true;
    g.holdBtn = b.id;
    if (AR.def.btn) AR.def.btn(g, b.id);
    return;
  }
  if (AR.def.down) AR.def.down(g, x, y);
});
arCanvas.addEventListener('pointermove', e => {
  const g = AR.g;
  if (!g || AR.state !== 'play' || !AR.def.move) return;
  const [x, y] = arPos(e);
  AR.def.move(g, x, y, AR.ptr === e.pointerId && e.buttons > 0);
});
function arRelease() {
  const g = AR.g;
  AR.ptr = null;
  if (g) g.hold = {};
}
arCanvas.addEventListener('pointerup', arRelease);
arCanvas.addEventListener('pointercancel', arRelease);
document.addEventListener('keydown', e => {
  if ($('arcade').hidden || !AR.g || e.target.closest?.('#arEnd') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (AR.state === 'ready' && (k === ' ' || k === 'Enter')) {
    e.preventDefault();
    return arBegin();
  }
  if (AR.state !== 'play') return;
  if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(k)) e.preventDefault();
  if (!e.repeat && AR.def.key) AR.def.key(AR.g, k);
  AR.g.keys[k] = true;
});
document.addEventListener('keyup', e => {
  if (!AR.g) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  AR.g.keys[k] = false;
});
// let go of held keys if the window loses focus, so a battery doesn't keep charging
addEventListener('blur', () => {
  if (AR.g) AR.g.keys = {};
  arRelease();
});
addEventListener('resize', () => AR.g && arFit());
$('arClose').onclick = closeArcade;
$('arBack').onclick = arMenu;
$('arcadeBtn').onclick = () => openArcade();
$('arcadeTitleBtn').onclick = () => openArcade();
