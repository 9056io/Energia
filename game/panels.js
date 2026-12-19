/* ENERGIA: the projection for the day ahead and the panels that show it. */
'use strict';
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
// works on the game state S or on a saved game, which use the same field names
// ", Large map" after a city code, so a shared code names the right map (nothing for Normal)
const sizeNote = size => (size && size !== 'normal' && MAP_SIZES[size] ? `, ${MAP_SIZES[size].label} map` : '');
const modeName = (g = S) =>
  g.sandbox
    ? 'Sandbox'
    : g.ultra
      ? 'Ultra'
      : g.hard
        ? 'Meltdown'
        : g.endless
          ? 'Endless'
          : g.mode === 'advanced'
            ? 'Advanced'
            : 'Basic';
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
    const ev = eventOn(S.day);
    tag = S.hard ? `Day ${S.day} · Threat ${ROMAN[threatTier(S.city, S.day)]}` : `Day ${S.day}`;
    txt = ev
      ? `${ev.title}. ${ev.text}`
      : S.hard && p.reliability >= 0.97 && S.projN1 && S.projN1.reliability < 0.97
        ? `Projection ${pct1(p.reliability)}, but if your ${TECH[S.projN1.big.key].short.toLowerCase()} breaks down it drops to ${pct1(S.projN1.reliability)}. Build some spare capacity.`
        : p.reliability < 0.97
          ? `Demand grew. The projection is ${pct1(p.reliability)} reliable: build more before you run the day.`
          : `Projection: ${pct1(p.reliability)} reliable, ${pct(p.cleanShare)} clean. Improve it, or run the day.`;
  }
  const html = `<b>${esc(tag)}</b><span>${esc(txt)}</span>`;
  if (el.innerHTML === html) return;
  el.innerHTML = html;
  restartAnim(el, 'fresh'); // replay the fade only when the step text actually changes
}
function update() {
  extendCity(S.city, S.day + 14);
  $('retireBtn').hidden = !(S.endless && !S.over && S.results.length > 0);
  setTimeout(saveGame, 0);
  if ($('starterBtn')) $('starterBtn').hidden = !(S.day === 1 && !S.b.length);
  project();
  setTimeout(nextStep, 0);
  setTimeout(fdSync, 0);
  // how hard each burning plant runs today, for the smog drawn on the map
  const mwh = unitMWh(S.proj);
  S.smog = new Map(S.b.filter(b => TECH[b.key].air).map(b => [b.id, (mwh[b.id] || 0) / 24 / TECH[b.key].cap]));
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
    `${C.label} · ${fmt(c.pop / 1000)}k people · ${c.coast === 'none' ? 'Inland, lake' : 'Coastal'}${c.volcanic ? ' · Volcanic' : ''} · ${modeName()} · Code ${c.seed}${S.size && S.size !== 'normal' ? ' · ' + MAP_SIZES[S.size].label + ' map' : ''}${S.cheat ? ' · Cheat: MONEYBAGS' : ''}`;
  $('dayLbl').textContent = S.sandbox
    ? 'Sandbox day'
    : S.ultra
      ? 'Ultra day'
      : S.hard
        ? 'Meltdown day'
        : S.endless
          ? 'Endless day'
          : 'Day';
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
  $('apprBar').style.width = clamp(S.approval, 0, 100) + '%';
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
  if (flash && Math.round(v) !== Math.round(from)) restartAnim(el, v > from ? 'up' : 'down', ['up', 'down']);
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
// stacking order of the producers on the chart, from steady at the bottom to flexible on top
const SRC_ORDER = 'nuclear geothermal coal hydro wind offshore solar biomass gas battery'.split(' ');
function renderStats(r, proj) {
  const cap = S.b
    .filter(b => b.key !== 'battery' && b.online <= S.day)
    .reduce((s, b) => s + TECH[b.key].cap * (1 - b.loss), 0);
  const rel = r.reliability,
    cl = r.cleanShare;
  // the three numbers that matter most stay visible; the rest open with "More stats"
  $('stats').innerHTML = [
    ['Reliability', pct1(rel), rel >= 0.97 ? 'good' : rel < 0.9 ? 'bad' : ''],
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
      ([a, b, c], i) => `<div class="stat${i > 2 ? ' more' : ''}"><span>${a}</span><b class="${c || ''}">${b}</b></div>`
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
  // stack one coloured band per producer, then the red shortfall on top
  const band = (color, mw) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(X(0), Y(acc[0]));
    for (let h = 0; h < n; h++) g.lineTo(X(h), Y(acc[h] + mw(r.hours[h])));
    for (let h = n - 1; h >= 0; h--) g.lineTo(X(h), Y(acc[h]));
    g.closePath();
    g.fill();
    for (let h = 0; h < n; h++) acc[h] += mw(r.hours[h]);
  };
  for (const k of SRC_ORDER) if (r.bySource[k] > 0) band(TECH[k].color, x => x.out[k]);
  band('#d9473a', x => x.unmet);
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
    W = weather(w);
  $('forecast').innerHTML =
    `${weatherIcon(w)}<div><b>Day ${Math.min(S.day, S.city.days)} forecast: ${W.label}</b><p>${weatherAdvice[w]}</p></div>`;
  $('sky').innerHTML = `${weatherIcon(w)}<span>${W.label}</span>`;
  const first = S.endless ? Math.max(1, S.day - 2) : 1;
  $('strip').innerHTML = Array.from({ length: Math.min(10, S.city.days) }, (_, i) => {
    const d = first + i,
      w = S.city.forecast[d],
      ev = eventOn(d);
    return `<div class="${d === S.day && !S.over ? 'today' : d < S.day ? 'past' : ''} ${ev ? 'ev' : ''}" title="Day ${d}: ${weather(w).label}${ev ? ' · ' + ev.title : ''}">${weatherIcon(w)}<span>${d}</span></div>`;
  }).join('');
  const evToday = eventOn(S.day);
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
      ? `Then: ${weather(nxt).label}`
      : 'Final day';
}
function totals() {
  const r = S.results;
  if (!r.length) return { reliability: 0, clean: 0 };
  const sum = f => r.reduce((s, x) => s + f(x), 0);
  const dem = sum(x => x.demand),
    sv = sum(x => x.served),
    gen = sum(x => x.gen),
    cl = sum(x => x.cleanMWh),
    air = sum(x => x.air) / r.length,
    rev = sum(x => x.revenue),
    run = sum(x => x.fuel + x.upkeep + x.carbon),
    wasted = sum(x => x.curtailed + x.lossMWh),
    made = sum(x => x.gen + x.lossMWh),
    co2 = sum(x => x.co2),
    coalCo2 = sv * TECH.coal.co2;
  return {
    reliability: sv / dem,
    clean: gen ? cl / gen : 0,
    approval: S.approval,
    air,
    env: 0.5 * air + 0.5 * habitat(),
    afford: clamp(1 - run / Math.max(1, rev)),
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
      S.results.length ? pct1(t.reliability) : '—',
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
    ['Win the public', `Approval above ${minApproval()}%`, Math.round(S.approval) + '%', Math.min(1, S.approval / 80)]
  ];
  if (S.hard && S.projN1)
    items.push([
      'Survive a breakdown',
      `Biggest plant trips: still ≥ 97%`,
      pct1(S.projN1.reliability),
      Math.min(1, Math.max(0, (S.projN1.reliability - 0.8) / 0.17))
    ]);
  const met = items.filter(x => x[3] >= 0.999).length;
  $('goalSum').textContent = S.results.length || S.b.length ? `${met} of ${items.length} met` : `${items.length} goals`;
  $('objectives').innerHTML =
    `<p style="margin:0;font-size:13px;color:var(--muted)">Goals follow UN SDG 7: reliable, affordable, clean energy for all.</p>` +
    items
      .map(
        ([a, b, v, p]) =>
          `<div class="obj"><span><b>${a}</b> · ${b}</span><b>${v}</b><i><em style="width:${p * 100}%"></em></i></div>`
      )
      .join('');
}
