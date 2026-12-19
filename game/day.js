/* ENERGIA: running a day, the day report, the end of the game and achievements. */
'use strict';
/* ---------- run a day ---------- */
let lastT = 0;
function runDay() {
  if (S.running || S.over || S.editing) return;
  closeInspect();
  S.armed = null;
  refreshTray();
  hideTip();
  if (!S.b.length) {
    say('<p>Build at least one producer first. Drag a card from the tray onto a green tile.</p>');
    return;
  }
  S.running = true;
  $('runBtn').disabled = true;
  fdSync();
  document.querySelectorAll('.pcard').forEach(c => (c.disabled = true));
  // Ultra: sometimes the forecast is wrong, and the real weather is worse
  const surprise = weatherSurprise(S.city, S.day);
  if (surprise) {
    const was = WEATHER.find(w => w.id === S.city.forecast[S.day]).label,
      now = WEATHER.find(w => w.id === surprise).label;
    S.city.forecast[S.day] = surprise;
    say(
      `<p><b>The forecast was wrong!</b> It promised ${esc(was.toLowerCase())}, but today brings ${esc(now.toLowerCase())} instead. In Ultra Mode, keep a margin for weather that lets you down.</p>`
    );
  }
  const trips = rollTrips(S.city, S.b, S.day);
  const res = simulateDay(S.city, S.b, S.day, S.city.forecast[S.day], trips);
  if (trips.length) {
    const names = trips.map(id => S.b.find(b => b.id === id));
    names.forEach((b, i) => setTimeout(() => floatText(b.x, b.y - 0.5, 'Breakdown!', '#ff8a7a'), 400 + i * 350));
    say(
      `<p><b>Breakdown${trips.length > 1 ? 's' : ''}!</b> Your ${names.map(b => TECH[b.key].short.toLowerCase()).join(' and your ')} ${trips.length > 1 ? 'have' : 'has'} tripped offline for today. ${S.projN1 && S.projN1.reliability >= 0.97 ? 'Your spare capacity should cover it.' : 'Watch the chart for red.'}</p>`
    );
    sfx('blackout');
  }
  res.unitMWh = unitMWh(res);
  S.live = res;
  S.hour = 0;
  lastT = performance.now();
  const dur = S.speed === 1 ? 9000 : S.speed === 2 ? 4500 : 1800;
  const tick = now => {
    S.hour = Math.min(24, S.hour + ((now - lastT) / dur) * 24);
    lastT = now;
    drawChart(res, S.hour, false);
    renderTop();
    if (S.hour < 24) requestAnimationFrame(tick);
    else finishDay(res);
  };
  requestAnimationFrame(tick);
}
function finishDay(res) {
  S.running = false;
  S.hour = 12;
  $('runBtn').disabled = false;
  document.querySelectorAll('.pcard').forEach(c => (c.disabled = false));
  const gen = ALL_TECH.reduce((s, k) => s + (k === 'battery' ? 0 : res.bySource[k]), 0);
  res.gen = gen;
  res.cleanMWh = gen * res.cleanShare;
  res.lossMWh = S.b.reduce((sum, b) => {
    const m = res.unitMWh[b.id] || 0;
    return sum + (b.loss < 1 ? (m * b.loss) / (1 - b.loss) : 0);
  }, 0);
  const dA = approvalChange(res, S.hard, S.ultra);
  const hab = habitat();
  if (hab < 50) res.backlash = (50 - hab) * 0.12; // too much land lost to power plants
  const dTot = dA - (res.backlash || 0);
  if (!S.sandbox) S.funds += res.net;
  S.approval = clamp(S.approval + dTot, 0, 100);
  res.dA = dTot;
  res.day = S.day;
  if (S.hard) {
    res.points = meltdownPoints(res, res.tier);
    S.score += res.points;
  }
  S.results.push(res);
  renderStats(res, false);
  if (res.unmet > res.demand * 0.02) sfx('blackout');
  else sfx('dayEnd');
  {
    const c = S.city.center;
    if (!S.sandbox)
      floatText(c.x, c.y - 1, (res.net >= 0 ? '+' : '') + money(res.net), res.net >= 0 ? '#8ff0b4' : '#ffa08f');
    if (res.reliability < 0.97) setTimeout(() => floatText(c.x, c.y + 0.5, 'Blackouts!', '#ff8a7a'), 300);
  }
  checkAchievements(res, false);
  const ended = (!S.endless && S.day >= S.city.days) || failReason();
  const deb = debrief(res);
  if (ended) {
    S.over = true;
    endGame();
  } else {
    S.day++;
    update();
    dayReport(res, deb);
    if (S.hard && threatTier(S.city, S.day) > res.tier)
      setTimeout(
        () =>
          say(
            `<p><b>Threat level ${ROMAN[threatTier(S.city, S.day)]}.</b> From today demand grows faster, the carbon charge is ${Math.round(35 * (threatTier(S.city, S.day) - 1))}% and upkeep ${Math.round(12 * (threatTier(S.city, S.day) - 1))}% higher than at threat level I, breakdowns are more likely and city events get nastier. Each day is now worth more points.</p>`
          ),
        400
      );
  }
  say(deb);
}
function dayReport(r, deb) {
  if (S.city.events.some(e => e.day === S.day)) setTimeout(() => sfx('event'), 600);
  modal(`<h2>Day ${r.day} report</h2>
  <div class="rgrid">
    <div class="stat"><span>Reliability</span><b class="${r.reliability >= 0.97 ? 'good' : 'bad'}">${pct1(r.reliability)}</b></div>
    <div class="stat"><span>Clean share</span><b>${pct(r.cleanShare)}</b></div>
    <div class="stat"><span>Approval</span><b class="${r.dA >= 0 ? 'good' : 'bad'}">${r.dA >= 0 ? '+' : '−'}${Math.abs(r.dA).toFixed(1)}</b></div>
    <div class="stat"><span>Air quality</span><b class="${r.air >= 70 ? 'good' : r.air < 50 ? 'bad' : ''}">${Math.round(r.air)}/100</b></div>
    <div class="stat"><span>Habitat</span><b>${Math.round(habitat())}/100</b></div>
    <div class="stat"><span>CO₂</span><b>${fmt(r.co2)} t</b></div>
    <div class="stat"><span>Revenue</span><b>${money(r.revenue)}</b></div>
    <div class="stat"><span>Fuel, upkeep${r.carbon ? ', carbon' : ''}</span><b>${money(r.fuel + r.upkeep + r.carbon)}</b></div>
    <div class="stat"><span>Blackout fines</span><b class="${r.penalty > 0 ? 'bad' : ''}">${money(r.penalty)}</b></div>
    ${
      S.hard
        ? `<div class="stat"><span>Threat level</span><b>${ROMAN[r.tier]}</b></div>
    <div class="stat"><span>Breakdowns</span><b class="${r.trips.length ? 'bad' : 'good'}">${r.trips.length || 'None'}</b></div>
    <div class="stat"><span>Points today</span><b>+${fmt(r.points)}</b></div>`
        : ''
    }
  </div>
  <div class="msg">${deb}</div>
  <div class="btns"><button class="btn primary" id="mOk">Plan day ${S.day}</button></div>`);
  $('mOk').onclick = () => {
    closeModal();
    dayBanner();
    if (FD.at === 'watch') setTimeout(() => fdGo('fx'), 700);
  };
}
function sdgCard(t) {
  const rows = [
    ['7.1 Access for everyone', 'Share of demand delivered', pct1(t.reliability), t.reliability],
    [
      '7.2 Renewable and clean energy',
      `Clean share of generation (target ${S.city.cleanTarget}%)`,
      pct(t.clean),
      t.clean
    ],
    [
      '7.3 Efficiency',
      `Share of generated energy actually used. ${pct(t.waste)} was curtailed or lost on power lines.`,
      pct(1 - t.waste) + ' used',
      1 - t.waste
    ],
    ['Affordable power', 'Share of each tariff dollar left after running costs', pct(t.afford), t.afford],
    [
      'Also SDG 13, Climate action',
      `CO₂ avoided compared with an all-coal grid: ${fmt(t.avoided)} t`,
      fmt(t.co2) + ' t emitted',
      t.avoided / Math.max(1, t.avoided + t.co2)
    ]
  ];
  return `<div class="sdgcard">${rows.map(([a, b, v, p]) => `<div class="sdgrow"><span><b>${a}</b></span><b>${v}</b><small>${b}</small><i><em style="width:${Math.round(clamp(p) * 100)}%"></em></i></div>`).join('')}</div>`;
}
function lessons(t) {
  const r = S.results,
    out = [],
    sum = k => r.reduce((a, x) => a + (x[k] || 0), 0);
  const share = k => {
    let m = 0,
      tot = 0;
    r.forEach(x => {
      const u = x.unitMWh || {};
      S.b.forEach(b => {
        if (b.key === k) m += u[b.id] || 0;
      });
      tot += x.gen || 0;
    });
    return tot ? m / tot : 0;
  };
  const worst = r.reduce((a, x) => (x.unmet > (a?.unmet || 0) ? x : a), null);
  if (worst && worst.unmet > 1) {
    const h = worst.peakUnmetHour,
      ev = h >= 17 || h < 6;
    out.push(
      ev
        ? `Your worst blackout came at ${hh(h)} on day ${worst.day}. Evenings are the hardest hours, because demand peaks after the sun sets. Storage, wind and dispatchable plants cover them.`
        : `Your worst shortfall came at ${hh(h)} on day ${worst.day}, during ${weather(worst.weather).label.toLowerCase()}. Weather can take out a big share of variable power at once, so a mix of sources is safer.`
    );
  } else
    out.push(
      'You never left the city in the dark. Matching supply to demand every hour is the core job of a real grid operator.'
    );
  const sol = share('solar'),
    bat = S.b.some(b => b.key === 'battery');
  if (sol > 0.35 && !bat)
    out.push(
      `Solar made ${pct(sol)} of your power, but you built no batteries. Storage would have moved the midday surplus into the evening.`
    );
  else if (sum('curtailed') > 500)
    out.push(
      `You threw away ${fmt(sum('curtailed'))} MWh of surplus. Real grids add storage or flexible demand to use it.`
    );
  else if (bat)
    out.push(
      'Your batteries shifted cheap midday energy into the evening peak. That is exactly how real grids are fitting in more solar.'
    );
  if (t.air < 70)
    out.push(
      `Air quality averaged ${Math.round(t.air)}/100. Burning fuel harms health close to home, not just the climate. In the real world, air pollution from fossil fuels is linked to millions of early deaths every year.`
    );
  else if (S.b.some(b => b.key === 'hydro'))
    out.push(
      'Your dam gave flexible clean power but flooded the valley upstream. Even clean energy has trade-offs for nature.'
    );
  else out.push(`You kept the air clean (${Math.round(t.air)}/100) by avoiding most combustion.`);
  if (t.afford < 0.5)
    out.push(
      `Running costs ate ${pct(1 - t.afford)} of your income. Fuel bills make fossil power expensive over time, even when plants are cheap to build.`
    );
  return out.slice(0, 4);
}
function compareRow(label, v, you) {
  return `<span>${esc(label)}</span><i class="${you ? 'you' : ''}"><em style="width:${Math.round(v * 100)}%"></em></i><b>${Math.round(v * 100)}%</b>`;
}
function failReason() {
  if (S.sandbox) return ''; // nothing can end a sandbox game
  if (S.approval < minApproval()) return 'The council has lost faith after repeated blackouts and pollution.';
  if (S.funds < minFunds()) return 'The utility ran out of money.';
  return '';
}
function endGame() {
  fdEnd(true);
  if (S.results.length && !S.sandbox) markPlayed();
  const t = totals(),
    g = grade(t, S.city);
  const newAch = checkAchievements(null, true, t, g);
  const fail = failReason();
  sfx(fail || g.score < 62 ? 'lose' : 'win');
  if (!fail && g.score >= 62) setTimeout(() => confetti(160), 250);
  store.set('energia-save', '');
  S.playing = false;
  const best = store.get('energia-best');
  if (!S.sandbox && !S.endless && !fail && (!best || g.score > +best)) store.set('energia-best', g.score);
  const survived = S.results.length,
    eBest = +(store.get('energia-endless-best') || 0);
  if (!S.sandbox && S.endless && !S.hard && survived > eBest) store.set('energia-endless-best', survived);
  // Meltdown and Ultra keep separate high scores
  const hsKey = S.ultra ? 'energia-ultra-best' : 'energia-meltdown-best',
    hsName = S.ultra ? 'Ultra' : 'Meltdown',
    mBest = +(store.get(hsKey) || 0);
  if (S.hard && S.score > mBest) store.set(hsKey, S.score);
  // the big grade or score, with its caption; the stats line below finishes the block
  const big = (v, cap) =>
    `<div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap"><div class="big">${v}</div><div><b style="font:600 22px var(--hd)">${cap}</b>`;
  const days = `${survived} day${survived === 1 ? '' : 's'}`;
  const head = S.sandbox
    ? `<h2>Sandbox session ended after ${days}</h2><p>Free play on ${esc(S.city.name)}. Sandbox games don’t count towards best scores or achievements. Ready for a real challenge? Try the modes in order, from Basic to Ultra.</p>
     ${big(g.g, 'what this grid would have scored')}`
    : S.hard
      ? `<h2>${fail ? (S.ultra ? 'Overloaded' : 'Meltdown') : 'Run retired'} after ${days}</h2><p>${fail ? esc(fail) + ' ' : ''}${hsName} Mode on ${esc(S.city.name)}, reaching threat level ${ROMAN[threatTier(S.city, Math.max(1, S.day))]}. ${S.score > mBest ? '<b>That’s a new high score.</b>' : `Your high score is ${fmt(mBest)}.`}</p>
     ${big(fmt(S.score), `points · ${survived} days · run grade ${g.g}`)}`
      : S.endless
        ? `<h2>${fail ? 'The grid fell' : 'Run retired'} after ${days}</h2><p>${fail ? esc(fail) + ' ' : ''}Endless Mode on ${esc(S.city.name)}. ${survived > eBest ? '<b>That’s a new personal best.</b>' : `Your best is ${eBest} days.`}</p>
     ${big(survived, `days survived · run grade ${g.g}`)}`
        : `<h2>${fail ? 'Contract ended' : 'Ten days complete'}</h2>
  <p>${fail || `${esc(S.city.name)} came through its first ten days on your grid.`}</p>
  ${big(fail ? 'E' : g.g, `${fail ? 0 : g.score} / 100`)}`;
  modal(`${head}<p style="margin:2px 0">Reliability ${pct1(t.reliability)} · Clean ${pct(t.clean)} · Environment ${Math.round(t.env)} · Approval ${Math.round(S.approval)}%</p>${best && !S.endless ? `<p style="margin:0">Best score on this device: ${best}</p>` : ''}</div></div>
  ${!S.ultra && !S.sandbox && !fail ? `<p class="nextmode"><b>Recommended next:</b> ${{ basic: 'Advanced Mode, with all ten producers and the Energy Academy', advanced: 'Endless Mode, with no day limit', endless: 'Meltdown Mode, the big test in ENERGIA', meltdown: 'Ultra Mode, Meltdown with every dial turned up again' }[modeKey()]}. Pick it from <b>New city</b>.</p>` : ''}
  ${newAch.length ? `<h3>New achievements</h3><div class="achrow">${newAch.map(a => achBadge(a, true)).join('')}</div>` : ''}
  <h3>Your SDG 7 scorecard</h3>${sdgCard(t)}
  <h3>What this game showed</h3><ul class="lessons">${lessons(t)
    .map(x => `<li>${x}</li>`)
    .join('')}</ul>
  <h3>Your clean share against the real world</h3>
  <div class="compare">${compareRow('Your city', t.clean, true)}${compareRow('Iceland', 1)}${compareRow('France', 0.95)}${compareRow('World average', 0.41)}${compareRow('Singapore', 0.05)}</div>
  <p class="src">Approximate low-carbon share of electricity in 2024 (renewables plus nuclear). Sources: Ember Global Electricity Review 2025, Energy Market Authority Singapore. Singapore relies on imported natural gas for about 95% of its power.</p>
  <p>Scoring: reliability is worth 40 points, reaching the ${S.city.cleanTarget}% clean target 25, the environment 15 and public approval 20.</p>
  <div class="btns"><button class="btn" id="mStay">Look at my grid</button><button class="btn" id="mCopy">Copy my result</button><button class="btn" id="mSame">Replay this city</button><button class="btn primary" id="mNew">New city</button></div>`);
  $('mCopy').onclick = async () => {
    const txt = S.hard
      ? `ENERGIA ${hsName} · ${S.city.name} (city code ${S.city.seed}${sizeNote(S.size)}): ${fmt(S.score)} points over ${survived} days, threat level ${ROMAN[threatTier(S.city, Math.max(1, S.day))]}. Reliability ${pct1(t.reliability)}, clean ${pct(t.clean)}. Powering SDG 7: affordable and clean energy.`
      : S.endless
        ? `ENERGIA Endless · ${S.city.name} (city code ${S.city.seed}${sizeNote(S.size)}): survived ${survived} days. Reliability ${pct1(t.reliability)}, clean ${pct(t.clean)}. Powering SDG 7: affordable and clean energy.`
        : `ENERGIA · ${S.city.name} (city code ${S.city.seed}${sizeNote(S.size)}, ${S.mode} mode): grade ${fail ? 'E' : g.g}, ${fail ? 0 : g.score}/100. Reliability ${pct1(t.reliability)}, clean ${pct(t.clean)}, environment ${Math.round(t.env)}. Powering SDG 7: affordable and clean energy.`;
    try {
      await navigator.clipboard.writeText(txt);
      $('mCopy').textContent = 'Copied';
    } catch (e) {
      $('mCopy').textContent = 'Copy not allowed here';
    }
  };
  $('mStay').onclick = closeModal;
  $('mSame').onclick = () => {
    closeModal();
    newGame(S.mode, S.city.seed, S.endless, S.hard, S.cheat, S.sandbox, S.size, S.ultra);
    S.playing = true;
  };
  $('mNew').onclick = () => {
    closeModal();
    showTitle();
  };
  renderForecast();
  $('runBtn').disabled = true;
}
function modal(html) {
  $('mcard').innerHTML = html;
  $('modal').setAttribute('aria-label', $('mcard').querySelector('h2')?.textContent || 'ENERGIA');
  $('modal').hidden = false;
  $('mcard').querySelector('button.primary')?.focus();
}
function closeModal() {
  $('modal').hidden = true;
}

/* ---------- achievements ---------- */
const ACH = [
  ['first', 'First light', 'Complete your first day'],
  ['storm', 'Weather the storm', '100% reliability on a storm or still-air day'],
  ['green', 'Fully clean day', 'A day 100% clean with no blackouts'],
  ['noblack', 'Never dark', 'Finish ten days without a single blackout'],
  ['air', 'Clear skies', 'Finish with air quality of 90+ every day'],
  ['frugal', 'In the black', 'Finish with more money than you started with'],
  ['gradeA', 'Grade A', 'Earn an A in any mode'],
  ['advA', 'Grid master', 'Earn an A in Advanced Mode'],
  ['scholar', 'Scholar', 'Pass every Energy Academy quick check'],
  ['marathon', 'Marathon', 'Survive 20 days in Endless Mode'],
  ['meltdown', 'Hold the line', 'Reach threat level IV in Meltdown Mode'],
  ['ultra', 'Unbreakable', 'Reach threat level V in Ultra Mode']
];
const achGot = () => store.json('energia-ach', []);
const STAR_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1l2.1 4.3 4.7.7-3.4 3.3.8 4.7L8 11.8 3.8 14l.8-4.7L1.2 6l4.7-.7z" fill="currentColor"/></svg>';
function achBadge(id, got) {
  const a = ACH.find(x => x[0] === id);
  return `<span class="ach ${got ? 'got' : ''}" title="${esc(a[2])}">${STAR_SVG}${esc(a[1])}</span>`;
}
function unlock(id) {
  if (S.sandbox) return false; // free play earns no achievements
  const g = achGot();
  if (g.includes(id)) return false;
  g.push(id);
  store.set('energia-ach', JSON.stringify(g));
  const a = ACH.find(x => x[0] === id);
  say(`<p><b>Achievement unlocked: ${esc(a[1])}.</b> ${esc(a[2])}.</p>`);
  // no confetti for simply finishing day 1: it is often a blackout day, and a party would send the wrong message
  if (id !== 'first') confetti(60);
  sfx('event');
  renderAchRow();
  return true;
}
function checkAchievements(r, final, t, g) {
  const got = [];
  if (r) {
    if (unlock('first')) got.push('first');
    if (['storm', 'calm'].includes(r.weather) && r.reliability >= 0.999 && unlock('storm')) got.push('storm');
    if (r.cleanShare >= 0.999 && r.reliability >= 0.999 && unlock('green')) got.push('green');
  }
  if (r && S.endless && !S.hard && S.results.length >= 20 && unlock('marathon')) got.push('marathon');
  if (r && S.hard && !S.ultra && threatTier(S.city, S.day + 1) >= 4 && unlock('meltdown')) got.push('meltdown');
  if (r && S.ultra && threatTier(S.city, S.day + 1) >= 5 && unlock('ultra')) got.push('ultra');
  if (final) {
    const done = !S.endless && S.results.length >= S.city.days;
    if (done && S.results.every(x => x.reliability >= 0.999) && unlock('noblack')) got.push('noblack');
    if (done && S.results.every(x => x.air >= 90) && unlock('air')) got.push('air');
    if (done && S.funds > S.city.startFunds && unlock('frugal')) got.push('frugal');
    if (done && g.g === 'A' && unlock('gradeA')) got.push('gradeA');
    if (done && g.g === 'A' && S.mode === 'advanced' && unlock('advA')) got.push('advA');
  }
  return got;
}
function renderAchRow() {
  const g = achGot();
  $('achRow').innerHTML =
    `<span style="font-size:13px;color:var(--muted);align-self:center">Achievements ${g.length}/${ACH.length}:</span>` +
    ACH.map(a => achBadge(a[0], g.includes(a[0]))).join('');
}
