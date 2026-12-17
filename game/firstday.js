/* ENERGIA: Volta's first-day guide for new players. */
'use strict';
/* ---------- first-day guide ----------
   A short, hands-on walk through day 1 with Volta, for players who have never finished a tutorial.
   It doesn't dim the screen or block input: Volta points at one thing at a time and the guide moves on
   when the player does it (build something, check the chart, run the day, read the report).
   Skip it any time. The full screen tour stays in Menu › Tutorial. */
const FD = { at: null, after: null };
const FD_STEPS = ['hi', 'view', 'build', 'check', 'run', 'watch', 'fx', 'done'];
const fdOn = () => FD.at !== null;
const fdTarget = () =>
  ({
    build: $('tray'),
    check: document.querySelector('.gridcard'),
    run: document.querySelector('.runrow'),
    fx: $('fxCtl'),
    view: $('viewToggle'),
    done: $('nextstep')
  })[FD.at] || null;
function fdBody() {
  const p = S.proj,
    short = p ? Math.max(0, 100 - p.reliability * 100) : 100;
  switch (FD.at) {
    case 'hi':
      return {
        t: `Hi, I’m Volta`,
        b: `<p>Let’s get <b>${esc(S.city.name)}</b> through its first day together. Three moves: <b>build</b>, <b>check</b>, <b>run</b>. I’ll point, you play. It takes about a minute.</p>`,
        next: 'Let’s go',
        tour: true
      };
    case 'build':
      return {
        t: 'Build a power plant',
        b: `<p>Drag a card onto the map. Tiles that turn <b>green</b> accept it. Not sure where? Press <b>Build me a starter grid</b> under my messages.</p><p>On a touch screen, tap a card and then a tile. The tooltip shows how much power you’ll get there.${S.mode === 'basic' ? ' Solar and wind are cheap and clean, gas fills the gaps.' : ''}</p>`
      };
    case 'check':
      return p.reliability < 0.97
        ? {
            t: 'Check for red',
            b: `<p><b>Red is blackout</b>: about ${short.toFixed(0)}% of demand isn’t covered yet. Build a little more until the red is gone, or ask me <b>What should I build?</b></p><p>This chart is tomorrow, hour by hour. The dashed line is demand and the coloured layers are your plants.</p>`,
            next: 'Run it anyway'
          }
        : {
            t: 'No red. Nice!',
            b: `<p>This chart is tomorrow, hour by hour. The dashed line is demand and the coloured layers are your plants. No red means no blackouts are expected.</p><p>The boxes below show <b>reliability</b>, <b>clean share</b> and <b>profit</b>.</p>`,
            next: 'Next'
          };
    case 'run':
      return {
        t: 'Run the day',
        b: `<p>Press <b>Run day</b> to play out 24 hours. Watch the map come alive, and the evening peak around 18:00, when everyone gets home.</p><p>The <b>1×</b> button speeds it up.</p>`
      };
    case 'fx':
      return {
        t: 'Too busy, or too slow?',
        b: RM.matches
          ? `<p>This <b>Quality</b> slider sets how much moves and lives on the map. Your device asks for <b>reduced motion</b>, so I’ve kept the map still for you.</p>`
          : `<p>This <b>Quality</b> slider sets how much moves and lives on the map. It’s on <b>${FXQ_NAMES[fxQ]}</b> now.</p><p>Slide left for a calmer map and a smoother game on older phones, or right for cars, people, grazing animals, boats, sparks and glinting panels. Cyan dots on the lines are power going to <b>homes</b>; magenta blocks are power going to <b>industry</b>.</p>`,
        next: 'Next'
      };
    case 'view':
      return {
        t: 'Flat map or 3D?',
        b: `<p>This <b>2D | 3D</b> switch turns the map into a 3D block model of ${esc(S.city.name)}, seen at an angle.</p><ul><li><b>Move</b>: drag the map (one finger on a phone).</li><li><b>Zoom</b>: scroll, pinch, or the <b>+</b> and <b>−</b> buttons in the map’s corner.</li><li><b>Turn</b>: the <b>⟲ ⟳</b> buttons turn the map a quarter at a time; <b>⌂</b> shows the whole map again.</li></ul><p>Building works the same in both views: drag a card, or tap a card and then a tile. Try 3D now if you like, then press <b>Next</b> and we’ll build.</p>`,
        next: 'Next'
      };
    case 'done':
      return {
        t: 'That’s the whole loop',
        b: `<p>Every day is the same: <b>build</b>, <b>check</b>, <b>run</b>, <b>read the report</b>. Demand grows each day, so keep expanding.</p><p>This banner always says what to do next, and I’m here with advice any time. The full screen tour is in <b>Menu › Tutorial</b>.</p>`,
        next: 'Got it'
      };
  }
  return null;
}
function fdRender() {
  const el = $('fdguide');
  document.querySelectorAll('.fdhl').forEach(e => e.classList.remove('fdhl'));
  const body = fdOn() && S.city && !S.over ? fdBody() : null;
  if (!body) {
    el.hidden = true;
    document.body.style.paddingBottom = '';
    return;
  }
  const target = fdTarget(),
    n = FD_STEPS.indexOf(FD.at);
  el.innerHTML = `<div class="fdhead"><div class="avatar" aria-hidden="true"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" /><path d="M22 8 13 22h6l-2 10 10-15h-6z" /></svg></div><div><span>First day${n >= 2 && n <= 4 ? ` · step ${n - 1} of 3` : FD.at === 'view' ? ' · before we start' : FD.at === 'fx' ? ' · one quick tip' : n > 4 ? ' · done' : ''}</span><b>${body.t}</b></div></div>
    <div class="fdbody">${body.b}</div>
    <div class="btns">${FD.at === 'done' ? '' : '<button class="skip" id="fdSkip">Skip</button>'}${body.tour ? '<button class="skip" id="fdTour">Full tour instead</button>' : '<span></span>'}${body.next ? `<button id="fdNext">${body.next}</button>` : '<em>Waiting for you…</em>'}</div>`;
  el.setAttribute('aria-label', 'First-day guide: ' + body.t.replace(/<[^>]+>/g, ''));
  el.hidden = false;
  if (target) {
    target.classList.add('fdhl');
    if (!target.closest('.top')) {
      const r = target.getBoundingClientRect(),
        head = document.querySelector('.top').getBoundingClientRect().bottom + 8,
        // on phones the guide is docked to the bottom of the screen, so the target has to sit above it
        room = innerWidth <= 700 ? el.getBoundingClientRect().top - 8 : innerHeight;
      // scroll only as far as needed, so whatever sits above the target (the map, on phones) stays in view
      const by = r.top < head ? r.top - head : r.bottom > room ? Math.min(r.top - head, r.bottom - room) : 0;
      if (by) window.scrollTo({ top: window.scrollY + by, behavior: RM.matches ? 'auto' : 'smooth' });
    }
  }
  fdPlace(target);
  document.body.style.paddingBottom = innerWidth <= 700 ? el.offsetHeight + 16 + 'px' : '';
  if ($('fdSkip')) $('fdSkip').onclick = () => fdEnd(true);
  if ($('fdTour'))
    $('fdTour').onclick = () => {
      fdEnd(true);
      startTour();
    };
  if ($('fdNext'))
    $('fdNext').onclick = () => {
      if (FD.at === 'done') return fdEnd(true);
      if (FD.at === 'fx') return fdGo('done');
      if (FD.at === 'hi') return fdGo('view');
      fdGo(FD.at === 'view' ? (S.b.length ? 'check' : 'build') : 'run');
    };
}
function fdPlace(target) {
  const el = $('fdguide');
  el.style.left = el.style.top = '';
  const w = el.offsetWidth,
    h = el.offsetHeight,
    gap = 14;
  // the build step points at the tray under the map, so sit at the top of the side panel, clear of the map
  // and Volta's buttons; every other step sits beside its target (or beside Volta's panel)
  if (FD.at === 'build' && innerWidth > 700) {
    const side = document.querySelector('.side').getBoundingClientRect(),
      head = document.querySelector('.top').getBoundingClientRect().bottom + 8;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, side.left)) + 'px';
    el.style.top = Math.max(head, side.top) + 'px';
    return;
  }
  const r = (target || document.querySelector('.volta')).getBoundingClientRect();
  let x, y;
  // a wide target (the next-step banner) gets the card underneath it, clear of Run day and the chart
  if (r.width > innerWidth / 2 && r.bottom + gap + h < innerHeight) ((x = r.left), (y = r.bottom + gap));
  else if (r.left - gap - w > 0) ((x = r.left - gap - w), (y = r.top));
  else if (r.right + gap + w < innerWidth) ((x = r.right + gap), (y = r.top));
  else if (r.bottom + gap + h < innerHeight) ((x = r.left), (y = r.bottom + gap));
  else ((x = r.left), (y = r.top - gap - h));
  el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
  // stay below the sticky header so the meters stay readable
  const head = document.querySelector('.top').getBoundingClientRect().bottom + 8;
  el.style.top = Math.max(head, Math.min(innerHeight - h - 8, y)) + 'px';
}
function fdGo(step) {
  if (!fdOn()) return;
  FD.at = step;
  fdRender();
}
function startFirstDay(after) {
  if (S.over || S.results.length) return after && after();
  FD.after = after || null;
  FD.at = 'hi';
  fdRender();
}
function fdEnd(remember) {
  if (!fdOn()) return;
  FD.at = null;
  if (remember) store.set('energia-firstday', '1');
  fdRender();
  const next = FD.after;
  FD.after = null;
  if (next) next();
}
// called after anything that can change the grid or the day: moves the guide on when the player does the step
function fdSync() {
  if (!fdOn()) return;
  if (!S.city || S.over) return fdEnd(true);
  if (S.running && FD.at !== 'watch') return fdGo('watch');
  if (FD.at === 'build' && S.b.length) return fdGo('check');
  if ((FD.at === 'check' || FD.at === 'run') && !S.b.length) return fdGo('build');
  if (FD.at === 'check' || FD.at === 'build') fdRender(); // keep the red/no-red text live
}
window.addEventListener('resize', () => fdOn() && !$('fdguide').hidden && fdPlace(fdTarget()));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && fdOn() && !$('fdguide').hidden && $('modal').hidden && !tourOn()) fdEnd(true);
});
