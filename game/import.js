/* ENERGIA: Sandbox map import, from OpenStreetMap or from a picture of a map (decoded by mapimport.js). */
'use strict';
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
  const view = store.json('energia-osm-view', null);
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
/* shared by both importers: a small picture of the decoded map, tile counts, and switching to it */
function mapPreview(types) {
  const prev = document.createElement('canvas');
  prev.width = MAP_W * 10;
  prev.height = MAP_H * 10;
  const pg = prev.getContext('2d');
  types.forEach((t, i) => {
    pg.fillStyle = t === 'plains' ? CLIMATES[S.city.climate].plains : TERRAIN_COL[t];
    pg.fillRect((i % MAP_W) * 10, Math.floor(i / MAP_W) * 10, 10, 10);
  });
  return prev;
}
function showCanvas(id, src) {
  const c = $(id);
  c.width = src.width;
  c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
}
function tileCounts(res) {
  const n = k => res.count[k] || 0,
    cityN = n('residential') + n('commercial') + n('industrial'),
    waterN = n('deep') + n('shallow') + n('lake') + n('river'),
    sand = n('desert') + n('beach');
  // "Found 12 water tiles (3 river), 40 forest or park, 30 city, 5 sand and 200 open land."
  const found = (coast, extra = '') =>
    `Found <b>${waterN}</b> water tiles${n('river') ? ` (${n('river')} river)` : ''}${coast ? ' along the coast' : ''}, <b>${n('forest')}</b> forest or park, <b>${cityN}</b> city${sand ? `, <b>${sand}</b> sand` : ''}${extra} and <b>${n('plains')}</b> open land.`;
  return { n, cityN, waterN, found };
}
function useImportedMap(types, message) {
  closeModal();
  setLayer('none');
  applyTypes(types);
  if (!S.editing) setEditing(true);
  say(message);
}
function showOsmPreview(res) {
  const prev = mapPreview(res.types),
    pg = prev.getContext('2d');
  for (const p of res.plants) {
    pg.beginPath();
    pg.arc(p.x * 10 + 5, p.y * 10 + 5, 4, 0, Math.PI * 2);
    pg.fillStyle = SOURCE_COL[p.source] || '#ffffff';
    pg.fill();
    pg.lineWidth = 1.5;
    pg.strokeStyle = '#111';
    pg.stroke();
  }
  const { n, cityN, waterN, found } = tileCounts(res),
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
    <div><p>${found(res.coast, hillN ? `, <b>${hillN}</b> hills or mountains` : '')}</p>
    ${res.plants.length ? `<p><b>${res.plants.length} real power plant${res.plants.length > 1 ? 's' : ''}</b> in this area${res.plants.length > 8 ? ' (the biggest 8)' : ''}:</p><ul class="osmplants">${plants}</ul>` : '<p>OpenStreetMap lists no power plants in this area.</p>'}
    ${res.mappedShare < 0.15 ? '<p style="color:var(--muted);font-size:14px">Not much land use is mapped here, so most of it came out as open land. Touch it up with the brushes.</p>' : ''}</div></div>
    <p style="color:var(--muted);font-size:14px">Heights come only from mapped summits, so check the hills. Using this map removes everything you have built. Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.</p>
    <div class="btns"><button class="btn" id="impBack">Pick another area</button><button class="btn primary" id="impYes">Use this map</button></div>`);
  showCanvas('impMap', prev);
  $('impBack').onclick = openOsmImport;
  $('impYes').onclick = () => {
    const real = res.plants.length
      ? ` In real life this area is powered by ${res.plants.length} plant${res.plants.length > 1 ? 's' : ''} on OpenStreetMap, mostly <b>${esc(
          Object.entries(res.plants.reduce((a, p) => ((a[p.source] = (a[p.source] || 0) + (p.mw || 1)), a), {})).sort(
            (x, y) => y[1] - x[1]
          )[0][0]
        )}</b>. Can you build a cleaner grid?`
      : '';
    useImportedMap(
      res.types,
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
  const { n, cityN, waterN, found } = tileCounts(res);
  modal(`<h2>Import a map from a screenshot</h2>
    <p>I read this as a <b>${res.satellite ? 'satellite' : 'map'} view</b>. Areas shaded red were treated as the map’s interface (search bar, buttons, panels and the bottom strip) and ignored, along with text labels and pins. Only the part inside the orange frame is used, to match the shape of the game map.</p>
    <div class="imprev"><figure><canvas id="impShot"></canvas><figcaption>Your screenshot</figcaption></figure><figure><canvas id="impMap"></canvas><figcaption>Your new map</figcaption></figure></div>
    <p>${found(false)} ${Math.round(res.interfaceShare * 100)}% of the picture was interface.</p>
    <p style="color:var(--muted);font-size:14px">Screenshots don’t show height, so hills, mountains and geothermal vents are not detected. Paint them on afterwards. Using this map removes everything you have built.</p>
    <div class="btns"><button class="btn" id="impNo">Cancel</button><button class="btn primary" id="impYes">Use this map</button></div>`);
  showCanvas('impShot', shot);
  showCanvas('impMap', mapPreview(res.types)); // preview 2: the map it becomes
  $('impNo').onclick = closeModal;
  $('impYes').onclick = () =>
    useImportedMap(
      res.types,
      `<p><b>Map imported.</b> ${cityN} city tiles, ${waterN} water tiles and ${n('forest')} forest tiles. Check it against your screenshot and fix anything I got wrong with the brushes. Hills, mountains and vents need painting by hand.</p>`
    );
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
