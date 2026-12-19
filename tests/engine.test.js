// ENERGIA engine tests. Run with:  node --test tests/engine.test.js
// They load data.js and engine.js exactly as the browser does, with no DOM.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { module: { exports: {} }, Math, console };
vm.createContext(ctx);
vm.runInContext(
  ['data.js', 'engine.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n') +
    '\nthis.E = module.exports; this.TECH = TECH; this.ALL_TECH = ALL_TECH;',
  ctx
);
const { E, TECH, ALL_TECH } = ctx;

// Build the best site for each producer in the list, the way a player would.
function buildGrid(city, keys) {
  const bs = [];
  let id = 1;
  for (const k of keys) {
    const t = city.tiles
      .filter(t => E.canPlace(city, k, t).ok)
      .sort((a, b) => E.siteQuality(k, b) - E.siteQuality(k, a))[0];
    if (!t) continue;
    const b = {
      id: id++,
      key: k,
      x: t.x,
      y: t.y,
      q: E.siteQuality(k, t),
      loss: E.lossFactor(city, t),
      soc: k === 'battery' ? 120 : 0,
      online: 1,
      builtDay: 1
    };
    t.b = b;
    bs.push(b);
  }
  return bs;
}
const SEEDS = [11, 222, 3333, 44444, 55555, 61234, 70001, 89999];
const MIX = [
  'solar',
  'solar',
  'wind',
  'wind',
  'hydro',
  'battery',
  'battery',
  'gas',
  'offshore',
  'geothermal',
  'nuclear',
  'biomass',
  'coal'
];

test('the same city code always generates the same city', () => {
  for (const seed of SEEDS) {
    const a = E.generateCity(seed, 'advanced'),
      b = E.generateCity(seed, 'advanced');
    assert.equal(a.name, b.name);
    assert.deepEqual(
      a.tiles.map(t => t.type),
      b.tiles.map(t => t.type)
    );
    assert.deepEqual(a.forecast, b.forecast);
  }
});

test('city codes are portable: code 22 is always Saint Oaken', () => {
  // Guards against random-comparator sorts or other engine-specific behaviour sneaking back into generation.
  const c = E.generateCity(22, 'advanced');
  assert.equal(c.name, 'Saint Oaken');
  assert.equal(c.peak, 475);
});

test('every city has a populated centre, land and sensible demand', () => {
  for (const seed of SEEDS) {
    const c = E.generateCity(seed, 'basic');
    assert.equal(c.tiles.length, E.MAP_W * E.MAP_H);
    assert.ok(
      c.tiles.some(t => E.CITY.includes(t.type)),
      'city tiles exist'
    );
    assert.ok(c.peak > 100 && c.peak < 1000, `peak ${c.peak} MW in range`);
    assert.ok(c.startFunds > 0);
    for (const t of c.tiles)
      for (const k of ['sun', 'wind', 'water', 'heat', 'bio']) assert.ok(t[k] >= 0 && t[k] <= 1, `${k} rating in 0..1`);
  }
});

test('map sizes: Normal is the default 32 × 20 map, Large and Huge are bigger with more homes', () => {
  const n = E.generateCity(87013, 'basic');
  assert.equal(n.size, 'normal');
  assert.equal(n.tiles.length, 32 * 20);
  assert.deepEqual(E.generateCity(87013, 'basic', false, false, 'normal').peak, n.peak);
  const avg = (size, f) =>
    SEEDS.reduce((a, seed) => a + f(E.generateCity(seed, 'basic', false, false, size)), 0) / SEEDS.length;
  for (const [size, w, h] of [
    ['large', 40, 25],
    ['huge', 48, 30]
  ]) {
    const c = E.generateCity(87013, 'basic', false, false, size);
    assert.equal(c.size, size);
    assert.equal(c.tiles.length, w * h);
    assert.equal(E.MAP_W, w);
    assert.ok(E.tileAt(c, w - 1, h - 1), 'the far corner is on the map');
    assert.ok(c.tiles.every((t, i) => t.x === i % w && t.y === Math.floor(i / w)));
  }
  // a bigger map has more homes and more demand, on average roughly in line with its extra area
  const homes = size => avg(size, c => c.cityTiles.length),
    peak = size => avg(size, c => c.peak);
  assert.ok(homes('large') > homes('normal') * 1.2 && homes('huge') > homes('large') * 1.2);
  assert.ok(peak('large') > peak('normal') * 1.2 && peak('huge') > peak('large') * 1.2);
  // back to Normal: the grid is 32 × 20 again and the city is unchanged
  const again = E.generateCity(87013, 'basic');
  assert.equal(E.MAP_W, 32);
  assert.equal(E.MAP_H, 20);
  assert.equal(JSON.stringify(again.tiles), JSON.stringify(n.tiles));
});

test('map sizes: money, demand and income scale together, so bigger maps stay fair', () => {
  for (const seed of SEEDS) {
    const base = E.generateCity(seed, 'basic');
    for (const size of ['large', 'huge']) {
      const c = E.generateCity(seed, 'basic', false, false, size);
      // starting money buys the same share of the peak on every size
      assert.ok(Math.abs(c.startFunds / c.peak - base.startFunds / base.peak) < 0.1);
      // a fully powered day earns in proportion to demand, so more homes means more income
      const bs = buildGrid(c, ['gas', 'gas', 'gas', 'gas', 'gas', 'gas', 'gas', 'gas', 'gas', 'gas', 'gas', 'gas']);
      const r = E.simulateDay(c, bs, 1, 'clear');
      assert.ok(Math.abs(r.revenue - r.served * 0.02) < 1e-6);
    }
    E.generateCity(seed, 'basic');
  }
  const income = size =>
    SEEDS.reduce((a, seed) => {
      const c = E.generateCity(seed, 'basic', false, false, size);
      return a + E.simulateDay(c, [], 1, 'clear').demand * 0.02;
    }, 0);
  assert.ok(income('large') > income('normal') * 1.2, 'Large cities can earn more');
  assert.ok(income('huge') > income('large') * 1.2, 'Huge cities can earn the most');
  E.generateCity(1, 'basic');
});

test('energy balances every hour: supply plus shortfall equals demand', () => {
  for (const seed of SEEDS) {
    const c = E.generateCity(seed, 'advanced'),
      bs = buildGrid(c, MIX);
    for (let day = 1; day <= 4; day++) {
      const r = E.simulateDay(c, bs, day, c.forecast[day]);
      for (const h of r.hours) {
        const supplied = ALL_TECH.reduce((s, k) => s + h.out[k], 0);
        // Supply can exceed demand only when must-run plants overproduce and storage is full (curtailed).
        assert.ok(supplied + h.unmet >= h.demand - 1e-6, `hour ${h.h}: ${supplied}+${h.unmet} covers ${h.demand}`);
        for (const k of ALL_TECH) assert.ok(h.out[k] >= -1e-9, `${k} output is never negative`);
      }
      assert.ok(Math.abs(r.served + r.unmet - r.demand) < 1e-6, 'served + unmet = demand');
      assert.ok(r.reliability >= 0 && r.reliability <= 1);
      assert.ok(r.cleanShare >= 0 && r.cleanShare <= 1);
      assert.ok(r.air >= 0 && r.air <= 100);
    }
  }
});

test('no producer ever exceeds its capacity, and batteries stay within their limits', () => {
  for (const seed of SEEDS) {
    const c = E.generateCity(seed, 'advanced'),
      bs = buildGrid(c, MIX);
    const r = E.simulateDay(c, bs, 1, c.forecast[1]);
    for (const h of r.hours)
      for (const s of h.snap) {
        const b = bs.find(x => x.id === s.id),
          cap = TECH[b.key].cap;
        assert.ok(Math.abs(s.now) <= cap + 1e-6, `${b.key} ${s.now} ≤ ${cap}`);
        if (b.key === 'battery')
          assert.ok(s.soc >= -1e-6 && s.soc <= TECH.battery.store + 1e-6, 'battery charge in range');
      }
  }
});

test('a city with no producers is completely dark', () => {
  const c = E.generateCity(11, 'basic');
  const r = E.simulateDay(c, [], 1, c.forecast[1]);
  assert.equal(r.served, 0);
  assert.equal(r.reliability, 0);
});

test('placement rules hold', () => {
  for (const seed of SEEDS) {
    const c = E.generateCity(seed, 'advanced');
    for (const t of c.tiles) {
      if (E.canPlace(c, 'hydro', t).ok) assert.equal(t.type, 'river');
      if (E.canPlace(c, 'offshore', t).ok) assert.equal(t.type, 'shallow');
      if (E.canPlace(c, 'geothermal', t).ok) assert.equal(t.type, 'hotspot');
      if (E.canPlace(c, 'nuclear', t).ok) assert.ok(t.waterD <= 3, 'nuclear needs cooling water');
      if (t.type === 'mountain' || t.type === 'deep')
        for (const k of ALL_TECH) assert.equal(E.canPlace(c, k, t).ok, false);
    }
  }
});

test('heatwaves derate every steam plant by 12%', () => {
  const c = E.generateCity(222, 'advanced'),
    [g] = buildGrid(c, ['gas']);
  const peak = w => Math.max(...E.simulateDay(c, [{ ...g }], 1, w).hours.map(h => h.out.gas));
  const full = TECH.gas.cap * (1 - g.loss);
  assert.ok(Math.abs(peak('clear') - full) < 1e-6, 'one gas plant runs flat out for a big city');
  assert.ok(Math.abs(peak('heat') - full * 0.88) < 1e-6, 'and loses 12% in a heatwave');
});

test('endless cities keep generating weather and events', () => {
  const c = E.generateCity(505, 'advanced', true);
  E.extendCity(c, 60);
  assert.ok(c.forecast.length > 60);
  assert.ok(c.events.length >= 10);
  assert.ok(
    c.events.every((e, i, a) => i === 0 || e.day > a[i - 1].day),
    'events are in order'
  );
});

test('clean, reliable grids grade higher than dirty ones', () => {
  const c = E.generateCity(11, 'basic');
  const good = E.grade({ reliability: 0.99, clean: 0.8, env: 80, approval: 80 }, c);
  const dirty = E.grade({ reliability: 0.99, clean: 0, env: 40, approval: 50 }, c);
  assert.ok(good.score > dirty.score);
  assert.equal(good.g, 'A');
});

// ---------- Meltdown Mode ----------
test('meltdown: a harder Endless city with the same map', () => {
  for (const s of SEEDS) {
    const easy = E.generateCity(s, 'advanced', true),
      hard = E.generateCity(s, 'basic', false, true);
    assert.equal(hard.hard, true);
    assert.equal(hard.endless, true, 'meltdown is always endless');
    assert.equal(hard.mode, 'advanced', 'meltdown always uses advanced rules');
    assert.equal(hard.name, easy.name, 'same city code gives the same map');
    assert.ok(hard.startFunds < easy.startFunds, 'less starting money');
    assert.ok(hard.cleanTarget > easy.cleanTarget, 'higher clean target');
    assert.ok(Math.min(...hard.events.map(e => e.day)) <= 3, 'first event arrives early');
  }
});
test('meltdown: threat level rises every five days and drives demand and carbon price', () => {
  const c = E.generateCity(222, 'advanced', true, true),
    e = E.generateCity(222, 'advanced', true);
  assert.deepEqual(
    [1, 5, 6, 10, 11, 40, 99].map(d => E.threatTier(c, d)),
    [1, 1, 2, 2, 3, 8, 9]
  );
  assert.equal(E.threatTier(e, 30), 0, 'no threat level outside Meltdown');
  e.events = [];
  c.events = [];
  const sum = (city, d) => E.demandCurve(city, d, 'cloudy').reduce((a, b) => a + b, 0);
  assert.ok(sum(c, 20) > sum(e, 20) * 1.04, 'demand grows faster');
  const bs = buildGrid(c, ['gas', 'gas', 'coal']);
  const r1 = E.simulateDay(
      c,
      bs.map(b => ({ ...b })),
      1,
      'cloudy'
    ),
    r11 = E.simulateDay(
      c,
      bs.map(b => ({ ...b })),
      11,
      'cloudy'
    );
  assert.ok(Math.abs(r1.carbon / r1.co2 - c.carbonTax) < 1e-9);
  assert.ok(Math.abs(r11.carbon / r11.co2 - c.carbonTax * 1.7) < 1e-9, 'tier 3 carbon is 70% dearer');
});
test('meltdown: breakdowns are deterministic, take plants offline and only hit running plants', () => {
  const c = E.generateCity(3333, 'advanced', true, true);
  const bs = buildGrid(c, ['gas', 'gas', 'solar', 'wind', 'wind', 'battery', 'hydro', 'gas', 'solar', 'coal']);
  let total = 0;
  for (let d = 2; d <= 60; d++) {
    const a = E.rollTrips(c, bs, d);
    assert.equal(JSON.stringify(a), JSON.stringify(E.rollTrips(c, bs, d)), 'same day, same trips');
    for (const id of a) assert.notEqual(bs.find(b => b.id === id).key, 'battery', 'batteries never trip');
    total += a.length;
  }
  assert.ok(total > 0, 'plants do break down');
  assert.equal(E.rollTrips(c, bs, 1).length, 0, 'nothing trips on the day it comes online');
  assert.equal(E.rollTrips(E.generateCity(3333, 'advanced', true), bs, 30).length, 0, 'no breakdowns outside Meltdown');
  // a tripped plant produces nothing
  const gasId = bs.find(b => b.key === 'gas').id;
  const r = E.simulateDay(
    c,
    bs.map(b => ({ ...b })),
    2,
    'cloudy',
    [gasId]
  );
  for (const h of r.hours)
    assert.equal(
      h.snap.find(x => x.id === gasId),
      undefined
    );
  assert.equal(JSON.stringify(r.trips), JSON.stringify([gasId]));
});
test('meltdown: superstorm trips the biggest plant, cyberattack locks batteries, embargo doubles fuel', () => {
  const c = E.generateCity(44444, 'advanced', true, true);
  const bs = buildGrid(c, ['nuclear', 'gas', 'battery', 'solar']);
  const nuke = bs.find(b => b.key === 'nuclear');
  c.events = [{ id: 'superstorm', day: 9 }];
  assert.ok(E.rollTrips(c, bs, 9).includes(nuke.id), 'biggest plant trips in a superstorm');
  c.events = [];
  const base = E.simulateDay(
    c,
    bs.map(b => ({ ...b })),
    9,
    'cloudy'
  );
  c.events = [{ id: 'cyber', day: 9 }];
  const cyber = E.simulateDay(
    c,
    bs.map(b => ({ ...b })),
    9,
    'cloudy'
  );
  assert.equal(cyber.bySource.battery, 0, 'batteries locked');
  const fossilGrid = buildGrid(c, ['gas', 'coal']);
  c.events = [{ id: 'embargo', day: 9 }];
  const emb = E.simulateDay(
    c,
    fossilGrid.map(b => ({ ...b })),
    9,
    'cloudy'
  );
  c.events = [];
  const normal = E.simulateDay(
    c,
    fossilGrid.map(b => ({ ...b })),
    9,
    'cloudy'
  );
  assert.ok(normal.fuel > 0 && Math.abs(emb.fuel - normal.fuel * 2) < 1e-6, 'gas and coal fuel doubles');
});
test('meltdown: points reward later, cleaner and more reliable days; approval is harsher', () => {
  const day = { reliability: 1, cleanShare: 1 };
  assert.equal(E.meltdownPoints(day, 1), 100);
  assert.equal(E.meltdownPoints(day, 3), 300);
  assert.ok(E.meltdownPoints({ reliability: 0.9, cleanShare: 1 }, 3) < 180);
  assert.ok(E.meltdownPoints({ reliability: 1, cleanShare: 0 }, 1) === 50);
  const bad = { reliability: 0.9, air: 100, co2: 0, served: 1, cleanShare: 1 };
  assert.ok(E.approvalChange(bad, true) < E.approvalChange(bad, false));
});

// ---------- Sandbox: map editing and screenshot import ----------
test('sandbox: painting the map re-rates tiles and resizes the city', () => {
  const c = E.generateCity(11, 'advanced', true);
  const before = { peak: c.peak, n: c.cityTiles.length };
  const t = c.tiles.find(t => t.type === 'plains' && t.cityD > 4);
  assert.equal(E.paintTile(t, 'plains'), false, 'same type is a no-op');
  assert.ok(E.paintTile(t, 'mountain'));
  const windBefore = t.wind;
  E.recomputeCity(c);
  assert.ok(t.wind > windBefore, 'mountains are windier');
  // grow the city: paint a block of homes
  let added = 0;
  for (const x of c.tiles.filter(x => x.type === 'plains').slice(0, 12)) if (E.paintTile(x, 'residential')) added++;
  E.recomputeCity(c);
  assert.equal(c.cityTiles.length, before.n + added);
  assert.ok(c.peak > before.peak, 'a bigger city needs more power');
  // a river painted on dry land gets flow and draws as a stream
  const strip = c.tiles.filter(x => x.y === 2 && x.x >= 3 && x.x <= 8);
  strip.forEach(x => E.paintTile(x, 'river'));
  E.recomputeCity(c);
  for (const x of strip) assert.ok(x.water > 0, 'painted river has flow');
  assert.ok(strip.filter(x => x.next).length >= strip.length - 1, 'river tiles are linked');
  // sun brush
  const s0 = t.sun;
  t.sunAdj = 0.2;
  E.recomputeCity(c);
  assert.ok(t.sun > s0);
  // tiles with a building on them are protected
  const b = c.tiles.find(x => x.type === 'plains');
  b.b = { id: 1 };
  assert.equal(E.paintTile(b, 'lake'), false);
});

{
  const imp = { module: { exports: {} }, Math };
  vm.createContext(imp);
  vm.runInContext(fs.readFileSync(path.join(root, 'mapimport.js'), 'utf8') + '\nthis.M = module.exports;', imp);
  const { decodeMapImage } = imp.M;
  // a fake web map screenshot: sea on the left, land, a park, a grey town with white streets,
  // a highway, a search bar and zoom buttons, a dark label and a red pin
  function fakeShot(landRGB) {
    const w = 640,
      h = 400,
      data = new Uint8ClampedArray(w * h * 4);
    const fill = (x0, y0, x1, y1, [r, g, b]) => {
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
          data[i + 3] = 255;
        }
    };
    fill(0, 0, w, h, landRGB);
    fill(0, 0, 180, h, [170, 218, 255]); // sea
    fill(420, 40, 560, 160, [200, 250, 204]); // park
    fill(300, 220, 480, 360, [232, 232, 232]); // town
    for (let x = 300; x < 480; x += 22) fill(x, 220, x + 3, 360, [255, 255, 255]); // streets
    for (let y = 220; y < 360; y += 22) fill(300, y, 480, y + 3, [255, 255, 255]);
    fill(180, 190, w, 194, [253, 226, 147]); // highway
    fill(190, 100, w, 103, [255, 255, 255]); // a long white road
    fill(12, 12, 300, 52, [255, 255, 255]); // search bar, over the sea and the land
    fill(30, 25, 200, 38, [60, 64, 67]); // its text
    fill(590, 300, 624, 370, [255, 255, 255]); // zoom buttons
    fill(250, 60, 300, 70, [70, 70, 70]); // a map label
    fill(520, 250, 530, 262, [234, 67, 53]); // a place pin
    return { data, width: w, height: h };
  }
  test('map import: decodes water, park, town and ignores the map interface', () => {
    for (const land of [
      [245, 245, 245],
      [248, 247, 247]
    ]) {
      const r = decodeMapImage(fakeShot(land), 32, 20);
      const at = (x, y) => r.types[y * 32 + x];
      assert.equal(r.satellite, false);
      assert.ok(r.panels >= 2, 'search bar and zoom buttons found');
      assert.ok(['shallow', 'deep'].includes(at(2, 10)), 'sea on the left: ' + at(2, 10));
      assert.ok(['shallow', 'deep'].includes(at(2, 1)), 'sea under the search bar is filled in: ' + at(2, 1));
      assert.ok(!['commercial', 'residential', 'industrial'].includes(at(12, 1)), 'search bar is not a town');
      assert.equal(at(24, 4), 'forest', 'park');
      assert.ok(['commercial', 'residential', 'industrial'].includes(at(19, 14)), 'town: ' + at(19, 14));
      assert.ok(r.types.includes('commercial'), 'town has a centre');
      assert.ok(!['commercial', 'residential', 'industrial'].includes(at(30, 16)), 'zoom buttons are not a town');
      assert.equal(at(14, 5), 'plains', 'a thin road across open land stays land');
    }
  });
  test('map import: a picture with no town still gets one, and the result builds a playable city', () => {
    const w = 320,
      h = 200,
      data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([200, 250, 204, 255], i * 4);
    const r = decodeMapImage({ data, width: w, height: h }, 32, 20);
    assert.ok(r.types.filter(t => ['commercial', 'residential'].includes(t)).length >= 4);
    const c = E.generateCity(11, 'advanced', true);
    c.tiles.forEach((t, i) => E.paintTile(t, r.types[i]));
    E.recomputeCity(c);
    assert.ok(c.cityTiles.length >= 4 && c.peak > 0);
    assert.ok(c.tiles.every(t => typeof t.sun === 'number' && typeof t.wind === 'number'));
  });
}

{
  const imp = { module: { exports: {} }, Math };
  vm.createContext(imp);
  vm.runInContext(fs.readFileSync(path.join(root, 'mapimport.js'), 'utf8') + '\nthis.M = module.exports;', imp);
  const { decodeOsmData, overpassQuery, bboxSizeKm } = imp.M;
  // a fake Overpass answer for a 6.4 km × 4 km coastal town: sea to the west (the coastline runs north to
  // south, land on its left), a lake, a park, a residential area with streets, a power plant and a summit
  const bbox = { south: 50, west: 10, north: 50.036, east: 10.09 };
  const lon = fx => bbox.west + (bbox.east - bbox.west) * fx;
  const lat = fy => bbox.north - (bbox.north - bbox.south) * fy; // close enough to Mercator for a small area
  const ring = (x0, y0, x1, y1) =>
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
      [x0, y0]
    ].map(([x, y]) => ({ lat: lat(y), lon: lon(x) }));
  const els = [
    {
      type: 'way',
      tags: { natural: 'coastline' },
      geometry: [
        { lat: lat(-0.2), lon: lon(0.25) },
        { lat: lat(1.2), lon: lon(0.25) }
      ]
    },
    { type: 'way', tags: { natural: 'water' }, geometry: ring(0.75, 0.1, 0.9, 0.35) },
    { type: 'way', tags: { leisure: 'park' }, geometry: ring(0.4, 0.05, 0.6, 0.3) },
    {
      type: 'relation',
      tags: { landuse: 'residential', type: 'multipolygon' },
      members: [{ type: 'way', role: 'outer', geometry: ring(0.4, 0.5, 0.7, 0.9) }]
    },
    { type: 'way', tags: { landuse: 'industrial' }, geometry: ring(0.62, 0.75, 0.7, 0.9) },
    { type: 'node', lat: lat(0.95), lon: lon(0.95), tags: { natural: 'peak', ele: '1500' } },
    {
      type: 'way',
      center: { lat: lat(0.6), lon: lon(0.33) },
      tags: { power: 'plant', name: 'Harbour Gas', 'plant:source': 'gas', 'plant:output:electricity': '420 MW' }
    },
    {
      type: 'way',
      center: { lat: lat(0.6), lon: lon(1.5) },
      tags: { power: 'plant', name: 'Outside', 'plant:source': 'coal' }
    }
  ];
  for (let k = 0; k < 40; k++)
    els.push({
      type: 'way',
      tags: { highway: 'residential' },
      center: { lat: lat(0.55 + (k % 4) * 0.08), lon: lon(0.45 + Math.floor(k / 4) * 0.025) }
    });
  test('OpenStreetMap import: sea, lake, park, town, summit and real power plants land on the right tiles', () => {
    const r = decodeOsmData({ elements: els }, bbox, 32, 20);
    const at = (x, y) => r.types[y * 32 + x];
    assert.ok(['shallow', 'deep'].includes(at(2, 10)), 'sea west of the coastline: ' + at(2, 10));
    assert.ok(!['shallow', 'deep'].includes(at(12, 2)), 'land east of the coastline: ' + at(12, 2));
    assert.equal(at(26, 4), 'lake');
    assert.equal(at(16, 3), 'forest', 'park');
    assert.ok(['commercial', 'residential', 'industrial'].includes(at(17, 14)), 'town: ' + at(17, 14));
    assert.ok(r.types.includes('commercial'), 'town has a centre');
    assert.equal(at(21, 16), 'industrial', 'mapped industry is used');
    assert.ok(!r.types.slice(0, 32 * 12).includes('industrial'), 'no guessed industry where OSM maps none');
    assert.equal(at(30, 19), 'mountain', 'a 1500 m summit');
    assert.equal(r.plants.length, 1, 'plants outside the area are left out');
    assert.equal(r.plants[0].name, 'Harbour Gas');
    assert.equal(r.plants[0].mw, 420);
    assert.equal(r.plants[0].x, 10);
    assert.ok(r.coast);
  });
  test('OpenStreetMap import: shapes with gaps from the server are still drawn', () => {
    const gappy = JSON.parse(JSON.stringify(els));
    gappy[2].geometry.splice(2, 0, null); // the park
    gappy.push({
      type: 'way',
      tags: { landuse: 'forest' },
      geometry: [null, ...ring(0.05, 0.05, 0.2, 0.3).slice(1), null]
    });
    const r = decodeOsmData({ elements: gappy }, bbox, 32, 20);
    assert.equal(r.types[3 * 32 + 16], 'forest', 'park');
  });
  test('OpenStreetMap import: areas cut open by the frame edge and multipolygons in pieces are filled', () => {
    const pt = (x, y) => ({ lat: lat(y), lon: lon(x) });
    const r = decodeOsmData(
      {
        elements: [
          // a forest running past the top-left corner: Overpass sends only the inside part, open at both ends
          {
            type: 'way',
            tags: { landuse: 'forest' },
            geometry: [null, pt(-0.1, 0.45), pt(0.3, 0.45), pt(0.3, -0.1), null]
          },
          // a town mapped as a multipolygon whose outline is split over two ways, one drawn backwards
          {
            type: 'relation',
            tags: { landuse: 'residential', type: 'multipolygon' },
            members: [
              { type: 'way', role: 'outer', geometry: [pt(0.5, 0.5), pt(0.9, 0.5), pt(0.9, 0.9)] },
              { type: 'way', role: 'outer', geometry: [pt(0.5, 0.5), pt(0.5, 0.9), pt(0.9, 0.9)] }
            ]
          }
        ]
      },
      bbox,
      32,
      20
    );
    const at = (x, y) => r.types[y * 32 + x];
    assert.equal(at(3, 3), 'forest', 'forest inside the frame');
    assert.equal(at(8, 6), 'forest');
    assert.ok(['commercial', 'residential', 'industrial'].includes(at(22, 14)), 'town: ' + at(22, 14));
    assert.ok(r.types.filter(t => ['commercial', 'residential', 'industrial'].includes(t)).length >= 30);
  });
  test('OpenStreetMap import: an empty answer still makes a playable map, and the query is bounded', () => {
    const r = decodeOsmData({ elements: [] }, bbox, 32, 20);
    assert.equal(r.types.length, 640);
    assert.ok(r.types.filter(t => ['commercial', 'residential'].includes(t)).length >= 4);
    const c = E.generateCity(12, 'advanced', true);
    c.tiles.forEach((t, i) => E.paintTile(t, r.types[i]));
    E.recomputeCity(c);
    assert.ok(c.cityTiles.length >= 4 && c.peak > 0);
    const q = overpassQuery(bbox);
    assert.match(q, /\[bbox:50\.00000,10\.00000,50\.03600,10\.09000\]/);
    assert.match(q, /\[timeout:60\]/);
    assert.doesNotMatch(q, /maxsize/, 'keep the server’s default memory limit');
    const km = bboxSizeKm(bbox);
    assert.ok(Math.abs(km.w - 6.44) < 0.1 && Math.abs(km.h - 3.98) < 0.1);
  });
}

test('Ultra Mode is Meltdown with every dial turned up', () => {
  for (const seed of SEEDS) {
    const m = E.generateCity(seed, 'basic', false, true),
      u = E.generateCity(seed, 'basic', false, false, 'normal', true);
    assert.ok(u.hard && u.ultra && u.endless && u.mode === 'advanced', 'ultra implies Meltdown rules');
    assert.equal(m.ultra, false);
    assert.equal(u.name, m.name, 'same city code, same city');
    assert.ok(u.startFunds < m.startFunds, 'less money');
    assert.ok(u.cleanTarget > m.cleanTarget, 'higher clean target');
    assert.ok(Math.min(...u.events.map(e => e.day)) <= Math.min(...m.events.map(e => e.day)), 'first event no later');
    // threat starts at II and climbs every four days
    assert.equal(E.threatTier(u, 1), 2);
    assert.equal(E.threatTier(u, 5), 3);
    assert.equal(E.threatTier(u, 200), 9);
    for (const d of [1, 5, 12, 30]) assert.ok(E.threatTier(u, d) >= E.threatTier(m, d));
    // demand grows faster
    const sum = a => a.reduce((s, v) => s + v, 0);
    assert.ok(sum(E.demandCurve(u, 10, 'clear')) > sum(E.demandCurve(m, 10, 'clear')));
    // events keep coming roughly every one or two days
    E.extendCity(u, 40);
    E.extendCity(m, 40);
    assert.ok(u.events.filter(e => e.day <= 40).length > m.events.filter(e => e.day <= 40).length, 'more events');
  }
});

test('Ultra Mode: a harsher public', () => {
  const good = { reliability: 1, air: 100, co2: 0, served: 100, cleanShare: 1 },
    bad = { reliability: 0.9, air: 100, co2: 0, served: 100, cleanShare: 1 };
  assert.ok(E.approvalChange(good, true, true) < E.approvalChange(good, true));
  assert.ok(E.approvalChange(bad, true, true) < E.approvalChange(bad, true));
});

test('Ultra Mode: hard in many ways, not just more breakdowns', () => {
  let surprises = 0,
    checked = 0,
    uTrips = 0,
    mTrips = 0;
  for (const seed of SEEDS) {
    const m = E.generateCity(seed, 'basic', false, true),
      u = E.generateCity(seed, 'basic', false, false, 'normal', true);
    E.extendCity(u, 60);
    // breakdowns happen at Meltdown rates, at most two a day
    const ub = buildGrid(u, ['gas', 'coal', 'solar', 'wind', 'nuclear', 'biomass']),
      mb = buildGrid(m, ['gas', 'coal', 'solar', 'wind', 'nuclear', 'biomass']);
    for (let d = 2; d <= 40; d++) {
      const t = E.rollTrips(u, ub, d).filter(id => !u.events.some(e => e.id === 'superstorm' && e.day === d));
      assert.ok(t.length <= 2);
      uTrips += t.length;
      mTrips += E.rollTrips(m, mb, d).length;
    }
    // the forecast is sometimes wrong, always for the worse, never on an event's weather day, never in Meltdown
    for (let d = 2; d <= 60; d++) {
      assert.equal(E.weatherSurprise(m, d), null);
      const w = E.weatherSurprise(u, d);
      checked++;
      if (w) {
        surprises++;
        assert.notEqual(w, u.forecast[d]);
        assert.ok(!u.events.some(e => e.weather && e.day <= d && d < e.day + (e.span || 1)));
      }
    }
    // build prices and fuel climb with the threat level in Ultra only
    assert.equal(E.buildCost(m, 'gas', 30), TECH.gas.cost);
    assert.equal(E.buildCost(u, 'gas', 1), Math.round((TECH.gas.cost * 1.08) / 5) * 5);
    assert.ok(E.buildCost(u, 'gas', 30) > E.buildCost(u, 'gas', 5));
    assert.equal(E.fuelSqueeze(m, 30), 1);
    assert.ok(E.fuelSqueeze(u, 30) > E.fuelSqueeze(u, 1));
    // Ultra brings its own events
    assert.ok(u.events.some(e => E.ULTRA_EVENTS.some(x => x.id === e.id)));
    assert.ok(!m.events.some(e => E.ULTRA_EVENTS.some(x => x.id === e.id)));
  }
  assert.ok(uTrips < mTrips * 2, 'no more breakdown maxxing');
  assert.ok(
    surprises > checked * 0.1 && surprises < checked * 0.4,
    `about a third of days surprise (${surprises}/${checked})`
  );
});

test('Ultra events: ash, wind drought, sagging lines and clean-air orders', () => {
  const day = 3;
  const base = E.generateCity(44444, 'basic', false, false, 'normal', true);
  const withEvent = id => ({ ...base, events: [{ ...E.ULTRA_EVENTS.find(e => e.id === id), day }] });
  const plain = { ...base, events: [] };
  const run = (city, keys) => E.simulateDay(city, buildGrid(city, keys), day, 'clear');
  // ash cuts solar
  assert.ok(run(withEvent('ash'), ['solar']).bySource.solar < run(plain, ['solar']).bySource.solar * 0.4);
  // sagging lines lose more power
  assert.ok(run(withEvent('lines'), ['gas', 'gas']).bySource.gas <= run(plain, ['gas', 'gas']).bySource.gas);
  // clean-air order shuts coal and biomass
  const ca = run(withEvent('cleanair'), ['coal', 'biomass', 'gas']);
  assert.equal(ca.bySource.coal + ca.bySource.biomass, 0);
  assert.ok(ca.bySource.gas > 0);
  // a wind drought fixes three calm days on the forecast
  let found = 0;
  for (let seed = 1; seed < 60; seed++) {
    const c = E.generateCity(seed, 'basic', false, false, 'normal', true);
    E.extendCity(c, 60);
    for (const e of c.events.filter(e => e.id === 'winddrought')) {
      if (c.events.some(x => x !== e && x.weather && x.day > e.day && x.day < e.day + 3)) continue;
      assert.equal(c.forecast.slice(e.day, e.day + 3).join(), 'calm,calm,calm');
      found++;
    }
  }
  assert.ok(found > 0);
});
