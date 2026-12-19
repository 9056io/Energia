/* ENERGIA — city generation and grid simulation. No DOM here, so it can be tested headless. */
'use strict';
/* Map sizes. Normal is the original 32 × 20 map, and every Normal city is exactly as it always was. Large and Huge
   keep the same 16:10 shape with more tiles, a bigger city with more homes, and demand, income and starting money
   scaled by the extra area (k), so the challenge stays fair. MAP_W and MAP_H follow the map being played. */
const MAP_SIZES = {
  normal: { w: 32, h: 20, label: 'Normal' },
  large: { w: 40, h: 25, label: 'Large' },
  huge: { w: 48, h: 30, label: 'Huge' }
};
let MAP_W = 32,
  MAP_H = 20;
function setMapSize(size) {
  const z = MAP_SIZES[size] || MAP_SIZES.normal;
  MAP_W = z.w;
  MAP_H = z.h;
  return z;
}
// how many times bigger than Normal a map size is (1 for Normal)
const sizeScale = size => {
  const z = MAP_SIZES[size] || MAP_SIZES.normal;
  return (z.w * z.h) / (MAP_SIZES.normal.w * MAP_SIZES.normal.h);
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Seeded Fisher–Yates shuffle. Never sort with a random comparator: browsers use different sort algorithms,
// so the same city code would build different cities in Chrome, Safari and Firefox.
function shuffle(arr, r) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function noiseField(r, w, h, scale) {
  const gw = Math.ceil(w / scale) + 2,
    gh = Math.ceil(h / scale) + 2,
    g = [];
  for (let i = 0; i < gw * gh; i++) g.push(r());
  const sm = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x / scale,
      fy = y / scale,
      x0 = Math.floor(fx),
      y0 = Math.floor(fy),
      tx = sm(fx - x0),
      ty = sm(fy - y0);
    const v = (i, j) => g[j * gw + i];
    const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * tx,
      b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}
function fbm(r, w, h) {
  const n = [noiseField(r, w, h, 9), noiseField(r, w, h, 4.5), noiseField(r, w, h, 2.2)];
  return (x, y) => n[0](x, y) * 0.6 + n[1](x, y) * 0.28 + n[2](x, y) * 0.12;
}
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const LAND = ['plains', 'forest', 'hills', 'desert', 'beach'];
const WATERS = ['deep', 'shallow', 'river', 'lake'];
const CITY = ['residential', 'commercial', 'industrial'];

function generateCity(seed, mode, endless = false, hard = false, size = 'normal', ultra = false) {
  if (ultra) hard = true; // Ultra is Meltdown with the dials turned up again
  if (hard) ((endless = true), (mode = 'advanced')); // Meltdown is Endless with every dial turned up
  if (!MAP_SIZES[size]) size = 'normal';
  setMapSize(size);
  const k = sizeScale(size); // 1 on Normal, so Normal cities are unchanged
  const r = rng(seed);
  const climKeys = Object.keys(CLIMATES);
  const climate = climKeys[Math.floor(r() * climKeys.length)];
  const C = CLIMATES[climate];
  const coast = ['W', 'E', 'S', 'N', 'W', 'S', 'none'][Math.floor(r() * 7)];
  const vr = r(),
    volcanic = mode === 'advanced' && vr < 0.5,
    mountainous = r() < 0.5;
  const elevN = fbm(r, MAP_W, MAP_H),
    moistN = fbm(r, MAP_W, MAP_H),
    windN = noiseField(r, MAP_W, MAP_H, 5),
    sunN = noiseField(r, MAP_W, MAP_H, 7);
  const tiles = [];
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      let g;
      if (coast === 'W') g = x / (MAP_W - 1);
      else if (coast === 'E') g = 1 - x / (MAP_W - 1);
      else if (coast === 'N') g = y / (MAP_H - 1);
      else if (coast === 'S') g = 1 - y / (MAP_H - 1);
      else g = 0.75;
      let e = elevN(x, y) * (mountainous ? 1.15 : 0.9) + g * 0.55 - 0.2;
      if (coast !== 'none') e += g < 0.12 ? -0.25 : 0;
      tiles.push({ x, y, e, type: 'plains', sun: 0, wind: 0, water: 0, heat: 0, bio: 0, b: null });
    }
  const T = (x, y) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? null : tiles[y * MAP_W + x]);
  // percentile thresholds keep every map balanced
  const sorted = tiles.map(t => t.e).sort((a, b) => a - b),
    pct = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const seaFrac = coast === 'none' ? 0 : 0.16 + r() * 0.14;
  const sea = coast === 'none' ? -9 : pct(seaFrac),
    deepL = coast === 'none' ? -9 : pct(seaFrac * 0.55),
    beachL = pct(seaFrac + 0.03);
  const mtn = pct(1 - (mountainous ? 0.1 : 0.035)),
    hill = pct(1 - (mountainous ? 0.24 : 0.13));
  const moist = tiles.map(t => moistN(t.x, t.y)).sort((a, b) => a - b),
    mp = q => moist[Math.floor(q * moist.length)];
  const forestL = mp(climate === 'arid' ? 0.9 : climate === 'tropical' ? 0.55 : 0.68),
    desertL = mp(0.5);
  for (const t of tiles) {
    const m = moistN(t.x, t.y);
    if (t.e < deepL) t.type = 'deep';
    else if (t.e < sea) t.type = 'shallow';
    else if (t.e < beachL && coast !== 'none') t.type = 'beach';
    else if (t.e >= mtn) t.type = 'mountain';
    else if (t.e >= hill) t.type = 'hills';
    else if (m >= forestL) t.type = 'forest';
    else if (climate === 'arid' && m < desertL) t.type = 'desert';
    else t.type = 'plains';
    t.e = (t.e - sorted[0]) / (sorted[sorted.length - 1] - sorted[0]); // normalise 0..1
  }
  // inland city: carve a lake in the lowest basin
  if (coast === 'none') {
    const low = [...tiles]
      .filter(t => t.x > 3 && t.y > 3 && t.x < MAP_W - 4 && t.y < MAP_H - 4)
      .sort((a, b) => a.e - b.e)[0];
    for (const t of tiles) {
      const d = Math.hypot(t.x - low.x, (t.y - low.y) * 1.3);
      if (d < 2.6 + r() * 1.2) t.type = 'lake';
    }
  }
  // rivers: steepest descent from high ground
  const rivers = climate === 'arid' ? (r() < 0.6 ? 1 : 0) : 1 + (r() < C.rain * 0.7 ? 1 : 0);
  const starts = shuffle(
    tiles.filter(t => (t.type === 'hills' || t.type === 'mountain') && !WATERS.includes(t.type)),
    r
  );
  for (let k = 0; k < rivers && k < starts.length; k++) {
    let cur = starts[(k * 7) % starts.length],
      len = 0,
      seen = new Set();
    const path = [];
    while (cur && len < 80) {
      if (['shallow', 'deep', 'lake'].includes(cur.type) && len > 0) break;
      if (cur.type !== 'river') {
        path.push([cur, cur.type]);
        cur.type = 'river';
        cur.flow = len;
      }
      seen.add(cur);
      const nb = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ]
        .map(([dx, dy]) => T(cur.x + dx, cur.y + dy))
        .filter(n => n && !seen.has(n));
      if (!nb.length) break;
      const jitter = new Map(nb.map(n => [n, n.e + r() * 0.06])); // one random draw per neighbour, then a stable sort
      nb.sort((a, b) => jitter.get(a) - jitter.get(b));
      const nx = nb[0];
      if (nx.type === 'river' && len > 0) {
        cur.next = { x: nx.x, y: nx.y };
        break;
      } // joins another river
      if (nx.e > cur.e) nx.e = cur.e - 0.001; // carve
      cur.next = { x: nx.x, y: nx.y };
      cur = nx;
      len++;
      if (cur.x === 0 || cur.y === 0 || cur.x === MAP_W - 1 || cur.y === MAP_H - 1) {
        if (cur.type !== 'river') path.push([cur, cur.type]);
        cur.type = 'river';
        cur.flow = len;
        break;
      }
    }
    if (path.length < 5)
      for (const [t, ty] of path) {
        t.type = ty === 'river' ? 'plains' : ty;
        delete t.next;
      } // too short to be a real river
  }
  // hotspots
  if (volcanic) {
    const n = 2 + Math.floor(r() * 2);
    const cand = shuffle(
      tiles.filter(
        t =>
          ['hills', 'plains', 'desert'].includes(t.type) &&
          t.e > 0.45 &&
          t.x > 1 &&
          t.y > 1 &&
          t.x < MAP_W - 2 &&
          t.y < MAP_H - 2
      ),
      r
    );
    for (let i = 0; i < n && i < cand.length; i++) {
      const c = cand[i];
      for (const t of tiles) {
        if (Math.hypot(t.x - c.x, t.y - c.y) < 1.3 && !WATERS.includes(t.type)) {
          t.type = 'hotspot';
          t.heat = clamp(0.7 + r() * 0.3);
        }
      }
    }
  }
  setWaterDistances(tiles);
  // city placement
  let best = null,
    bs = -1;
  for (const t of tiles) {
    if (!['plains', 'desert', 'beach', 'forest'].includes(t.type)) continue;
    if (t.x < 5 || t.y < 4 || t.x > MAP_W - 6 || t.y > MAP_H - 5) continue;
    let flat = 0;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const n = T(t.x + dx, t.y + dy);
        if (n && ['plains', 'desert', 'beach', 'forest'].includes(n.type)) flat++;
      }
    const s = flat + (t.waterD <= 3 ? 6 : 0) - t.waterD * 0.4 + r() * 3;
    if (s > bs) {
      bs = s;
      best = t;
    }
  }
  const pop0 = Math.round((180 + r() * 620) * 1000),
    pop = k === 1 ? pop0 : Math.round(pop0 * k);
  // a k-times bigger map gets a city with about k times the homes: the radius grows with the square root of k
  const radius = (2.4 + (pop0 / 1e6) * 2.4) * Math.sqrt(k);
  // the industrial district faces the nearest water (river, lake or sea), where heavy industry historically settles
  const nearestWater = tiles
    .filter(t => t.waterD === 0)
    .sort((a, b) => Math.hypot(a.x - best.x, a.y - best.y) - Math.hypot(b.x - best.x, b.y - best.y))[0];
  const toward = nearestWater || best;
  const ia = Math.atan2(toward.y - best.y, toward.x - best.x) + (r() - 0.5);
  for (const t of tiles) {
    if (!LAND.includes(t.type)) continue;
    const dx = t.x - best.x,
      dy = (t.y - best.y) * 1.15,
      d = Math.hypot(dx, dy) + (r() - 0.5) * 0.9;
    if (d > radius * 1.25) continue;
    let ang = Math.abs(((Math.atan2(dy, dx) - ia + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (d < radius * 0.42) t.type = 'commercial';
    else if (ang < 0.7 && d < radius * 1.25) t.type = 'industrial';
    else if (d < radius) t.type = 'residential';
  }
  // resource ratings 0..1
  for (const t of tiles) {
    t.sn = sunN(t.x, t.y); // kept so the Sandbox editor can re-rate tiles after the map changes
    t.wn = windN(t.x, t.y);
    rateTile(t, C, coast !== 'none', T);
  }
  const cityTiles = tiles.filter(t => CITY.includes(t.type));
  setCityDistances(tiles, cityTiles);
  const ind = tiles.filter(t => t.type === 'industrial').length / Math.max(1, cityTiles.length);
  const peak = Math.round(k * ((pop0 / 1000) * 0.62 + ind * 120 + (C.cool + C.heat) * 200));
  const popPerTile = pop / Math.max(1, cityTiles.length);
  const name = NAME_A[Math.floor(r() * NAME_A.length)] + ' ' + NAME_B[Math.floor(r() * NAME_B.length)];
  const startFunds = Math.round((peak * (ultra ? 2.1 : hard ? 2.4 : mode === 'advanced' ? 3.0 : 2.8)) / 10) * 10;
  const days = endless ? 9999 : 10;
  const forecast = [];
  for (let d = 0; d < (endless ? 13 : days + 1); d++) forecast.push(pickWeather(r, climate));
  // city events: rising challenge announced a day ahead
  const pool = shuffle(hard ? [...CITY_EVENTS, ...HARD_EVENTS, ...(ultra ? ULTRA_EVENTS : [])] : [...CITY_EVENTS], r),
    events = [];
  const d1 = ultra ? 2 : (hard ? 2 : 3) + Math.floor(r() * 2),
    d2 = (ultra ? 3 : hard ? 4 : 6) + Math.floor(r() * 2);
  for (const day of [d1, d2]) {
    const ev = pool.find(e => !events.some(x => x.id === e.id) && eventFits(e, climate));
    events.push({ ...ev, day });
    applyEventWeather(forecast, ev, day);
  }
  return {
    seed,
    size,
    name,
    climate,
    coast,
    volcanic,
    mountainous,
    pop,
    popPerTile,
    peak,
    ind,
    tiles,
    center: best,
    radius,
    startFunds,
    days,
    forecast,
    cityTiles,
    events,
    endless,
    hard,
    ultra,
    mode,
    cleanTarget: ultra ? 80 : hard ? 75 : mode === 'advanced' ? 70 : 50,
    carbonTax: mode === 'advanced' ? 0.012 : 0
  };
}
/* An event can fix the weather for its day, or for a run of days (a wind drought lasts three). */
function applyEventWeather(forecast, ev, day) {
  if (!ev.weather) return;
  for (let i = 0; i < (ev.span || 1); i++) {
    while (forecast.length <= day + i) forecast.push('clear');
    forecast[day + i] = ev.weather;
  }
}
/* Endless Mode: keep generating weather and city events ahead of the player, deterministically from the seed. */
function extendCity(city, upto) {
  if (!city.endless) return;
  while (city.forecast.length <= upto) {
    const d = city.forecast.length,
      r = rng(city.seed * 101 + d * 7919);
    city.forecast.push(pickWeather(r, city.climate));
  }
  let last = Math.max(...city.events.map(e => e.day));
  while (last + 5 <= upto) {
    const r = rng(city.seed * 313 + last * 131),
      gap = city.ultra ? 1 : city.hard ? 2 : last > 15 ? 2 : 3,
      day = last + gap + Math.floor(r() * 2);
    // Meltdown leans harder on the nasty events as the threat level climbs
    const hardPool = city.hard && r() < 0.35 + 0.08 * threatTier(city, day);
    // Ultra mixes in its own events: ash clouds, wind droughts, sagging lines and clean-air orders
    const ultraPool = city.ultra && r() < 0.4;
    const pool = (ultraPool ? ULTRA_EVENTS : hardPool ? HARD_EVENTS : CITY_EVENTS).filter(e =>
      eventFits(e, city.climate)
    );
    const ev = pool[Math.floor(r() * pool.length)];
    city.events.push({ ...ev, day });
    applyEventWeather(city.forecast, ev, day);
    last = day;
  }
}
/* Resource ratings for one tile. Used when a city is generated and again after the Sandbox editor changes the map. */
function rateTile(t, C, hasSea, T) {
  const hi = clamp((t.e - 0.45) / 0.45);
  t.sun = clamp(
    C.sun +
      (t.sn - 0.5) * 0.18 +
      hi * 0.06 +
      (t.type === 'desert' ? 0.06 : 0) -
      (t.type === 'forest' ? 0.2 : 0) +
      (t.sunAdj || 0),
    0.05,
    1
  );
  t.wind = clamp(
    C.wind * 0.55 +
      hi * 0.32 +
      0.3 * Math.exp(-t.seaD / 3) * (hasSea ? 1 : 0) +
      (t.wn - 0.5) * 0.3 -
      (t.type === 'forest' ? 0.15 : 0) -
      (CITY.includes(t.type) ? 0.15 : 0) +
      (t.windAdj || 0),
    0.03,
    1
  );
  if (t.type === 'shallow') t.wind = clamp(C.wind * 0.55 + 0.42 + (t.wn - 0.5) * 0.1 + (t.windAdj || 0));
  if (t.type === 'deep') t.wind = clamp(C.wind * 0.55 + 0.48 + (t.windAdj || 0));
  t.water = 0;
  if (t.type === 'river') {
    const drop = clamp((t.e - 0.2) / 0.5);
    t.water = clamp(0.25 + C.rain * 0.45 + drop * 0.35 - (t.flow < 3 ? 0.15 : 0));
  }
  if (t.type !== 'hotspot') t.heat = 0;
  let f = 0;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const n = T(t.x + dx, t.y + dy);
      if (n && n.type === 'forest') f++;
    }
  t.bio = clamp(f / 11);
}

/* ---------- Sandbox map editing ---------- */
// typical height of each terrain, used when the player paints a tile
const TYPE_ELEV = {
  deep: 0.02,
  shallow: 0.08,
  beach: 0.18,
  lake: 0.2,
  river: 0.32,
  plains: 0.35,
  desert: 0.38,
  forest: 0.4,
  residential: 0.36,
  commercial: 0.36,
  industrial: 0.34,
  hills: 0.66,
  hotspot: 0.6,
  mountain: 0.9
};
const TERRAIN_TYPES = Object.keys(TYPE_ELEV);
// Changes one tile's terrain. Returns false when nothing changed or the tile can't be painted.
function paintTile(t, type) {
  if (!t || t.b || t.flooded || !TERRAIN_TYPES.includes(type) || t.type === type) return false;
  t.type = type;
  t.e = clamp(TYPE_ELEV[type] + ((t.x * 37 + t.y * 91) % 7) * 0.005);
  delete t.next;
  if (type === 'river') t.flow = 5;
  if (type === 'hotspot') t.heat = Math.max(t.heat || 0, 0.85);
  return true;
}
const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];
// Each tile's step distance to the sea (seaD) and to any water (waterD), by breadth-first search
function setWaterDistances(tiles) {
  const dist = pred => {
    const d = tiles.map(t => (pred(t) ? 0 : 99)),
      q = tiles.filter(pred);
    for (let i = 0; i < q.length; i++) {
      const c = q[i],
        dc = d[c.y * MAP_W + c.x];
      for (const [dx, dy] of N4) {
        const x = c.x + dx,
          y = c.y + dy,
          k = y * MAP_W + x;
        if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && d[k] > dc + 1) {
          d[k] = dc + 1;
          q.push(tiles[k]);
        }
      }
    }
    return d;
  };
  const seaD = dist(t => t.type === 'shallow' || t.type === 'deep'),
    waterD = dist(t => WATERS.includes(t.type));
  tiles.forEach((t, i) => {
    t.seaD = seaD[i];
    t.waterD = waterD[i];
  });
}
// Each tile's straight-line distance to the nearest city tile (cityD), cached for line losses
function setCityDistances(tiles, cityTiles) {
  for (const t of tiles) {
    let m = 99;
    for (const c of cityTiles) m = Math.min(m, Math.hypot(c.x - t.x, c.y - t.y));
    t.cityD = m;
  }
}
// Re-derive everything that depends on the terrain: water distances, resources, the city and its demand.
function recomputeCity(city) {
  const tiles = city.tiles,
    T = (x, y) => tileAt(city, x, y),
    C = CLIMATES[city.climate];
  setWaterDistances(tiles);
  // painted rivers need downstream links so they draw as one stream: any river that has a tile without a
  // working link is re-linked as a tree flowing towards its mouth (open water, the map edge or its lowest tile)
  const isOpen = n => n && ['shallow', 'deep', 'lake'].includes(n.type);
  for (const t of tiles) if (t.type !== 'river') delete t.next;
  const done = new Set();
  for (const s0 of tiles) {
    if (s0.type !== 'river' || done.has(s0)) continue;
    const comp = [s0];
    done.add(s0);
    for (let k = 0; k < comp.length; k++)
      for (const [dx, dy] of N4) {
        const n = T(comp[k].x + dx, comp[k].y + dy);
        if (n && n.type === 'river' && !done.has(n)) (done.add(n), comp.push(n));
      }
    const linked = t => {
      const n = t.next && T(t.next.x, t.next.y);
      return n && (n.type === 'river' || isOpen(n));
    };
    if (comp.every(t => linked(t) || T(t.x, t.y) === null)) continue;
    const nbs = t => N4.map(([dx, dy]) => T(t.x + dx, t.y + dy)).filter(Boolean);
    const onEdge = t => t.x === 0 || t.y === 0 || t.x === MAP_W - 1 || t.y === MAP_H - 1;
    const mouth =
      comp.find(t => nbs(t).some(isOpen)) || comp.find(onEdge) || comp.reduce((a, t) => (t.e < a.e ? t : a));
    comp.forEach(t => delete t.next);
    const sea = nbs(mouth).find(isOpen);
    if (sea) mouth.next = { x: sea.x, y: sea.y };
    const q = [mouth],
      seen = new Set([mouth]);
    for (let k = 0; k < q.length; k++)
      for (const n of nbs(q[k]))
        if (n.type === 'river' && !seen.has(n)) {
          seen.add(n);
          n.next = { x: q[k].x, y: q[k].y };
          q.push(n);
        }
  }
  const hasSea = tiles.some(t => t.type === 'shallow' || t.type === 'deep');
  for (const t of tiles) {
    if (t.sn === undefined) t.sn = 0.5;
    if (t.wn === undefined) t.wn = 0.5;
    rateTile(t, C, hasSea, T);
  }
  city.coast = hasSea ? (city.coast === 'none' ? 'W' : city.coast) : 'none';
  city.volcanic = tiles.some(t => t.type === 'hotspot');
  city.cityTiles = tiles.filter(t => CITY.includes(t.type));
  const ct = city.cityTiles;
  setCityDistances(tiles, ct);
  if (ct.length) {
    const cx = ct.reduce((a, t) => a + t.x, 0) / ct.length,
      cy = ct.reduce((a, t) => a + t.y, 0) / ct.length;
    const core = ct.filter(t => t.type === 'commercial');
    city.center = (core.length ? core : ct).reduce((a, t) =>
      Math.hypot(t.x - cx, t.y - cy) < Math.hypot(a.x - cx, a.y - cy) ? t : a
    );
  }
  // demand follows the size of the city you drew
  city.pop = Math.round(ct.length * (city.popPerTile || 9000));
  city.ind = ct.filter(t => t.type === 'industrial').length / Math.max(1, ct.length);
  city.peak = Math.max(20, Math.round((city.pop / 1000) * 0.62 + city.ind * 120 + (C.cool + C.heat) * 200));
  return city;
}
function eventFits(e, climate) {
  if ((e.id === 'heatrecord' || e.id === 'heatdome') && climate === 'northern') return false;
  if (e.id === 'coldsnap' && !['northern', 'temperate'].includes(climate)) return false;
  return true;
}
/* ---------- Meltdown Mode ---------- */
// Threat rises one level every five days and drives demand, carbon price, breakdowns and scoring.
// Ultra starts at level II and climbs every four days.
function threatTier(city, day) {
  if (!city.hard) return 0;
  return city.ultra ? Math.min(9, 2 + Math.floor((day - 1) / 4)) : Math.min(9, 1 + Math.floor((day - 1) / 5));
}
// Unplanned outages. Plants that have run at least a day can trip; old plants trip more often.
// Rolled from the city code, so a replay of the same city and grid trips the same plants.
// A superstorm always knocks out the single biggest plant: keep enough spare capacity to lose it.
function rollTrips(city, buildings, day) {
  if (!city.hard) return [];
  const tier = threatTier(city, day),
    trips = [];
  const running = buildings.filter(b => b.key !== 'battery' && b.online < day);
  for (const b of running) {
    const age = day - (b.builtDay || 1),
      p = Math.min(0.1, (0.01 + 0.007 * tier) * (age > 10 ? 1.6 : 1));
    if (rng(city.seed * 977 + day * 613 + b.id * 37)() < p) trips.push(b.id);
  }
  trips.splice(2); // at most two random trips a day
  if ((city.events || []).some(e => e.id === 'superstorm' && e.day === day) && running.length) {
    const big = running.reduce((a, b) => (TECH[b.key].cap > TECH[a.key].cap ? b : a));
    if (!trips.includes(big.id)) trips.push(big.id);
  }
  return trips;
}
// Ultra: the weather doesn't always match the forecast. About one day in three turns out worse
// than promised, decided from the city code so a replay gets the same surprises.
// Days whose weather is set by a city event keep it.
const WORSE_WEATHER = { clear: 'cloudy', windy: 'calm', cloudy: 'calm', calm: 'cloudy', storm: 'calm' };
function weatherSurprise(city, day) {
  if (!city.ultra || day < 2) return null;
  if ((city.events || []).some(e => e.day <= day && day < e.day + (e.span || 1) && e.weather)) return null;
  const promised = city.forecast[day],
    worse = WORSE_WEATHER[promised];
  if (!worse || rng(city.seed * 557 + day * 389)() >= 0.3) return null;
  return worse;
}
// Ultra: prices climb with the threat level. Every new plant costs 8% more per level above I.
function buildCost(city, key, day) {
  const base = TECH[key].cost;
  if (!city || !city.ultra) return base;
  return Math.round((base * (1 + 0.08 * (threatTier(city, day) - 1))) / 5) * 5;
}
// Ultra: fuel gets scarcer as the threat rises. Gas, coal and biomass fuel cost 15% more per level above I.
function fuelSqueeze(city, day) {
  return city.ultra ? 1 + 0.15 * (threatTier(city, day) - 1) : 1;
}
// Points for one Meltdown day: more for later (harder) days, for keeping the lights on and for clean power.
function meltdownPoints(res, tier) {
  return Math.round(100 * tier * res.reliability ** 6 * (0.5 + 0.5 * res.cleanShare));
}
function pickWeather(r, climate) {
  const pool = WEATHER.filter(
    w =>
      !(climate === 'northern' && w.warm) &&
      !(climate === 'tropical' && w.cold) &&
      !(climate === 'arid' && w.id === 'storm' && r() < 0.6)
  );
  const extra = {
    arid: { clear: 3, heat: 1, drought: 1 },
    tropical: { storm: 2, cloudy: 1 },
    northern: { windy: 2, cold: 2, cloudy: 1 },
    temperate: { cloudy: 1, windy: 1 }
  }[climate];
  const tot = pool.reduce((s, w) => s + w.w + (extra[w.id] || 0), 0);
  let p = r() * tot;
  for (const w of pool) {
    p -= w.w + (extra[w.id] || 0);
    if (p <= 0) return w.id;
  }
  return 'clear';
}

/* ---------- placement ---------- */
function tileAt(city, x, y) {
  return x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? null : city.tiles[y * MAP_W + x];
}
function distToCity(city, t) {
  if (t.cityD !== undefined) return t.cityD;
  let m = 99;
  for (const c of city.tiles)
    if (CITY.includes(c.type)) {
      const d = Math.hypot(c.x - t.x, c.y - t.y);
      if (d < m) m = d;
    }
  return m;
}
function canPlace(city, key, t) {
  const d = TECH[key];
  if (!t) return { ok: false, why: 'Off the map' };
  if (t.b) return { ok: false, why: 'Already built here' };
  if (t.flooded) return { ok: false, why: 'Flooded by a dam reservoir' };
  if (!d.terrain.includes(t.type))
    return { ok: false, why: `${TECH[key].short} cannot go on ${terrainLabel(t.type).toLowerCase()}` };
  if (d.needsWater && t.waterD > d.needsWater) return { ok: false, why: 'Needs cooling water within 3 tiles' };
  if (key === 'biomass' && t.bio < 0.18) return { ok: false, why: 'Not enough forest nearby for fuel' };
  return { ok: true };
}
function siteQuality(key, t) {
  const d = TECH[key];
  if (d.res === 'sun') return t.sun;
  if (d.res === 'wind') return t.wind;
  if (d.res === 'water') return t.water;
  if (d.res === 'heat') return t.heat;
  if (d.res === 'bio') return t.bio;
  return 1;
}
function lossFactor(city, t) {
  return clamp(distToCity(city, t) * 0.006, 0, 0.15);
}
function terrainLabel(type) {
  return (
    {
      deep: 'Deep sea',
      shallow: 'Shallow sea',
      beach: 'Beach',
      plains: 'Plains',
      forest: 'Forest',
      hills: 'Hills',
      mountain: 'Mountains',
      desert: 'Desert',
      river: 'River',
      lake: 'Lake',
      hotspot: 'Geothermal vent',
      residential: 'Residential',
      commercial: 'City centre',
      industrial: 'Industrial'
    }[type] || type
  );
}

/* ---------- simulation ---------- */
const DEMAND_SHAPE = [
  0.56, 0.53, 0.51, 0.5, 0.52, 0.58, 0.68, 0.78, 0.84, 0.86, 0.87, 0.88, 0.88, 0.87, 0.86, 0.86, 0.88, 0.94, 1, 0.99,
  0.94, 0.85, 0.74, 0.63
];
function demandCurve(city, day, weatherId) {
  const C = CLIMATES[city.climate],
    W = WEATHER.find(w => w.id === weatherId);
  // Endless: growth speeds up after day 10. Meltdown: faster from the start and faster again after day 6. Ultra: faster still.
  const growth = city.ultra
    ? 1 + 0.045 * (day - 1) + 0.02 * Math.max(0, day - 5)
    : city.hard
      ? 1 + 0.035 * (day - 1) + 0.015 * Math.max(0, day - 6)
      : 1 + 0.03 * (day - 1) + (city.endless && day > 10 ? 0.02 * (day - 10) : 0);
  const ev = (city.events || []).filter(e => e.day <= day);
  return DEMAND_SHAPE.map((v, h) => {
    let m = v * (1 - city.ind * 0.3) + city.ind * 0.3 * 0.9;
    if (h >= 12 && h <= 17) m += C.cool * (W.warm ? 1.6 : 1) * Math.sin(((h - 11) / 7) * Math.PI);
    if ((h >= 6 && h <= 9) || (h >= 17 && h <= 22)) m += C.heat * (W.cold ? 1.6 : 1);
    for (const e of ev) {
      if (e.id === 'factory') m += 0.07;
      if (e.id === 'ev' && h >= 18 && h <= 23) m += 0.12;
      if (e.id === 'datacentre') m += 0.05;
      if (e.id === 'smelter') m += 0.1;
    }
    return city.peak * growth * m * W.dem * 0.92;
  });
}
const CITY_EVENTS = [
  {
    id: 'factory',
    title: 'A battery factory opens',
    text: 'A new factory adds about 7% to demand around the clock, from this day on.'
  },
  {
    id: 'ev',
    title: 'Electric car boom',
    text: 'Thousands of new electric cars charge after work: evening demand (18:00–23:00) rises about 12% from this day on.'
  },
  {
    id: 'datacentre',
    title: 'A data centre comes online',
    text: 'A new data centre adds about 5% to demand every hour, from this day on.'
  },
  {
    id: 'gasspike',
    title: 'Gas price spike',
    text: 'A global supply shock makes gas fuel 2.5× more expensive for this one day.'
  },
  {
    id: 'heatrecord',
    title: 'Record heatwave',
    text: 'A record heatwave is coming: air-conditioning surges and steam plants lose 12% to warm cooling water.',
    weather: 'heat'
  },
  {
    id: 'coldsnap',
    title: 'Polar cold snap',
    text: 'Freezing air arrives: heating pushes morning and evening demand up.',
    weather: 'cold'
  }
];
// Meltdown-only events, mixed in with the ones above
const HARD_EVENTS = [
  {
    id: 'embargo',
    title: 'Fuel embargo',
    text: 'An export ban doubles the price of gas and coal fuel for this one day.'
  },
  {
    id: 'cyber',
    title: 'Cyberattack on the grid',
    text: 'Hackers lock every battery for this day: no charging and no discharging.'
  },
  {
    id: 'heatdome',
    title: 'Heat dome',
    text: 'Extreme heat: air-conditioning surges and every steam plant loses 20% instead of 12%.',
    weather: 'heat'
  },
  {
    id: 'superstorm',
    title: 'Superstorm',
    text: 'Storm-force winds cut out turbines, and lightning trips your single biggest plant for the day.',
    weather: 'storm'
  },
  {
    id: 'smelter',
    title: 'An aluminium smelter opens',
    text: 'A huge smelter adds about 10% to demand around the clock, from this day on.'
  }
];
// Ultra-only events. They test different parts of the grid instead of just breaking plants.
const ULTRA_EVENTS = [
  {
    id: 'ash',
    title: 'Volcanic ash cloud',
    text: 'Ash from a faraway eruption dims the sky: solar panels make only 30% of their usual power for this one day.'
  },
  {
    id: 'winddrought',
    title: 'Wind drought',
    text: 'A stuck high-pressure system brings three days of still air, starting this day. Turbines will barely turn.',
    weather: 'calm',
    span: 3
  },
  {
    id: 'lines',
    title: 'Sagging power lines',
    text: 'Heat and sabotage damage the transmission lines: every plant loses twice as much power on the way to the city for this one day.'
  },
  {
    id: 'cleanair',
    title: 'Clean-air order',
    text: 'Smog alert! The city orders every coal and biomass plant to shut down for this one day.'
  }
];
const THERMAL = ['nuclear', 'coal', 'gas', 'biomass'];
const sunShape = h => (h < 6 || h > 19 ? 0 : Math.max(0, Math.sin(((h - 6) / 13.5) * Math.PI)) ** 1.2);
function windPower(v, advanced) {
  if (advanced && v > 1.32) return 0;
  if (v < 0.12) return 0;
  return clamp(((v - 0.12) / 0.7) ** 2.2);
}

function hourlyAvailability(city, day, weatherId) {
  const W = WEATHER.find(w => w.id === weatherId),
    r = rng(city.seed * 31 + day * 7);
  const gust = [];
  let g = r();
  for (let h = 0; h < 24; h++) {
    g = clamp(g * 0.7 + r() * 0.3);
    gust.push(0.78 + g * 0.44 + (h < 7 || h > 19 ? 0.06 : 0));
  }
  return { W, gust, cloud: Array.from({ length: 24 }, () => 0.85 + r() * 0.3) };
}
/* Runs one full day hour by hour. Mutates battery charge on the buildings.
   trips: ids of plants knocked offline for the day (Meltdown Mode breakdowns). */
function simulateDay(city, buildings, day, weatherId, trips = []) {
  const adv = city.mode === 'advanced';
  const dem = demandCurve(city, day, weatherId);
  const { W, gust, cloud } = hourlyAvailability(city, day, weatherId);
  const res = {
    hours: [],
    served: 0,
    demand: 0,
    unmet: 0,
    curtailed: 0,
    co2: 0,
    fuel: 0,
    bySource: {},
    peakUnmetHour: -1
  };
  ALL_TECH.forEach(k => (res.bySource[k] = 0));
  const todays = new Set((city.events || []).filter(e => e.day === day).map(e => e.id));
  const cleanAir = todays.has('cleanair');
  const live = buildings.filter(
    b =>
      b.online <= day &&
      !trips.includes(b.id) &&
      !(b.key === 'battery' && todays.has('cyber')) &&
      !(cleanAir && (b.key === 'coal' || b.key === 'biomass'))
  );
  // share of a plant's output that reaches the city; sagging lines double the loss
  const lineMult = todays.has('lines') ? 2 : 1,
    keep = b => Math.max(0, 1 - b.loss * lineMult),
    ashSun = todays.has('ash') ? 0.3 : 1,
    squeeze = fuelSqueeze(city, day);
  const hydroBudget = new Map();
  live
    .filter(b => b.key === 'hydro')
    .forEach(b => hydroBudget.set(b, TECH.hydro.cap * 24 * 0.55 * b.q * clamp(W.rain, 0, 1.2) * keep(b)));
  // pass 1: residual demand after variable and must-run output, used to save hydro water for the hardest hours
  const avail = h => {
    let s = 0;
    for (const b of live) {
      const d = TECH[b.key];
      let p = 0;
      if (b.key === 'solar') p = d.cap * b.q * sunShape(h) * W.sun * cloud[h] * ashSun;
      else if (b.key === 'wind' || b.key === 'offshore')
        p = d.cap * windPower(b.q * W.wind * gust[h] * (b.key === 'offshore' ? 1.08 : 1), adv);
      else if (b.key === 'geothermal') p = d.cap * (0.55 + 0.4 * b.q);
      else if (b.key === 'nuclear' || b.key === 'coal') p = d.cap * d.minLoad * derate;
      s += Math.min(p, d.cap) * keep(b);
    }
    return s;
  };
  const spike = todays.has('gasspike'),
    embargo = todays.has('embargo');
  const derate = todays.has('heatdome') ? 0.8 : W.hot ? 0.88 : 1; // warm or scarce cooling water limits every steam plant
  const resid = dem.map((D, h) => Math.max(0, D - avail(h)));
  const hydroCap = live.filter(b => b.key === 'hydro').reduce((s, b) => s + TECH.hydro.cap * keep(b), 0);
  const hydroTotal = [...hydroBudget.values()].reduce((a, b) => a + b, 0);
  let lo = 0,
    hi = Math.max(0, ...resid);
  for (let i = 0; i < 40; i++) {
    const L = (lo + hi) / 2,
      used = resid.reduce((s, r) => s + Math.min(hydroCap, Math.max(0, r - L)), 0);
    if (used > hydroTotal) lo = L;
    else hi = L;
  }
  const hydroAlloc = resid.map(r => Math.min(hydroCap, Math.max(0, r - hi)));
  for (let h = 0; h < 24; h++) {
    const D = dem[h];
    const out = {};
    ALL_TECH.forEach(k => (out[k] = 0));
    let supply = 0;
    for (const b of live) {
      const d = TECH[b.key];
      let p = 0;
      if (b.key === 'solar') p = d.cap * b.q * sunShape(h) * W.sun * cloud[h] * ashSun;
      else if (b.key === 'wind' || b.key === 'offshore')
        p = d.cap * windPower(b.q * W.wind * gust[h] * (b.key === 'offshore' ? 1.08 : 1), adv);
      else if (b.key === 'geothermal') p = d.cap * (0.55 + 0.4 * b.q);
      else if (b.key === 'nuclear' || b.key === 'coal') p = d.cap * d.minLoad * derate;
      p = Math.min(p, d.cap) * keep(b);
      b.now = p;
      out[b.key] += p;
      supply += p; // sunny-day boosts never exceed nameplate capacity
    }
    let net = D - supply;
    const bats = live.filter(b => b.key === 'battery');
    const discharge = () => {
      for (const b of bats) {
        if (net <= 0) break;
        const p = Math.min(net, TECH.battery.cap, b.soc);
        b.soc -= p;
        b.now = (b.now || 0) + p;
        out.battery += p;
        net -= p;
      }
    };
    if (net < 0) {
      // surplus: charge
      let s = -net;
      for (const b of bats) {
        const room = (TECH.battery.store - b.soc) / 0.9,
          c = Math.min(s, TECH.battery.cap, room);
        b.soc += c * 0.9;
        s -= c;
        b.now = -c;
      }
      res.curtailed += s;
      net = 0;
    } else {
      bats.forEach(b => (b.now = 0));
      let hcap = hydroAlloc[h];
      for (const b of live.filter(b => b.key === 'hydro')) {
        if (net <= 0 || hcap <= 0) break;
        const left = hydroBudget.get(b);
        const p = Math.min(net, hcap, TECH.hydro.cap * keep(b), left);
        hydroBudget.set(b, left - p);
        hcap -= p;
        b.now = p;
        out.hydro += p;
        net -= p;
      }
      // batteries are saved for the evening peak, and used at other hours only as a last resort
      if (h >= 16) discharge();
      for (const k of ['nuclear', 'biomass', 'gas', 'coal']) {
        for (const b of live.filter(b => b.key === k)) {
          if (net <= 0) break;
          const d = TECH[k];
          const max =
            d.cap * derate * (k === 'biomass' ? 0.5 + 0.5 * b.q : 1) * keep(b) -
            (d.minLoad ? d.cap * d.minLoad * derate * keep(b) : 0);
          const p = Math.min(net, max);
          b.now = (b.now || 0) + p;
          out[k] += p;
          net -= p;
        }
      }
      // any water left over still helps in an emergency
      for (const b of live.filter(b => b.key === 'hydro')) {
        if (net <= 0) break;
        const left = hydroBudget.get(b);
        const p = Math.min(net, TECH.hydro.cap * keep(b) - (b.now || 0), left);
        if (p > 0) {
          hydroBudget.set(b, left - p);
          b.now += p;
          out.hydro += p;
          net -= p;
        }
      }
      discharge();
    }
    const unmet = Math.max(0, net);
    const served = D - unmet;
    for (const k of ALL_TECH) {
      res.bySource[k] += out[k];
      res.co2 += out[k] * TECH[k].co2;
      res.fuel +=
        out[k] *
        TECH[k].fuel *
        (k === 'gas' && spike ? 2.5 : 1) *
        ((k === 'gas' || k === 'coal') && embargo ? 2 : 1) *
        (k === 'nuclear' ? 1 : squeeze);
    }
    res.served += served;
    res.demand += D;
    res.unmet += unmet;
    res.hours.push({
      h,
      demand: D,
      out: { ...out },
      unmet,
      soc: bats.reduce((s, b) => s + b.soc, 0),
      socMax: bats.length * TECH.battery.store,
      snap: live.map(b => ({ id: b.id, now: b.now, soc: b.soc }))
    });
    live.forEach(b => {
      if (b.key !== 'battery') b.now = 0;
    });
  }
  const gen = ALL_TECH.reduce((s, k) => s + (k === 'battery' ? 0 : res.bySource[k]), 0);
  const clean = ['solar', 'wind', 'offshore', 'hydro', 'geothermal', 'nuclear', 'biomass'].reduce(
    (s, k) => s + res.bySource[k],
    0
  );
  res.reliability = res.served / res.demand;
  // environmental effects
  const disperse = { calm: 1.4, heat: 1.3, drought: 1.1, windy: 0.75, storm: 0.6 }[weatherId] || 1;
  res.pollution = ALL_TECH.reduce((s, k) => s + res.bySource[k] * TECH[k].air, 0);
  res.air = clamp(1 - (res.pollution / Math.max(1, res.served)) * disperse * 1.1) * 100;
  res.disperse = disperse;
  res.waterML = (ALL_TECH.reduce((s, k) => s + res.bySource[k] * TECH[k].water, 0) * 2.5) / 1000;
  res.spentKg = res.bySource.nuclear * 0.003;
  res.derated = W.hot && live.some(b => THERMAL.includes(b.key));
  res.cleanShare = gen > 0 ? clean / gen : 0;
  res.revenue = res.served * 0.02;
  res.upkeep = buildings.reduce((s, b) => s + TECH[b.key].upkeep, 0);
  if (city.hard) res.upkeep *= 1 + 0.12 * (threatTier(city, day) - 1); // Meltdown: wages and parts cost more as threat rises
  res.tier = threatTier(city, day);
  res.trips = trips.slice();
  res.carbon = res.co2 * city.carbonTax * (city.hard ? 1 + 0.35 * (res.tier - 1) : 1); // Meltdown: carbon price climbs with threat
  res.penalty = res.unmet * (city.ultra ? 0.05 : 0.03); // Ultra: blackout fines are steeper
  res.net = res.revenue - res.fuel - res.upkeep - res.carbon - res.penalty;
  res.peakDemand = Math.max(...dem);
  let worst = 0;
  res.hours.forEach(x => {
    if (x.unmet > worst) {
      worst = x.unmet;
      res.peakUnmetHour = x.h;
    }
  });
  res.weather = weatherId;
  return res;
}
function habitatScore(buildings) {
  return clamp(1 - buildings.reduce((s, b) => s + TECH[b.key].habitat, 0) / 100) * 100;
}
function floodTiles(city, t) {
  // a dam's reservoir floods the river valley just upstream
  const up = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ]
    .map(([dx, dy]) => tileAt(city, t.x + dx, t.y + dy))
    .filter(n => n && n.type === 'river' && n.e >= t.e)
    .sort((a, b) => b.e - a.e)[0];
  const out = [];
  if (!up) return out;
  for (const [dx, dy] of [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ]) {
    const n = tileAt(city, up.x + dx, up.y + dy);
    if (n && !n.b && !n.flooded && ['plains', 'forest', 'hills', 'desert', 'river'].includes(n.type)) out.push(n);
  }
  return out.slice(0, 4);
}
function approvalChange(res, hard = false, ultra = false) {
  let d = 0;
  if (res.reliability >= 0.995) d += ultra ? 1 : hard ? 2 : 3;
  else d -= Math.min(ultra ? 30 : hard ? 25 : 20, (1 - res.reliability) * 100 * (ultra ? 0.9 : hard ? 0.7 : 0.5)); // Meltdown and Ultra: the public is less forgiving
  d -= (100 - res.air) * 0.06; // smog
  d -= (res.co2 / Math.max(1, res.served)) * 6; // climate concern
  d += res.cleanShare * 2;
  return d;
}
function grade(summary, city) {
  const rel = summary.reliability * 100,
    clean = summary.clean * 100;
  let s =
    clamp((rel - 80) / 20) * 40 +
    clamp(clean / city.cleanTarget) * 25 +
    clamp((summary.env || 0) / 80) * 15 +
    clamp(summary.approval / 80) * 20;
  const g = s >= 90 ? 'A' : s >= 78 ? 'B' : s >= 62 ? 'C' : s >= 45 ? 'D' : 'E';
  return { score: Math.round(s), g };
}
if (typeof module !== 'undefined')
  module.exports = {
    extendCity,
    paintTile,
    recomputeCity,
    TERRAIN_TYPES,
    threatTier,
    rollTrips,
    meltdownPoints,
    HARD_EVENTS,
    ULTRA_EVENTS,
    weatherSurprise,
    buildCost,
    fuelSqueeze,
    habitatScore,
    floodTiles,
    generateCity,
    simulateDay,
    canPlace,
    siteQuality,
    lossFactor,
    approvalChange,
    grade,
    demandCurve,
    get MAP_W() {
      return MAP_W;
    },
    get MAP_H() {
      return MAP_H;
    },
    MAP_SIZES,
    setMapSize,
    sizeScale,
    tileAt,
    distToCity,
    terrainLabel,
    CITY,
    WATERS
  };
