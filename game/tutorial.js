/* ENERGIA: the guided tutorial. */
'use strict';
/* ---------- guided tutorial ----------
   Opens from the Tutorial button, How to play, or the first-day guide's "Full tour instead". (New players
   get the short first-day guide in firstday.js instead of this tour.) Each step spotlights one part
   of the screen. Steps with a `when` test only appear in the modes they apply to. */
const meterOf = id => $(id) && $(id).closest('.meter');
const TOUR = [
  {
    ch: 'Welcome',
    t: 'Welcome to ENERGIA',
    b: () => `<p>You are the energy planner for <b>${esc(S.city.name)}</b>. Your job is to build a power grid that keeps every light on, at a price people can afford, while doing as little harm to the air, the climate and nature as possible.</p>
    <p>Every game follows the same loop:</p>
    <ol><li><b>Plan.</b> Study the map and build power producers.</li><li><b>Check.</b> Watch the projection chart to see if tomorrow is covered.</li><li><b>Run.</b> Simulate 24 hours and watch your grid cope.</li><li><b>Review.</b> Read the day report, earn money and expand.</li></ol>
    <p><b>Recommended order:</b> Basic → Advanced → Endless → Meltdown → Ultra, with <b>Sandbox</b> as free play any time. You are playing <b>${esc(modeName())}</b>${S.sandbox ? ': unlimited money, no losing and no day limit, so experiment freely' : ''}${S.sandbox ? '' : S.ultra ? ', the hardest mode. If it feels too much, try Meltdown first' : S.hard ? ', the second-hardest mode. If it feels too much, try the earlier modes first' : S.mode === 'basic' ? ', the right place to start' : `. If you haven’t yet, ${S.endless ? 'try Basic and Advanced first' : 'try Basic first'}`}.</p>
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
    <p>If your funds fall below ${money(minFunds())}, the utility goes bust and the game ends.</p>`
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
    <p>If it drops below <b>${minApproval()}%</b>, the council cancels your contract and the game ends. Approval also counts for 20 of the 100 points in your final grade.</p>`
  },
  {
    ch: 'The header',
    when: () => S.hard,
    el: () => $('threatMeter'),
    t: 'Threat level and points',
    b: () => `<p><b>Meltdown and Ultra only.</b> The threat level starts at ${S.ultra ? 'II and rises every four days' : 'I and rises every five days'}, up to IX. Each level:</p>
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
    el: () => $('fxCtl'),
    t: 'Map quality',
    b: () => `<p>The <b>Quality</b> slider sets how much moves and lives on the map.</p>
    <ul><li><b>Still</b>: a calm map with nothing moving.</li><li><b>Low</b>: spinning turbines, smoke, power flow and a few cars, drawn at lower resolution. Best for older phones.</li><li><b>Medium</b>: adds weather, sparkling water, glinting solar panels, plant details, more cars, people on the pavements and animals grazing in the fields.</li><li><b>High</b>: everything, including busy streets and crowds, bigger herds, boats, geysers and crackling substations.</li></ul>
    <p>Until you move it, the game picks a level for your device and lowers it if things get slow.${RM.matches ? ' Your device asks for <b>reduced motion</b>, so the map stays still.' : ''}</p>`
  },
  {
    ch: 'Reading the map',
    el: () => $('viewToggle'),
    t: '2D and 3D views',
    b: () => `<p>The <b>2D | 3D</b> switch changes how you see the map. <b>2D</b> is the flat map from above. <b>3D</b> is a block model of the city and its land, seen at an angle: hills and mountains stand tall, the coast sits above the sea, and houses, towers and trees are little blocks.</p>
    <ul><li><b>Move around</b>: drag the map with the mouse, or with one finger on a touch screen.</li><li><b>Zoom</b>: scroll the mouse wheel, pinch with two fingers, or use the <b>+</b> and <b>−</b> buttons in the bottom-right corner of the map.</li><li><b>Turn</b>: the <b>⟲</b> and <b>⟳</b> buttons turn the map a quarter at a time, so you can see behind tall hills.</li><li><b>Reset</b>: <b>⌂</b> shows the whole map again.</li></ul>
    <p>Everything works the same in both views: building, overlays, tooltips, power flow and the day’s run. The Quality slider applies to both, and the game remembers which view you chose. The map editor in Sandbox Mode uses 2D.</p>`
  },
  {
    ch: 'Reading the map',
    el: () => $('mapwrap'),
    t: 'The map',
    b: () => `<p>The city is the cluster of houses, offices and factories. Around it are plains, forest, hills, mountains, desert, rivers, lakes and sea. Each tile has its own sun, wind and water ratings.</p>
    <ul><li><b>Hover</b> over a tile, or tap it, to see its ratings and what can be built there.</li><li>Tiles <b>far from the city</b> lose power on the long power lines, up to 15%.</li><li>A <b>hydro dam floods</b> a few river tiles upstream. Nothing can be built on a reservoir.</li><li>The badge in the top-left corner shows <b>today’s weather</b>.</li><li>Click a building you own to <b>inspect or sell</b> it.</li><li>Power lines run from each plant to a <b>substation</b> at the city edge, then on to the city. <b>Cyan dots</b> are power going to homes and shops; <b>magenta blocks</b> on the heavier lines are power going to industry.</li></ul>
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
          return `<li><b>${d.name}</b> · ${money(d.cost)} · ${capLabel(d)}. ${esc(d.blurb)}</li>`;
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
    b: () => `<p>${S.ultra ? 'Ultra is ENERGIA’s hardest test: Meltdown with the dials turned up again. The threat level starts at II and rises every four days, an event arrives every day or two, and four new ones can strike: <b>ash clouds</b> cut solar to 30%, <b>wind droughts</b> bring three calm days, <b>sagging lines</b> double line losses and <b>clean-air orders</b> shut coal and biomass for a day. About one day in three the <b>forecast is wrong</b> and the weather turns out worse. New plants cost 8% more and fuel 15% more for every threat level, and blackout fines are higher. On top of that, the Meltdown rules apply:' : 'Meltdown is the big test in ENERGIA. These are the extra rules:'}</p>
    <ul><li><b>Breakdowns.</b> Any plant except a battery can trip offline for a day without warning. Plants older than ten days fail more often. A superstorm always knocks out your biggest plant.</li><li><b>Keep a reserve.</b> Real grids plan to lose their biggest unit and still cope, which engineers call N-1. Volta and the goals panel show what would happen if your biggest plant failed.</li><li><b>Embargoes</b> double gas and coal fuel prices for a day. <b>Cyberattacks</b> lock every battery for a day. <b>Heat domes</b> cut steam plants by 20%. <b>Smelters</b> add 10% to demand for good.</li><li><b>Less money</b>, a ${S.city.cleanTarget}% clean target, and a stricter public.</li></ul>`
  },
  {
    ch: 'Finish',
    t: 'Tips from Volta',
    b: () => `<ul><li><b>Mix your sources.</b> Sun and wind rarely fail on the same day, and something dispatchable covers the gaps.</li><li><b>Mind the evening peak.</b> Solar fades just as demand peaks around 18:00, so batteries, wind or hydro carry the evening.</li><li><b>Build near the city</b> when the site is nearly as good, so less power is lost on the lines.</li><li><b>Look ahead.</b> Check the outlook strip and build before a calm, stormy or heatwave day, not after it.</li><li><b>Watch the land.</b> Too many dams and solar farms ruin habitat and turn the public against you.</li><li><b>Work up through the modes.</b> ${S.sandbox ? 'When you want a real challenge, play the modes in order: Basic, Advanced, Endless, Meltdown, then Ultra.' : S.ultra ? 'You’ve reached the final mode. Chase a higher score.' : `When you’re comfortable here, move on to <b>${{ basic: 'Advanced', advanced: 'Endless', endless: 'Meltdown', meltdown: 'Ultra' }[modeKey()]}</b>, the next mode in the recommended order.`}</li><li><b>Save some money.</b> Demand grows every day${S.endless ? ' and faster later on' : ''}, so you will need to keep expanding.</li></ul>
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
  step?.leave?.();
  document.querySelectorAll('.hl').forEach(e => e.classList.remove('hl'));
  // the tour no longer opens by itself, so there is no "don't show again" box; finishing it still means
  // the player has seen everything, and the first-day guide won't start for them
  if (finished) store.set('energia-coach', '1');
  tourAt = -1;
  $('coach').hidden = true;
  $('tourShade').hidden = true;
  const next = tourAfter;
  tourAfter = null;
  if (next) next();
}
function showTourStep(i) {
  const prev = tourSteps[tourAt];
  if (i !== tourAt) prev?.leave?.();
  tourAt = i;
  const step = tourSteps[i],
    n = tourSteps.length;
  if (step.enter) step.enter();
  document.querySelectorAll('.hl').forEach(e => e.classList.remove('hl'));
  const target = step.el?.() || null;
  const el = $('coach');
  el.classList.toggle('center', !target);
  $('tourShade').hidden = !!target;
  el.innerHTML = `<div class="tch">${esc(step.ch)} · step ${i + 1} of ${n}</div><i class="tbar"><em style="width:${((i + 1) / n) * 100}%"></em></i>
    <b>${step.t}</b><div class="tbody">${step.b()}</div>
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
  if (tourOn()) placeTourCard(tourSteps[tourAt].el?.() || null);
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
