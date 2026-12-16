/* ENERGIA — game loop, map interaction, Volta companion, Energy Academy.
 *
 * Load order (see index.html): data.js → engine.js → sprites.js → mapimport.js → game.js.
 *   data.js     producer stats, climates, weather, city names and the Academy text
 *   engine.js   pure simulation with no DOM: city generation, placement rules, hour-by-hour dispatch, scoring
 *   sprites.js  canvas drawing for terrain and producers
 *   game.js     everything the player touches. Sections, in order:
 *                 sound · helpers · canvas & caches · environment · drawing · weather icons · tray ·
 *                 drag & drop · keyboard building · tooltip · building · projection & panels · run a day ·
 *                 achievements · Volta (local analysis, then Claude-powered answers) · Energy Academy ·
 *                 guided tutorial · save & resume · game setup
 *
 * All game state lives in the single object S. Each change calls update(), which re-projects the day and
 * redraws the panels; the map itself is redrawn every animation frame by frame().
 */
{
  ('use strict');
  const $ = id => document.getElementById(id);
  const esc = v =>
    String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = n => Math.round(n).toLocaleString('en');
  const money = n => (n < 0 ? '−' : '') + '$' + fmt(Math.abs(n)) + 'M';
  // Cheat code: type MONEYBAGS (optionally followed by a city code) in the City code box to start with
  // $10,000,000M. Everything else, including money, scores and achievements, works as normal.
  const CHEAT = /^\s*moneybags\s*(\d*)\s*$/i;
  const CHEAT_FUNDS = 10000000;
  // Sandbox Mode: free play with unlimited money, no losing and no day limit
  const canPay = cost => S.sandbox || S.funds >= cost;
  const fundsText = () => (S.sandbox ? '∞' : money(S.funds));
  const pct = v => Math.round(v * 100) + '%';
  const hh = h => String(Math.floor(h) % 24).padStart(2, '0') + ':00';
  const store = {
    get(k) {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, v);
      } catch (e) {}
    }
  };

  const S = {
    city: null,
    mode: 'basic',
    b: [],
    nextId: 1,
    day: 1,
    funds: 0,
    approval: 65,
    layer: 'none',
    running: false,
    hour: 12,
    speed: 1,
    results: [],
    undo: [],
    floats: [],
    armed: null,
    drag: null,
    hover: null,
    selected: null,
    highlights: [],
    highlightUntil: 0,
    live: null,
    proj: null,
    over: false
  };
  const canvas = $('map'),
    ctx = canvas.getContext('2d'),
    wrap = $('mapwrap');
  let tileS = 20,
    dpr = 1,
    terrainCache = null,
    overlayCache = null;
  // animation helpers: reduced-motion users get the calm, static map
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  let fxWater = [],
    cloudSprite = null,
    ghosts = [];

  /* ---------- sound (WebAudio, no files) ---------- */
  let actx = null,
    soundOn = store.get('energia-sound') !== 'off';
  function sfx(kind) {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const notes =
        {
          build: [
            [520, 0.06],
            [780, 0.09]
          ],
          sell: [
            [440, 0.06],
            [300, 0.1]
          ],
          error: [[180, 0.14]],
          dayEnd: [
            [523, 0.1],
            [659, 0.1],
            [784, 0.18]
          ],
          blackout: [[110, 0.25]],
          win: [
            [523, 0.12],
            [659, 0.12],
            [784, 0.12],
            [1046, 0.3]
          ],
          lose: [
            [392, 0.18],
            [330, 0.18],
            [262, 0.35]
          ],
          event: [
            [880, 0.08],
            [660, 0.08],
            [880, 0.12]
          ]
        }[kind] || [];
      let t = actx.currentTime;
      for (const [f, d] of notes) {
        const o = actx.createOscillator(),
          g = actx.createGain();
        o.type = kind === 'blackout' || kind === 'error' ? 'sawtooth' : 'triangle';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(actx.destination);
        o.start(t);
        o.stop(t + d + 0.02);
        t += d * 0.9;
      }
    } catch (e) {}
  }
  function setSound(on) {
    soundOn = on;
    store.set('energia-sound', on ? 'on' : 'off');
    $('soundBtn').textContent = on ? 'Sound on' : 'Sound off';
    $('soundBtn').setAttribute('aria-pressed', on);
  }

  /* ---------- helpers ---------- */
  const techList = () => (S.mode === 'advanced' ? ALL_TECH : BASIC_TECH);
  const avgSun = (() => {
    let s = 0;
    for (let h = 0; h < 24; h++) s += sunShape(h);
    return s / 24;
  })();
  function estAvg(key, q, loss = 0) {
    const d = TECH[key];
    let v;
    if (key === 'solar') v = d.cap * q * avgSun * 0.85;
    else if (key === 'wind' || key === 'offshore') {
      v = 0;
      for (const g of [0.75, 0.88, 1, 1.12, 1.25]) v += windPower(q * g * (key === 'offshore' ? 1.08 : 1), false);
      v = (d.cap * v) / 5;
    } else if (key === 'hydro') v = d.cap * 0.55 * q * Math.min(1, CLIMATES[S.city.climate].rain + 0.3);
    else if (key === 'geothermal') v = d.cap * (0.55 + 0.4 * q);
    else if (key === 'nuclear') v = d.cap * 0.8;
    else if (key === 'biomass') v = d.cap * (0.5 + 0.5 * q);
    else if (key === 'battery') v = 0;
    else v = d.cap;
    return v * (1 - loss);
  }
  const ratingWord = q =>
    q >= 0.8 ? 'Excellent' : q >= 0.6 ? 'Good' : q >= 0.4 ? 'Fair' : q >= 0.2 ? 'Poor' : 'Very poor';
  function bestSites(key, n = 3) {
    return S.city.tiles
      .filter(t => canPlace(S.city, key, t).ok)
      .map(t => ({ t, q: siteQuality(key, t), loss: lossFactor(S.city, t) }))
      .sort((a, b) => b.q * (1 - b.loss) - a.q * (1 - a.loss))
      .slice(0, n);
  }
  function cloneB() {
    return S.b.map(b => ({ ...b }));
  }

  /* ---------- canvas sizing & caches ---------- */
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = wrap.clientWidth,
      h = wrap.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    tileS = canvas.width / MAP_W;
    rebuildCaches();
  }
  function rebuildCaches() {
    if (!S.city) return;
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
    {
      const sp = $('scale').querySelectorAll('span');
      sp[0].textContent = S.layer === 'air' ? 'Clean air' : 'Poor';
      sp[1].textContent = S.layer === 'air' ? 'Heavy smog' : 'Excellent';
    }
    if (S.layer === 'none') return;
    overlayCache = document.createElement('canvas');
    overlayCache.width = canvas.width;
    overlayCache.height = canvas.height;
    const o = overlayCache.getContext('2d');
    if (S.layer === 'air') {
      const src = airSources();
      for (const t of S.city.tiles) {
        const v = airAt(t, src);
        o.globalAlpha = 0.62;
        o.fillStyle = heatColor(v);
        o.fillRect(t.x * tileS, t.y * tileS, tileS + 1, tileS + 1);
      }
      return;
    }
    for (const t of S.city.tiles) {
      const v = t[S.layer];
      if (S.layer !== 'sun' && S.layer !== 'wind' && v <= 0) continue;
      o.globalAlpha = 0.62;
      o.fillStyle = heatColor(v);
      o.fillRect(t.x * tileS, t.y * tileS, tileS + 1, tileS + 1);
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
    for (const b of S.b) {
      const d = TECH[b.key];
      if (!d.air) continue;
      let mwh = 0;
      r.hours.forEach(h => {
        const x = h.snap.find(z => z.id === b.id);
        if (x) mwh += Math.max(0, x.now);
      });
      if (mwh > 0) out.push({ x: b.x, y: b.y, v: (mwh / 24) * d.air });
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
  function frame(ms) {
    const time = ms / 1000;
    if (!S.city) {
      requestAnimationFrame(frame);
      return;
    }
    const s = tileS;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(terrainCache, 0, 0);
    if (overlayCache) ctx.drawImage(overlayCache, 0, 0);
    const motion = !RM.matches,
      wxId = S.city.forecast[S.day] || 'clear';
    if (motion && S.layer === 'none') drawWaterGlints(time, s);
    const key = S.drag?.key || S.armed;
    if (key) {
      for (const t of S.city.tiles) {
        const ok = canPlace(S.city, key, t).ok;
        ctx.fillStyle = ok ? `rgba(80,230,140,${0.18 + 0.5 * siteQuality(key, t) * 0.6})` : 'rgba(10,20,30,.35)';
        ctx.fillRect(t.x * s, t.y * s, s, s);
        if (ok) {
          ctx.strokeStyle = 'rgba(255,255,255,.55)';
          ctx.lineWidth = 1;
          ctx.strokeRect(t.x * s + 0.5, t.y * s + 0.5, s - 1, s - 1);
        }
      }
    }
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
      const age = (ms - (b.t0 || 0)) / 350;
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
    requestAnimationFrame(frame);
  }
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
  function drawWeather(w, time, s, dark) {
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
      const n = live ? 150 : 60,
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
      for (let i = 0; i < (live ? 90 : 45); i++) {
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
      W = WEATHER.find(x => x.id === w);
    if (!el || !W) return;
    el.innerHTML = `${weatherIcon(w)}<div><b>Day ${S.day}</b><span>${W.label}</span></div>`;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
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
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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

  /* ---------- tray ---------- */
  function renderTray() {
    $('tray').innerHTML = techList()
      .map((k, i) => {
        const d = TECH[k];
        return `<button class="pcard" style="--i:${i}" data-k="${k}" title="${esc(d.blurb)}"><span class="sw" style="background:${d.color}"></span><canvas width="96" height="96"></canvas><b>${d.short}</b><small>${money(d.cost)} · ${d.kind === 'storage' ? d.store + ' MWh' : d.cap + ' MW'}</small></button>`;
      })
      .join('');
    document.querySelectorAll('.pcard').forEach(card => {
      const c = card.querySelector('canvas').getContext('2d');
      c.fillStyle = 'rgba(0,0,0,0)';
      drawSprite(c, card.dataset.k, 8, 6, 80, 0.6, 0.8, 0.7);
      card.addEventListener('pointerdown', e => startDrag(e, card.dataset.k));
      card.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          arm(card.dataset.k);
        }
      });
    });
    refreshTray();
  }
  function refreshTray() {
    document.querySelectorAll('.pcard').forEach(c => {
      const k = c.dataset.k,
        none = !S.city.tiles.some(t => canPlace(S.city, k, t).ok && !t.b);
      c.classList.toggle('armed', S.armed === k);
      c.classList.toggle('poor', none || !canPay(TECH[k].cost));
      const sm = c.querySelector('small');
      sm.textContent = none
        ? 'No site here'
        : `${money(TECH[k].cost)} · ${TECH[k].kind === 'storage' ? TECH[k].store + ' MWh' : TECH[k].cap + ' MW'}`;
    });
  }
  function arm(k) {
    S.armed = S.armed === k ? null : k;
    refreshTray();
    if (S.armed) {
      const best = bestSites(k, 1)[0];
      $('trayHint').textContent =
        `${TECH[k].name} selected. Tap a green tile to build${best ? `, best site rating ${pct(best.q)}` : ''}. Tap the card again to cancel.`;
    } else
      $('trayHint').textContent =
        'Drag a producer onto the map. Green tiles accept it. Tap a card, then tap the map, on touch screens.';
  }

  /* ---------- drag & drop ---------- */
  const ghost = $('ghost'),
    gctx = ghost.querySelector('canvas').getContext('2d');
  function startDrag(e, key) {
    if (S.running || S.over) return;
    e.preventDefault();
    S.drag = { key, x0: e.clientX, y0: e.clientY, moved: false, id: e.pointerId };
    gctx.clearRect(0, 0, 64, 64);
    drawSprite(gctx, key, 0, 0, 64, 0.5, 0.8, 0.6);
    window.addEventListener('pointermove', dragMove);
    window.addEventListener('pointerup', dragEnd, { once: true });
    window.addEventListener('pointercancel', dragCancel, { once: true });
  }
  function dragMove(e) {
    const d = S.drag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 6) {
      d.moved = true;
      ghost.hidden = false;
      S.armed = null;
      refreshTray();
      closeInspect();
    }
    if (!d.moved) return;
    ghost.style.left = e.clientX + 'px';
    ghost.style.top = e.clientY + 'px';
    const t = tileFromClient(e.clientX, e.clientY);
    S.hover = t;
    showTip(t, e.clientX, e.clientY);
  }
  function dragEnd(e) {
    window.removeEventListener('pointermove', dragMove);
    const d = S.drag;
    S.drag = null;
    ghost.hidden = true;
    if (!d) return;
    if (!d.moved) {
      arm(d.key);
      return;
    }
    const t = tileFromClient(e.clientX, e.clientY);
    hideTip();
    if (t) place(d.key, t);
    S.hover = null;
  }
  function dragCancel() {
    window.removeEventListener('pointermove', dragMove);
    S.drag = null;
    ghost.hidden = true;
    hideTip();
  }
  function tileFromClient(cx, cy) {
    const r = canvas.getBoundingClientRect();
    if (cx < r.left || cy < r.top || cx > r.right || cy > r.bottom) return null;
    const x = Math.floor(((cx - r.left) / r.width) * MAP_W),
      y = Math.floor(((cy - r.top) / r.height) * MAP_H);
    return tileAt(S.city, x, y);
  }

  /* ---------- tooltip ---------- */
  const tip = $('tip');
  function bar(v) {
    return `<div class="bar"><i style="width:${Math.round(v * 100)}%"></i></div>`;
  }
  function showTip(t, cx, cy) {
    if (!t) {
      hideTip();
      return;
    }
    const key = S.drag?.key || S.armed;
    let h;
    if (key) {
      const c = canPlace(S.city, key, t),
        d = TECH[key];
      if (!c.ok) h = `<b>${d.name}</b><span class="no">${esc(c.why)}</span>`;
      else {
        const q = siteQuality(key, t),
          loss = lossFactor(S.city, t),
          avg = estAvg(key, q, loss);
        h =
          `<b>${d.name}</b>${terrainLabel(t.type)}${d.res ? `<br>Site rating <span class="ok">${pct(q)} · ${ratingWord(q)}</span>${bar(q)}` : ''}` +
          (d.kind === 'storage'
            ? `Stores ${d.store} MWh, delivers up to ${d.cap} MW`
            : d.kind === 'dispatch'
              ? `Up to ${fmt(d.cap * (key === 'biomass' ? 0.5 + 0.5 * q : 1) * (1 - loss))} MW on demand`
              : `Average ≈ ${fmt(avg)} MW`) +
          `<br>Habitat −${d.habitat}${d.air ? ` · <span class="no">Smoke ${d.air >= 0.5 ? 'heavy' : d.air >= 0.2 ? 'moderate' : 'light'}</span>` : ''}${key === 'hydro' ? ` · floods ${floodTiles(S.city, t).length} tiles` : ''}<br>Line loss ${pct(loss)} · Cost ${money(d.cost)}${!canPay(d.cost) ? ' <span class="no">(not enough funds)</span>' : ''}`;
      }
    } else {
      const b = t.b;
      if (b) {
        const d = TECH[b.key];
        h = `<b>${d.name}</b>${b.online > S.day ? `Online in ${b.online - S.day} day(s)` : `Site rating ${pct(b.q)}`}<br>Click for details`;
      } else if (t.flooded) h = `<b>Reservoir</b>Flooded by a dam upstream. Nothing can be built here.`;
      else {
        h =
          `<b>${terrainLabel(t.type)}</b>Sun ${pct(t.sun)}${bar(t.sun)}Wind ${pct(t.wind)}${bar(t.wind)}` +
          (t.water > 0 ? `River flow ${pct(t.water)}${bar(t.water)}` : '') +
          (t.heat > 0 ? `Ground heat ${pct(t.heat)}${bar(t.heat)}` : '') +
          (t.bio > 0.18 && S.mode === 'advanced' ? `Forest fuel ${pct(t.bio)}${bar(t.bio)}` : '');
      }
    }
    tip.innerHTML = h;
    tip.hidden = false;
    const r = wrap.getBoundingClientRect();
    let x = cx - r.left + 16,
      y = cy - r.top + 16;
    if (x + 260 > r.width) x = cx - r.left - 260;
    if (y + 150 > r.height) y = cy - r.top - 150;
    tip.style.left = Math.max(4, x) + 'px';
    tip.style.top = Math.max(4, y) + 'px';
  }
  function hideTip() {
    tip.hidden = true;
  }
  canvas.addEventListener('pointermove', e => {
    if (S.drag || S.running) return;
    if (e.pointerType === 'touch') return;
    const t = tileFromClient(e.clientX, e.clientY);
    S.hover = t;
    showTip(t, e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => {
    if (!S.drag) {
      S.hover = null;
      hideTip();
    }
  });
  canvas.addEventListener('click', e => {
    if (S.running || S.over) return;
    const t = tileFromClient(e.clientX, e.clientY);
    if (!t) return;
    if (S.armed) {
      if (place(S.armed, t) && !canPay(TECH[S.armed].cost)) arm(S.armed);
      return;
    }
    inspectTile(t);
  });

  /* ---------- keyboard building ---------- */
  canvas.addEventListener('keydown', e => {
    if (S.running || S.over || !S.city) return;
    const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!S.hover) S.hover = S.city.center;
    if (mv) {
      e.preventDefault();
      S.hover = tileAt(
        S.city,
        Math.max(0, Math.min(MAP_W - 1, S.hover.x + mv[0])),
        Math.max(0, Math.min(MAP_H - 1, S.hover.y + mv[1]))
      );
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (S.armed) {
        if (place(S.armed, S.hover) && !canPay(TECH[S.armed].cost)) arm(S.armed);
      } else inspectTile(S.hover);
    } else return;
    const r = canvas.getBoundingClientRect();
    showTip(S.hover, r.left + ((S.hover.x + 0.5) * r.width) / MAP_W, r.top + ((S.hover.y + 0.5) * r.height) / MAP_H);
  });
  canvas.addEventListener('focus', () => {
    if (!S.city) return;
    const best = S.armed && bestSites(S.armed, 1)[0];
    S.hover = best ? best.t : S.hover || S.city.center;
  });

  /* ---------- building ---------- */
  function place(key, t) {
    const c = canPlace(S.city, key, t),
      d = TECH[key];
    if (!c.ok) {
      sfx('error');
      toastVolta(`${d.short} can’t go there: ${c.why.toLowerCase()}.`);
      return false;
    }
    if (!canPay(d.cost)) {
      toastVolta(
        `You need ${money(d.cost)} for a ${d.name.toLowerCase()} but have ${money(S.funds)}. Run a day to earn more, or sell something.`
      );
      return false;
    }
    const b = {
      id: S.nextId++,
      key,
      x: t.x,
      y: t.y,
      q: siteQuality(key, t),
      loss: lossFactor(S.city, t),
      soc: key === 'battery' ? TECH.battery.store * 0.5 : 0,
      online: S.day + (S.mode === 'advanced' ? d.build || 0 : 0),
      builtDay: S.day,
      now: 0
    };
    const before = S.proj ? { rel: S.proj.reliability, clean: S.proj.cleanShare } : null;
    b.t0 = performance.now();
    b.link = nearestCity(t);
    t.b = b;
    S.b.push(b);
    if (!S.sandbox) S.funds -= d.cost;
    if (key === 'hydro') {
      b.flood = floodTiles(S.city, t);
      b.flood.forEach(f => (f.flooded = b.id));
    }
    S.highlights = S.highlights.filter(h => h !== t);
    if (!S.quiet) onBuildComment(b, t);
    sfx('build');
    S.undo.push(b.id);
    update();
    if (!S.sandbox) floatText(t.x, t.y, '−' + money(d.cost), '#ffd0b8');
    if (before && !S.quiet) {
      const dr = (S.proj.reliability - before.rel) * 100,
        dc = (S.proj.cleanShare - before.clean) * 100;
      const bits = [];
      if (Math.abs(dr) >= 0.5) bits.push(`reliability ${dr > 0 ? '+' : ''}${dr.toFixed(0)} pts`);
      if (Math.abs(dc) >= 0.5) bits.push(`clean ${dc > 0 ? '+' : ''}${dc.toFixed(0)} pts`);
      if (bits.length)
        setTimeout(
          () =>
            floatText(
              t.x,
              t.y + 1.2,
              bits[0].replace('reliability', '⚡').replace(' pts', '%'),
              dr >= 0 ? '#8ff0b4' : '#ffa08f'
            ),
          350
        );
      const last = log.lastElementChild;
      if (bits.length && last)
        last.insertAdjacentHTML(
          'beforeend',
          `<p><b>Projection:</b> ${bits.join(', ')} → ${(S.proj.reliability * 100).toFixed(1)}% reliable, ${pct(S.proj.cleanShare)} clean.</p>`
        );
    }
    return true;
  }
  function nearestCity(t) {
    let best = null,
      m = 1e9;
    for (const c of S.city.cityTiles) {
      const d = Math.hypot(c.x - t.x, c.y - t.y);
      if (d < m) {
        m = d;
        best = c;
      }
    }
    return best && m > 0.5 ? { x: best.x, y: best.y } : null;
  }
  function remove(b) {
    const refund = b.builtDay === S.day ? TECH[b.key].cost : Math.round(TECH[b.key].cost * 0.4);
    sfx('sell');
    if (!S.sandbox) S.funds += refund;
    S.b = S.b.filter(x => x !== b);
    if (!RM.matches) ghosts.push({ key: b.key, x: b.x, y: b.y, t0: performance.now() });
    (b.flood || []).forEach(f => delete f.flooded);
    tileAt(S.city, b.x, b.y).b = null;
    S.selected = null;
    closeInspect();
    toastVolta(
      `${TECH[b.key].name} removed. ${refund === TECH[b.key].cost ? 'Built today, so you got a full refund' : 'Recovered ' + money(refund) + ' (40% resale)'}.`
    );
    update();
  }
  function inspectTile(t) {
    const el = $('inspect');
    hideTip();
    if (t.b) {
      const b = t.b,
        d = TECH[b.key];
      S.selected = b;
      const last = S.results.at(-1),
        mwh = last && last.unitMWh ? last.unitMWh[b.id] : null;
      el.innerHTML = `<h3>${d.name}</h3><p>${esc(d.blurb)}</p>
      <div class="row"><span>Site rating</span><b>${d.res ? pct(b.q) + ' · ' + ratingWord(b.q) : 'Not weather-dependent'}</b></div>
      <div class="row"><span>${d.kind === 'storage' ? 'Charge' : 'Expected average'}</span><b>${d.kind === 'storage' ? fmt(b.soc) + ' / ' + d.store + ' MWh' : d.kind === 'dispatch' ? 'Up to ' + fmt(d.cap * (1 - b.loss)) + ' MW' : '≈ ' + fmt(estAvg(b.key, b.q, b.loss)) + ' MW'}</b></div>
      ${mwh != null ? `<div class="row"><span>Yesterday</span><b>${fmt(mwh)} MWh</b></div>` : ''}
      <div class="row"><span>Line loss</span><b>${pct(b.loss)}</b></div>
      <div class="row"><span>Habitat cost</span><b>−${d.habitat}${b.flood ? ` · ${b.flood.length} tiles flooded` : ''}</b></div>
      <p>${esc(d.impact)}</p>
      <div class="row"><span>Upkeep</span><b>${money(d.upkeep)}/day${d.fuel ? ' + fuel' : ''}</b></div>
      ${b.online > S.day ? `<div class="row"><span>Status</span><b>Online in ${b.online - S.day} day(s)</b></div>` : ''}
      <div class="btns"><button class="btn danger" id="rmBtn">${b.builtDay === S.day ? 'Undo build (full refund)' : 'Sell for ' + money(TECH[b.key].cost * 0.4)}</button><button class="btn" id="inClose">Close</button></div>`;
      el.hidden = false;
      $('rmBtn').onclick = () => remove(b);
    } else {
      S.selected = null;
      const fits = techList()
        .filter(k => canPlace(S.city, k, t).ok)
        .sort((a, b) => siteQuality(b, t) - siteQuality(a, t));
      el.innerHTML = `<h3>${terrainLabel(t.type)}</h3><p>Tile ${t.x + 1}, ${t.y + 1}</p>
      <div class="row"><span>Sun</span><b>${pct(t.sun)} · ${ratingWord(t.sun)}</b></div>
      <div class="row"><span>Wind</span><b>${pct(t.wind)} · ${ratingWord(t.wind)}</b></div>
      ${t.water > 0 ? `<div class="row"><span>River flow</span><b>${pct(t.water)}</b></div>` : ''}${t.heat > 0 ? `<div class="row"><span>Ground heat</span><b>${pct(t.heat)}</b></div>` : ''}
      ${S.mode === 'advanced' && t.bio > 0.18 ? `<div class="row"><span>Forest fuel</span><b>${pct(t.bio)}</b></div>` : ''}
      <div class="row"><span>Distance to city</span><b>${distToCity(S.city, t).toFixed(1)} tiles</b></div>
      <p>${fits.length ? 'Can host: ' + fits.map(k => TECH[k].short).join(', ') : 'Nothing can be built here.'}</p>
      <div class="btns">${fits
        .slice(0, 2)
        .map(k => `<button class="btn primary" data-b="${k}">Build ${TECH[k].short}</button>`)
        .join('')}<button class="btn" id="inClose">Close</button></div>`;
      el.hidden = false;
      el.querySelectorAll('[data-b]').forEach(
        x =>
          (x.onclick = () => {
            if (place(x.dataset.b, t)) closeInspect();
          })
      );
    }
    $('inClose').onclick = closeInspect;
  }
  function closeInspect() {
    $('inspect').hidden = true;
    S.selected = null;
  }

  /* ---------- projection & panels ---------- */
  function project() {
    const bs = cloneB();
    S.proj = simulateDay(S.city, bs, S.day, S.city.forecast[S.day]);
    S.projN1 = null;
    if (S.hard) {
      // reserve check: what happens if the biggest running plant trips today?
      const big = biggestPlant();
      if (big) {
        const r = simulateDay(S.city, cloneB(), S.day, S.city.forecast[S.day], [big.id]);
        S.projN1 = { big, reliability: r.reliability };
      }
    }
  }
  function biggestPlant() {
    const run = S.b.filter(b => b.key !== 'battery' && b.online <= S.day);
    return run.length ? run.reduce((a, b) => (TECH[b.key].cap > TECH[a.key].cap ? b : a)) : null;
  }
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
  const modeName = () =>
    S.sandbox ? 'Sandbox' : S.hard ? 'Meltdown' : S.endless ? 'Endless' : S.mode === 'advanced' ? 'Advanced' : 'Basic';
  function nextStep() {
    const el = $('nextstep');
    if (!S.city || S.over) {
      el.innerHTML = '';
      return;
    }
    const p = S.proj;
    let tag, txt;
    if (S.day === 1 && !S.results.length) {
      if (!S.b.length) {
        tag = 'Step 1 of 3';
        txt = 'Drag a producer card onto a green tile on the map, or ask Volta to “Build me a starter grid”.';
      } else if (p.reliability < 0.97) {
        tag = 'Step 2 of 3';
        txt = `Red on the chart means blackout (${(100 - p.reliability * 100).toFixed(0)}% of demand unmet). Keep building, or ask Volta what to build.`;
      } else {
        tag = 'Step 3 of 3';
        txt = 'Your projection looks good. Press Run day to watch 24 hours play out.';
      }
    } else {
      const ev = S.city.events.find(e => e.day === S.day);
      tag = S.hard ? `Day ${S.day} · Threat ${ROMAN[threatTier(S.city, S.day)]}` : `Day ${S.day}`;
      txt = ev
        ? `${ev.title}. ${ev.text}`
        : S.hard && p.reliability >= 0.97 && S.projN1 && S.projN1.reliability < 0.97
          ? `Projection ${(p.reliability * 100).toFixed(1)}%, but if your ${TECH[S.projN1.big.key].short.toLowerCase()} breaks down it drops to ${(S.projN1.reliability * 100).toFixed(1)}%. Build some spare capacity.`
          : p.reliability < 0.97
            ? `Demand grew. The projection is ${(p.reliability * 100).toFixed(1)}% reliable: build more before you run the day.`
            : `Projection: ${(p.reliability * 100).toFixed(1)}% reliable, ${pct(p.cleanShare)} clean. Improve it, or run the day.`;
    }
    const html = `<b>${esc(tag)}</b><span>${esc(txt)}</span>`;
    if (el.innerHTML === html) return;
    el.innerHTML = html;
    // replay the fade only when the step text actually changes
    el.classList.remove('fresh');
    void el.offsetWidth;
    el.classList.add('fresh');
  }
  function update() {
    extendCity(S.city, S.day + 14);
    $('retireBtn').hidden = !(S.endless && !S.over && S.results.length > 0);
    setTimeout(saveGame, 0);
    if ($('starterBtn')) $('starterBtn').hidden = !(S.day === 1 && !S.b.length);
    project();
    setTimeout(nextStep, 0);
    setTimeout(fdSync, 0);
    S.smog = new Map();
    {
      const r = S.proj;
      S.b.forEach(b => {
        const d = TECH[b.key];
        if (!d.air) return;
        let m = 0;
        r.hours.forEach(h => {
          const x = h.snap.find(z => z.id === b.id);
          if (x) m += Math.max(0, x.now);
        });
        S.smog.set(b.id, m / 24 / d.cap);
      });
    }
    if (S.layer === 'air') buildOverlay();
    refreshTray();
    renderTop();
    renderStats(S.proj, true);
    drawChart(S.proj, 24, true);
    renderForecast();
    renderObjectives();
  }
  function renderTop() {
    const c = S.city,
      C = CLIMATES[c.climate];
    $('cityName').textContent = c.name;
    $('cityMeta').textContent =
      `${C.label} · ${fmt(c.pop / 1000)}k people · ${c.coast === 'none' ? 'Inland, lake' : 'Coastal'}${c.volcanic ? ' · Volcanic' : ''} · ${modeName()} · Code ${c.seed}${S.cheat ? ' · Cheat: MONEYBAGS' : ''}`;
    $('dayLbl').textContent = S.sandbox ? 'Sandbox day' : S.hard ? 'Meltdown day' : S.endless ? 'Endless day' : 'Day';
    $('threatMeter').hidden = !S.hard;
    if (S.hard) {
      const tier = threatTier(c, S.day);
      $('threatVal').textContent = `${ROMAN[tier]} · ${fmt(S.score)} pts`;
      $('threatMeter').dataset.tier = Math.min(5, tier);
    }
    $('dayVal').textContent = S.endless ? `${S.day}` : `${Math.min(S.day, c.days)}/${c.days}`;
    $('clockVal').textContent = S.running ? hh(S.hour) : 'Planning';
    if (S.sandbox) setMeter($('fundsVal'), NaN, fundsText);
    else setMeter($('fundsVal'), S.funds, v => money(Math.round(v)), !S.running);
    $('sandbox').hidden = !S.sandbox;
    $('editBtn').hidden = !S.sandbox;
    if (S.sandbox) $('sbWeather').value = S.city.forecast[S.day];
    const env = envScore(S.running && S.live ? S.live : S.proj);
    setMeter($('envVal'), env, v => Math.round(v), !S.running);
    $('envVal').classList.toggle('warn', env < 60);
    setMeter($('apprVal'), S.approval, v => Math.round(v) + '%', !S.running);
    $('apprBar').style.width = Math.max(0, Math.min(100, S.approval)) + '%';
  }
  // count a header number up or down to its new value, flashing green or red on a real change
  function setMeter(el, v, f, flash = true) {
    if (Number.isNaN(v)) {
      cancelAnimationFrame(el._raf);
      el._v = el._to = undefined;
      el.textContent = f(v);
      return;
    }
    if (el._to === v) return;
    const from = el._v ?? v;
    el._to = v;
    cancelAnimationFrame(el._raf);
    if (RM.matches || from === v || !document.body.contains(el)) {
      el._v = v;
      el.textContent = f(v);
      return;
    }
    if (flash && Math.round(v) !== Math.round(from)) {
      el.classList.remove('up', 'down');
      void el.offsetWidth; // restart the CSS animation
      el.classList.add(v > from ? 'up' : 'down');
    }
    const t0 = performance.now(),
      dur = flash ? 700 : 200;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur),
        e = 1 - (1 - k) ** 3;
      el._v = from + (v - from) * e;
      el.textContent = f(el._v);
      if (k < 1) el._raf = requestAnimationFrame(step);
    };
    el._raf = requestAnimationFrame(step);
  }
  const SRC_ORDER = [
    'nuclear',
    'geothermal',
    'coal',
    'hydro',
    'wind',
    'offshore',
    'solar',
    'biomass',
    'gas',
    'battery'
  ];
  function renderStats(r, proj) {
    const cap = S.b
      .filter(b => b.key !== 'battery' && b.online <= S.day)
      .reduce((s, b) => s + TECH[b.key].cap * (1 - b.loss), 0);
    const rel = r.reliability,
      cl = r.cleanShare;
    // the three numbers that matter most stay visible; the rest open with "More stats"
    $('stats').innerHTML = [
      ['Reliability', (rel * 100).toFixed(1) + '%', rel >= 0.97 ? 'good' : rel < 0.9 ? 'bad' : ''],
      ['Clean share', pct(cl), cl * 100 >= S.city.cleanTarget ? 'good' : ''],
      [proj ? 'Projected net' : 'Day net', (r.net >= 0 ? '+' : '') + money(r.net), r.net >= 0 ? 'good' : 'bad'],
      ['Peak demand', fmt(r.peakDemand) + ' MW'],
      ['Capacity', fmt(cap) + ' MW', cap >= r.peakDemand ? 'good' : 'bad'],
      ['Air quality', Math.round(r.air) + '/100', r.air >= 70 ? 'good' : r.air < 50 ? 'bad' : ''],
      ['Habitat', Math.round(habitat()) + '/100', habitat() >= 70 ? 'good' : habitat() < 50 ? 'bad' : ''],
      S.b.some(b => b.key === 'nuclear')
        ? ['Spent fuel', fmt(r.spentKg) + ' kg']
        : ['Cooling water', r.waterML.toFixed(1) + ' ML'],
      ['CO₂', fmt(r.co2) + ' t']
    ]
      .map(
        ([a, b, c], i) =>
          `<div class="stat${i > 2 ? ' more' : ''}"><span>${a}</span><b class="${c || ''}">${b}</b></div>`
      )
      .join('');
    const used = SRC_ORDER.filter(k => r.bySource[k] > 0);
    $('legend').innerHTML =
      used.map(k => `<span><i style="background:${TECH[k].color}"></i>${TECH[k].short}</span>`).join('') +
      `<span><i style="background:transparent;border:2px solid currentColor"></i>Demand</span><span><i style="background:#d9473a"></i>Shortfall</span>`;
  }
  function drawChart(r, upto, proj) {
    const c = $('chart'),
      W = c.clientWidth,
      H = c.clientHeight;
    if (!W) return;
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const ink = getComputedStyle(document.body).color,
      L = 30,
      B = 18,
      pw = W - L - 4,
      ph = H - B - 6;
    const max =
      Math.max(
        ...r.hours.map(x =>
          Math.max(
            x.demand,
            Object.values(x.out).reduce((a, b) => a + b, 0)
          )
        )
      ) * 1.1 || 1;
    const X = h => L + (h / 23) * pw,
      Y = v => 6 + ph - (v / max) * ph;
    g.font = '12px Manrope, sans-serif';
    g.fillStyle = ink;
    g.globalAlpha = 0.55;
    g.textAlign = 'right';
    for (const v of [0, max / 2 / 1.1, max / 1.1]) {
      g.fillText(fmt(v), L - 4, Y(v) + 4);
      g.globalAlpha = 0.12;
      g.fillRect(L, Y(v), pw, 1);
      g.globalAlpha = 0.55;
    }
    for (const h of [0, 6, 12, 18, 23]) {
      g.textAlign = h === 0 ? 'left' : h === 23 ? 'right' : 'center';
      g.fillText(hh(h), h === 0 ? L : X(h), H - 3);
    }
    g.globalAlpha = proj ? 0.75 : 1;
    const n = Math.max(1, Math.min(24, Math.ceil(upto)));
    const acc = new Array(24).fill(0);
    for (const k of SRC_ORDER) {
      if (!(r.bySource[k] > 0)) continue;
      g.fillStyle = TECH[k].color;
      g.beginPath();
      g.moveTo(X(0), Y(acc[0]));
      for (let h = 0; h < n; h++) g.lineTo(X(h), Y(acc[h] + r.hours[h].out[k]));
      for (let h = n - 1; h >= 0; h--) {
        g.lineTo(X(h), Y(acc[h]));
      }
      g.closePath();
      g.fill();
      for (let h = 0; h < n; h++) acc[h] += r.hours[h].out[k];
    }
    g.fillStyle = '#d9473a';
    g.beginPath();
    g.moveTo(X(0), Y(acc[0]));
    for (let h = 0; h < n; h++) g.lineTo(X(h), Y(acc[h] + r.hours[h].unmet));
    for (let h = n - 1; h >= 0; h--) g.lineTo(X(h), Y(acc[h]));
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = ink;
    g.lineWidth = 2;
    g.setLineDash(proj ? [5, 4] : []);
    g.beginPath();
    r.hours.forEach((x, h) => {
      h === 0 ? g.moveTo(X(h), Y(x.demand)) : g.lineTo(X(h), Y(x.demand));
    });
    g.stroke();
    g.setLineDash([]);
    if (!proj && upto < 24) {
      g.fillStyle = '#ff6b2c';
      g.fillRect(X(Math.min(23, upto)), 6, 2, ph);
    }
    $('chartTitle').textContent = proj ? `Day ${S.day} projection` : `Day ${S.day} live`;
    $('chartNote').textContent = 'MW by hour';
  }
  {
    const cv = $('chart'),
      tipc = $('ctip');
    const show = e => {
      const r = S.running ? S.live : S.proj;
      if (!r) return;
      const rect = cv.getBoundingClientRect(),
        L = 30,
        pw = rect.width - L - 4;
      const h = Math.max(0, Math.min(23, Math.round(((e.clientX - rect.left - L) / pw) * 23)));
      if (S.running && h > S.hour) {
        tipc.hidden = true;
        return;
      }
      const x = r.hours[h],
        rows = SRC_ORDER.filter(k => x.out[k] > 0.5)
          .map(k => `<div><i style="background:${TECH[k].color}"></i>${TECH[k].short} ${fmt(x.out[k])} MW</div>`)
          .join('');
      tipc.innerHTML = `<b>${hh(h)}</b><div>Demand ${fmt(x.demand)} MW</div>${rows}${x.unmet > 0.5 ? `<div style="color:#ffa08f">Shortfall ${fmt(x.unmet)} MW</div>` : ''}${x.socMax ? `<div>Batteries ${pct(x.soc / x.socMax)} full</div>` : ''}`;
      tipc.hidden = false;
      const px = e.clientX - rect.left;
      tipc.style.left = (px > rect.width / 2 ? Math.max(0, px - tipc.offsetWidth - 10) : px + 10) + 'px';
    };
    cv.addEventListener('pointermove', show);
    cv.addEventListener('pointerdown', show);
    cv.addEventListener('pointerleave', () => (tipc.hidden = true));
  }
  function renderForecast() {
    const w = S.city.forecast[S.day],
      W = WEATHER.find(x => x.id === w);
    $('forecast').innerHTML =
      `${weatherIcon(w)}<div><b>Day ${Math.min(S.day, S.city.days)} forecast: ${W.label}</b><p>${weatherAdvice[w]}</p></div>`;
    $('sky').innerHTML = `${weatherIcon(w)}<span>${W.label}</span>`;
    const first = S.endless ? Math.max(1, S.day - 2) : 1;
    $('strip').innerHTML = Array.from({ length: Math.min(10, S.city.days) }, (_, i) => {
      const d = first + i,
        w = S.city.forecast[d],
        ev = S.city.events.find(e => e.day === d);
      return `<div class="${d === S.day && !S.over ? 'today' : d < S.day ? 'past' : ''} ${ev ? 'ev' : ''}" title="Day ${d}: ${WEATHER.find(x => x.id === w).label}${ev ? ' · ' + ev.title : ''}">${weatherIcon(w)}<span>${d}</span></div>`;
    }).join('');
    const evToday = S.city.events.find(e => e.day === S.day);
    $('forecast').parentElement.querySelector('.eventcard')?.remove();
    if (evToday && !S.over)
      $('strip').insertAdjacentHTML(
        'afterend',
        `<div class="eventcard"><b>Today: ${esc(evToday.title)}</b>${esc(evToday.text)}</div>`
      );
    const nxt = S.city.forecast[S.day + 1];
    $('runSub').textContent = S.over
      ? 'Game over'
      : nxt && S.day < S.city.days
        ? `Then: ${WEATHER.find(x => x.id === nxt).label}`
        : 'Final day';
  }
  function totals() {
    const r = S.results;
    if (!r.length) return { reliability: 0, clean: 0 };
    const dem = r.reduce((s, x) => s + x.demand, 0),
      sv = r.reduce((s, x) => s + x.served, 0);
    const gen = r.reduce((s, x) => s + x.gen, 0),
      cl = r.reduce((s, x) => s + x.cleanMWh, 0);
    const air = r.reduce((s, x) => s + x.air, 0) / r.length;
    const rev = r.reduce((s, x) => s + x.revenue, 0),
      run = r.reduce((s, x) => s + x.fuel + x.upkeep + x.carbon, 0);
    const wasted = r.reduce((s, x) => s + x.curtailed + x.lossMWh, 0),
      made = r.reduce((s, x) => s + x.gen + x.lossMWh, 0);
    const co2 = r.reduce((s, x) => s + x.co2, 0),
      coalCo2 = sv * TECH.coal.co2;
    return {
      reliability: sv / dem,
      clean: gen ? cl / gen : 0,
      approval: S.approval,
      air,
      env: 0.5 * air + 0.5 * habitat(),
      afford: Math.max(0, Math.min(1, 1 - run / Math.max(1, rev))),
      waste: made ? wasted / made : 0,
      co2,
      avoided: Math.max(0, coalCo2 - co2)
    };
  }
  function renderObjectives() {
    const t = totals(),
      c = S.city;
    const items = [
      [
        'Keep the lights on',
        'Reliability ≥ 97%',
        S.results.length ? (t.reliability * 100).toFixed(1) + '%' : '—',
        S.results.length ? Math.min(1, Math.max(0, (t.reliability - 0.8) / 0.17)) : 0
      ],
      [
        'Go clean',
        `Clean share ≥ ${c.cleanTarget}%`,
        S.results.length ? pct(t.clean) : '—',
        S.results.length ? Math.min(1, (t.clean * 100) / c.cleanTarget) : 0
      ],
      [
        'Protect nature',
        'Environment ≥ 60',
        S.results.length ? Math.round(t.env) : Math.round(envScore(S.proj)),
        Math.min(1, (S.results.length ? t.env : envScore(S.proj)) / 80)
      ],
      [
        'Win the public',
        `Approval above ${S.hard ? 20 : 15}%`,
        Math.round(S.approval) + '%',
        Math.min(1, S.approval / 80)
      ]
    ];
    if (S.hard && S.projN1)
      items.push([
        'Survive a breakdown',
        `Biggest plant trips: still ≥ 97%`,
        (S.projN1.reliability * 100).toFixed(1) + '%',
        Math.min(1, Math.max(0, (S.projN1.reliability - 0.8) / 0.17))
      ]);
    const met = items.filter(x => x[3] >= 0.999).length;
    $('goalSum').textContent =
      S.results.length || S.b.length ? `${met} of ${items.length} met` : `${items.length} goals`;
    $('objectives').innerHTML =
      `<p style="margin:0;font-size:13px;color:var(--muted)">Goals follow UN SDG 7: reliable, affordable, clean energy for all.</p>` +
      items
        .map(
          ([a, b, v, p]) =>
            `<div class="obj"><span><b>${a}</b> · ${b}</span><b>${v}</b><i><em style="width:${p * 100}%"></em></i></div>`
        )
        .join('');
  }

  /* ---------- run a day ---------- */
  let lastT = 0;
  function runDay() {
    if (S.running || S.over || S.editing) return;
    closeInspect();
    S.armed = null;
    refreshTray();
    hideTip();
    if (!S.b.length) {
      say('<p>Build at least one producer first. Drag a card from the tray onto a green tile.</p>');
      return;
    }
    S.running = true;
    $('runBtn').disabled = true;
    fdSync();
    document.querySelectorAll('.pcard').forEach(c => (c.disabled = true));
    const trips = rollTrips(S.city, S.b, S.day);
    const res = simulateDay(S.city, S.b, S.day, S.city.forecast[S.day], trips);
    if (trips.length) {
      const names = trips.map(id => S.b.find(b => b.id === id));
      names.forEach((b, i) => setTimeout(() => floatText(b.x, b.y - 0.5, 'Breakdown!', '#ff8a7a'), 400 + i * 350));
      say(
        `<p><b>Breakdown${trips.length > 1 ? 's' : ''}!</b> Your ${names.map(b => TECH[b.key].short.toLowerCase()).join(' and your ')} ${trips.length > 1 ? 'have' : 'has'} tripped offline for today. ${S.projN1 && S.projN1.reliability >= 0.97 ? 'Your spare capacity should cover it.' : 'Watch the chart for red.'}</p>`
      );
      sfx('blackout');
    }
    res.unitMWh = {};
    res.hours.forEach(h =>
      h.snap.forEach(x => {
        res.unitMWh[x.id] = (res.unitMWh[x.id] || 0) + Math.max(0, x.now);
      })
    );
    S.live = res;
    S.hour = 0;
    lastT = performance.now();
    const dur = S.speed === 1 ? 9000 : S.speed === 2 ? 4500 : 1800;
    const tick = now => {
      S.hour = Math.min(24, S.hour + ((now - lastT) / dur) * 24);
      lastT = now;
      drawChart(res, S.hour, false);
      renderTop();
      if (S.hour < 24) requestAnimationFrame(tick);
      else finishDay(res);
    };
    requestAnimationFrame(tick);
  }
  function finishDay(res) {
    S.running = false;
    S.hour = 12;
    $('runBtn').disabled = false;
    document.querySelectorAll('.pcard').forEach(c => (c.disabled = false));
    const gen = ALL_TECH.reduce((s, k) => s + (k === 'battery' ? 0 : res.bySource[k]), 0);
    res.gen = gen;
    res.cleanMWh = gen * res.cleanShare;
    res.lossMWh = S.b.reduce((sum, b) => {
      const m = res.unitMWh[b.id] || 0;
      return sum + (b.loss < 1 ? (m * b.loss) / (1 - b.loss) : 0);
    }, 0);
    const dA = approvalChange(res, S.hard);
    const hab = habitat();
    if (hab < 50) {
      const backlash = (50 - hab) * 0.12;
      res.backlash = backlash;
    } // too much land lost to power plants
    const dTot = dA - (res.backlash || 0);
    if (!S.sandbox) S.funds += res.net;
    S.approval = Math.max(0, Math.min(100, S.approval + dTot));
    res.dA = dTot;
    res.day = S.day;
    if (S.hard) {
      res.points = meltdownPoints(res, res.tier);
      S.score += res.points;
    }
    S.results.push(res);
    renderStats(res, false);
    if (res.unmet > res.demand * 0.02) sfx('blackout');
    else sfx('dayEnd');
    {
      const c = S.city.center;
      if (!S.sandbox)
        floatText(c.x, c.y - 1, (res.net >= 0 ? '+' : '') + money(res.net), res.net >= 0 ? '#8ff0b4' : '#ffa08f');
      if (res.reliability < 0.97) setTimeout(() => floatText(c.x, c.y + 0.5, 'Blackouts!', '#ff8a7a'), 300);
    }
    checkAchievements(res, false);
    const ended = (!S.endless && S.day >= S.city.days) || failReason();
    const deb = debrief(res);
    if (ended) {
      S.over = true;
      endGame();
    } else {
      S.day++;
      update();
      dayReport(res, deb);
      if (S.hard && threatTier(S.city, S.day) > res.tier)
        setTimeout(
          () =>
            say(
              `<p><b>Threat level ${ROMAN[threatTier(S.city, S.day)]}.</b> From today demand grows faster, the carbon charge is ${Math.round(35 * (threatTier(S.city, S.day) - 1))}% and upkeep ${Math.round(12 * (threatTier(S.city, S.day) - 1))}% higher than at the start, breakdowns are more likely and city events get nastier. Each day is now worth more points.</p>`
            ),
          400
        );
    }
    say(deb);
  }
  function dayReport(r, deb) {
    if (S.city.events.some(e => e.day === S.day)) setTimeout(() => sfx('event'), 600);
    modal(`<h2>Day ${r.day} report</h2>
    <div class="rgrid">
      <div class="stat"><span>Reliability</span><b class="${r.reliability >= 0.97 ? 'good' : 'bad'}">${(r.reliability * 100).toFixed(1)}%</b></div>
      <div class="stat"><span>Clean share</span><b>${pct(r.cleanShare)}</b></div>
      <div class="stat"><span>Approval</span><b class="${r.dA >= 0 ? 'good' : 'bad'}">${r.dA >= 0 ? '+' : ''}${r.dA.toFixed(1)}</b></div>
      <div class="stat"><span>Air quality</span><b class="${r.air >= 70 ? 'good' : r.air < 50 ? 'bad' : ''}">${Math.round(r.air)}/100</b></div>
      <div class="stat"><span>Habitat</span><b>${Math.round(habitat())}/100</b></div>
      <div class="stat"><span>CO₂</span><b>${fmt(r.co2)} t</b></div>
      <div class="stat"><span>Revenue</span><b>${money(r.revenue)}</b></div>
      <div class="stat"><span>Fuel, upkeep${r.carbon ? ', carbon' : ''}</span><b>${money(r.fuel + r.upkeep + r.carbon)}</b></div>
      <div class="stat"><span>Blackout fines</span><b class="${r.penalty > 0 ? 'bad' : ''}">${money(r.penalty)}</b></div>
      ${
        S.hard
          ? `<div class="stat"><span>Threat level</span><b>${ROMAN[r.tier]}</b></div>
      <div class="stat"><span>Breakdowns</span><b class="${r.trips.length ? 'bad' : 'good'}">${r.trips.length || 'None'}</b></div>
      <div class="stat"><span>Points today</span><b>+${fmt(r.points)}</b></div>`
          : ''
      }
    </div>
    <div class="msg">${deb}</div>
    <div class="btns"><button class="btn primary" id="mOk">Plan day ${S.day}</button></div>`);
    $('mOk').onclick = () => {
      closeModal();
      dayBanner();
      if (FD.at === 'watch') setTimeout(() => fdGo('done'), 700);
    };
  }
  function sdgCard(t) {
    const rows = [
      ['7.1 Access for everyone', 'Share of demand delivered', (t.reliability * 100).toFixed(1) + '%', t.reliability],
      [
        '7.2 Renewable and clean energy',
        `Clean share of generation (target ${S.city.cleanTarget}%)`,
        pct(t.clean),
        t.clean
      ],
      [
        '7.3 Efficiency',
        `Share of generated energy actually used. ${pct(t.waste)} was curtailed or lost on power lines.`,
        pct(1 - t.waste) + ' used',
        1 - t.waste
      ],
      ['Affordable power', 'Share of each tariff dollar left after running costs', pct(t.afford), t.afford],
      [
        'Also SDG 13, Climate action',
        `CO₂ avoided compared with an all-coal grid: ${fmt(t.avoided)} t`,
        fmt(t.co2) + ' t emitted',
        t.avoided / Math.max(1, t.avoided + t.co2)
      ]
    ];
    return `<div class="sdgcard">${rows.map(([a, b, v, p]) => `<div class="sdgrow"><span><b>${a}</b></span><b>${v}</b><small>${b}</small><i><em style="width:${Math.round(Math.max(0, Math.min(1, p)) * 100)}%"></em></i></div>`).join('')}</div>`;
  }
  function lessons(t) {
    const r = S.results,
      out = [],
      sum = k => r.reduce((a, x) => a + (x[k] || 0), 0);
    const share = k => {
      let m = 0,
        tot = 0;
      r.forEach(x => {
        const u = x.unitMWh || {};
        S.b.forEach(b => {
          if (b.key === k) m += u[b.id] || 0;
        });
        tot += x.gen || 0;
      });
      return tot ? m / tot : 0;
    };
    const worst = r.reduce((a, x) => (x.unmet > (a?.unmet || 0) ? x : a), null);
    if (worst && worst.unmet > 1) {
      const h = worst.peakUnmetHour,
        ev = h >= 17 || h < 6;
      out.push(
        ev
          ? `Your worst blackout came at ${hh(h)} on day ${worst.day}. Evenings are the hardest hours, because demand peaks after the sun sets. Storage, wind and dispatchable plants cover them.`
          : `Your worst shortfall came at ${hh(h)} on day ${worst.day}, during ${WEATHER.find(w => w.id === worst.weather).label.toLowerCase()}. Weather can take out a big share of variable power at once, so a mix of sources is safer.`
      );
    } else
      out.push(
        'You never left the city in the dark. Matching supply to demand every hour is the core job of a real grid operator.'
      );
    const sol = share('solar'),
      bat = S.b.some(b => b.key === 'battery');
    if (sol > 0.35 && !bat)
      out.push(
        `Solar made ${pct(sol)} of your power, but you built no batteries. Storage would have moved the midday surplus into the evening.`
      );
    else if (sum('curtailed') > 500)
      out.push(
        `You threw away ${fmt(sum('curtailed'))} MWh of surplus. Real grids add storage or flexible demand to use it.`
      );
    else if (bat)
      out.push(
        'Your batteries shifted cheap midday energy into the evening peak. That is exactly how real grids are fitting in more solar.'
      );
    if (t.air < 70)
      out.push(
        `Air quality averaged ${Math.round(t.air)}/100. Burning fuel harms health close to home, not just the climate. In the real world, air pollution from fossil fuels is linked to millions of early deaths every year.`
      );
    else if (S.b.some(b => b.key === 'hydro'))
      out.push(
        'Your dam gave flexible clean power but flooded the valley upstream. Even clean energy has trade-offs for nature.'
      );
    else out.push(`You kept the air clean (${Math.round(t.air)}/100) by avoiding most combustion.`);
    if (t.afford < 0.5)
      out.push(
        `Running costs ate ${pct(1 - t.afford)} of your income. Fuel bills make fossil power expensive over time, even when plants are cheap to build.`
      );
    return out.slice(0, 4);
  }
  function compareRow(label, v, you) {
    return `<span>${esc(label)}</span><i class="${you ? 'you' : ''}"><em style="width:${Math.round(v * 100)}%"></em></i><b>${Math.round(v * 100)}%</b>`;
  }
  function failReason() {
    if (S.sandbox) return ''; // nothing can end a sandbox game
    const minAppr = S.hard ? 20 : 15,
      minFunds = S.hard ? -100 : -150;
    if (S.approval < minAppr) return 'The council has lost faith after repeated blackouts and pollution.';
    if (S.funds < minFunds) return 'The utility ran out of money.';
    return '';
  }
  function endGame() {
    fdEnd(true);
    if (S.results.length && !S.sandbox) markPlayed();
    const t = totals(),
      g = grade(t, S.city);
    const newAch = checkAchievements(null, true, t, g);
    const fail = failReason();
    sfx(fail || g.score < 62 ? 'lose' : 'win');
    if (!fail && g.score >= 62) setTimeout(() => confetti(160), 250);
    store.set('energia-save', '');
    S.playing = false;
    const best = store.get('energia-best');
    if (!S.sandbox && !S.endless && !fail && (!best || g.score > +best)) store.set('energia-best', g.score);
    const survived = S.results.length,
      eBest = +(store.get('energia-endless-best') || 0);
    if (!S.sandbox && S.endless && !S.hard && survived > eBest) store.set('energia-endless-best', survived);
    const mBest = +(store.get('energia-meltdown-best') || 0);
    if (S.hard && S.score > mBest) store.set('energia-meltdown-best', S.score);
    const head = S.sandbox
      ? `<h2>Sandbox session ended after ${survived} day${survived === 1 ? '' : 's'}</h2><p>Free play on ${esc(S.city.name)}. Sandbox games don’t count towards best scores or achievements. Ready for a real challenge? Try the modes in order, from Basic to Meltdown.</p>
       <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap"><div class="big">${g.g}</div><div><b style="font:600 22px var(--hd)">what this grid would have scored</b>`
      : S.hard
        ? `<h2>${fail ? 'Meltdown' : 'Run retired'} after ${survived} day${survived === 1 ? '' : 's'}</h2><p>${fail ? esc(fail) + ' ' : ''}Meltdown Mode on ${esc(S.city.name)}, reaching threat level ${ROMAN[threatTier(S.city, Math.max(1, S.day))]}. ${S.score > mBest ? '<b>That’s a new high score.</b>' : `Your high score is ${fmt(mBest)}.`}</p>
       <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap"><div class="big">${fmt(S.score)}</div><div><b style="font:600 22px var(--hd)">points · ${survived} days · run grade ${g.g}</b>`
        : S.endless
          ? `<h2>${fail ? 'The grid fell' : 'Run retired'} after ${survived} day${survived === 1 ? '' : 's'}</h2><p>${fail ? esc(fail) + ' ' : ''}Endless Mode on ${esc(S.city.name)}. ${survived > eBest ? '<b>That’s a new personal best.</b>' : `Your best is ${eBest} days.`}</p>
       <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap"><div class="big">${survived}</div><div><b style="font:600 22px var(--hd)">days survived · run grade ${g.g}</b>`
          : `<h2>${fail ? 'Contract ended' : 'Ten days complete'}</h2>
    <p>${fail || `${esc(S.city.name)} came through its first ten days on your grid.`}</p>
    <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap"><div class="big">${fail ? 'E' : g.g}</div><div><b style="font:600 22px var(--hd)">${fail ? 0 : g.score} / 100</b>`;
    modal(`${head}<p style="margin:2px 0">Reliability ${(t.reliability * 100).toFixed(1)}% · Clean ${pct(t.clean)} · Environment ${Math.round(t.env)} · Approval ${Math.round(S.approval)}%</p>${best && !S.endless ? `<p style="margin:0">Best score on this device: ${best}</p>` : ''}</div></div>
    ${!S.hard && !S.sandbox && !fail ? `<p class="nextmode"><b>Recommended next:</b> ${{ basic: 'Advanced Mode, with all ten producers and the Energy Academy', advanced: 'Endless Mode, with no day limit', endless: 'Meltdown Mode, the hardest test in ENERGIA' }[modeKey()]}. Pick it from <b>New city</b>.</p>` : ''}
    ${newAch.length ? `<h3>New achievements</h3><div class="achrow">${newAch.map(a => achBadge(a, true)).join('')}</div>` : ''}
    <h3>Your SDG 7 scorecard</h3>${sdgCard(t)}
    <h3>What this game showed</h3><ul class="lessons">${lessons(t)
      .map(x => `<li>${x}</li>`)
      .join('')}</ul>
    <h3>Your clean share against the real world</h3>
    <div class="compare">${compareRow('Your city', t.clean, true)}${compareRow('Iceland', 1)}${compareRow('France', 0.95)}${compareRow('World average', 0.41)}${compareRow('Singapore', 0.05)}</div>
    <p class="src">Approximate low-carbon share of electricity in 2024 (renewables plus nuclear). Sources: Ember Global Electricity Review 2025, Energy Market Authority Singapore. Singapore relies on imported natural gas for about 95% of its power.</p>
    <p>Scoring: reliability is worth 40 points, reaching the ${S.city.cleanTarget}% clean target 25, the environment 15 and public approval 20.</p>
    <div class="btns"><button class="btn" id="mStay">Look at my grid</button><button class="btn" id="mCopy">Copy my result</button><button class="btn" id="mSame">Replay this city</button><button class="btn primary" id="mNew">New city</button></div>`);
    $('mCopy').onclick = async () => {
      const txt = S.hard
        ? `ENERGIA Meltdown · ${S.city.name} (city code ${S.city.seed}): ${fmt(S.score)} points over ${survived} days, threat level ${ROMAN[threatTier(S.city, Math.max(1, S.day))]}. Reliability ${(t.reliability * 100).toFixed(1)}%, clean ${pct(t.clean)}. Powering SDG 7: affordable and clean energy.`
        : S.endless
          ? `ENERGIA Endless · ${S.city.name} (city code ${S.city.seed}): survived ${survived} days. Reliability ${(t.reliability * 100).toFixed(1)}%, clean ${pct(t.clean)}. Powering SDG 7: affordable and clean energy.`
          : `ENERGIA · ${S.city.name} (city code ${S.city.seed}, ${S.mode} mode): grade ${fail ? 'E' : g.g}, ${fail ? 0 : g.score}/100. Reliability ${(t.reliability * 100).toFixed(1)}%, clean ${pct(t.clean)}, environment ${Math.round(t.env)}. Powering SDG 7: affordable and clean energy.`;
      try {
        await navigator.clipboard.writeText(txt);
        $('mCopy').textContent = 'Copied';
      } catch (e) {
        $('mCopy').textContent = 'Copy not allowed here';
      }
    };
    $('mStay').onclick = closeModal;
    $('mSame').onclick = () => {
      closeModal();
      newGame(S.mode, S.city.seed, S.endless, S.hard, S.cheat, S.sandbox);
      S.playing = true;
    };
    $('mNew').onclick = () => {
      closeModal();
      showTitle();
    };
    renderForecast();
    $('runBtn').disabled = true;
  }
  function modal(html) {
    $('mcard').innerHTML = html;
    $('modal').hidden = false;
    $('mcard').querySelector('button.primary')?.focus();
  }
  function closeModal() {
    $('modal').hidden = true;
  }

  /* ---------- achievements ---------- */
  const ACH = [
    ['first', 'First light', 'Complete your first day'],
    ['storm', 'Weather the storm', '100% reliability on a storm or still-air day'],
    ['green', 'Fully clean day', 'A day 100% clean with no blackouts'],
    ['noblack', 'Never dark', 'Finish ten days without a single blackout'],
    ['air', 'Clear skies', 'Finish with air quality of 90+ every day'],
    ['frugal', 'In the black', 'Finish with more money than you started with'],
    ['gradeA', 'Grade A', 'Earn an A in any mode'],
    ['advA', 'Grid master', 'Earn an A in Advanced Mode'],
    ['scholar', 'Scholar', 'Pass every Energy Academy quick check'],
    ['marathon', 'Marathon', 'Survive 20 days in Endless Mode'],
    ['meltdown', 'Hold the line', 'Reach threat level IV in Meltdown Mode']
  ];
  const achGot = () => {
    try {
      return JSON.parse(store.get('energia-ach') || '[]');
    } catch (e) {
      return [];
    }
  };
  const tick =
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1l2.1 4.3 4.7.7-3.4 3.3.8 4.7L8 11.8 3.8 14l.8-4.7L1.2 6l4.7-.7z" fill="currentColor"/></svg>';
  function achBadge(id, got) {
    const a = ACH.find(x => x[0] === id);
    return `<span class="ach ${got ? 'got' : ''}" title="${esc(a[2])}">${tick}${esc(a[1])}</span>`;
  }
  function unlock(id) {
    if (S.sandbox) return false; // free play earns no achievements
    const g = achGot();
    if (g.includes(id)) return false;
    g.push(id);
    store.set('energia-ach', JSON.stringify(g));
    const a = ACH.find(x => x[0] === id);
    say(`<p><b>Achievement unlocked: ${esc(a[1])}.</b> ${esc(a[2])}.</p>`);
    confetti(60);
    sfx('event');
    renderAchRow();
    return true;
  }
  function checkAchievements(r, final, t, g) {
    const got = [];
    if (r) {
      if (unlock('first')) got.push('first');
      if (['storm', 'calm'].includes(r.weather) && r.reliability >= 0.999 && unlock('storm')) got.push('storm');
      if (r.cleanShare >= 0.999 && r.reliability >= 0.999 && unlock('green')) got.push('green');
    }
    if (r && S.endless && !S.hard && S.results.length >= 20 && unlock('marathon')) got.push('marathon');
    if (r && S.hard && threatTier(S.city, S.day + 1) >= 4 && unlock('meltdown')) got.push('meltdown');
    if (final) {
      const done = !S.endless && S.results.length >= S.city.days;
      if (done && S.results.every(x => x.reliability >= 0.999) && unlock('noblack')) got.push('noblack');
      if (done && S.results.every(x => x.air >= 90) && unlock('air')) got.push('air');
      if (done && S.funds > S.city.startFunds && unlock('frugal')) got.push('frugal');
      if (done && g.g === 'A' && unlock('gradeA')) got.push('gradeA');
      if (done && g.g === 'A' && S.mode === 'advanced' && unlock('advA')) got.push('advA');
    }
    return got;
  }
  function renderAchRow() {
    const g = achGot();
    $('achRow').innerHTML =
      `<span style="font-size:13px;color:var(--muted);align-self:center">Achievements ${g.length}/${ACH.length}:</span>` +
      ACH.map(a => achBadge(a[0], g.includes(a[0]))).join('');
  }

  /* ---------- Volta: local analysis ---------- */
  const log = $('log');
  function say(html, me = false) {
    const d = document.createElement('div');
    d.className = 'msg' + (me ? ' me' : '');
    d.innerHTML = html;
    log.appendChild(d);
    while (log.children.length > 14) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    return d;
  }
  let toastT = 0;
  function toastVolta(t) {
    const now = Date.now();
    if (now - toastT < 400) return;
    toastT = now;
    say(`<p>${esc(t)}</p>`);
  }
  function suitability() {
    const clean = techList().filter(k => !['gas', 'coal', 'battery', 'nuclear'].includes(k));
    const rows = clean.map(k => {
      const s = bestSites(k, 1)[0];
      return { k, q: s ? s.q : 0, v: s ? estAvg(k, s.q, s.loss) / TECH[k].cost : 0 };
    });
    const top = Math.max(...rows.map(r => r.v), 1e-6);
    rows.forEach(r => (r.score = r.v / top));
    return rows.sort((a, b) => b.score - a.score);
  }
  function analyseCity() {
    const c = S.city,
      C = CLIMATES[c.climate],
      dem = demandCurve(c, S.day, c.forecast[S.day]);
    const peakH = dem.indexOf(Math.max(...dem)),
      rows = suitability();
    const river = c.tiles.filter(t => t.type === 'river').length,
      hot = c.tiles.filter(t => t.type === 'hotspot').length;
    const bestSun = Math.max(...c.tiles.map(t => t.sun)),
      bestWind = Math.max(...c.tiles.filter(t => !WATERS.includes(t.type)).map(t => t.wind));
    const lines = [
      `<p><b>${esc(c.name)}</b> is a ${C.label.toLowerCase()} city of ${fmt(c.pop / 1000)}k people. ${C.desc} Demand peaks near <b>${fmt(Math.max(...dem))} MW at ${hh(peakH)}</b> and grows about 2.5% a day.</p>`,
      `<ul><li>Sun: ${ratingWord(bestSun).toLowerCase()} (best ${pct(bestSun)}).</li><li>Wind: ${ratingWord(bestWind).toLowerCase()} on land (best ${pct(bestWind)})${c.coast !== 'none' ? ', stronger offshore' : ''}.</li><li>${river ? `${river} river tiles, so hydro is possible.` : 'No river, so no hydro.'}</li>${S.mode === 'advanced' ? `<li>${hot ? `${hot} geothermal vent tiles.` : 'No geothermal vents.'}</li>` : ''}</ul>`,
      `<p>Value for money at the best sites:</p><div class="suit">${rows.map(r => `<span>${TECH[r.k].short}</span><i><em style="width:${Math.round(r.score * 100)}%"></em></i><b>${r.q ? pct(r.q) : 'none'}</b>`).join('')}</div>`,
      `<p>${mixAdvice(rows, peakH)}</p>`
    ];
    return lines.join('');
  }
  function mixAdvice(rows, peakH) {
    const top = rows
      .filter(r => r.score > 0)
      .slice(0, 2)
      .map(r => TECH[r.k].short.toLowerCase());
    const solarTop = rows[0]?.k === 'solar';
    return `My read: lead with <b>${top.join(' and ')}</b>. ${solarTop ? `Your peak is at ${hh(peakH)}, after the sun fades, so pair solar with <b>batteries</b>.` : 'Add a <b>battery</b> to smooth the dips.'} Keep one <b>gas plant</b> as backup for still or cloudy days${S.mode === 'advanced' ? ', and weigh the carbon charge before choosing coal' : ''}.`;
  }
  function nextMove() {
    const p = S.proj,
      c = S.city;
    const cheapest = Math.min(...techList().map(k => TECH[k].cost));
    if (!canPay(cheapest))
      return `<p>You have ${money(S.funds)}, which isn’t enough for any producer (the cheapest is ${money(cheapest)}). Run the day to earn more. Every MWh you deliver earns money.</p>`;
    if (!S.b.length) {
      const r = suitability()[0];
      showSites(r.k);
      return `<p>Start with a <b>${TECH[r.k].name.toLowerCase()}</b>. It gives the most clean energy per dollar here. I’ve circled the best sites on the map.</p>`;
    }
    const short = p.hours.filter(h => h.unmet > 1);
    if (short.length) {
      const night = short.filter(h => h.h >= 18 || h.h < 7).length,
        day = short.length - night;
      const sun = suitability().find(r => r.k === 'solar'),
        wind = suitability().find(r => r.k === 'wind');
      let k;
      if (night >= day) {
        k =
          p.curtailed > 150
            ? 'battery'
            : wind && wind.q > 0.55
              ? 'wind'
              : bestSites('hydro', 1).length && canPay(TECH.hydro.cost)
                ? 'hydro'
                : 'gas';
      } else k = sun && sun.q > 0.5 ? 'solar' : 'wind';
      if (!canPay(TECH[k].cost)) {
        const cheaper = ['solar', 'wind', 'battery', 'gas'].filter(x => techList().includes(x) && canPay(TECH[x].cost));
        if (cheaper.length) k = cheaper[0];
      }
      showSites(k);
      const why = {
        battery: `you are throwing away ${fmt(p.curtailed)} MWh of surplus that a battery could store`,
        wind: 'wind keeps blowing after dark',
        hydro: 'hydro can be saved for the hours that need it',
        gas: 'it can fill any gap on command',
        solar: 'the gaps are in daylight'
      }[k];
      return `<p>The projection shows <b>${short.length} short hour${short.length > 1 ? 's' : ''}</b>, ${night >= day ? 'mostly in the evening and night' : 'mostly in daylight'}, missing ${fmt(p.unmet)} MWh. Build a <b>${TECH[k].name.toLowerCase()}</b>, because ${why}. Best sites are circled.</p>`;
    }
    if (S.hard && S.projN1 && S.projN1.reliability < 0.97) {
      const firm = ['gas', 'battery', 'hydro', 'geothermal', 'biomass'].filter(
        k => techList().includes(k) && canPay(TECH[k].cost) && bestSites(k, 1).length
      );
      const k = firm.includes('battery') && p.curtailed > 150 ? 'battery' : firm[0];
      if (k) showSites(k);
      return `<p>Today is covered, but Meltdown plants break down. If your <b>${TECH[S.projN1.big.key].name.toLowerCase()}</b> trips, reliability falls to <b>${(S.projN1.reliability * 100).toFixed(1)}%</b>. Real grids keep enough reserve to lose their biggest unit, which engineers call N-1. ${k ? `A <b>${TECH[k].name.toLowerCase()}</b> would give you that spare. Best sites are circled.` : 'Save up for a spare plant.'}</p>`;
    }
    if (p.cleanShare * 100 < c.cleanTarget) {
      const r = suitability()[0];
      showSites(r.k);
      return `<p>Tomorrow looks fully supplied, but only ${pct(p.cleanShare)} of it is clean against a ${c.cleanTarget}% target. Add <b>${TECH[r.k].short.toLowerCase()}</b> so your fossil plants run less.</p>`;
    }
    const bad = c.forecast
      .slice(S.day + 1, S.day + 4)
      .find(w => ['calm', 'storm', 'drought', 'heat', 'cold'].includes(w));
    if (S.approval < 45) {
      const last = S.results.at(-1) || {};
      const why = last.backlash
        ? `the land lost to power plants (habitat ${Math.round(habitat())}/100)`
        : last.air < 70
          ? `smog (air quality ${Math.round(last.air)})`
          : 'past blackouts and emissions';
      return `<p>The grid looks reliable, but approval is only <b>${Math.round(S.approval)}%</b>, mainly because of ${why}. If it falls below ${S.hard ? 20 : 15}% you lose the contract. ${last.backlash ? 'Sell your highest-impact plants, such as dams, coal and biomass, and replace them with compact ones like offshore wind, nuclear or batteries.' : 'Cut fossil output and avoid blackouts. Every clean, fully supplied day wins approval back.'}</p>`;
    }
    return `<p>You’re in good shape: ${(p.reliability * 100).toFixed(1)}% reliable and ${pct(p.cleanShare)} clean. ${bad ? `Watch out, the forecast shows <b>${WEATHER.find(x => x.id === bad).label.toLowerCase()}</b> in the next few days. ${weatherAdvice[bad]}` : 'Demand keeps growing, so bank some funds for expansion.'}</p>`;
  }
  function starterGrid() {
    if (S.b.length || S.day > 1)
      return '<p>The starter grid is only for an empty city on day 1. Ask “What should I build?” for my next suggestion instead.</p>';
    const rows = suitability().filter(r => r.score > 0),
      budget = S.cheat ? 1500 : S.funds * 0.8,
      plan = [];
    let spend = 0;
    S.quiet = true;
    const add = k => {
      if (!techList().includes(k) || spend + TECH[k].cost > budget) return false;
      const site = bestSites(k, 1)[0];
      if (!site) return false;
      if (place(k, site.t)) {
        plan.push(k);
        spend += TECH[k].cost;
        return true;
      }
      return false;
    };
    add('gas');
    const top = rows.slice(0, 2).map(r => r.k);
    for (let i = 0; i < 8; i++) {
      const k = top[i % top.length];
      if (!k || !add(k)) break;
      if (S.proj.reliability > 0.99 && S.proj.cleanShare > 0.5) break;
    }
    if (rows[0]?.k === 'solar' || S.proj.curtailed > 100) add('battery');
    S.quiet = false;
    const counts = plan.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});
    S.highlights = [];
    return `<p>Here’s a starter grid for ${money(spend)}: ${Object.entries(counts)
      .map(([k, n]) => `${n} ${TECH[k].short.toLowerCase()}`)
      .join(
        ', '
      )}. I led with the best-value clean sources for this city and kept one gas plant as backup.</p><p>Projection: <b>${(S.proj.reliability * 100).toFixed(1)}% reliable, ${pct(S.proj.cleanShare)} clean</b>. You can undo any of it today for a full refund with Ctrl+Z or by tapping it.</p>`;
  }
  function showSites(k) {
    const s = bestSites(k, 3);
    S.highlights = s.map(x => x.t);
    S.highlightUntil = performance.now() + 9000;
    if (S.mode === 'basic' || !S.armed) arm(k);
  }
  function explainGrid() {
    const p = S.proj;
    if (!S.b.length)
      return '<p>Your grid is empty. Every hour on the chart is red shortfall. Drag a producer onto the map to begin.</p>';
    const mix = SRC_ORDER.filter(k => p.bySource[k] > 0)
      .map(k => `${TECH[k].short} ${pct(p.bySource[k] / Math.max(1, p.served))}`)
      .join(', ');
    const worst = p.hours.reduce((a, b) => (b.unmet > a.unmet ? b : a));
    return (
      `<p>For day ${S.day} I project <b>${(p.reliability * 100).toFixed(1)}% reliability</b> and ${pct(p.cleanShare)} clean power. Energy mix: ${mix}.</p>` +
      (worst.unmet > 1
        ? `<p>The weakest hour is <b>${hh(worst.h)}</b>, short by ${fmt(worst.unmet)} MW.</p>`
        : '<p>No hour is short.</p>') +
      (p.curtailed > 50 ? `<p>${fmt(p.curtailed)} MWh of surplus is wasted. Storage would capture it.</p>` : '') +
      `<p>Money: about ${money(p.revenue)} revenue against ${money(p.fuel + p.upkeep + p.carbon)} in running costs.</p>`
    );
  }
  function debrief(r) {
    const worst = r.hours.reduce((a, b) => (b.unmet > a.unmet ? b : a)),
      W = WEATHER.find(w => w.id === r.weather);
    let s = `<p><b>Day ${r.day} (${W.label.toLowerCase()})</b>: ${(r.reliability * 100).toFixed(1)}% of demand met, ${pct(r.cleanShare)} clean, net ${money(r.net)}.</p>`;
    if (worst.unmet > 1) {
      const solarH = r.hours[worst.h].out.solar;
      const evening = worst.h >= 17 || worst.h < 6;
      s += `<p>The worst moment was <b>${hh(worst.h)}</b>, ${fmt(worst.unmet)} MW short. ${evening ? (r.bySource.solar > 0 ? 'Solar had faded by then, so stored or dispatchable power was needed.' : 'Night demand outran your always-on supply.') : solarH < 1 && r.bySource.solar > 0 ? 'Cloud cut your solar.' : 'Your daytime supply wasn’t enough.'} ${r.weather === 'calm' ? 'The still air starved your turbines.' : r.weather === 'drought' ? 'The drought limited your hydro.' : ''}</p>`;
    } else s += '<p>No blackouts. Well done.</p>';
    if (r.curtailed > 80)
      s += `<p>${fmt(r.curtailed)} MWh of surplus was wasted. A battery would store it for the evening.</p>`;
    if (r.air < 60) {
      const dirty = ['coal', 'biomass', 'gas'].filter(k => r.bySource[k] > 0).map(k => TECH[k].short.toLowerCase());
      s += `<p><b>Smog alert:</b> air quality fell to ${Math.round(r.air)}/100 from your ${dirty.join(' and ')} plants${r.disperse > 1 ? `, and the ${W.label.toLowerCase()} let it hang over the city` : ''}. Residents noticed.</p>`;
    }
    if (r.backlash)
      s += `<p><b>Nature backlash:</b> habitat has fallen to ${Math.round(habitat())}/100, and residents are protesting the land lost to power plants (approval −${r.backlash.toFixed(1)}). Sell or replace high-impact plants, or favour compact ones like nuclear, offshore wind and batteries.</p>`;
    if (r.derated)
      s +=
        '<p>The heat warmed the cooling water, so every steam plant (nuclear, coal, gas, biomass) lost 12% of its output.</p>';
    if (S.mode === 'advanced' && r.carbon > 3) s += `<p>Carbon charges cost ${money(r.carbon)}.</p>`;
    const nx = S.city.forecast[S.day + 1];
    if (nx && S.day < S.city.days)
      s += `<p>Next: <b>${WEATHER.find(w => w.id === nx).label}</b>. ${weatherAdvice[nx]}</p>`;
    const evN = S.city.events.find(e => e.day === S.day + 1);
    if (evN && S.day < S.city.days)
      s += `<div class="eventcard"><b>Heads up for day ${evN.day}: ${esc(evN.title)}</b>${esc(evN.text)}</div>`;
    return s;
  }
  const firstBuilds = new Set();
  function onBuildComment(b, t) {
    if (firstBuilds.has(b.key)) return;
    firstBuilds.add(b.key);
    const d = TECH[b.key];
    const notes = {
      solar: `Good choice for daytime. This site rates ${pct(b.q)}. Remember it goes quiet after sunset.`,
      wind: `This site rates ${pct(b.q)} for wind. Turbines work day and night, but only when it blows.`,
      hydro: `A dam on the river gives you clean power you can save for the peak. Its reservoir floods ${b.flood ? b.flood.length : 0} tiles upstream, the biggest habitat cost of any producer.`,
      gas: 'Gas is your safety net. Each MWh burns fuel and emits CO₂, so it runs only when needed.',
      battery: 'Batteries fill up on surplus and empty into the evening peak. They don’t make energy themselves.',
      offshore: `Offshore winds rate ${pct(b.q)} here. Steadier than on land.`,
      geothermal: 'Geothermal runs flat out all day, rain or shine.',
      nuclear:
        'Nuclear takes two days to come online. Then it runs between 50% and 100%, following demand with clean air and no CO₂. It needs cooling water, so heatwaves trim its output.',
      biomass: `With ${pct(b.q)} forest fuel nearby, this plant can follow demand.`,
      coal: 'Coal will now run at 40% or more all day. Watch the smog drift downwind on the map.'
    };
    say(
      `<p><b>${d.name} built.</b> ${notes[b.key]}${b.loss > 0.06 ? ` It’s far from the city, so ${pct(b.loss)} is lost on the lines.` : ''}</p>`
    );
  }
  /* ---------- Volta: how it works ---------- */
  $('aiInfo').onclick = () => {
    modal(`<h2>How Volta works</h2>
  <p>Volta is a rule-based grid companion. Every message comes from the game’s own simulation maths, not from a generative AI model.</p>
  <ul><li><b>Quick buttons.</b> Analyse the city, What should I build?, Build me a starter grid, Show best sites and Explain my grid read the live game state and answer from the simulation.</li>
  <li><b>Site rankings and circles</b> score every tile for sun, wind, water, heat and fuel.</li>
  <li><b>Build comments and daily debriefs</b> explain what each producer did and why the day went the way it did.</li></ul>
  <p>Because it is built-in, Volta gives the same advice every time for the same city, works offline and sends nothing anywhere. There are no API keys in the code.</p>
  <p><b>Its limits:</b> Game costs and outputs are illustrative, not real prices. Check important facts in the Energy Academy or a trusted source.</p>
  <div class="btns"><button class="btn primary" id="mOk">Back to the game</button></div>`);
    $('mOk').onclick = closeModal;
  };
  $('quick').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !b.dataset.q || !S.city) return;
    const q = b.dataset.q;
    say(`<p>${esc(b.textContent)}</p>`, true);
    if (q === 'starter') say(starterGrid());
    else if (q === 'analyse') say(analyseCity());
    else if (q === 'next') say(nextMove());
    else if (q === 'explain') say(explainGrid());
    else {
      const k = S.armed || suitability()[0].k;
      showSites(k);
      say(
        `<p>The three best ${TECH[k].name.toLowerCase()} sites are circled on the map. Pick another producer card first to see its best sites instead.</p>`
      );
    }
  });

  /* ---------- Energy Academy ---------- */
  let acIdx = 0,
    acAnim = 0;
  function openAcademy(i = 0, starting = false) {
    acIdx = i;
    $('academy').hidden = false;
    $('academy').dataset.starting = starting ? '1' : '';
    renderAcademy();
  }
  function acDone() {
    try {
      return JSON.parse(store.get('energia-academy') || '[]');
    } catch (e) {
      return [];
    }
  }
  function renderAcademy() {
    const done = acDone(),
      ch = ACADEMY[acIdx],
      starting = $('academy').dataset.starting === '1';
    $('acNav').innerHTML =
      `<h2>Energy Academy</h2><p>${done.length}/${ACADEMY.length} chapters checked</p>` +
      ACADEMY.map(
        (a, i) =>
          `<button data-i="${i}" class="${i === acIdx ? 'on' : ''} ${done.includes(a.id) ? 'done' : ''}"><span class="ck">${done.includes(a.id) ? '✓' : ''}</span>${esc(a.title)}</button>`
      ).join('');
    $('acNav')
      .querySelectorAll('button')
      .forEach(
        b =>
          (b.onclick = () => {
            acIdx = +b.dataset.i;
            renderAcademy();
          })
      );
    const d = ch.tech ? TECH[ch.tech] : null;
    $('acBody').innerHTML =
      `<div class="achero"><div><h2>${esc(ch.title)}</h2>${d ? `<span class="tag" style="border-left:6px solid ${d.color}">${d.kind === 'variable' ? 'Variable' : d.kind === 'storage' ? 'Storage' : d.kind === 'baseload' ? 'Baseload' : 'Dispatchable'} · ${d.adv ? 'Advanced' : 'Basic & Advanced'} · ${money(d.cost)} · ${d.kind === 'storage' ? d.store + ' MWh' : d.cap + ' MW'}</span>` : `<span class="tag">${acIdx === 0 ? 'Start here' : 'Concept'}</span>`}</div><canvas id="acCanvas" width="400" height="320"></canvas></div>
    <h3>How it works</h3><ol>${ch.how.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    <div class="pc" style="margin-top:14px"><div><h3>Advantages</h3><ul>${ch.pros.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div><div><h3>Disadvantages</h3><ul>${ch.cons.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>
    ${d ? `<h3>Environmental footprint</h3><p>${esc(d.impact)} Habitat cost in ENERGIA: −${d.habitat}${d.air ? `, smoke ${d.air} per MWh` : ''}.</p>` : ''}
    <h3>Where it suits</h3><p>${esc(ch.env)}</p>
    <h3>Key numbers</h3><table class="nums">${ch.nums.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>
    <div class="ingame"><b>In ENERGIA:</b> ${esc(ch.game)}</div>
    <div class="quiz"><b>Quick check:</b> ${esc(ch.q.text)}<div class="opts">${ch.q.options.map((o, i) => `<button data-o="${i}">${esc(o)}</button>`).join('')}</div><p id="qFb" aria-live="polite"></p></div>
    <div class="acfoot"><button class="btn" id="acPrev" ${acIdx === 0 ? 'disabled' : ''}>Previous</button>${starting ? '<button class="btn" id="acSkip">Skip to the game</button>' : ''}<button class="btn primary" id="acNext">${acIdx === ACADEMY.length - 1 ? (starting ? 'Start the game' : 'Close') : 'Next chapter'}</button></div>`;
    $('acBody').scrollTop = 0;
    $('acBody')
      .querySelectorAll('[data-o]')
      .forEach(
        b =>
          (b.onclick = () => {
            const i = +b.dataset.o,
              ok = i === ch.q.a;
            b.classList.add(ok ? 'right' : 'wrong');
            if (ok) {
              const dd = acDone();
              if (!dd.includes(ch.id)) {
                dd.push(ch.id);
                store.set('energia-academy', JSON.stringify(dd));
              }
              if (ACADEMY.every(a => acDone().includes(a.id))) unlock('scholar');
              $('acBody')
                .querySelectorAll('[data-o]')
                .forEach(x => (x.disabled = true));
              $('acNav').querySelectorAll('button')[acIdx].classList.add('done');
              $('acNav').querySelector('p').textContent = `${acDone().length}/${ACADEMY.length} chapters checked`;
            }
            $('qFb').textContent = (ok ? 'Correct. ' : 'Not quite. ') + (ok ? ch.q.why : 'Try another answer.');
          })
      );
    $('acPrev').onclick = () => {
      acIdx--;
      renderAcademy();
    };
    $('acNext').onclick = () => {
      if (acIdx < ACADEMY.length - 1) {
        acIdx++;
        renderAcademy();
      } else closeAcademy();
    };
    if ($('acSkip')) $('acSkip').onclick = closeAcademy;
    cancelAnimationFrame(acAnim);
    const cv = $('acCanvas'),
      g = cv.getContext('2d');
    const terr =
      ch.tech === 'offshore'
        ? '#3a86ad'
        : ch.tech === 'hydro'
          ? '#3b8fc4'
          : ch.tech === 'geothermal'
            ? '#b5683f'
            : ch.tech === 'solar'
              ? '#e3c589'
              : '#9cc27a';
    const loop = ms => {
      g.fillStyle = terr;
      g.fillRect(0, 0, 400, 320);
      if (ch.tech) drawSprite(g, ch.tech, 60, 20, 280, ms / 1000, 0.8, (Math.sin(ms / 1500) + 1) / 2);
      else {
        ['solar', 'wind', 'gas', 'battery'].forEach((k, i) =>
          drawSprite(g, k, 20 + (i % 2) * 190, 10 + (i >> 1) * 150, 150, ms / 1000, 0.8, 0.6)
        );
      }
      acAnim = requestAnimationFrame(loop);
    };
    acAnim = requestAnimationFrame(loop);
  }
  let acAfter = null; // runs once the opening Academy closes (the first-day guide waits for it)
  function closeAcademy() {
    cancelAnimationFrame(acAnim);
    $('academy').hidden = true;
    if ($('academy').dataset.starting === '1') {
      $('academy').dataset.starting = '';
      say('<p>Academy done. Every producer is now in your tray. Tap a chapter any time from the Academy button.</p>');
      const next = acAfter;
      acAfter = null;
      if (next) setTimeout(next, 300);
    }
  }
  $('acClose').onclick = closeAcademy;
  $('academyBtn').onclick = () => openAcademy(acIdx);

  /* ---------- guided tutorial ----------
     Opens from the Tutorial button, How to play, or the first-day guide's "Full tour instead". (New players
     get the short first-day guide below instead of this tour.) Each step spotlights one part
     of the screen. Steps with a `when` test only appear in the modes they apply to. */
  const meterOf = id => $(id) && $(id).closest('.meter');
  const TOUR = [
    {
      ch: 'Welcome',
      t: 'Welcome to ENERGIA',
      b: () => `<p>You are the energy planner for <b>${esc(S.city.name)}</b>. Your job is to build a power grid that keeps every light on, at a price people can afford, while doing as little harm to the air, the climate and nature as possible.</p>
      <p>Every game follows the same loop:</p>
      <ol><li><b>Plan.</b> Study the map and build power producers.</li><li><b>Check.</b> Watch the projection chart to see if tomorrow is covered.</li><li><b>Run.</b> Simulate 24 hours and watch your grid cope.</li><li><b>Review.</b> Read the day report, earn money and expand.</li></ol>
      <p><b>Recommended order:</b> Basic → Advanced → Endless → Meltdown, with <b>Sandbox</b> as free play any time. You are playing <b>${esc(modeName())}</b>${S.sandbox ? ': unlimited money, no losing and no day limit, so experiment freely' : ''}${S.sandbox ? '' : S.hard ? ', the hardest mode. If it feels too much, try the earlier modes first' : S.mode === 'basic' ? ', the right place to start' : `. If you haven’t yet, ${S.endless ? 'try Basic and Advanced first' : 'try Basic first'}`}.</p>
      <p>This tutorial walks through every part of the screen in about ${TOUR_STEPS().length} short steps. Use <b>Next</b> and <b>Back</b>, or the arrow keys. Press <b>Skip tutorial</b> or Esc to leave at any time. You can replay it from the <b>Tutorial</b> button at the top.</p>`
    },
    {
      ch: 'The header',
      el: () => document.querySelector('.cityline'),
      t: 'Your city',
      b: () => `<p>This line describes the city you have been given. Every game generates a new one.</p>
      <ul><li><b>Climate</b> (${esc(CLIMATES[S.city.climate].label)} here) sets how sunny, windy and rainy it is, and whether people need air-conditioning or heating.</li><li><b>Population</b> drives how much power the city needs.</li><li><b>Coastal or inland</b> decides whether offshore wind is possible.</li><li><b>Volcanic</b> cities have geothermal vents.</li><li>The <b>mode</b> and the <b>city code</b>. Share the code, or type it on the title screen, to replay exactly the same city.</li></ul>`
    },
    {
      ch: 'The header',
      el: () => meterOf('dayVal'),
      t: 'Day and clock',
      b: () => `<p><b>Day</b> shows how far into the game you are. ${S.endless ? 'This is an endless game, so the counter keeps going until you retire or the grid fails.' : 'A standard game lasts ten days.'}</p>
      <p><b>Clock</b> says <i>Planning</i> while you build. When you run a day it counts through the 24 hours, so you can see exactly when trouble hits. Demand is lowest around 03:00 and peaks around 18:00 to 19:00, when people get home, cook and switch everything on.</p>`
    },
    {
      ch: 'The header',
      el: () => meterOf('fundsVal'),
      t: 'Funds',
      b: () => `${S.sandbox ? '<p><b>In Sandbox Mode your money is unlimited</b> (shown as ∞), so building never runs you out of funds. The rest of this step explains how money works in the other modes.</p>' : ''}<p>Your budget, in millions of dollars. You start with ${fundsText()}.</p>
      <ul><li><b>Building</b> costs money up front. Each producer card shows its price.</li><li>Every day you <b>earn</b> about $20M per 1,000 MWh delivered.</li><li>You <b>pay</b> daily upkeep on every plant, fuel for gas, coal and biomass${S.mode === 'advanced' ? ', and a carbon charge on every tonne of CO₂' : ''}.</li><li>Every MWh you fail to deliver costs a <b>blackout fine</b>.</li></ul>
      <p>If your funds fall below ${money(S.hard ? -100 : -150)}, the utility goes bust and the game ends.</p>`
    },
    {
      ch: 'The header',
      el: () => meterOf('envVal'),
      t: 'Environment',
      b: () => `<p>A score out of 100 that combines two things:</p>
      <ul><li><b>Air quality.</b> Coal, gas and biomass give off smoke. Calm and hot weather trap it over the city, while wind and storms blow it away. Use the <b>Air</b> overlay to see the smog.</li><li><b>Habitat.</b> Every plant takes up land. Dams flood river valleys, and solar and biomass farms cover large areas. Compact producers such as nuclear, offshore wind and batteries use far less.</li></ul>
      <p>The number turns orange below 60. If habitat falls below 50 the public starts to push back, and you lose approval every day.</p>`
    },
    {
      ch: 'The header',
      el: () => document.querySelector('.meter.appr'),
      t: 'Public approval',
      b: () => `<p>How much the city trusts you. It starts at 65%.</p>
      <ul><li><b>Goes up</b> on fully supplied days, and more when your power is clean.</li><li><b>Goes down</b> with blackouts, smog, CO₂ emissions and lost habitat.</li></ul>
      <p>If it drops below <b>${S.hard ? 20 : 15}%</b>, the council cancels your contract and the game ends. Approval also counts for 20 of the 100 points in your final grade.</p>`
    },
    {
      ch: 'The header',
      when: () => S.hard,
      el: () => $('threatMeter'),
      t: 'Threat level and points',
      b: () => `<p><b>Meltdown Mode only.</b> The threat level starts at I and rises every five days, up to IX. Each level:</p>
      <ul><li>makes demand grow faster,</li><li>raises the carbon charge by 35% and upkeep by 12%,</li><li>makes plant breakdowns more likely,</li><li>and brings nastier city events every two or three days.</li></ul>
      <p>Next to it is your <b>score</b>. Each day earns points: 100 × the threat level, scaled by how reliable and how clean the day was. A day with blackouts earns far fewer points.</p>`
    },
    {
      ch: 'The header',
      el: () => $('menu'),
      enter: () => toggleMenu(true),
      leave: () => toggleMenu(false),
      t: 'The menu',
      b: () =>
        `<p>Everything that isn’t part of playing a day lives in the <b>Menu</b>, which is open now:</p><ul><li><b>New city</b> returns to the title screen to pick a mode and a new city. Your current game is saved automatically, so you can continue it later.</li>${S.mode === 'advanced' ? '<li><b>Academy</b> opens the Energy Academy: an in-depth lesson on each producer, covering how it works, pros and cons, where it suits, and a quick quiz.</li>' : ''}<li><b>How to play</b> gives a one-page summary of the rules.</li><li><b>Tutorial</b> replays this guide.</li><li><b>Sound</b> switches the sound effects on or off.</li></ul>`
    },
    {
      ch: 'Reading the map',
      el: () => $('nextstep'),
      t: 'What to do next',
      b: () =>
        `<p>This banner always tells you the most useful next step. On day 1 it counts you through three steps: build, check the chart, then run.</p><p>Later it warns about city events happening today, a projection that falls short${S.hard ? ', or a grid that would fail if your biggest plant broke down' : ''}. When in doubt, read this first.</p>`
    },
    {
      ch: 'Reading the map',
      el: () => $('layers'),
      enter: () => setLayer('sun'),
      leave: () => setLayer('none'),
      t: 'Map overlays',
      b: () => `<p>These buttons colour the map by resource, from red (poor) to green (excellent). The <b>Sun</b> overlay is switched on now so you can see what it looks like.</p>
      <ul><li><b>Terrain</b>: the plain map.</li><li><b>Sun</b>: where solar panels produce the most.</li><li><b>Wind</b>: average wind strength. Hills and coasts are usually windiest.</li><li><b>Water</b>: river flow for hydro dams and cooling water for steam plants.</li>${S.mode === 'advanced' ? '<li><b>Heat</b>: underground heat for geothermal. Only volcanic cities have strong vents.</li><li><b>Forest fuel</b>: how much forest is near each tile, which biomass plants burn.</li>' : ''}<li><b>Air</b>: today’s smog from burning plants, drifting with the wind.</li></ul>
      <p>Checking overlays before you build is the single best way to get more power for your money.</p>`
    },
    {
      ch: 'Reading the map',
      el: () => $('mapwrap'),
      t: 'The map',
      b: () => `<p>The city is the cluster of houses, offices and factories. Around it are plains, forest, hills, mountains, desert, rivers, lakes and sea. Each tile has its own sun, wind and water ratings.</p>
      <ul><li><b>Hover</b> over a tile, or tap it, to see its ratings and what can be built there.</li><li>Tiles <b>far from the city</b> lose power on the long power lines, up to 15%.</li><li>A <b>hydro dam floods</b> a few river tiles upstream. Nothing can be built on a reservoir.</li><li>The badge in the top-left corner shows <b>today’s weather</b>.</li><li>Click a building you own to <b>inspect or sell</b> it.</li></ul>
      <p>When you run a day, the map comes alive: turbines spin, smoke rises, lines glow, clouds drift with the wind, rain, snow and lightning match the weather, the sky turns gold at sunrise and sunset, and parts of the city flicker and go dark if supply runs short.</p>`
    },
    {
      ch: 'Building',
      el: () => $('tray'),
      t: 'Producer cards',
      b: () => `<p>Each card is a type of power producer, with its price and its output in MW (batteries show storage in MWh).</p>
      <ul><li><b>Drag</b> a card onto the map. Tiles that accept it turn green, and the tooltip shows the site rating, expected output, line losses and cost.</li><li>On a <b>touch screen</b>, tap a card and then tap a tile.</li><li>With a <b>keyboard</b>, tap a card, click the map, move with the arrow keys and press Enter to build.</li><li>A <b>faded card</b> means you can’t afford it, or there is nowhere it can go.</li></ul>
      <p>Changed your mind? Builds from today get a <b>full refund</b>, so press Ctrl+Z or click the building and choose Undo. Older buildings sell for 40% of their price.${S.mode === 'advanced' ? ' In Advanced rules, nuclear takes two days to build, shown by a dashed outline and a countdown.' : ''}</p>`
    },
    {
      ch: 'Building',
      el: () => $('tray'),
      t: 'Know your producers',
      b: () =>
        `<p>A quick guide to what you can build here:</p><ul class="tourtech">${techList()
          .map(k => {
            const d = TECH[k];
            return `<li><b>${d.name}</b> · ${money(d.cost)} · ${d.kind === 'storage' ? d.store + ' MWh' : d.cap + ' MW'}. ${esc(d.blurb)}</li>`;
          })
          .join(
            ''
          )}</ul><p>Variable producers (sun and wind) are cheap and clean but come and go with the weather. Dispatchable ones (gas, hydro${S.mode === 'advanced' ? ', biomass, coal, nuclear' : ''}) can be switched on when needed. Batteries move surplus energy from the afternoon into the evening.</p>`
    },
    {
      ch: 'Your companion',
      el: () => document.querySelector('.volta'),
      t: 'Volta, your grid companion',
      b: () => `<p>Volta reads the city, watches your grid and explains what is going on. Its messages appear here.</p>
      <ul><li><b>Analyse the city</b>: a full survey of the climate, resources and the best producers for this map.</li><li><b>What should I build?</b>: one specific recommendation for right now, with the best sites circled on the map.</li><li><b>Show best sites</b>: circles the top tiles for the card you are holding.</li><li><b>Explain my grid</b>: how your current mix performs and where it is weak.</li><li><b>Build me a starter grid</b>: on day 1, places a sensible first grid for you.</li></ul><p><b>Show best sites</b> and <b>Explain my grid</b> sit behind <b>More…</b> to keep things tidy.</p>
      <p><b>How Volta works</b> explains where its advice comes from.</p>`
    },
    {
      ch: 'Checking your plan',
      el: () => document.querySelector('.gridcard'),
      t: 'The projection chart',
      b: () => `<p>This chart shows tomorrow hour by hour, using the forecast weather and everything you have built. It updates the moment you add or remove a producer.</p>
      <ul><li>The <b>dashed line</b> is demand: how much power the city wants each hour.</li><li><b>Coloured layers</b> are your producers, stacked. The legend underneath says which colour is which.</li><li><b>Red</b> is shortfall, the hours where the city would have blackouts.</li><li><b>Hover or tap</b> the chart to see the exact numbers for any hour.</li></ul>
      <p>The three boxes below show what matters most: <b>reliability</b>, <b>clean share</b> and <b>projected profit</b>. Press <b>More stats</b> for peak demand, capacity, air quality, habitat, cooling water and CO₂. Aim for no red before you run the day.</p>`
    },
    {
      ch: 'Checking your plan',
      el: () => $('forecast').closest('.card'),
      t: 'Weather and outlook',
      b: () => `<p>The top line is <b>today’s forecast</b>. The strip below is the outlook for the coming days.</p>
      <ul><li><b>Sunny</b> days boost solar. <b>Cloudy</b> and <b>stormy</b> days cut it.</li><li><b>Windy</b> days boost turbines. <b>Calm</b> days leave them still${S.mode === 'advanced' ? ', and in a <b>storm</b> they shut down to protect themselves' : ''}.</li><li><b>Heatwaves</b> push up air-conditioning demand and make steam plants (gas, coal, nuclear, biomass) lose 12%, because warm cooling water works less well.</li><li><b>Droughts</b> shrink hydro, and <b>cold snaps</b> push up heating demand.</li><li>Days marked <b>!</b> bring a <b>city event</b>, such as a new factory, an electric car boom or a fuel price spike${S.hard ? ', or in Meltdown an embargo, cyberattack, heat dome or superstorm' : ''}. Volta warns you the day before.</li></ul>`
    },
    {
      ch: 'Running a day',
      el: () => document.querySelector('.runrow'),
      t: 'Run the day',
      b: () => `<p>When the projection looks right, press <b>Run day</b>. The game simulates 24 hours:</p>
      <ol><li>Sun, wind and must-run plants produce first.</li><li>Spare power charges your batteries.</li><li>Hydro saves its water for the hardest hours.</li><li>Batteries discharge from 16:00 for the evening peak.</li><li>Then ${S.mode === 'advanced' ? 'nuclear, biomass, gas and finally coal' : 'gas'} fill whatever gap is left.</li></ol>
      <p>The button next to it changes the speed: 1×, 2× or 4×. ${S.hard ? '<b>In Meltdown, some plants may break down</b> when the day starts. They show a red cross for the day. ' : ''}At the end you get a <b>day report</b> with reliability, clean share, approval change, air, habitat, CO₂, income and costs, plus Volta’s advice for tomorrow.</p>`
    },
    {
      ch: 'Sandbox',
      when: () => S.sandbox,
      el: () => $('editBtn'),
      t: 'Sandbox: build your own world',
      b: () => `<p><b>Sandbox only.</b> Press <b>Edit map</b> to open the map editor in place of the producer cards.</p>
      <ul><li><b>Terrain brushes</b> paint deep or shallow sea, beach, plains, forest, desert, hills, mountains, rivers, lakes and geothermal vents.</li><li><b>City brushes</b> paint homes, the city centre and industry. A bigger city needs more power.</li><li><b>Sunnier, Cloudier, Windier and Calmer</b> tune the resources of the tiles you paint. The matching overlay turns on so you can see the effect.</li><li>Choose the <b>brush size</b> and the <b>climate</b>, or start from a <b>blank map</b>.</li><li><b>Import a real place</b>: search for any town on a free OpenStreetMap map, frame the area, and ENERGIA builds a map from its real coastline, rivers, lakes, parks, forests, streets and summits, and shows the real power plants there. No internet? <b>Import a map picture</b> instead. Either way you fix the rest with the brushes.</li></ul>
      <p>Tiles with buildings or a dam reservoir are protected. Press <b>Done editing</b> to go back to building.</p>`
    },
    {
      ch: 'Running a day',
      when: () => S.sandbox,
      el: () => $('sandbox'),
      t: 'Sandbox: pick the weather',
      b: () =>
        `<p><b>Sandbox only.</b> This menu sets today’s weather. Change it and the projection chart redraws straight away, so you can test the same grid on a sunny, calm, stormy, heatwave or cold day before you run it.</p><p>A good experiment: build a grid that looks perfect on a sunny day, then switch to <b>Still air</b> or <b>Storm</b> and see what breaks.</p>`
    },
    {
      ch: 'Running a day',
      when: () => S.endless,
      el: () => $('retireBtn').closest('.card'),
      t: 'Retiring',
      b: () =>
        `<p>${S.sandbox ? 'Sandbox' : S.hard ? 'Meltdown' : 'Endless'} games have no finish line. Demand keeps climbing and events keep coming, so keep expanding.</p><p>After your first day, a <b>Retire and see my score</b> button appears here. Use it when you want to stop and see your final results. ${S.hard ? 'Your points are saved as your high score.' : 'The number of days you survived is saved as your best.'}</p>`
    },
    {
      ch: 'Winning',
      el: () => $('goals'),
      enter: () => ($('goals').open = true),
      t: 'Goals and grading',
      b: () => `<p>Your goals follow UN Sustainable Development Goal 7: reliable, affordable and clean energy for everyone.</p>
      <ul><li><b>Keep the lights on</b>: reliability of 97% or more. Worth 40 points.</li><li><b>Go clean</b>: reach the ${S.city.cleanTarget}% clean-energy target. Worth 25 points.</li><li><b>Protect nature</b>: an environment score of 60 or more. Worth 15 points.</li><li><b>Win the public</b>: keep approval up. Worth 20 points.</li>${S.hard ? '<li><b>Survive a breakdown</b>: stay above 97% even if your biggest plant fails.</li>' : ''}</ul>
      <p>This panel folds away: its heading shows how many goals you are meeting, and you can open it any time. The bars fill as you go. ${S.endless ? 'The final grade is worked out when you retire or the grid fails.' : 'After ten days you get a grade from A to E and an SDG 7 scorecard.'}</p>`
    },
    {
      ch: 'Winning',
      when: () => S.hard,
      t: 'Surviving Meltdown',
      b: () => `<p>Meltdown is ENERGIA’s hardest test. These are the extra rules:</p>
      <ul><li><b>Breakdowns.</b> Any plant except a battery can trip offline for a day without warning. Plants older than ten days fail more often. A superstorm always knocks out your biggest plant.</li><li><b>Keep a reserve.</b> Real grids plan to lose their biggest unit and still cope, which engineers call N-1. Volta and the goals panel show what would happen if your biggest plant failed.</li><li><b>Embargoes</b> double gas and coal fuel prices for a day. <b>Cyberattacks</b> lock every battery for a day. <b>Heat domes</b> cut steam plants by 20%. <b>Smelters</b> add 10% to demand for good.</li><li><b>Less money</b>, a ${S.city.cleanTarget}% clean target, and a stricter public.</li></ul>`
    },
    {
      ch: 'Finish',
      t: 'Tips from Volta',
      b: () => `<ul><li><b>Mix your sources.</b> Sun and wind rarely fail on the same day, and something dispatchable covers the gaps.</li><li><b>Mind the evening peak.</b> Solar fades just as demand peaks around 18:00, so batteries, wind or hydro carry the evening.</li><li><b>Build near the city</b> when the site is nearly as good, so less power is lost on the lines.</li><li><b>Look ahead.</b> Check the outlook strip and build before a calm, stormy or heatwave day, not after it.</li><li><b>Watch the land.</b> Too many dams and solar farms ruin habitat and turn the public against you.</li><li><b>Work up through the modes.</b> ${S.sandbox ? 'When you want a real challenge, play the modes in order: Basic, Advanced, Endless, then Meltdown.' : S.hard ? 'You’ve reached the final mode. Chase a higher score.' : `When you’re comfortable here, move on to <b>${{ basic: 'Advanced', advanced: 'Endless', endless: 'Meltdown' }[modeKey()]}</b>, the next mode in the recommended order.`}</li><li><b>Save some money.</b> Demand grows every day${S.endless ? ' and faster later on' : ''}, so you will need to keep expanding.</li></ul>
      <p>Your game saves automatically in this browser. Achievements are shown on the title screen. ${S.mode === 'advanced' ? 'Open the <b>Academy</b> any time for the deep dive on each producer. ' : ''}Good luck!</p>`
    }
  ];
  const TOUR_STEPS = () => TOUR.filter(s => !s.when || s.when());
  let tourAt = -1,
    tourSteps = [],
    tourAfter = null;
  const tourOn = () => tourAt >= 0;
  function startTour(after) {
    FD.after = null;
    fdEnd(false);
    closeModal();
    closeInspect();
    tourSteps = TOUR_STEPS();
    tourAfter = after || null;
    showTourStep(0);
  }
  function endTour(finished) {
    const step = tourSteps[tourAt];
    if (step && step.leave) step.leave();
    document.querySelectorAll('.hl').forEach(e => e.classList.remove('hl'));
    const off = $('tNever') && $('tNever').checked;
    if (finished || off) store.set('energia-coach', '1');
    tourAt = -1;
    $('coach').hidden = true;
    $('tourShade').hidden = true;
    const next = tourAfter;
    tourAfter = null;
    if (next) next();
  }
  function showTourStep(i) {
    const prev = tourSteps[tourAt];
    if (prev && prev.leave && i !== tourAt) prev.leave();
    const keepNever = $('tNever') ? $('tNever').checked : false;
    tourAt = i;
    const step = tourSteps[i],
      n = tourSteps.length;
    if (step.enter) step.enter();
    document.querySelectorAll('.hl').forEach(e => e.classList.remove('hl'));
    const target = step.el ? step.el() : null;
    const el = $('coach');
    el.classList.toggle('center', !target);
    $('tourShade').hidden = !!target;
    el.innerHTML = `<div class="tch">${esc(step.ch)} · step ${i + 1} of ${n}</div><i class="tbar"><em style="width:${((i + 1) / n) * 100}%"></em></i>
      <b>${step.t}</b><div class="tbody">${step.b()}</div>
      <label class="tnever"><input type="checkbox" id="tNever" ${keepNever ? 'checked' : ''}/> Don’t show this tutorial again</label>
      <div class="btns"><button class="skip" id="cSkip">Skip tutorial</button><span></span>${i ? '<button class="back" id="cBack">Back</button>' : ''}<button id="cNext">${i === n - 1 ? 'Start playing' : 'Next'}</button></div>`;
    el.hidden = false;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Tutorial: ' + step.t);
    if (target) {
      target.classList.add('hl');
      // bring it into view below the sticky header (header items are always visible already)
      if (!target.closest('.top')) {
        const head = document.querySelector('.top').getBoundingClientRect().bottom + 8,
          r = target.getBoundingClientRect(),
          room = innerWidth <= 700 ? innerHeight * 0.5 : innerHeight;
        if (r.top < head || r.bottom > room) window.scrollTo({ top: window.scrollY + r.top - head });
      }
    }
    placeTourCard(target);
    $('cNext').onclick = () => (i === n - 1 ? endTour(true) : showTourStep(i + 1));
    if ($('cBack')) $('cBack').onclick = () => showTourStep(i - 1);
    $('cSkip').onclick = () => endTour(false);
    $('cNext').focus({ preventScroll: true });
    el.scrollTop = 0;
  }
  function placeTourCard(target) {
    const el = $('coach');
    el.style.left = el.style.top = '';
    if (!target) return; // centred by CSS
    const r = target.getBoundingClientRect(),
      w = el.offsetWidth,
      h = el.offsetHeight,
      gap = 14;
    let x, y;
    if (r.right + gap + w < innerWidth) ((x = r.right + gap), (y = r.top));
    else if (r.left - gap - w > 0) ((x = r.left - gap - w), (y = r.top));
    else if (r.bottom + gap + h < innerHeight) ((x = r.left), (y = r.bottom + gap));
    else ((x = r.left), (y = r.top - gap - h));
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
    el.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
  }
  window.addEventListener('resize', () => {
    if (tourOn()) placeTourCard(tourSteps[tourAt].el ? tourSteps[tourAt].el() : null);
  });
  document.addEventListener(
    'keydown',
    e => {
      if (!tourOn() || ['Tab', 'Enter', ' '].includes(e.key)) return; // Tab, Enter and Space work on the focused control
      if (e.key === 'Escape') endTour(false);
      else if (e.key === 'ArrowRight') $('cNext').click();
      else if (e.key === 'ArrowLeft' && $('cBack')) $('cBack').click();
      // every other key is swallowed so game shortcuts don't fire behind the tutorial
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true
  );

  /* ---------- first-day guide ----------
     A short, hands-on walk through day 1 with Volta, for players who have never finished a tutorial.
     It doesn't dim the screen or block input: Volta points at one thing at a time and the guide moves on
     when the player does it (build something, check the chart, run the day, read the report).
     Skip it any time. The full screen tour stays in Menu › Tutorial. */
  const FD = { at: null, after: null };
  const FD_STEPS = ['hi', 'build', 'check', 'run', 'watch', 'done'];
  const fdOn = () => FD.at !== null;
  const fdTarget = () =>
    ({
      build: $('tray'),
      check: document.querySelector('.gridcard'),
      run: document.querySelector('.runrow'),
      done: $('nextstep')
    })[FD.at] || null;
  function fdBody() {
    const p = S.proj,
      short = p ? Math.max(0, 100 - p.reliability * 100) : 100;
    switch (FD.at) {
      case 'hi':
        return {
          t: `Hi, I’m Volta`,
          b: `<p>Let’s get <b>${esc(S.city.name)}</b> through its first day together. Three moves: <b>build</b>, <b>check</b>, <b>run</b>. I’ll point, you play. It takes about a minute.</p>`,
          next: 'Let’s go',
          tour: true
        };
      case 'build':
        return {
          t: 'Build a power plant',
          b: `<p>Drag a card onto the map. Tiles that turn <b>green</b> accept it. Not sure where? Press <b>Build me a starter grid</b> under my messages.</p><p>On a touch screen, tap a card and then a tile. The tooltip shows how much power you’ll get there.${S.mode === 'basic' ? ' Solar and wind are cheap and clean, gas fills the gaps.' : ''}</p>`
        };
      case 'check':
        return p.reliability < 0.97
          ? {
              t: 'Check for red',
              b: `<p><b>Red is blackout</b>: about ${short.toFixed(0)}% of demand isn’t covered yet. Build a little more until the red is gone, or ask me <b>What should I build?</b></p><p>This chart is tomorrow, hour by hour. The dashed line is demand and the coloured layers are your plants.</p>`,
              next: 'Run it anyway'
            }
          : {
              t: 'No red. Nice!',
              b: `<p>This chart is tomorrow, hour by hour. The dashed line is demand and the coloured layers are your plants. No red means no blackouts are expected.</p><p>The boxes below show <b>reliability</b>, <b>clean share</b> and <b>profit</b>.</p>`,
              next: 'Next'
            };
      case 'run':
        return {
          t: 'Run the day',
          b: `<p>Press <b>Run day</b> to play out 24 hours. Watch the map come alive, and the evening peak around 18:00, when everyone gets home.</p><p>The <b>1×</b> button speeds it up.</p>`
        };
      case 'done':
        return {
          t: 'That’s the whole loop',
          b: `<p>Every day is the same: <b>build</b>, <b>check</b>, <b>run</b>, <b>read the report</b>. Demand grows each day, so keep expanding.</p><p>This banner always says what to do next, and I’m here with advice any time. The full screen tour is in <b>Menu › Tutorial</b>.</p>`,
          next: 'Got it'
        };
    }
    return null;
  }
  function fdRender() {
    const el = $('fdguide');
    document.querySelectorAll('.fdhl').forEach(e => e.classList.remove('fdhl'));
    const body = fdOn() && S.city && !S.over ? fdBody() : null;
    if (!body) {
      el.hidden = true;
      document.body.style.paddingBottom = '';
      return;
    }
    const target = fdTarget(),
      n = FD_STEPS.indexOf(FD.at);
    el.innerHTML = `<div class="fdhead"><div class="avatar" aria-hidden="true"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" /><path d="M22 8 13 22h6l-2 10 10-15h-6z" /></svg></div><div><span>First day${n >= 1 && n <= 3 ? ` · step ${n} of 3` : n > 3 ? ' · done' : ''}</span><b>${body.t}</b></div></div>
      <div class="fdbody">${body.b}</div>
      <div class="btns">${FD.at === 'done' ? '' : '<button class="skip" id="fdSkip">Skip</button>'}${body.tour ? '<button class="skip" id="fdTour">Full tour instead</button>' : '<span></span>'}${body.next ? `<button id="fdNext">${body.next}</button>` : '<em>Waiting for you…</em>'}</div>`;
    el.setAttribute('aria-label', 'First-day guide: ' + body.t.replace(/<[^>]+>/g, ''));
    el.hidden = false;
    if (target) {
      target.classList.add('fdhl');
      if (!target.closest('.top')) {
        const r = target.getBoundingClientRect(),
          head = document.querySelector('.top').getBoundingClientRect().bottom + 8,
          room = innerWidth <= 700 ? innerHeight * 0.55 : innerHeight;
        if (r.top < head || r.bottom > room)
          window.scrollTo({ top: window.scrollY + r.top - head, behavior: 'smooth' });
      }
    }
    fdPlace(target);
    document.body.style.paddingBottom = innerWidth <= 700 ? el.offsetHeight + 16 + 'px' : '';
    if ($('fdSkip')) $('fdSkip').onclick = () => fdEnd(true);
    if ($('fdTour'))
      $('fdTour').onclick = () => {
        fdEnd(true);
        startTour();
      };
    if ($('fdNext'))
      $('fdNext').onclick = () => {
        if (FD.at === 'done') return fdEnd(true);
        fdGo(FD.at === 'hi' ? (S.b.length ? 'check' : 'build') : 'run');
      };
  }
  function fdPlace(target) {
    const el = $('fdguide');
    el.style.left = el.style.top = '';
    const w = el.offsetWidth,
      h = el.offsetHeight,
      gap = 14;
    // the build step points at the tray under the map, so sit at the top of the side panel, clear of the map
    // and Volta's buttons; every other step sits beside its target (or beside Volta's panel)
    if (FD.at === 'build' && innerWidth > 700) {
      const side = document.querySelector('.side').getBoundingClientRect(),
        head = document.querySelector('.top').getBoundingClientRect().bottom + 8;
      el.style.left = Math.max(8, Math.min(innerWidth - w - 8, side.left)) + 'px';
      el.style.top = Math.max(head, side.top) + 'px';
      return;
    }
    const r = (target || document.querySelector('.volta')).getBoundingClientRect();
    let x, y;
    if (r.left - gap - w > 0) ((x = r.left - gap - w), (y = r.top));
    else if (r.right + gap + w < innerWidth) ((x = r.right + gap), (y = r.top));
    else if (r.bottom + gap + h < innerHeight) ((x = r.left), (y = r.bottom + gap));
    else ((x = r.left), (y = r.top - gap - h));
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
    // stay below the sticky header so the meters stay readable
    const head = document.querySelector('.top').getBoundingClientRect().bottom + 8;
    el.style.top = Math.max(head, Math.min(innerHeight - h - 8, y)) + 'px';
  }
  function fdGo(step) {
    if (!fdOn()) return;
    FD.at = step;
    fdRender();
  }
  function startFirstDay(after) {
    if (S.over || S.results.length) return after && after();
    FD.after = after || null;
    FD.at = 'hi';
    fdRender();
  }
  function fdEnd(remember) {
    if (!fdOn()) return;
    FD.at = null;
    if (remember) store.set('energia-firstday', '1');
    fdRender();
    const next = FD.after;
    FD.after = null;
    if (next) next();
  }
  // called after anything that can change the grid or the day: moves the guide on when the player does the step
  function fdSync() {
    if (!fdOn()) return;
    if (!S.city || S.over) return fdEnd(true);
    if (S.running && FD.at !== 'watch') return fdGo('watch');
    if (FD.at === 'build' && S.b.length) return fdGo('check');
    if ((FD.at === 'check' || FD.at === 'run') && !S.b.length) return fdGo('build');
    if (FD.at === 'check' || FD.at === 'build') fdRender(); // keep the red/no-red text live
  }
  window.addEventListener('resize', () => fdOn() && !$('fdguide').hidden && fdPlace(fdTarget()));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && fdOn() && !$('fdguide').hidden && $('modal').hidden && !tourOn()) fdEnd(true);
  });
  /* ---------- Sandbox map editor and real-place import ----------
     Sandbox players paint the terrain, the city and sun or wind zones straight onto the map, or import a real
     place from OpenStreetMap (or, offline, a picture of a map), decoded by mapimport.js, and then touch it
     up with the brushes. */
  const BRUSHES = [
    ['deep', 'Deep sea'],
    ['shallow', 'Shallow sea'],
    ['beach', 'Beach'],
    ['plains', 'Plains'],
    ['forest', 'Forest'],
    ['desert', 'Desert'],
    ['hills', 'Hills'],
    ['mountain', 'Mountains'],
    ['river', 'River'],
    ['lake', 'Lake'],
    ['hotspot', 'Geothermal vent'],
    ['residential', 'Homes'],
    ['commercial', 'City centre'],
    ['industrial', 'Industry'],
    ['sun+', 'Sunnier'],
    ['sun-', 'Cloudier'],
    ['wind+', 'Windier'],
    ['wind-', 'Calmer']
  ];
  const brushColor = k =>
    ({ 'sun+': '#f2b632', 'sun-': '#8a97a3', 'wind+': '#5fb3d9', 'wind-': '#c8d3da' })[k] ||
    (k === 'plains' ? CLIMATES[S.city.climate].plains : TERRAIN_COL[k]);
  const ED = { brush: 'plains', size: 1, painting: false, dirty: false };
  function renderEditor() {
    $('edBrushes').innerHTML = BRUSHES.map(
      ([k, label]) =>
        `<button type="button" data-brush="${k}" class="${ED.brush === k ? 'on' : ''}" aria-pressed="${ED.brush === k}"><i style="background:${brushColor(k)}"></i>${label}</button>`
    ).join('');
    document.querySelectorAll('#edSize button').forEach(b => b.classList.toggle('on', +b.dataset.size === ED.size));
    $('edClimate').value = S.city.climate;
  }
  function setEditing(on) {
    if (on && (S.running || S.over)) return;
    S.editing = on;
    $('editor').hidden = !on;
    $('tray').hidden = on;
    document.querySelector('.trayhead').hidden = on;
    $('editBtn').textContent = on ? 'Done editing' : 'Edit map';
    $('editBtn').classList.toggle('on', on);
    $('runBtn').disabled = on;
    canvas.classList.toggle('painting', on);
    S.armed = null;
    closeInspect();
    hideTip();
    if (on) {
      renderEditor();
      say(
        '<p><b>Map editor.</b> Pick a brush and drag across the map to paint. Terrain brushes change the land, water and city. <b>Sunnier, Cloudier, Windier and Calmer</b> tune the resources of the tiles you paint, and the matching overlay switches on so you can see them. Tiles with buildings or a reservoir are protected. Press <b>Done editing</b> when you’re finished.</p>'
      );
    } else if (ED.dirty) {
      ED.dirty = false;
      saveGame();
    }
  }
  // repaint the caches once per frame at most while the player drags
  let edPending = false;
  function mapChanged() {
    ED.dirty = true;
    S.edited = true;
    if (edPending) return;
    edPending = true;
    requestAnimationFrame(() => {
      edPending = false;
      recomputeCity(S.city);
      rebuildCaches();
      update();
    });
  }
  function paintAt(t) {
    if (!t) return;
    const r = ED.size - 1;
    let changed = false;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r + r) continue; // round brush
        const n = tileAt(S.city, t.x + dx, t.y + dy);
        if (!n) continue;
        const m = /^(sun|wind)([+-])$/.exec(ED.brush);
        if (m) {
          const key = m[1] + 'Adj',
            v = Math.max(-0.45, Math.min(0.45, (n[key] || 0) + (m[2] === '+' ? 0.08 : -0.08)));
          if (v !== n[key]) ((n[key] = v), (changed = true));
        } else if (paintTile(n, ED.brush)) changed = true;
      }
    if (changed) mapChanged();
  }
  // the editor takes over the map's pointer events while it is open
  canvas.addEventListener(
    'pointerdown',
    e => {
      if (!S.editing) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      ED.painting = true;
      canvas.setPointerCapture(e.pointerId);
      paintAt(tileFromClient(e.clientX, e.clientY));
    },
    true
  );
  canvas.addEventListener(
    'pointermove',
    e => {
      if (!S.editing) return;
      e.stopImmediatePropagation();
      S.hover = tileFromClient(e.clientX, e.clientY);
      if (ED.painting) paintAt(S.hover);
    },
    true
  );
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => (ED.painting = false), true);
  canvas.addEventListener(
    'click',
    e => {
      if (S.editing) e.stopImmediatePropagation();
    },
    true
  );
  canvas.addEventListener(
    'keydown',
    e => {
      if (!S.editing || !['Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      paintAt(S.hover || S.city.center);
    },
    true
  );
  $('editBtn').onclick = () => setEditing(!S.editing);
  $('edBrushes').onclick = e => {
    const b = e.target.closest('[data-brush]');
    if (!b) return;
    ED.brush = b.dataset.brush;
    const res = /^(sun|wind)/.exec(ED.brush);
    setLayer(res ? res[1] : 'none');
    renderEditor();
  };
  $('edSize').onclick = e => {
    const b = e.target.closest('[data-size]');
    if (!b) return;
    ED.size = +b.dataset.size;
    renderEditor();
  };
  $('edClimate').innerHTML = Object.entries(CLIMATES)
    .map(([k, c]) => `<option value="${k}">${esc(c.label)}</option>`)
    .join('');
  $('edClimate').onchange = () => {
    S.city.climate = $('edClimate').value;
    renderEditor();
    mapChanged();
  };
  // wipe every building so a whole new map can be laid down
  function clearBuildings() {
    for (const b of S.b) {
      tileAt(S.city, b.x, b.y).b = null;
      (b.flood || []).forEach(f => delete f.flooded);
    }
    S.b = [];
    S.undo = [];
  }
  function applyTypes(types) {
    clearBuildings();
    S.city.tiles.forEach((t, i) => {
      t.sunAdj = t.windAdj = 0;
      if (!paintTile(t, types[i])) {
        // same type: still reset its height so imported maps are consistent
        t.e = Math.max(0, Math.min(1, TYPE_ELEV[t.type]));
      }
      if (t.type === 'river') t.flow = 5;
    });
    mapChanged();
  }
  $('edBlank').onclick = () => {
    const cx = MAP_W / 2 - 0.5,
      cy = MAP_H / 2 - 0.5;
    applyTypes(
      S.city.tiles.map(t => {
        const d = Math.hypot(t.x - cx, (t.y - cy) * 1.15);
        return d < 0.9 ? 'commercial' : d < 2.2 ? 'residential' : 'plains';
      })
    );
    say(
      '<p>Blank map ready: open plains with a small town in the middle. Paint whatever world you like around it.</p>'
    );
  };
  /* OpenStreetMap import: a Leaflet map with OpenStreetMap tiles, Nominatim place search and Overpass land
     data, all free and keyless. Leaflet ships in vendor/ and loads only when the importer opens, so the game
     itself never needs the network. Following the OpenStreetMap usage policies: the attribution is always
     on show, search runs only when the player presses Search (no search-as-you-type) and never more than
     once a second, and each import makes a single Overpass request. */
  const OSM = {
    tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    search: 'https://nominatim.openstreetmap.org/search',
    overpass: ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'],
    attrib:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    minKm: 1,
    maxKm: 25,
    map: null,
    lastSearch: 0,
    place: '',
    run: 0
  };
  const SOURCE_COL = {
    solar: '#f2b632',
    wind: '#5fb3d9',
    hydro: '#2f7fd1',
    nuclear: '#b46ad9',
    gas: '#e0763a',
    coal: '#4a4a4a',
    oil: '#7a4a2a',
    biomass: '#5f9e3a',
    geothermal: '#d9534f'
  };
  let leafletP = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (!leafletP)
      leafletP = new Promise((res, rej) => {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = 'vendor/leaflet/leaflet.css';
        document.head.appendChild(css);
        const s = document.createElement('script');
        s.src = 'vendor/leaflet/leaflet.js';
        s.onload = () => (window.L ? res(window.L) : rej(new Error('Leaflet missing')));
        s.onerror = () => {
          leafletP = null;
          rej(new Error('Leaflet missing'));
        };
        document.head.appendChild(s);
      });
    return leafletP;
  }
  const osmNote = (html, bad) => {
    const n = $('osmNote');
    if (!n) return;
    n.innerHTML = html;
    n.classList.toggle('bad', !!bad);
  };
  // the area inside the orange frame, which has the game map's shape
  function osmFrameBox() {
    const m = OSM.map,
      box = $('osmMap').getBoundingClientRect(),
      f = document.querySelector('.osmframe').getBoundingClientRect();
    const nw = m.containerPointToLatLng([f.left - box.left, f.top - box.top]),
      se = m.containerPointToLatLng([f.right - box.left, f.bottom - box.top]);
    // after panning round the world Leaflet's longitudes can pass ±180: bring them back for Overpass
    const shift = Math.floor((nw.lng + 180) / 360) * 360;
    return { north: nw.lat, west: nw.lng - shift, south: se.lat, east: se.lng - shift };
  }
  function osmSizeNote() {
    if (!OSM.map || !$('osmNote')) return;
    const km = bboxSizeKm(osmFrameBox()),
      txt = `${km.w < 10 ? km.w.toFixed(1) : Math.round(km.w)} × ${km.h < 10 ? km.h.toFixed(1) : Math.round(km.h)} km`;
    if (km.w > OSM.maxKm)
      osmNote(`The frame covers about ${txt}. Zoom in until it is under ${OSM.maxKm} km across.`, true);
    else if (km.w < OSM.minKm) osmNote(`The frame covers only ${txt}. Zoom out so a whole town fits.`, true);
    else osmNote(`The frame covers about ${txt}. Each game tile is about ${Math.round((km.w / MAP_W) * 1000)} m wide.`);
    $('osmGo').disabled = km.w > OSM.maxKm || km.w < OSM.minKm;
  }
  function osmOffline() {
    const w = $('osmWarn');
    if (!w || !w.hidden) return;
    let framed = false;
    try {
      framed = window.self !== window.top;
    } catch (e) {
      framed = true;
    }
    w.hidden = false;
    w.innerHTML =
      location.protocol === 'file:'
        ? 'The OpenStreetMap map can’t load when ENERGIA is opened straight from a file, because OpenStreetMap only serves maps to web pages. Put the game on GitHub Pages, or run a small local server in its folder (for example <b>npx serve</b> or <b>python -m http.server</b>) and open the address it shows. Until then you can use <b>Import a map picture</b> or paint with the brushes.'
        : framed
          ? 'The OpenStreetMap map can’t load here, because this page is running inside another site that blocks outside maps (a Claude artifact does this). Open ENERGIA’s <b>index.html</b> in its own browser tab, or from GitHub Pages, to import a real place. Here you can still use <b>Import a map picture</b> or paint with the brushes.'
          : 'I can’t reach OpenStreetMap right now. Check your internet connection, or paint the map with the brushes or use <b>Import a map picture</b>.';
  }
  async function openOsmImport() {
    const run = ++OSM.run;
    if (OSM.map) (OSM.map.remove(), (OSM.map = null));
    modal(`<h2>Import a real place</h2>
      <p>Search for a town or drag the map, then fit the area you want inside the orange frame. I’ll fetch its coastline, rivers, lakes, parks, forests, towns, summits and real power plants from OpenStreetMap and turn them into a map.</p>
      <form class="osmsearch" id="osmForm" role="search"><input id="osmQ" type="search" placeholder="Search for a town, city or address" aria-label="Search for a place" autocomplete="off" /><button class="btn" type="submit" id="osmFind">Search</button></form>
      <div class="osmres" id="osmRes"></div>
      <div class="osmmap"><div id="osmMap" aria-label="Map of the area to import"></div><div class="osmframe" aria-hidden="true"></div></div>
      <p class="osmnote" id="osmNote" role="status">Loading the map…</p>
      <p class="osmnote bad" id="osmWarn" role="alert" hidden></p>
      <p class="osmcredit">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL). Search by Nominatim, land data by the Overpass API. Free and open, no account needed.</p>
      <div class="btns"><button class="btn" id="osmNo">Cancel</button><button class="btn primary" id="osmGo" disabled>Use this area</button></div>`);
    $('osmNo').onclick = closeModal;
    // OpenStreetMap's tile usage policy needs pages to say where they come from (a Referer), which a page
    // opened straight from a file can't do, so its servers answer with "blocked" tiles. Don't ask them at all.
    if (location.protocol === 'file:') {
      osmNote('');
      osmOffline();
      $('osmQ').disabled = $('osmFind').disabled = true;
      document.querySelector('.osmmap').hidden = true;
      return;
    }
    $('osmQ').focus();
    let L;
    try {
      L = await loadLeaflet();
    } catch (e) {
      osmNote(
        'The map viewer didn’t load. Paint the map with the brushes, or use <b>Import a map picture</b> instead.',
        true
      );
      return;
    }
    if (run !== OSM.run || $('modal').hidden) return;
    let view = null;
    try {
      view = JSON.parse(store.get('energia-osm-view') || 'null');
    } catch (e) {}
    const m = (OSM.map = L.map('osmMap', { minZoom: 3, maxZoom: 18, worldCopyJump: true }).setView(
      view ? [view.lat, view.lng] : [20, 10],
      view ? view.zoom : 3
    ));
    let tileOk = 0,
      tileBad = 0;
    L.tileLayer(OSM.tiles, { maxZoom: 19, attribution: OSM.attrib })
      .on('tileload', () => tileOk++)
      .on('tileerror', () => {
        if (++tileBad >= 4 && !tileOk) osmOffline();
      })
      .addTo(m);
    m.on('moveend', () => {
      const c = m.getCenter();
      store.set('energia-osm-view', JSON.stringify({ lat: c.lat, lng: c.lng, zoom: m.getZoom() }));
      osmSizeNote();
    });
    // blocked images can fail without an error event, so also check that a tile has arrived after a while
    setTimeout(() => {
      if (OSM.map === m && !tileOk) osmOffline();
    }, 6000);
    setTimeout(() => {
      if (OSM.map !== m) return;
      m.invalidateSize();
      osmSizeNote();
      if (!view) osmNote('Search for a place to start, or zoom in on the map.');
    }, 60);
    $('osmForm').onsubmit = e => {
      e.preventDefault();
      osmSearch($('osmQ').value.trim());
    };
    $('osmGo').onclick = () => osmFetchArea(run);
  }
  async function osmSearch(q) {
    if (!q || !OSM.map) return;
    $('osmFind').disabled = true;
    // Nominatim allows at most one search a second
    const wait = OSM.lastSearch + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    OSM.lastSearch = Date.now();
    osmNote('Searching…');
    try {
      const url =
        OSM.search +
        '?' +
        new URLSearchParams({ q, format: 'jsonv2', limit: '5', 'accept-language': navigator.language || 'en' });
      const r = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const list = await r.json();
      if (!OSM.map || !$('osmRes')) return;
      if (!list.length) {
        $('osmRes').innerHTML = '';
        osmNote(`I couldn’t find “${esc(q)}”. Try adding the country, or move the map by hand.`, true);
        return;
      }
      $('osmRes').innerHTML = list
        .map((p, i) => `<button type="button" class="${i ? '' : 'on'}" data-i="${i}">${esc(p.display_name)}</button>`)
        .join('');
      const go = i => {
        const p = list[i],
          [s, n, w, e] = p.boundingbox.map(Number);
        OSM.place = p.name || p.display_name.split(',')[0];
        // fit the place in the frame, then widen a little so its surroundings come too
        OSM.map.fitBounds(
          [
            [s, w],
            [n, e]
          ],
          { padding: [40, 40], maxZoom: 14 }
        );
        document.querySelectorAll('#osmRes button').forEach(b => b.classList.toggle('on', +b.dataset.i === i));
      };
      $('osmRes').onclick = e => {
        const b = e.target.closest('[data-i]');
        if (b) go(+b.dataset.i);
      };
      go(0);
    } catch (e) {
      osmNote('I couldn’t reach the OpenStreetMap search. Check your connection, or move the map by hand.', true);
    } finally {
      if ($('osmFind')) $('osmFind').disabled = false;
    }
  }
  async function fetchOverpass(query) {
    let last;
    for (const url of OSM.overpass) {
      const ctl = new AbortController(),
        timer = setTimeout(() => ctl.abort(), 70000);
      try {
        const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal: ctl.signal });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const data = await r.json();
        // a timeout or memory limit still answers "200 OK", with the problem in a remark and no elements
        if (data.remark && /error|timed out|out of memory/i.test(data.remark)) throw new Error(data.remark);
        return data;
      } catch (e) {
        last = e; // busy or down: try the next public server
      } finally {
        clearTimeout(timer);
      }
    }
    throw last;
  }
  async function osmFetchArea(run) {
    const bbox = osmFrameBox();
    $('osmGo').disabled = true;
    const t0 = Date.now(),
      tick = setInterval(() => {
        if (run !== OSM.run || $('modal').hidden) return clearInterval(tick);
        osmNote(
          `Fetching OpenStreetMap data for this area… ${Math.round((Date.now() - t0) / 1000)} s. Big cities can take up to a minute.`
        );
      }, 1000);
    osmNote('Fetching OpenStreetMap data for this area…');
    let res;
    try {
      const data = await fetchOverpass(overpassQuery(bbox));
      if (!data.elements || !data.elements.length) throw new Error('empty');
      res = decodeOsmData(data, bbox, MAP_W, MAP_H);
    } catch (e) {
      clearInterval(tick);
      if (run !== OSM.run || $('modal').hidden) return;
      osmNote(
        e.message === 'empty'
          ? 'OpenStreetMap sent back nothing for this area. Move the frame over a town or coast and try again.'
          : 'The OpenStreetMap data servers are busy or the area was too big for them. Zoom in so the frame covers a smaller area (about 5 to 15 km), then try again.',
        true
      );
      $('osmGo').disabled = false;
      return;
    }
    clearInterval(tick);
    if (run !== OSM.run || $('modal').hidden) return;
    OSM.map.remove();
    OSM.map = null;
    showOsmPreview(res);
  }
  function showOsmPreview(res) {
    const prev = document.createElement('canvas');
    prev.width = MAP_W * 10;
    prev.height = MAP_H * 10;
    const pg = prev.getContext('2d');
    res.types.forEach((t, i) => {
      pg.fillStyle = t === 'plains' ? CLIMATES[S.city.climate].plains : TERRAIN_COL[t];
      pg.fillRect((i % MAP_W) * 10, Math.floor(i / MAP_W) * 10, 10, 10);
    });
    for (const p of res.plants) {
      pg.beginPath();
      pg.arc(p.x * 10 + 5, p.y * 10 + 5, 4, 0, Math.PI * 2);
      pg.fillStyle = SOURCE_COL[p.source] || '#ffffff';
      pg.fill();
      pg.lineWidth = 1.5;
      pg.strokeStyle = '#111';
      pg.stroke();
    }
    const n = k => res.count[k] || 0,
      cityN = n('residential') + n('commercial') + n('industrial'),
      waterN = n('deep') + n('shallow') + n('lake') + n('river'),
      hillN = n('hills') + n('mountain');
    const plants = res.plants
      .slice()
      .sort((a, b) => (b.mw || 0) - (a.mw || 0))
      .slice(0, 8)
      .map(
        p =>
          `<li><i style="background:${SOURCE_COL[p.source] || '#fff'}"></i>${esc(p.name || 'Unnamed plant')} <span>(${esc(p.source)}${p.mw ? `, ${p.mw >= 10 ? Math.round(p.mw) : p.mw} MW` : ''})</span></li>`
      )
      .join('');
    modal(`<h2>${OSM.place ? esc(OSM.place) + ' as a game map' : 'Your area as a game map'}</h2>
      <div class="imprev osmprev"><figure><canvas id="impMap"></canvas><figcaption>Your new map${res.plants.length ? '. Dots are real power plants' : ''}</figcaption></figure>
      <div><p>Found <b>${waterN}</b> water tiles${n('river') ? ` (${n('river')} river)` : ''}${res.coast ? ' along the coast' : ''}, <b>${n('forest')}</b> forest or park, <b>${cityN}</b> city${n('desert') + n('beach') ? `, <b>${n('desert') + n('beach')}</b> sand` : ''}${hillN ? `, <b>${hillN}</b> hills or mountains` : ''} and <b>${n('plains')}</b> open land.</p>
      ${res.plants.length ? `<p><b>${res.plants.length} real power plant${res.plants.length > 1 ? 's' : ''}</b> in this area${res.plants.length > 8 ? ' (the biggest 8)' : ''}:</p><ul class="osmplants">${plants}</ul>` : '<p>OpenStreetMap lists no power plants in this area.</p>'}
      ${res.mappedShare < 0.15 ? '<p style="color:var(--muted);font-size:14px">Not much land use is mapped here, so most of it came out as open land. Touch it up with the brushes.</p>' : ''}</div></div>
      <p style="color:var(--muted);font-size:14px">Heights come only from mapped summits, so check the hills. Using this map removes everything you have built. Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.</p>
      <div class="btns"><button class="btn" id="impBack">Pick another area</button><button class="btn primary" id="impYes">Use this map</button></div>`);
    const b = $('impMap');
    b.width = prev.width;
    b.height = prev.height;
    b.getContext('2d').drawImage(prev, 0, 0);
    $('impBack').onclick = openOsmImport;
    $('impYes').onclick = () => {
      closeModal();
      setLayer('none');
      applyTypes(res.types);
      if (!S.editing) setEditing(true);
      const real = res.plants.length
        ? ` In real life this area is powered by ${res.plants.length} plant${res.plants.length > 1 ? 's' : ''} on OpenStreetMap, mostly <b>${esc(
            Object.entries(res.plants.reduce((a, p) => ((a[p.source] = (a[p.source] || 0) + (p.mw || 1)), a), {})).sort(
              (x, y) => y[1] - x[1]
            )[0][0]
          )}</b>. Can you build a cleaner grid?`
        : '';
      say(
        `<p><b>${OSM.place ? esc(OSM.place) + ' imported' : 'Map imported'}</b> from OpenStreetMap: ${cityN} city tiles, ${waterN} water tiles and ${n('forest')} forest tiles. Fix anything that looks off with the brushes.${real}</p>`
      );
    };
  }
  $('edImport').onclick = openOsmImport;
  // offline fallback: a picture of a map (a screenshot from any web map, or a scan)
  $('edPicture').onclick = () => $('edFile').click();
  $('edFile').onchange = () => {
    const f = $('edFile').files[0];
    $('edFile').value = '';
    if (!f) return;
    if (!/^image\//.test(f.type)) {
      toastVolta('That file isn’t a picture. Choose a PNG or JPG screenshot.');
      return;
    }
    const url = URL.createObjectURL(f),
      img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      importImage(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toastVolta('I couldn’t read that picture. Try a PNG or JPG screenshot.');
    };
    img.src = url;
  };
  function importImage(img) {
    const scale = Math.min(1, 640 / img.naturalWidth),
      w = Math.max(32, Math.round(img.naturalWidth * scale)),
      h = Math.max(20, Math.round(img.naturalHeight * scale));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h),
      res = decodeMapImage(data, MAP_W, MAP_H);
    // preview 1: the screenshot, with the parts treated as interface shaded red and the grid on top
    const shot = document.createElement('canvas');
    shot.width = w;
    shot.height = h;
    const sg = shot.getContext('2d');
    sg.drawImage(cv, 0, 0);
    const over = sg.getImageData(0, 0, w, h);
    for (let i = 0; i < w * h; i++)
      if (res.uiMask[i]) {
        over.data[i * 4] = over.data[i * 4] * 0.4 + 220 * 0.6;
        over.data[i * 4 + 1] *= 0.4;
        over.data[i * 4 + 2] *= 0.4;
      }
    sg.putImageData(over, 0, 0);
    sg.strokeStyle = 'rgba(255,107,44,0.9)';
    sg.lineWidth = 2;
    sg.strokeRect(res.crop.x + 1, res.crop.y + 1, res.crop.w - 2, res.crop.h - 2);
    // preview 2: the map it becomes
    const prev = document.createElement('canvas');
    prev.width = MAP_W * 10;
    prev.height = MAP_H * 10;
    const pg = prev.getContext('2d');
    res.types.forEach((t, i) => {
      pg.fillStyle = t === 'plains' ? CLIMATES[S.city.climate].plains : TERRAIN_COL[t];
      pg.fillRect((i % MAP_W) * 10, Math.floor(i / MAP_W) * 10, 10, 10);
    });
    const n = k => res.count[k] || 0,
      cityN = n('residential') + n('commercial') + n('industrial'),
      waterN = n('deep') + n('shallow') + n('lake') + n('river');
    modal(`<h2>Import a map from a screenshot</h2>
      <p>I read this as a <b>${res.satellite ? 'satellite' : 'map'} view</b>. Areas shaded red were treated as the map’s interface (search bar, buttons, panels and the bottom strip) and ignored, along with text labels and pins. Only the part inside the orange frame is used, to match the shape of the game map.</p>
      <div class="imprev"><figure><canvas id="impShot"></canvas><figcaption>Your screenshot</figcaption></figure><figure><canvas id="impMap"></canvas><figcaption>Your new map</figcaption></figure></div>
      <p>Found <b>${waterN}</b> water tiles${n('river') ? ` (${n('river')} river)` : ''}, <b>${n('forest')}</b> forest or park, <b>${cityN}</b> city${n('desert') + n('beach') ? `, <b>${n('desert') + n('beach')}</b> sand` : ''} and <b>${n('plains')}</b> open land. ${Math.round(res.interfaceShare * 100)}% of the picture was interface.</p>
      <p style="color:var(--muted);font-size:14px">Screenshots don’t show height, so hills, mountains and geothermal vents are not detected. Paint them on afterwards. Using this map removes everything you have built.</p>
      <div class="btns"><button class="btn" id="impNo">Cancel</button><button class="btn primary" id="impYes">Use this map</button></div>`);
    const a = $('impShot'),
      b = $('impMap');
    a.width = w;
    a.height = h;
    a.getContext('2d').drawImage(shot, 0, 0);
    b.width = prev.width;
    b.height = prev.height;
    b.getContext('2d').drawImage(prev, 0, 0);
    $('impNo').onclick = closeModal;
    $('impYes').onclick = () => {
      closeModal();
      setLayer('none');
      applyTypes(res.types);
      if (!S.editing) setEditing(true);
      say(
        `<p><b>Map imported.</b> ${cityN} city tiles, ${waterN} water tiles and ${n('forest')} forest tiles. Check it against your screenshot and fix anything I got wrong with the brushes. Hills, mountains and vents need painting by hand.</p>`
      );
    };
  }
  // compact copy of an edited map for the save game
  const encodeMap = () =>
    S.city.tiles
      .map(
        t =>
          TERRAIN_TYPES.indexOf(t.type).toString(36) +
          Math.round((t.sunAdj || 0) * 20 + 9).toString(36) +
          Math.round((t.windAdj || 0) * 20 + 9).toString(36)
      )
      .join('');
  function decodeMap(str) {
    if (!str || str.length !== S.city.tiles.length * 3) return;
    S.city.tiles.forEach((t, i) => {
      const ty = TERRAIN_TYPES[parseInt(str[i * 3], 36)];
      if (ty) paintTile(t, ty);
      t.sunAdj = (parseInt(str[i * 3 + 1], 36) - 9) / 20;
      t.windAdj = (parseInt(str[i * 3 + 2], 36) - 9) / 20;
    });
    S.edited = true;
    recomputeCity(S.city);
    rebuildCaches();
  }

  /* ---------- save & resume (this browser only) ---------- */
  const KEEP = [
    'day',
    'demand',
    'served',
    'gen',
    'cleanMWh',
    'air',
    'revenue',
    'fuel',
    'upkeep',
    'carbon',
    'penalty',
    'curtailed',
    'lossMWh',
    'co2',
    'reliability',
    'cleanShare',
    'weather',
    'unmet',
    'net',
    'dA',
    'peakUnmetHour',
    'unitMWh',
    'waterML',
    'spentKg',
    'disperse',
    'derated',
    'tier',
    'trips',
    'points'
  ];
  function saveGame() {
    if (!S.playing || S.over || S.running) return;
    const data = {
      v: 1,
      seed: S.city.seed,
      mode: S.mode,
      endless: !!S.endless,
      hard: !!S.hard,
      cheat: !!S.cheat,
      sandbox: !!S.sandbox,
      map: S.sandbox && S.edited ? encodeMap() : undefined,
      climate: S.sandbox && S.edited ? S.city.climate : undefined,
      forecast: S.sandbox ? S.city.forecast.slice(0, S.day + 1) : undefined,
      score: S.score || 0,
      day: S.day,
      funds: S.funds,
      approval: S.approval,
      builds: S.b.map(b => ({ key: b.key, x: b.x, y: b.y, builtDay: b.builtDay, online: b.online, soc: b.soc })),
      results: S.results.map(r => Object.fromEntries(KEEP.map(k => [k, r[k]])))
    };
    store.set('energia-save', JSON.stringify(data));
  }
  function loadSave() {
    try {
      const d = JSON.parse(store.get('energia-save') || 'null');
      return d && d.v === 1 ? d : null;
    } catch (e) {
      return null;
    }
  }
  function resumeGame(d) {
    newGame(d.mode, d.seed, !!d.endless, !!d.hard, !!d.cheat, !!d.sandbox);
    if (d.climate && CLIMATES[d.climate]) S.city.climate = d.climate;
    if (d.map) decodeMap(d.map);
    if (d.forecast) d.forecast.forEach((w, i) => (S.city.forecast[i] = w));
    log.innerHTML = '';
    for (const x of d.builds) {
      const t = tileAt(S.city, x.x, x.y);
      if (!t || t.b) continue;
      const b = {
        id: S.nextId++,
        key: x.key,
        x: x.x,
        y: x.y,
        q: siteQuality(x.key, t),
        loss: lossFactor(S.city, t),
        soc: x.soc,
        online: x.online,
        builtDay: x.builtDay,
        now: 0,
        t0: 0,
        link: nearestCity(t)
      };
      t.b = b;
      S.b.push(b);
      firstBuilds.add(x.key);
      if (x.key === 'hydro') {
        b.flood = floodTiles(S.city, t);
        b.flood.forEach(f => (f.flooded = b.id));
      }
    }
    S.day = d.day;
    S.funds = d.funds;
    S.approval = d.approval;
    S.results = d.results || [];
    S.score = d.score || 0;
    S.playing = true;
    update();
    say(
      `<p>Welcome back to <b>${esc(S.city.name)}</b>. It’s day ${S.day}${S.endless ? (S.sandbox ? ' of a sandbox game' : S.hard ? ' of a Meltdown run' : ' of an endless run') : ' of ' + S.city.days}, and you have ${fundsText()}.</p>`
    );
  }
  function refreshContinue() {
    const d = loadSave(),
      b = $('contBtn');
    if (!d) {
      b.hidden = true;
      return;
    }
    b.hidden = false;
    b.textContent = `Continue: day ${d.day}${d.endless ? '' : ' of 10'}, ${d.sandbox ? 'Sandbox' : d.hard ? 'Meltdown' : d.endless ? 'Endless' : d.mode === 'advanced' ? 'Advanced' : 'Basic'} Mode, city code ${d.seed}${d.cheat ? ' (cheat)' : ''}`;
    b.onclick = () => {
      $('title').hidden = true;
      resumeGame(d);
    };
  }

  /* ---------- game setup ---------- */
  function newGame(mode, seed, endless = false, hard = false, cheat = false, sandbox = false) {
    if (hard || sandbox) ((endless = true), (mode = 'advanced'));
    S.sandbox = sandbox;
    S.edited = false;
    if (S.editing) setEditing(false);
    S.mode = mode;
    S.endless = endless;
    S.hard = hard;
    S.cheat = cheat;
    S.score = 0;
    seed = seed || Math.floor(Math.random() * 90000) + 10000;
    S.playing = false;
    S.city = generateCity(seed, mode, endless, hard);
    extendCity(S.city, 14);
    S.b = [];
    S.day = 1;
    S.funds = cheat ? CHEAT_FUNDS : S.city.startFunds;
    S.approval = 65;
    S.results = [];
    S.undo = [];
    S.over = false;
    S.armed = null;
    S.selected = null;
    S.highlights = [];
    S.live = null;
    firstBuilds.clear();
    log.innerHTML = '';
    $('academyBtn').hidden = mode !== 'advanced';
    $('layers').querySelector('[data-layer=heat]').hidden = mode !== 'advanced';
    $('layers').querySelector('[data-layer=bio]').hidden = mode !== 'advanced';
    setLayer('none');
    resize();
    renderTray();
    update();
    closeInspect();
    closeModal();
    dayBanner();
    $('runBtn').disabled = false;
    if (sandbox)
      say(
        `<p>Hi, I’m <b>Volta</b>. Welcome to <b>${esc(S.city.name)}</b>, and to <b>Sandbox Mode</b>: free play with no pressure.</p><ul><li><b>Unlimited money.</b> Build anything, anywhere it fits, as many times as you like.</li><li><b>All ten producers</b> are unlocked, with the full Advanced rules.</li><li><b>You can’t lose</b>, and there is no day limit. Blackouts and smog still show on the chart and the approval meter, so you can see what would have happened.</li><li><b>Build your own world.</b> Press <b>Edit map</b> above the map to paint land, water, hills, towns and sunny or windy zones, or to import a real place from OpenStreetMap.</li><li><b>Pick the weather.</b> Use the weather menu above the Run button to test your grid on a calm, stormy or heatwave day.</li></ul><p>Try ideas like an all-solar city, a nuclear-only grid or a city on batteries. Sandbox games don’t count towards best scores or achievements. Press <b>Retire</b> after your first day to see how the grid would have scored.</p>`
      );
    else if (hard)
      say(
        `<p>Hi, I’m <b>Volta</b>. Welcome to <b>${esc(S.city.name)}</b>, and to <b>Meltdown Mode</b>. This is the hardest test in ENERGIA. You start with only ${money(S.funds)}, a ${S.city.cleanTarget}% clean target and no day limit.</p><ul><li>The <b>threat level</b> rises every five days: demand grows faster, the carbon charge climbs and events come every two or three days.</li><li><b>Plants break down</b> without warning, and older plants fail more often. Keep enough spare capacity to lose your biggest plant.</li><li>New disasters: <b>fuel embargoes, cyberattacks on batteries, heat domes and superstorms</b>.</li><li>The public is less forgiving: you lose below 20% approval or $−100M.</li></ul><p>Every day earns points, more at higher threat levels and for clean, reliable days. Press <b>Analyse the city</b> to start.</p>`
      );
    else
      say(
        `<p>Hi, I’m <b>Volta</b>. Welcome to <b>${esc(S.city.name)}</b>. You have ${money(S.funds)} and ${endless ? '<b>no day limit</b>' : 'ten days'} to build a grid that keeps the lights on${endless ? '. Demand climbs every day and events keep coming, so keep expanding' : ''}${mode === 'advanced' ? ` while hitting a ${S.city.cleanTarget}% clean target under a carbon charge` : ''}.</p><p>Survey the map with the overlay buttons, or press <b>Analyse the city</b> and I’ll walk you through it. In a hurry? <b>Build me a starter grid</b> sets one up.</p><p>Watch the outlook strip: days marked <b>!</b> bring city events, like new factories or fuel shocks.</p>`
      );
  }
  function setLayer(l) {
    S.layer = l;
    document.querySelectorAll('#layers button').forEach(b => b.classList.toggle('on', b.dataset.layer === l));
    if (S.city) buildOverlay();
  }
  $('layers').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) setLayer(b.dataset.layer);
  });
  function showTitle() {
    FD.after = null;
    fdEnd(false);
    renderAchRow();
    refreshContinue();
    showBests();
    $('title').hidden = false;
    $('seedIn').value = '';
    document.querySelector('.mode').focus();
  }
  document.querySelectorAll('.mode').forEach(
    b =>
      (b.onclick = () => {
        const cheat = CHEAT.exec($('seedIn').value),
          seed = parseInt(cheat ? cheat[1] : $('seedIn').value, 10) || 0,
          sandbox = b.dataset.mode === 'sandbox',
          hard = b.dataset.mode === 'meltdown',
          endless = hard || sandbox || b.dataset.mode === 'endless',
          mode = endless ? 'advanced' : b.dataset.mode;
        $('title').hidden = true;
        newGame(mode, seed, endless, hard, !!cheat, sandbox);
        if (cheat)
          say(
            `<p><b>Cheat code accepted: you start with ${money(CHEAT_FUNDS)}.</b> After that money works as normal: building, upkeep, fuel and fines all come out of it. Everything else is unchanged, including scores and achievements.</p>`
          );
        S.playing = true;
        saveGame();
        // new players get Volta's short first-day guide (the full screen tour stays in Menu › Tutorial) until they
        // finish or skip it. Advanced games open the Academy first, and the guide follows when it closes.
        const academy =
          mode === 'advanced' && !sandbox && (!endless || !acDone().length) ? () => openAcademy(0, true) : null;
        const guide = !store.get('energia-firstday') && !store.get('energia-coach') ? () => startFirstDay() : null;
        if (academy) {
          acAfter = guide;
          academy();
        } else if (guide) setTimeout(guide, 350);
      })
  );
  $('runBtn').onclick = runDay;
  // Sandbox: choose today's weather
  $('sbWeather').innerHTML = WEATHER.map(w => `<option value="${w.id}">${esc(w.label)}</option>`).join('');
  $('sbWeather').onchange = () => {
    if (!S.sandbox || S.running) return;
    S.city.forecast[S.day] = $('sbWeather').value;
    update();
  };
  $('retireBtn').onclick = () => {
    if (S.running || S.over) return;
    S.over = true;
    endGame();
  };
  const MODE_ORDER = ['basic', 'advanced', 'endless', 'meltdown'];
  const playedModes = () => {
    try {
      return JSON.parse(store.get('energia-played') || '[]');
    } catch (e) {
      return [];
    }
  };
  const modeKey = () => (S.sandbox ? 'sandbox' : S.hard ? 'meltdown' : S.endless ? 'endless' : S.mode);
  function markPlayed() {
    const p = playedModes();
    if (!p.includes(modeKey())) store.set('energia-played', JSON.stringify([...p, modeKey()]));
  }
  // highlight the first mode in the recommended order the player hasn't finished yet
  function showNextMode() {
    const p = playedModes(),
      next = MODE_ORDER.find(m => !p.includes(m));
    document.querySelectorAll('.mode').forEach(b => b.classList.toggle('next', b.dataset.mode === next));
  }
  function showBests() {
    showNextMode();
    const eb = +(store.get('energia-endless-best') || 0),
      mb = +(store.get('energia-meltdown-best') || 0);
    $('endlessBest').textContent = eb ? `Your best: ${eb} days` : '';
    $('meltdownBest').textContent = mb ? `High score: ${fmt(mb)}` : '';
  }
  refreshContinue();
  showBests();
  $('dailyBtn').onclick = () => {
    const d = new Date();
    $('seedIn').value = String((((d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate()) * 7919) % 90000) + 10000);
    $('seedIn').focus();
  };
  renderAchRow();
  $('soundBtn').onclick = () => {
    setSound(!soundOn);
    if (soundOn) sfx('build');
  };
  setSound(soundOn);
  $('speedBtn').onclick = () => {
    S.speed = S.speed === 1 ? 2 : S.speed === 2 ? 4 : 1;
    $('speedBtn').textContent = S.speed + '×';
  };
  $('newBtn').onclick = showTitle;
  // one Menu button keeps the header simple
  function toggleMenu(open = $('menu').hidden) {
    $('menu').hidden = !open;
    $('menuBtn').setAttribute('aria-expanded', String(open));
  }
  $('menuBtn').onclick = e => {
    e.stopPropagation();
    toggleMenu();
  };
  $('menu').addEventListener('click', e => {
    if (e.target.closest('button') && !tourOn()) toggleMenu(false);
  });
  document.addEventListener('click', e => {
    if (!$('menu').hidden && !e.target.closest('.topbtns') && !tourOn()) toggleMenu(false);
  });
  $('statsMore').onclick = () => {
    const open = $('stats').classList.toggle('open');
    $('statsMore').textContent = open ? 'Fewer stats' : 'More stats';
    $('statsMore').setAttribute('aria-expanded', String(open));
  };
  $('quickMore').onclick = () => {
    const open = $('quick').classList.toggle('open');
    $('quickMore').textContent = open ? 'Less' : 'More…';
    $('quickMore').setAttribute('aria-expanded', String(open));
  };
  $('tourBtn').onclick = () => {
    if (!S.running && S.city) startTour();
  };
  $('helpBtn').onclick = () => {
    modal(`<h2>How to play</h2>
  <ol><li><b>Read the city.</b> Each game generates a new map. Hover or tap tiles, or use the Sun, Wind and Water overlays, to find strong sites.</li>
  <li><b>Drag producers onto the map.</b> Green tiles accept the producer you’re holding. The tooltip shows the site rating, average output, line losses from distance and cost.</li>
  <li><b>Check the projection.</b> The chart updates as you build, showing each hour of the coming day. Red means blackout.</li>
  <li><b>Run the day.</b> Watch 24 hours play out: turbines spin with the wind, the city lights up at night and goes dark where supply runs short.</li>
  <li><b>Earn and expand.</b> You earn for every MWh delivered, pay upkeep and fuel, and are fined for blackouts. Demand grows each day.</li></ol>
  <p>Days marked <b>!</b> on the outlook strip bring city events, such as a new factory, an electric car boom or a gas price spike. Volta warns you a day ahead. Press Ctrl+Z to undo today’s builds.</p>
  <p><b>Recommended order:</b> play <b>Basic</b> first to learn the loop, then <b>Advanced</b> for all ten producers, then <b>Endless</b> to see how long you can last, and finally <b>Meltdown</b>, the hardest test. Every mode is always open, and the title screen marks the one to try next.</p>
  <p><b>Sandbox Mode</b> is free play outside that order: unlimited money, every producer, no losing, no day limit and a menu to pick today’s weather. Press <b>Edit map</b> to paint your own terrain, water, towns and sun or wind zones, or import a real place from OpenStreetMap: search for a town, frame it, and its coastline, water, parks, streets, summits and real power plants become your map. You can touch up the result with the brushes. Use it to test ideas. Sandbox games don’t count towards best scores or achievements.</p>
  <p>Win by keeping reliability above 97%, reaching the clean-energy target and keeping the public on side for ten days. In Endless Mode there is no finish line: survive as many days as you can, then retire to see your score. Meltdown Mode is the hardest: Endless with a rising threat level, random plant breakdowns, harsher events, less money and a points score. Tap any building to sell it, with a full refund on the day it was built.</p>
  <div class="btns">${S.city && S.day === 1 && !S.results.length && !S.over && !fdOn() ? '<button class="btn" id="mFirst">Walk me through day 1</button>' : ''}<button class="btn" id="mTour">Replay the tutorial</button><button class="btn primary" id="mOk">Back to the map</button></div>`);
    $('mOk').onclick = closeModal;
    if ($('mTour'))
      $('mTour').onclick = () => {
        closeModal();
        startTour();
      };
    if ($('mFirst'))
      $('mFirst').onclick = () => {
        closeModal();
        startFirstDay();
      };
  };
  document.addEventListener('keydown', e => {
    if (
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === 'z' &&
      !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
    ) {
      e.preventDefault();
      while (S.undo.length) {
        const id = S.undo.pop(),
          b = S.b.find(x => x.id === id);
        if (b && b.builtDay === S.day && !S.running) {
          remove(b);
          return;
        }
      }
      toastVolta('Nothing to undo today. Builds can be undone with a full refund on the day you place them.');
      return;
    }
    if (e.key === 'Escape') {
      if (!$('menu').hidden) toggleMenu(false);
      else if (!$('academy').hidden) closeAcademy();
      else if (!$('modal').hidden) closeModal();
      else {
        S.armed = null;
        refreshTray();
        closeInspect();
      }
    }
    if (
      e.code === 'Space' &&
      !['INPUT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement.tagName) &&
      $('modal').hidden &&
      $('title').hidden &&
      $('academy').hidden
    ) {
      e.preventDefault();
      runDay();
    }
  });
  const topRO = new ResizeObserver(() =>
    document.documentElement.style.setProperty('--toph', document.querySelector('.top').offsetHeight + 'px')
  );
  topRO.observe(document.querySelector('.top'));
  const ro = new ResizeObserver(() => {
    if (S.city) {
      resize();
      drawChart(S.running ? S.live : S.proj, S.running ? S.hour : 24, !S.running);
    }
  });
  ro.observe(wrap);
  document.querySelector('.volta').id = 'volta-card';
  document.querySelector('.runcard').id = 'run-card';

  // a city behind the title screen
  newGame('basic', Math.floor(Math.random() * 90000) + 10000);
  log.innerHTML = '';
  requestAnimationFrame(frame);
  window.__E = { S, bestSites }; // read-only hook used by the automated browser tests
}
