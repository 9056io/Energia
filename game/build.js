/* ENERGIA: the producer tray, drag and drop, keyboard building, the tile tooltip, and building or selling. */
'use strict';
/* ---------- tray ---------- */
function renderTray() {
  $('tray').innerHTML = techList()
    .map((k, i) => {
      const d = TECH[k];
      return `<button class="pcard" style="--i:${i}" data-k="${k}" title="${esc(d.blurb)}"><span class="sw" style="background:${d.color}"></span><canvas width="96" height="96"></canvas><b>${d.short}</b><small>${money(price(k))} · ${capLabel(d)}</small></button>`;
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
    c.classList.toggle('poor', none || !canPay(price(k)));
    const sm = c.querySelector('small');
    sm.textContent = none ? 'No site here' : `${money(price(k))} · ${capLabel(TECH[k])}`;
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
  if (VIEW.three) return isoPick(cx, cy);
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
        `<br>Habitat −${d.habitat}${d.air ? ` · <span class="no">Smoke ${d.air >= 0.5 ? 'heavy' : d.air >= 0.2 ? 'moderate' : 'light'}</span>` : ''}${key === 'hydro' ? ` · floods ${floodTiles(S.city, t).length} tiles` : ''}<br>Line loss ${pct(loss)} · Cost ${money(price(key))}${!canPay(price(key)) ? ' <span class="no">(not enough funds)</span>' : ''}`;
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
  if (S.drag || S.running || VIEW.pan?.moved || VIEW.pinch) return;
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
  if (isoSwallowClick() || S.running || S.over) return;
  const t = tileFromClient(e.clientX, e.clientY);
  if (!t) return;
  if (S.armed) {
    buildArmed(t);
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
    S.hover = tileAt(S.city, clamp(S.hover.x + mv[0], 0, MAP_W - 1), clamp(S.hover.y + mv[1], 0, MAP_H - 1));
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (S.armed) buildArmed(S.hover);
    else inspectTile(S.hover);
  } else return;
  const r = canvas.getBoundingClientRect();
  if (VIEW.three) showTip(S.hover, ...isoClientPos(S.hover));
  else showTip(S.hover, r.left + ((S.hover.x + 0.5) * r.width) / MAP_W, r.top + ((S.hover.y + 0.5) * r.height) / MAP_H);
});
canvas.addEventListener('focus', () => {
  if (!S.city) return;
  const best = S.armed && bestSites(S.armed, 1)[0];
  S.hover = best ? best.t : S.hover || S.city.center;
});

/* ---------- building ---------- */
// build the card the player is holding; let go of it once they can't afford another
function buildArmed(t) {
  if (place(S.armed, t) && !canPay(price(S.armed))) arm(S.armed);
}
// put a producer on tile t (no checks, no cost): shared by building and by loading a saved game
function addBuilding(key, t, props) {
  const b = { id: S.nextId++, key, x: t.x, y: t.y, q: siteQuality(key, t), loss: lossFactor(S.city, t), now: 0 };
  Object.assign(b, props, { link: nearestCity(t) });
  t.b = b;
  S.b.push(b);
  terrainDirty();
  if (key === 'hydro') {
    b.flood = floodTiles(S.city, t);
    b.flood.forEach(f => (f.flooded = b.id));
  }
  return b;
}
function place(key, t) {
  const c = canPlace(S.city, key, t),
    d = TECH[key],
    cost = price(key);
  if (!c.ok) {
    sfx('error');
    toastVolta(`${d.short} can’t go there: ${c.why.toLowerCase()}.`);
    return false;
  }
  if (!canPay(cost)) {
    toastVolta(
      `You need ${money(cost)} for a ${d.name.toLowerCase()} but have ${money(S.funds)}. Run a day to earn more, or sell something.`
    );
    return false;
  }
  const before = S.proj ? { rel: S.proj.reliability, clean: S.proj.cleanShare } : null;
  const b = addBuilding(key, t, {
    soc: key === 'battery' ? TECH.battery.store * 0.5 : 0,
    online: S.day + (S.mode === 'advanced' ? d.build || 0 : 0),
    builtDay: S.day,
    paid: cost,
    t0: performance.now()
  });
  if (!S.sandbox) S.funds -= cost;
  S.highlights = S.highlights.filter(h => h !== t);
  if (!S.quiet) onBuildComment(b, t);
  sfx('build');
  S.undo.push(b.id);
  update();
  if (!S.sandbox) floatText(t.x, t.y, '−' + money(cost), '#ffd0b8');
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
        `<p><b>Projection:</b> ${bits.join(', ')} → ${pct1(S.proj.reliability)} reliable, ${pct(S.proj.cleanShare)} clean.</p>`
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
  const paid = b.paid || TECH[b.key].cost,
    refund = b.builtDay === S.day ? paid : Math.round(paid * 0.4);
  sfx('sell');
  if (!S.sandbox) S.funds += refund;
  S.b = S.b.filter(x => x !== b);
  if (!RM.matches) ghosts.push({ key: b.key, x: b.x, y: b.y, t0: performance.now() });
  (b.flood || []).forEach(f => delete f.flooded);
  tileAt(S.city, b.x, b.y).b = null;
  terrainDirty();
  S.selected = null;
  closeInspect();
  toastVolta(
    `${TECH[b.key].name} removed. ${b.builtDay === S.day ? 'Built today, so you got a full refund' : 'Recovered ' + money(refund) + ' (40% resale)'}.`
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
    <div class="btns"><button class="btn danger" id="rmBtn">${b.builtDay === S.day ? 'Undo build (full refund)' : 'Sell for ' + money(Math.round((b.paid || TECH[b.key].cost) * 0.4))}</button><button class="btn" id="inClose">Close</button></div>`;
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
