/* ENERGIA: save and resume, starting a game, the title screen, menus and keyboard shortcuts. Loaded last. */
'use strict';
/* ---------- save & resume (this browser only) ---------- */
// the parts of each day's result kept in the save game
const KEEP = (
  'day demand served gen cleanMWh air revenue fuel upkeep carbon penalty curtailed lossMWh co2 ' +
  'reliability cleanShare weather unmet net dA peakUnmetHour unitMWh waterML spentKg disperse derated tier trips points'
).split(' ');
function saveGame() {
  if (!S.playing || S.over || S.running) return;
  const data = {
    v: 1,
    seed: S.city.seed,
    size: S.size !== 'normal' ? S.size : undefined,
    mode: S.mode,
    endless: !!S.endless,
    hard: !!S.hard,
    ultra: S.ultra ? true : undefined,
    cheat: !!S.cheat,
    sandbox: !!S.sandbox,
    map: S.sandbox && S.edited ? encodeMap() : undefined,
    climate: S.sandbox && S.edited ? S.city.climate : undefined,
    forecast: S.sandbox ? S.city.forecast.slice(0, S.day + 1) : undefined,
    score: S.score || 0,
    day: S.day,
    funds: S.funds,
    approval: S.approval,
    builds: S.b.map(b => ({
      key: b.key,
      x: b.x,
      y: b.y,
      builtDay: b.builtDay,
      online: b.online,
      soc: b.soc,
      paid: b.paid
    })),
    results: S.results.map(r => Object.fromEntries(KEEP.map(k => [k, r[k]])))
  };
  store.set('energia-save', JSON.stringify(data));
}
function loadSave() {
  const d = store.json('energia-save', null);
  return d && d.v === 1 ? d : null;
}
function resumeGame(d) {
  newGame(d.mode, d.seed, !!d.endless, !!d.hard, !!d.cheat, !!d.sandbox, d.size, !!d.ultra);
  if (d.climate && CLIMATES[d.climate]) S.city.climate = d.climate;
  if (d.map) decodeMap(d.map);
  if (d.forecast) d.forecast.forEach((w, i) => (S.city.forecast[i] = w));
  log.innerHTML = '';
  for (const x of d.builds) {
    const t = tileAt(S.city, x.x, x.y);
    if (!t || t.b) continue;
    addBuilding(x.key, t, { soc: x.soc, online: x.online, builtDay: x.builtDay, paid: x.paid, t0: 0 });
    firstBuilds.add(x.key);
  }
  S.day = d.day;
  S.funds = d.funds;
  S.approval = d.approval;
  S.results = d.results || [];
  S.score = d.score || 0;
  S.playing = true;
  update();
  say(
    `<p>Welcome back to <b>${esc(S.city.name)}</b>. It’s day ${S.day}${S.endless ? (S.sandbox ? ' of a sandbox game' : S.ultra ? ' of an Ultra run' : S.hard ? ' of a Meltdown run' : ' of an endless run') : ' of ' + S.city.days}, and you have ${fundsText()}.</p>`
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
  b.textContent = `Continue: day ${d.day}${d.endless ? '' : ' of 10'}, ${modeName(d)} Mode, city code ${d.seed}${sizeNote(d.size)}${d.cheat ? ' (cheat)' : ''}`;
  b.onclick = () => {
    $('title').hidden = true;
    resumeGame(d);
  };
}

/* ---------- game setup ---------- */
function newGame(
  mode,
  seed,
  endless = false,
  hard = false,
  cheat = false,
  sandbox = false,
  size = 'normal',
  ultra = false
) {
  if (ultra) hard = true;
  if (hard || sandbox) ((endless = true), (mode = 'advanced'));
  S.size = MAP_SIZES[size] ? size : 'normal';
  S.sandbox = sandbox;
  S.edited = false;
  if (S.editing) setEditing(false);
  S.mode = mode;
  S.endless = endless;
  S.hard = hard;
  S.ultra = ultra;
  S.cheat = cheat;
  S.score = 0;
  seed = seed || Math.floor(Math.random() * 90000) + 10000;
  S.playing = false;
  S.city = generateCity(seed, mode, endless, hard, S.size, ultra);
  VIEW.rot = 0;
  isoResetView();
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
  else if (ultra)
    say(
      `<p>Hi, I’m <b>Volta</b>. Welcome to <b>${esc(S.city.name)}</b>, and to <b>Ultra Mode</b>. This is Meltdown with every dial turned up again, so expect to lose. You start with just ${money(S.funds)}, an ${S.city.cleanTarget}% clean target and no day limit.</p><ul><li>The <b>threat level starts at II</b> and rises every <b>four</b> days. Demand grows faster than in Meltdown.</li><li><b>A city event every day or two</b>, the first on day 2. On top of the Meltdown disasters come four Ultra ones: <b>volcanic ash</b> that dims solar, a three-day <b>wind drought</b>, <b>sagging power lines</b> that double line losses, and a <b>clean-air order</b> that shuts coal and biomass for a day.</li><li><b>The forecast can be wrong.</b> About one day in three, the weather turns out worse than promised.</li><li><b>Prices climb.</b> New plants cost 8% more for every threat level, and fuel 15% more. Build early.</li><li><b>Blackout fines are higher</b> and the public barely rewards a perfect day. You lose below 25% approval or $−50M.</li></ul><p>Build spare capacity from day 1. Press <b>Analyse the city</b> to start.</p>`
    );
  else if (hard)
    say(
      `<p>Hi, I’m <b>Volta</b>. Welcome to <b>${esc(S.city.name)}</b>, and to <b>Meltdown Mode</b>. This is the big test in ENERGIA, and only Ultra Mode is harder. You start with only ${money(S.funds)}, a ${S.city.cleanTarget}% clean target and no day limit.</p><ul><li>The <b>threat level</b> rises every five days: demand grows faster, the carbon charge climbs and events come every two or three days.</li><li><b>Plants break down</b> without warning, and older plants fail more often. Keep enough spare capacity to lose your biggest plant.</li><li>New disasters: <b>fuel embargoes, cyberattacks on batteries, heat domes and superstorms</b>.</li><li>The public is less forgiving: you lose below 20% approval or $−100M.</li></ul><p>Every day earns points, more at higher threat levels and for clean, reliable days. Press <b>Analyse the city</b> to start.</p>`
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
/* ---------- map size: Normal, Large or Huge, picked on the title screen before a mode ---------- */
// Normal is always the default when the game loads, so a shared city code means the same city for everyone
let pickedSize = 'normal';
const SIZE_HINT = {
  normal: 'The classic map. Best on phones and for comparing grades with friends.',
  large: 'More land and a bigger city with about 1.6× the homes, so demand, income and starting money grow to match.',
  huge: 'The biggest world: about 2.3× the homes, demand, income and starting money. Best on a laptop or tablet.'
};
function pickSize(size) {
  pickedSize = MAP_SIZES[size] ? size : 'normal';
  document.querySelectorAll('#sizeRow [data-size]').forEach(b => {
    const on = b.dataset.size === pickedSize;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on);
  });
  $('sizeHint').textContent = SIZE_HINT[pickedSize];
}
$('sizeRow').addEventListener('click', e => {
  const b = e.target.closest('[data-size]');
  if (b) pickSize(b.dataset.size);
});
pickSize('normal');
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
        ultra = b.dataset.mode === 'ultra',
        hard = ultra || b.dataset.mode === 'meltdown',
        endless = hard || sandbox || b.dataset.mode === 'endless',
        mode = endless ? 'advanced' : b.dataset.mode;
      $('title').hidden = true;
      newGame(mode, seed, endless, hard, !!cheat, sandbox, pickedSize, ultra);
      if (cheat)
        say(
          `<p><b>Cheat code accepted: you start with ${money(CHEAT_FUNDS)}.</b> After that money works as normal: building, upkeep, fuel and fines all come out of it. Everything else is unchanged, including scores and achievements.</p>`
        );
      S.playing = true;
      saveGame();
      // Volta's short first-day guide (the full screen tour stays in Menu › Tutorial) starts by itself in every new
      // Basic Mode game, since Basic is the learning mode. Games started from a typed city code are replays (and the
      // live demo), so they only get it like the other modes do: for new players until they finish or skip it.
      // Advanced games open the Academy first, and the guide follows when it closes.
      const academy =
        mode === 'advanced' && !sandbox && (!endless || !acDone().length) ? () => openAcademy(0, true) : null;
      const basicGuide = b.dataset.mode === 'basic' && !seed;
      const guide =
        basicGuide || (!store.get('energia-firstday') && !store.get('energia-coach')) ? () => startFirstDay() : null;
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
const MODE_ORDER = ['basic', 'advanced', 'endless', 'meltdown', 'ultra'];
const playedModes = () => store.json('energia-played', []);
const modeKey = () =>
  S.sandbox ? 'sandbox' : S.ultra ? 'ultra' : S.hard ? 'meltdown' : S.endless ? 'endless' : S.mode;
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
    mb = +(store.get('energia-meltdown-best') || 0),
    ub = +(store.get('energia-ultra-best') || 0);
  $('endlessBest').textContent = eb ? `Your best: ${eb} days` : '';
  $('meltdownBest').textContent = mb ? `High score: ${fmt(mb)}` : '';
  $('ultraBest').textContent = ub ? `High score: ${fmt(ub)}` : '';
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
$('fxRange').oninput = e => setFxQ(+e.target.value, true);
if (RM.addEventListener) RM.addEventListener('change', () => setFxQ(fxQ));
syncFxUI();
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
// "More" buttons that fold extra stats or Volta buttons in and out
for (const [btn, box, more, less] of [
  ['statsMore', 'stats', 'More stats', 'Fewer stats'],
  ['quickMore', 'quick', 'More…', 'Less']
])
  $(btn).onclick = () => {
    const open = $(box).classList.toggle('open');
    $(btn).textContent = open ? less : more;
    $(btn).setAttribute('aria-expanded', String(open));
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
<p><b>Recommended order:</b> play <b>Basic</b> first to learn the loop, then <b>Advanced</b> for all ten producers, then <b>Endless</b> to see how long you can last, then <b>Meltdown</b>, and finally <b>Ultra</b>, the hardest test. Every mode is always open, and the title screen marks the one to try next.</p>
<p><b>Sandbox Mode</b> is free play outside that order: unlimited money, every producer, no losing, no day limit and a menu to pick today’s weather. Press <b>Edit map</b> to paint your own terrain, water, towns and sun or wind zones, or import a real place from OpenStreetMap: search for a town, frame it, and its coastline, water, parks, streets, summits and real power plants become your map. You can touch up the result with the brushes. Use it to test ideas. Sandbox games don’t count towards best scores or achievements.</p>
<p>Win by keeping reliability above 97%, reaching the clean-energy target and keeping the public on side for ten days. In Endless Mode there is no finish line: survive as many days as you can, then retire to see your score. Meltdown Mode is Endless with a rising threat level, random plant breakdowns, harsher events, less money and a points score. Ultra Mode is the hardest: Meltdown with the threat starting higher and rising faster, a disaster every day or two (including ash clouds, wind droughts, sagging lines and clean-air orders), forecasts that can be wrong, build and fuel prices that climb with the threat, even less money and a public that loses patience at 25% approval. Tap any building to sell it, with a full refund on the day it was built.</p>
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
    // Esc acts like the window's own close button, so a day report still moves on to planning the next day
    else if (!$('modal').hidden) {
      const close = $('mOk') || $('mStay');
      if (close) close.click();
      else closeModal();
    } else {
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
// stop drawing the map while it is scrolled off screen (phones scroll down to the chart and Volta)
if ('IntersectionObserver' in window)
  new IntersectionObserver(es => (mapVisible = es[es.length - 1].isIntersecting)).observe(wrap);
document.querySelector('.volta').id = 'volta-card';
document.querySelector('.runcard').id = 'run-card';

// a city behind the title screen
newGame('basic', Math.floor(Math.random() * 90000) + 10000);
log.innerHTML = '';
requestAnimationFrame(frame);
window.__E = { S, bestSites }; // read-only hook used by the automated browser tests
