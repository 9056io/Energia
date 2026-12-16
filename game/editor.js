/* ENERGIA: the Sandbox map editor. */
'use strict';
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
  if (on && VIEW.three) setView(false); // the map editor paints on the 2D map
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
          v = clamp((n[key] || 0) + (m[2] === '+' ? 0.08 : -0.08), -0.45, 0.45);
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
      t.e = clamp(TYPE_ELEV[t.type]);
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
  say('<p>Blank map ready: open plains with a small town in the middle. Paint whatever world you like around it.</p>');
};
