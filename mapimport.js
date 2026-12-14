/* ENERGIA map import: turns a real place into a Sandbox map.

   Two sources, both decoded in the browser and unit-tested in Node:
   A. OpenStreetMap (decodeOsmData). The game asks the free Overpass API for the land use, water, coastline,
      streets, peaks and power plants inside the area the player framed on a Leaflet map, then this file
      draws those shapes onto the game's grid. No API keys. Map data © OpenStreetMap contributors (ODbL).
   B. A map picture (decodeMapImage), for when there is no internet. It works on raw RGBA pixels:
     1. Classify every pixel as water, greenery, buildings, road, open land or sand. Anything else is
        marked "ignore": text labels, place pins, icons and logos.
     2. Find the map's own interface and ignore it. Search bars, buttons, zoom controls, the layer
        switcher and side panels are solid white blocks, while white roads are thin lines, so any
        solid white block is cut out together with a margin for its shadow and the icons inside it.
        The attribution strip along the bottom edge is ignored too.
     3. Split the picture into the game's grid and let the pixels in each tile vote.
   Both then share step 4 (tidyKinds): sea vs lake vs river, deep vs shallow, beaches, the city centre and
   industry, and fill tiles that were completely covered by interface from their neighbours. */
'use strict';
const PX = { IGNORE: 0, WATER: 1, GREEN: 2, BUILD: 3, ROAD: 4, LAND: 5, SAND: 6 };

function rgb2hsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn,
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h;
  if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}
const inH = (h, a, b) => h >= a && h <= b;

// The usual web map style: pale blue water, pale green parks, grey buildings, white roads.
function classifyMapPixel(r, g, b) {
  if (r >= 250 && g >= 250 && b >= 250) return PX.ROAD;
  const [h, s, l] = rgb2hsl(r, g, b);
  if (l < 0.45) return PX.IGNORE; // text, outlines, dark icons
  if (inH(h, 178, 238) && s > 0.25 && l <= 0.93) return PX.WATER;
  if (inH(h, 70, 165) && s > 0.15 && l <= 0.93) return PX.GREEN;
  if (inH(h, 35, 62) && s >= 0.6 && l > 0.6) return PX.ROAD; // yellow highways
  if (inH(h, 25, 62) && s >= 0.1 && s < 0.6 && l >= 0.7 && l <= 0.94) return PX.SAND;
  if (s < 0.14) {
    if (l >= 0.955) return PX.LAND;
    if (l >= 0.62) return PX.BUILD;
    return PX.IGNORE;
  }
  return PX.IGNORE; // coloured pins, icons, labels, the logo
}
// Satellite photos: dark water, dark green forest, grey cities, pale sand; lighter fields and grass are open land.
function classifySatPixel(r, g, b) {
  if (r >= 250 && g >= 250 && b >= 250) return PX.ROAD;
  const [h, s, l] = rgb2hsl(r, g, b);
  if (l < 0.1) return PX.WATER; // deep water is nearly black from above
  if ((inH(h, 170, 240) && s > 0.12 && l < 0.62) || (b > r + 12 && b >= g - 4 && l < 0.5)) return PX.WATER;
  if (inH(h, 60, 170) && s > 0.1 && l < 0.3) return PX.GREEN; // dark, dense vegetation is forest
  if (inH(h, 20, 58) && s >= 0.15 && l >= 0.55) return PX.SAND;
  if (s < 0.16 && l >= 0.28 && l <= 0.9) return PX.BUILD;
  if (l > 0.9) return PX.ROAD;
  return PX.LAND;
}

// counts the separate non-white regions inside a box that can't reach the box's border
function holes(white, w, x0, y0, x1, y1) {
  const bw = x1 - x0 + 1,
    bh = y1 - y0 + 1,
    mark = new Uint8Array(bw * bh),
    q = [];
  const open = (x, y) => !white[(y0 + y) * w + x0 + x] && !mark[y * bw + x];
  const flood = (sx, sy) => {
    mark[sy * bw + sx] = 1;
    q.length = 0;
    q.push(sy * bw + sx);
    for (let k = 0; k < q.length; k++) {
      const x = q[k] % bw,
        y = (q[k] / bw) | 0;
      if (x > 0 && open(x - 1, y)) ((mark[q[k] - 1] = 1), q.push(q[k] - 1));
      if (x < bw - 1 && open(x + 1, y)) ((mark[q[k] + 1] = 1), q.push(q[k] + 1));
      if (y > 0 && open(x, y - 1)) ((mark[q[k] - bw] = 1), q.push(q[k] - bw));
      if (y < bh - 1 && open(x, y + 1)) ((mark[q[k] + bw] = 1), q.push(q[k] + bw));
    }
  };
  for (let x = 0; x < bw; x++) {
    if (open(x, 0)) flood(x, 0);
    if (open(x, bh - 1)) flood(x, bh - 1);
  }
  for (let y = 0; y < bh; y++) {
    if (open(0, y)) flood(0, y);
    if (open(bw - 1, y)) flood(bw - 1, y);
  }
  let n = 0;
  for (let y = 1; y < bh - 1; y++)
    for (let x = 1; x < bw - 1; x++)
      if (open(x, y)) {
        if (++n > 2) return n;
        flood(x, y);
      }
  return n;
}
/* Marks the map interface (solid white panels and buttons) and the bottom attribution strip.
   Returns a Uint8Array mask over the image: 1 means ignore. */
function findInterface(px, w, h) {
  const mask = new Uint8Array(w * h),
    white = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = px[i * 4],
      g = px[i * 4 + 1],
      b = px[i * 4 + 2];
    white[i] = r >= 250 && g >= 250 && b >= 250 ? 1 : 0;
  }
  const seen = new Uint8Array(w * h),
    q = new Int32Array(w * h),
    minArea = Math.max(30, Math.round(w * h * 0.0004)),
    minSide = Math.max(5, Math.round(Math.min(w, h) * 0.02)),
    pad = Math.max(2, Math.round(w / 160));
  const boxes = [];
  for (let i = 0; i < w * h; i++) {
    if (!white[i] || seen[i]) continue;
    let n = 0,
      x0 = w,
      y0 = h,
      x1 = 0,
      y1 = 0;
    q[n++] = i;
    seen[i] = 1;
    for (let k = 0; k < n; k++) {
      const c = q[k],
        x = c % w,
        y = (c / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && white[c - 1] && !seen[c - 1]) ((seen[c - 1] = 1), (q[n++] = c - 1));
      if (x < w - 1 && white[c + 1] && !seen[c + 1]) ((seen[c + 1] = 1), (q[n++] = c + 1));
      if (y > 0 && white[c - w] && !seen[c - w]) ((seen[c - w] = 1), (q[n++] = c - w));
      if (y < h - 1 && white[c + w] && !seen[c + w]) ((seen[c + w] = 1), (q[n++] = c + w));
    }
    const bw = x1 - x0 + 1,
      bh = y1 - y0 + 1,
      fill = n / (bw * bh);
    if (n < minArea || Math.min(bw, bh) < minSide) continue;
    // a road is a thin line with a low fill; an interface panel or button is a solid block
    if (fill >= 0.5) boxes.push([x0, y0, x1, y1]);
    // a framed button (like the layer switcher, a white frame around a small picture) encloses one hole,
    // while a street grid encloses many city blocks
    else if (fill >= 0.15 && bw * bh <= w * h * 0.06 && holes(white, w, x0, y0, x1, y1) <= 2)
      boxes.push([x0, y0, x1, y1]);
  }
  for (const [x0, y0, x1, y1] of boxes)
    for (let y = Math.max(0, y0 - pad); y <= Math.min(h - 1, y1 + pad); y++)
      for (let x = Math.max(0, x0 - pad); x <= Math.min(w - 1, x1 + pad); x++) mask[y * w + x] = 1;
  // the scale bar, attribution and logo sit along the bottom edge
  const strip = Math.max(1, Math.round(h * 0.035));
  for (let y = h - strip; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = 1;
  return { mask, panels: boxes.length };
}

/* Turns a rough reading of each tile into game terrain. kind[i] is 'water', 'wet' (some water), 'urban',
   'forest', 'desert', 'plains' or null (unknown); wet[i] is the share of the tile that is water.
   Tidies up sea vs lake vs river, deep vs shallow, beaches, the city centre and industry, and fills
   unknown tiles from their neighbours. Shared by the picture import and the OpenStreetMap import. */
function tidyKinds(kind, wet, gw, gh) {
  const U = null;
  kind = kind.slice();
  // fill unknown tiles from their neighbours
  const at = (x, y) => (x < 0 || y < 0 || x >= gw || y >= gh ? undefined : y * gw + x);
  for (let pass = 0; pass < gw + gh && kind.includes(U); pass++) {
    const next = kind.slice();
    for (let i = 0; i < kind.length; i++) {
      if (kind[i] !== U) continue;
      const x = i % gw,
        y = (i / gw) | 0,
        tally = {};
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const j = at(x + dx, y + dy);
          if (j !== undefined && kind[j] !== U) tally[kind[j]] = (tally[kind[j]] || 0) + 1;
        }
      const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
      if (best) next[i] = best[0];
    }
    kind.splice(0, kind.length, ...next);
  }
  for (let i = 0; i < kind.length; i++) if (kind[i] === U) kind[i] = 'plains';
  const N4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];
  const comps = pred => {
    const id = new Int32Array(kind.length).fill(-1),
      list = [];
    for (let i = 0; i < kind.length; i++) {
      if (id[i] >= 0 || !pred(kind[i])) continue;
      const q = [i];
      id[i] = list.length;
      for (let k = 0; k < q.length; k++) {
        const x = q[k] % gw,
          y = (q[k] / gw) | 0;
        for (const [dx, dy] of N4) {
          const j = at(x + dx, y + dy);
          if (j !== undefined && id[j] < 0 && pred(kind[j])) ((id[j] = list.length), q.push(j));
        }
      }
      list.push(q);
    }
    return list;
  };
  const types = kind.map(k => (k === 'urban' || k === 'water' || k === 'wet' ? 'plains' : k));
  const edge = i => {
    const x = i % gw,
      y = (i / gw) | 0;
    return x === 0 || y === 0 || x === gw - 1 || y === gh - 1;
  };
  // water: thick bodies are sea (when they reach the edge) or lakes; thin lines of water are rivers
  const riverCand = new Set();
  for (const q of comps(k => k === 'water')) {
    const set = new Set(q);
    const inner = q.filter(i => {
      const x = i % gw,
        y = (i / gw) | 0;
      return N4.every(([dx, dy]) => {
        const j = at(x + dx, y + dy);
        return j === undefined || set.has(j);
      });
    }).length;
    if (q.length >= 4 && inner / q.length >= 0.25) {
      const sea = q.length >= 10 && q.some(edge);
      for (const i of q) types[i] = sea ? 'shallow' : 'lake';
    } else for (const i of q) riverCand.add(i);
  }
  for (let i = 0; i < kind.length; i++) if (kind[i] === 'wet') riverCand.add(i);
  // a river drawn on a diagonal only touches corner to corner, so group candidates by 8 neighbours
  const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const seenR = new Set();
  for (const s0 of riverCand) {
    if (seenR.has(s0)) continue;
    const q = [s0];
    seenR.add(s0);
    for (let k = 0; k < q.length; k++) {
      const x = q[k] % gw,
        y = (q[k] / gw) | 0;
      for (const [dx, dy] of N8) {
        const j = at(x + dx, y + dy);
        if (j !== undefined && riverCand.has(j) && !seenR.has(j)) (seenR.add(j), q.push(j));
      }
    }
    let bx0 = gw,
      by0 = gh,
      bx1 = 0,
      by1 = 0;
    for (const i of q) {
      const x = i % gw,
        y = (i / gw) | 0;
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      by0 = Math.min(by0, y);
      by1 = Math.max(by1, y);
    }
    const blob = q.length >= 4 && q.length / ((bx1 - bx0 + 1) * (by1 - by0 + 1)) >= 0.55;
    if (blob) {
      // a compact patch of water is a small lake, not a river
      for (const i of q) types[i] = q.some(edge) && q.length >= 10 ? 'shallow' : 'lake';
    } else if (q.length >= 3) {
      const set = new Set(q);
      for (const i of q) types[i] = 'river';
      // bridge corner-to-corner steps so the river flows through edge-sharing tiles
      for (const i of q) {
        const x = i % gw,
          y = (i / gw) | 0;
        for (const [dx, dy] of [
          [1, 1],
          [1, -1]
        ]) {
          const j = at(x + dx, y + dy);
          if (j === undefined || !set.has(j)) continue;
          const a = at(x + dx, y),
            b = at(x, y + dy);
          if (types[a] === 'river' || types[b] === 'river') continue;
          types[wet[a] >= wet[b] ? a : b] = 'river';
        }
      }
    } else for (const i of q) if (kind[i] === 'water') types[i] = 'lake'; // a pond
  }
  // open sea far from land is deep
  const landDist = new Array(types.length).fill(99),
    bq = [];
  types.forEach((t, i) => {
    if (t !== 'shallow') ((landDist[i] = 0), bq.push(i));
  });
  for (let k = 0; k < bq.length; k++) {
    const x = bq[k] % gw,
      y = (bq[k] / gw) | 0;
    for (const [dx, dy] of N4) {
      const j = at(x + dx, y + dy);
      if (j !== undefined && landDist[j] > landDist[bq[k]] + 1) ((landDist[j] = landDist[bq[k]] + 1), bq.push(j));
    }
  }
  types.forEach((t, i) => {
    if (t === 'shallow' && landDist[i] >= 3) types[i] = 'deep';
  });
  // sand next to the sea is beach
  types.forEach((t, i) => {
    if (t !== 'desert') return;
    const x = i % gw,
      y = (i / gw) | 0;
    if (
      N4.some(([dx, dy]) => {
        const j = at(x + dx, y + dy);
        return j !== undefined && (types[j] === 'shallow' || types[j] === 'deep');
      })
    )
      types[i] = 'beach';
  });
  // the city: dense interior becomes the centre, the edge facing water becomes industry
  let urban = kind.map((k, i) => (k === 'urban' && types[i] !== 'river' ? i : -1)).filter(i => i >= 0);
  if (urban.length < 4) {
    // no town in the picture: found a small one on the land closest to the middle
    const land = types.map((t, i) => i).filter(i => ['plains', 'desert', 'forest', 'beach'].includes(types[i]));
    const cx = (gw - 1) / 2,
      cy = (gh - 1) / 2;
    const mid = land.sort(
      (a, b) => Math.hypot((a % gw) - cx, ((a / gw) | 0) - cy) - Math.hypot((b % gw) - cx, ((b / gw) | 0) - cy)
    )[0];
    urban =
      mid === undefined
        ? []
        : land.filter(i => Math.hypot((i % gw) - (mid % gw), ((i / gw) | 0) - ((mid / gw) | 0)) < 1.9);
  }
  const uset = new Set(urban);
  const depth = new Map();
  for (const i of urban) {
    const x = i % gw,
      y = (i / gw) | 0;
    let d = 0;
    while (
      d < 4 &&
      N4.every(([dx, dy]) => {
        const j = at(x + dx * (d + 1), y + dy * (d + 1));
        return j !== undefined && uset.has(j);
      })
    )
      d++;
    depth.set(i, d);
  }
  const maxD = Math.max(0, ...depth.values());
  let core = urban.filter(i => depth.get(i) >= Math.max(1, maxD - 1));
  if (!core.length && urban.length) {
    const cx = urban.reduce((a, i) => a + (i % gw), 0) / urban.length,
      cy = urban.reduce((a, i) => a + ((i / gw) | 0), 0) / urban.length;
    core = [...urban]
      .sort((a, b) => Math.hypot((a % gw) - cx, ((a / gw) | 0) - cy) - Math.hypot((b % gw) - cx, ((b / gw) | 0) - cy))
      .slice(0, Math.max(1, Math.round(urban.length * 0.15)));
  }
  const coreSet = new Set(core.slice(0, Math.max(1, Math.round(urban.length * 0.3))));
  const wetDist = i => {
    let m = 99;
    types.forEach((t, j) => {
      if (['shallow', 'deep', 'lake', 'river'].includes(t))
        m = Math.min(m, Math.hypot((i % gw) - (j % gw), ((i / gw) | 0) - ((j / gw) | 0)));
    });
    return m;
  };
  const byWater = urban
    .filter(i => !coreSet.has(i))
    .map(i => [i, wetDist(i)])
    .sort((a, b) => a[1] - b[1]);
  const indSet = new Set(
    byWater
      .filter(([, d]) => d <= 2.5)
      .slice(0, Math.round(urban.length * 0.22))
      .map(([i]) => i)
  );
  for (const i of urban) types[i] = coreSet.has(i) ? 'commercial' : indSet.has(i) ? 'industrial' : 'residential';
  const count = {};
  types.forEach(t => (count[t] = (count[t] || 0) + 1));
  return { types, count };
}

/* image: { data: RGBA bytes, width, height }. Returns the terrain type for each tile of a gw × gh grid. */
function decodeMapImage(image, gw, gh) {
  const { data: px, width: w, height: h } = image;
  // satellite or map view? Satellite photos are mostly dark and saturated; map tiles are pale.
  let dark = 0,
    sampled = 0;
  for (let i = 0; i < w * h; i += 7) {
    const [, , l] = rgb2hsl(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    if (l < 0.42) dark++;
    sampled++;
  }
  const satellite = dark / sampled > 0.4;
  const classify = satellite ? classifySatPixel : classifyMapPixel;
  const ui = findInterface(px, w, h);
  // crop the middle of the picture to the grid's shape
  const want = gw / gh;
  let cw = w,
    ch = h;
  if (w / h > want) cw = Math.round(h * want);
  else ch = Math.round(w / want);
  const ox = Math.floor((w - cw) / 2),
    oy = Math.floor((h - ch) / 2);
  const votes = [],
    ignored = { ui: 0, other: 0, total: 0 };
  for (let ty = 0; ty < gh; ty++)
    for (let tx = 0; tx < gw; tx++) {
      const c = [0, 0, 0, 0, 0, 0, 0],
        zc = [0, 0, 0];
      const xa = ox + Math.floor((tx * cw) / gw),
        xb = ox + Math.floor(((tx + 1) * cw) / gw),
        ya = oy + Math.floor((ty * ch) / gh),
        yb = oy + Math.floor(((ty + 1) * ch) / gh);
      let area = 0;
      for (let y = ya; y < yb; y++)
        for (let x = xa; x < xb; x++) {
          const i = y * w + x;
          area++;
          if (ui.mask[i]) {
            ignored.ui++;
            continue;
          }
          const k = classify(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
          if (k === PX.IGNORE) ignored.other++;
          c[k]++;
        }
      ignored.total += area;
      const valid = c.reduce((a, b) => a + b, 0) - c[0]; // pixels that were classified, interface excluded
      votes.push({ c, valid, area });
    }
  // tile-level decision
  const U = null;
  const kind = votes.map(({ c, valid, area }) => {
    if (valid < Math.max(2, area * 0.12)) return U; // hidden behind the interface: fill in later
    const f = k => c[k] / valid;
    if (f(PX.WATER) >= 0.42) return 'water';
    if (f(PX.WATER) >= 0.18) return 'wet'; // a river through town is still a river
    if (f(PX.BUILD) >= 0.33 || f(PX.BUILD) + f(PX.ROAD) >= 0.58) return 'urban';
    if (f(PX.GREEN) >= 0.38) return 'forest';
    if (f(PX.SAND) >= 0.38) return 'desert';
    if (f(PX.WATER) >= 0.1) return 'wet'; // a thin river crossing the tile
    return 'plains';
  });
  const { types, count } = tidyKinds(
    kind,
    votes.map(v => v.c[PX.WATER] / Math.max(1, v.valid)),
    gw,
    gh
  );
  return {
    types,
    satellite,
    panels: ui.panels,
    ignoredShare: (ignored.ui + ignored.other) / Math.max(1, ignored.total),
    interfaceShare: ignored.ui / Math.max(1, ignored.total),
    uiMask: ui.mask,
    crop: { x: ox, y: oy, w: cw, h: ch },
    count
  };
}
/* ---------- OpenStreetMap import ---------- */
// bbox: { south, west, north, east } in degrees. Asks Overpass for everything the decoder uses.
function overpassQuery(b) {
  const bb = [b.south, b.west, b.north, b.east].map(v => v.toFixed(5)).join(',');
  const area = '^(water|wood|scrub|heath|wetland|grassland|beach|sand|bay|bare_rock|scree|glacier)$';
  const land =
    '^(forest|grass|meadow|recreation_ground|village_green|residential|commercial|retail|industrial|reservoir|basin|farmland|orchard|vineyard|allotments|cemetery|quarry)$';
  return `[out:json][timeout:60][bbox:${bb}];
(
  way[natural~"${area}"];
  relation[natural~"${area}"];
  way[landuse~"${land}"];
  relation[landuse~"${land}"];
  way[leisure~"^(park|garden|golf_course|nature_reserve)$"];
  relation[leisure~"^(park|nature_reserve)$"];
  way[waterway~"^(river|riverbank|canal|dock)$"];
  relation[waterway=riverbank];
  way[natural=coastline];
);
out geom qt;
way[highway~"^(primary|secondary|tertiary|residential|living_street|unclassified|pedestrian)$"];
out center qt;
node[natural~"^(peak|volcano)$"];
out qt;
nwr[power=plant];
out tags center qt;`;
}
// sample class for an OSM area's tags; a higher class wins where shapes overlap (a pond in a park is water)
const OSM_RANK = { [PX.LAND]: 1, [PX.BUILD]: 2, [PX.GREEN]: 3, [PX.SAND]: 4, [PX.WATER]: 5 };
function classifyOsmTags(t) {
  if (!t) return null;
  const n = t.natural,
    l = t.landuse,
    w = t.waterway,
    le = t.leisure;
  if (n === 'water' || n === 'bay' || n === 'wetland' || n === 'glacier') return PX.WATER;
  if (['reservoir', 'basin'].includes(l) || ['riverbank', 'river', 'canal', 'dock'].includes(w)) return PX.WATER;
  if (n === 'beach' || n === 'sand') return PX.SAND;
  if (['wood', 'scrub', 'heath', 'grassland'].includes(n)) return PX.GREEN;
  if (
    [
      'forest',
      'grass',
      'meadow',
      'recreation_ground',
      'village_green',
      'orchard',
      'vineyard',
      'cemetery',
      'allotments'
    ].includes(l)
  )
    return PX.GREEN;
  if (['park', 'garden', 'golf_course', 'nature_reserve'].includes(le)) return PX.GREEN;
  if (['residential', 'commercial', 'retail', 'industrial'].includes(l)) return PX.BUILD;
  if (['farmland', 'quarry'].includes(l) || n === 'bare_rock' || n === 'scree') return PX.LAND;
  return null;
}
const mercY = lat => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));
// metres across the area, for the street density test and the size check
function bboxSizeKm(b) {
  const mid = ((b.north + b.south) / 2) * (Math.PI / 180);
  return { w: (b.east - b.west) * 111.32 * Math.cos(mid), h: (b.north - b.south) * 110.57 };
}

/* osm: Overpass JSON ({ elements }). bbox as above. Returns the terrain type for each tile of a gw × gh grid,
   plus the real power plants found inside the area. */
function decodeOsmData(osm, bbox, gw, gh, opts = {}) {
  const S = opts.samples || 5, // samples per tile side
    W = gw * S,
    H = gh * S;
  const yN = mercY(bbox.north),
    yS = mercY(bbox.south);
  const toX = lon => ((lon - bbox.west) / (bbox.east - bbox.west)) * W;
  const toY = lat => ((yN - mercY(lat)) / (yN - yS)) * H;
  const cls = new Uint8Array(W * H), // 0 = nothing mapped here
    zone = new Uint8Array(W * H); // land use under the town: 1 = industrial, 2 = commercial or retail
  const put = (x, y, k, z) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = y * W + x;
    if (!cls[i] || OSM_RANK[k] > OSM_RANK[cls[i]]) cls[i] = k;
    if (z) zone[i] = z;
  };
  const els = (osm && osm.elements) || [];
  const coast = [],
    streets = new Float32Array(gw * gh),
    peaks = [],
    plants = [];
  const tileOf = (lat, lon) => {
    const x = Math.floor(toX(lon) / S),
      y = Math.floor(toY(lat) / S);
    return x >= 0 && y >= 0 && x < gw && y < gh ? { x, y } : null;
  };
  const line = (geom, k, thick) => {
    for (let j = 1; j < geom.length; j++) {
      const x0 = toX(geom[j - 1].lon),
        y0 = toY(geom[j - 1].lat),
        x1 = toX(geom[j].lon),
        y1 = toY(geom[j].lat);
      if (Math.max(x0, x1) < -2 || Math.min(x0, x1) > W + 2 || Math.max(y0, y1) < -2 || Math.min(y0, y1) > H + 2)
        continue;
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) + 1;
      for (let s = 0; s <= steps; s++) {
        const x = x0 + ((x1 - x0) * s) / steps,
          y = y0 + ((y1 - y0) * s) / steps;
        for (let dy = -thick; dy <= thick; dy++)
          for (let dx = -thick; dx <= thick; dx++) put(Math.floor(x + dx), Math.floor(y + dy), k);
      }
    }
  };
  // even-odd scanline fill over every ring of a way or multipolygon (outer and inner rings together)
  const fill = (rings, k, z) => {
    const segs = [];
    let ya = Infinity,
      yb = -Infinity;
    for (const g of rings)
      for (let j = 1; j <= g.length; j++) {
        // j === g.length closes the ring (a zero-length step when it is already closed)
        const a = [toX(g[j - 1].lon), toY(g[j - 1].lat)],
          b = [toX(g[j % g.length].lon), toY(g[j % g.length].lat)];
        if (a[1] === b[1]) continue;
        segs.push(a[1] < b[1] ? [a, b] : [b, a]);
        ya = Math.min(ya, a[1], b[1]);
        yb = Math.max(yb, a[1], b[1]);
      }
    for (let y = Math.max(0, Math.floor(ya)); y < Math.min(H, Math.ceil(yb)); y++) {
      const cy = y + 0.5,
        xs = [];
      for (const [a, b] of segs)
        if (cy >= a[1] && cy < b[1]) xs.push(a[0] + ((cy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      xs.sort((p, q) => p - q);
      for (let j = 0; j + 1 < xs.length; j += 2)
        for (let x = Math.max(0, Math.ceil(xs[j] - 0.5)); x < Math.min(W, Math.ceil(xs[j + 1] - 0.5)); x++)
          put(x, y, k, z);
    }
  };
  const same = (p, q) => p.lat === q.lat && p.lon === q.lon;
  // Overpass leaves gaps (null) where a shape runs outside the area it was asked about: skip them
  const pts = g => (Array.isArray(g) ? g.filter(p => p && isFinite(p.lat) && isFinite(p.lon)) : null);
  // a multipolygon arrives as loose member ways: join them end to end into rings. Pieces cut short at the
  // frame edge can't be joined, so whatever is left of a ring is closed with a straight line
  const rings = parts => {
    const left = parts.filter(g => g.length > 1).map(g => g.slice()),
      out = [];
    while (left.length) {
      const r = left.shift();
      while (!same(r[0], r[r.length - 1])) {
        const end = r[r.length - 1];
        let k = left.findIndex(g => same(g[0], end));
        if (k >= 0) {
          r.push(...left.splice(k, 1)[0].slice(1));
          continue;
        }
        k = left.findIndex(g => same(g[g.length - 1], end));
        if (k >= 0) {
          r.push(...left.splice(k, 1)[0].reverse().slice(1));
          continue;
        }
        break;
      }
      out.push(r);
    }
    return out;
  };
  for (const e of els) {
    const t = e.tags || {};
    if (e.geometry) e.geometry = pts(e.geometry);
    if (e.members) for (const m of e.members) if (m.geometry) m.geometry = pts(m.geometry);
    if (t.power === 'plant' && (e.center || e.type === 'node')) {
      const lat = e.center ? e.center.lat : e.lat,
        lon = e.center ? e.center.lon : e.lon,
        at = tileOf(lat, lon);
      if (at) {
        const mw = parseFloat(String(t['plant:output:electricity'] || '').replace(',', '.'));
        plants.push({
          name: t.name || t['name:en'] || '',
          source: (t['plant:source'] || t['generator:source'] || 'unknown').split(';')[0],
          mw: /MW/i.test(t['plant:output:electricity'] || '') && isFinite(mw) ? mw : null,
          lat,
          lon,
          ...at
        });
      }
      continue;
    }
    if (e.type === 'node' && (t.natural === 'peak' || t.natural === 'volcano')) {
      const at = tileOf(e.lat, e.lon),
        ele = parseFloat(t.ele);
      if (at && isFinite(ele)) peaks.push({ ...at, ele, volcano: t.natural === 'volcano' });
      continue;
    }
    if (t.highway && e.center) {
      const at = tileOf(e.center.lat, e.center.lon);
      if (at) streets[at.y * gw + at.x]++;
      continue;
    }
    if (t.natural === 'coastline' && e.geometry) {
      coast.push(e.geometry.map(p => [toX(p.lon), toY(p.lat)]));
      continue;
    }
    const k = classifyOsmTags(t);
    if (!k) continue;
    const z = t.landuse === 'industrial' ? 1 : ['commercial', 'retail'].includes(t.landuse) ? 2 : 0;
    if (e.type === 'way' && e.geometry && e.geometry.length > 1) {
      // rivers and canals are lines; everything else asked for is an area, even when the frame edge cut
      // its outline open (a big forest or town reaching past the frame still has to be filled)
      if (t.waterway === 'river' || t.waterway === 'canal') line(e.geometry, k, t.waterway === 'river' ? 1 : 0);
      else if (e.geometry.length > 2) fill([e.geometry], k, z);
      else line(e.geometry, k, 0);
    } else if (e.type === 'relation' && e.members)
      fill(
        rings(e.members.filter(m => m.type === 'way' && m.geometry && m.role !== 'subarea').map(m => m.geometry)),
        k,
        z
      );
  }
  // the sea: OpenStreetMap coastlines keep the land on the left and the water on the right,
  // so an unmapped spot is sea when it lies on the right of the nearest piece of coastline
  if (coast.length) {
    const segs = [];
    for (const g of coast)
      for (let j = 1; j < g.length; j++) {
        const a = g[j - 1],
          b = g[j];
        // long coastlines run far past the area: keep only the pieces anywhere near it
        if (
          Math.max(a[0], b[0]) < -W ||
          Math.min(a[0], b[0]) > 2 * W ||
          Math.max(a[1], b[1]) < -H ||
          Math.min(a[1], b[1]) > 2 * H
        )
          continue;
        segs.push([a, b]);
      }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (cls[i]) continue; // anything mapped as an area already has its answer
        const px = x + 0.5,
          py = y + 0.5;
        let best = Infinity,
          side = 0;
        for (const [a, b] of segs) {
          const dx = b[0] - a[0],
            dy = b[1] - a[1],
            len = dx * dx + dy * dy || 1e-9,
            u = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len)),
            qx = a[0] + u * dx - px,
            qy = a[1] + u * dy - py,
            d = qx * qx + qy * qy;
          // ties (at a shared corner) go to the segment the point lies more squarely beside
          const cross = dx * (py - a[1]) - dy * (px - a[0]);
          if (d < best - 1e-9 || (Math.abs(d - best) <= 1e-9 && Math.abs(cross) / Math.sqrt(len) > Math.abs(side))) {
            best = d;
            side = cross / Math.sqrt(len);
          }
        }
        // screen y points down, so "right of the direction of travel" has a positive cross product
        if (side > 0) cls[i] = PX.WATER;
      }
  }
  // tiles vote, as in the picture import
  const size = bboxSizeKm(bbox),
    tileKm2 = (size.w / gw) * (size.h / gh);
  const kind = [],
    wet = [],
    zoned = [];
  for (let ty = 0; ty < gh; ty++)
    for (let tx = 0; tx < gw; tx++) {
      const c = [0, 0, 0, 0, 0, 0, 0],
        zc = [0, 0, 0];
      for (let y = ty * S; y < (ty + 1) * S; y++)
        for (let x = tx * S; x < (tx + 1) * S; x++) c[cls[y * W + x] || PX.LAND]++;
      const n = S * S,
        f = k => c[k] / n,
        dense = streets[ty * gw + tx] / Math.max(0.01, tileKm2); // street pieces per km²
      for (let y = ty * S; y < (ty + 1) * S; y++) for (let x = tx * S; x < (tx + 1) * S; x++) zc[zone[y * W + x]]++;
      zoned.push(zc[1] >= S * S * 0.3 ? 'industrial' : zc[2] >= S * S * 0.3 ? 'commercial' : null);
      wet.push(f(PX.WATER));
      if (f(PX.WATER) >= 0.42) kind.push('water');
      else if (f(PX.WATER) >= 0.18) kind.push('wet');
      else if (f(PX.BUILD) >= 0.33 || (dense >= 30 && f(PX.GREEN) < 0.5)) kind.push('urban');
      else if (f(PX.GREEN) >= 0.38) kind.push('forest');
      else if (f(PX.SAND) >= 0.38) kind.push('desert');
      else if (f(PX.WATER) >= 0.1) kind.push('wet');
      else kind.push('plains');
    }
  const { types } = tidyKinds(kind, wet, gw, gh);
  // where OpenStreetMap maps industry or shops, use that instead of the guess from the town's shape
  if (zoned.some(z => z === 'industrial'))
    types.forEach((t, i) => {
      if (t === 'industrial' && !zoned[i]) types[i] = 'residential';
    });
  types.forEach((t, i) => {
    if (zoned[i] && ['residential', 'commercial', 'industrial'].includes(t)) types[i] = zoned[i];
  });
  // OpenStreetMap knows heights where the picture can't: summits become hills or mountains
  const N8 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1]
  ];
  const raise = (i, ty) => {
    if (['plains', 'forest', 'desert'].includes(types[i]) || (ty === 'mountain' && types[i] === 'hills')) types[i] = ty;
  };
  for (const p of peaks.sort((a, b) => a.ele - b.ele)) {
    const i = p.y * gw + p.x;
    if (p.ele >= 1200) {
      raise(i, 'mountain');
      for (const [dx, dy] of N8) {
        const x = p.x + dx,
          y = p.y + dy;
        if (x >= 0 && y >= 0 && x < gw && y < gh) raise(y * gw + x, 'hills');
      }
    } else if (p.ele >= 250) raise(i, 'hills');
  }
  // geothermal and volcanic spots become geothermal vents
  for (const v of [...peaks.filter(p => p.volcano), ...plants.filter(p => p.source === 'geothermal')]) {
    const i = v.y * gw + v.x;
    if (!['residential', 'commercial', 'industrial', 'shallow', 'deep', 'lake', 'river'].includes(types[i]))
      types[i] = 'hotspot';
  }
  const count = {};
  types.forEach(t => (count[t] = (count[t] || 0) + 1));
  const mapped = cls.reduce((a, k) => a + (k ? 1 : 0), 0) / (W * H);
  return { types, count, plants, peaks: peaks.length, coast: coast.length > 0, mappedShare: mapped, sizeKm: size };
}

if (typeof module !== 'undefined')
  module.exports = {
    decodeMapImage,
    decodeOsmData,
    overpassQuery,
    classifyOsmTags,
    bboxSizeKm,
    tidyKinds,
    classifyMapPixel,
    classifySatPixel,
    PX
  };
