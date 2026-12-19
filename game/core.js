/* ENERGIA game interface: shared state and small helpers.
 *
 * The interface is split over the files in game/, loaded in order by index.html after data.js, engine.js,
 * sprites.js and mapimport.js. They share one global scope, so a later file can use anything defined earlier.
 *   core.js      the game state S, formatting, saved settings, sound and small helpers
 *   map.js       the map canvas: terrain and overlay caches, and frame(), which redraws it every animation frame
 *   effects.js   map animations (weather, dust, sparks, birds), the day banner, confetti and weather icons
 *   life.js      cars, people and animals on the map, scaled by the Quality slider
 *   build.js     the producer tray, drag and drop, keyboard building, the tooltip, and building or selling
 *   panels.js    the projection and the side panels: header meters, stats, chart, forecast and goals
 *   day.js       running a day, the day report, the end of the game and achievements
 *   volta.js     Volta, the rule-based grid companion
 *   academy.js   the Energy Academy
 *   minigames.js the Power Arcade: seven short energy minigames with medals
 *   tutorial.js  the guided tutorial
 *   firstday.js  Volta's short first-day guide for new players
 *   editor.js    the Sandbox map editor
 *   import.js    importing a real place from OpenStreetMap, or a picture of a map
 *   main.js      save and resume, starting a game, the title screen, menus and keyboard shortcuts
 *
 * All game state lives in the single object S. Each change calls update(), which re-projects the day and
 * redraws the panels; the map itself is redrawn every animation frame by frame().
 */
'use strict';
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
const pct1 = v => (v * 100).toFixed(1) + '%';
const hh = h => String(Math.floor(h) % 24).padStart(2, '0') + ':00';
const store = {
  // JSON values fall back to `fallback` when missing or unreadable
  json(k, fallback) {
    try {
      return JSON.parse(this.get(k)) ?? fallback;
    } catch (e) {
      return fallback;
    }
  },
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
// performance on phones and slow laptops:
// - qualityCap lowers the map's pixel density if frames keep running slow
// - placeCache keeps the green "you can build here" tiles so they aren't recomputed every frame
// - the map stops redrawing while it is scrolled out of view or covered by a full-screen panel
let qualityCap = 2,
  cacheGen = 0,
  placeCache = null,
  placeSig = '',
  mapVisible = true,
  coveredDrawn = false,
  perfN = 0,
  perfSum = 0,
  lastDraw = 0;
// map quality, set by the Quality slider beside the map overlays: 0 Still, 1 Low, 2 Medium, 3 High.
// Until the player moves the slider it is "auto": phones and small laptops start on Medium, and the game
// steps down a level if frames keep running slow. Reduced motion always wins and keeps the map still.
const FXQ_NAMES = ['Still', 'Low', 'Medium', 'High'];
const FXQ_HINT = [
  'A calm, still map. Best for slow devices or if motion bothers you.',
  'Turbines, smoke, power flow and a few cars, at lower resolution. Good for older phones.',
  'Adds weather, water sparkle, solar glints, plant details, people and grazing animals.',
  'Everything: busy streets, crowds, bigger herds, boats, geysers, sparks and denser rain.'
];
const fxStored = store.get('energia-fx');
let fxAuto = fxStored === null || fxStored === undefined || fxStored === '',
  fxQ = fxAuto
    ? matchMedia('(pointer: coarse)').matches || innerWidth <= 700 || (navigator.hardwareConcurrency || 8) <= 4
      ? 2
      : 3
    : Math.max(0, Math.min(3, +fxStored || 0));
// the level the map actually draws at this frame
const fxLevel = () => (RM.matches ? 0 : fxQ);

/* ---------- sound (WebAudio, no files) ---------- */
let actx = null,
  soundOn = store.get('energia-sound') !== 'off';
function sfx(kind) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    // [frequency Hz, seconds] pairs, played one after another
    const notes =
      {
        build: [520, 0.06, 780, 0.09],
        sell: [440, 0.06, 300, 0.1],
        error: [180, 0.14],
        dayEnd: [523, 0.1, 659, 0.1, 784, 0.18],
        blackout: [110, 0.25],
        win: [523, 0.12, 659, 0.12, 784, 0.12, 1046, 0.3],
        lose: [392, 0.18, 330, 0.18, 262, 0.35],
        event: [880, 0.08, 660, 0.08, 880, 0.12],
        tick: [700, 0.04],
        coin: [988, 0.06, 1319, 0.12]
      }[kind] || [];
    let t = actx.currentTime;
    for (let i = 0; i < notes.length; i += 2) {
      const f = notes[i],
        d = notes[i + 1],
        o = actx.createOscillator(),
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

/* ---------- Quality slider ---------- */
function setFxQ(level, manual) {
  fxQ = Math.max(0, Math.min(3, level | 0));
  if (manual) {
    fxAuto = false;
    store.set('energia-fx', String(fxQ));
  }
  syncFxUI();
  resize(); // Low and Still also draw the map at 1x
}
function syncFxUI() {
  const el = $('fxRange');
  if (!el) return;
  const rm = RM.matches;
  el.value = rm ? 0 : fxQ;
  el.disabled = rm;
  const name = rm ? 'Still' : FXQ_NAMES[fxQ];
  $('fxVal').textContent = name + (fxAuto && !rm ? ' · auto' : '');
  el.setAttribute('aria-valuetext', name);
  $('fxCtl').title = rm
    ? 'Your device is set to reduce motion, so the map stays still. Change that setting to bring the map to life.'
    : FXQ_HINT[fxQ] + (fxAuto ? ' Set automatically for this device: move the slider to choose yourself.' : '');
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
const capLabel = d => (d.kind === 'storage' ? d.store + ' MWh' : d.cap + ' MW');
const weather = id => WEATHER.find(w => w.id === id);
const eventOn = day => S.city.events.find(e => e.day === day);
// you lose below these (except in Sandbox)
const minApproval = () => (S.ultra ? 25 : S.hard ? 20 : 15);
const minFunds = () => (S.ultra ? -50 : S.hard ? -100 : -150);
// replay a CSS animation by taking its class off and putting it back after a reflow
function restartAnim(el, cls, all = [cls]) {
  el.classList.remove(...all);
  void el.offsetWidth;
  el.classList.add(cls);
}
// MWh each unit delivered over a simulated day, by building id
function unitMWh(r) {
  const m = {};
  for (const h of r.hours) for (const x of h.snap) m[x.id] = (m[x.id] || 0) + Math.max(0, x.now);
  return m;
}
