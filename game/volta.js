/* ENERGIA: Volta, the grid companion. Every answer comes from the game's own rules and simulation. */
'use strict';
/* ---------- Volta: local analysis ---------- */
const log = $('log');
function say(html, me = false) {
  const d = document.createElement('div');
  d.className = 'msg' + (me ? ' me' : '');
  d.innerHTML = html;
  log.appendChild(d);
  while (log.children.length > 14) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  return d;
}
let toastT = 0;
function toastVolta(t) {
  const now = Date.now();
  if (now - toastT < 400) return;
  toastT = now;
  say(`<p>${esc(t)}</p>`);
}
function suitability() {
  const clean = techList().filter(k => !['gas', 'coal', 'battery', 'nuclear'].includes(k));
  const rows = clean.map(k => {
    const s = bestSites(k, 1)[0];
    return { k, q: s ? s.q : 0, v: s ? estAvg(k, s.q, s.loss) / TECH[k].cost : 0 };
  });
  const top = Math.max(...rows.map(r => r.v), 1e-6);
  rows.forEach(r => (r.score = r.v / top));
  return rows.sort((a, b) => b.score - a.score);
}
function analyseCity() {
  const c = S.city,
    C = CLIMATES[c.climate],
    dem = demandCurve(c, S.day, c.forecast[S.day]);
  const peakH = dem.indexOf(Math.max(...dem)),
    rows = suitability();
  const river = c.tiles.filter(t => t.type === 'river').length,
    hot = c.tiles.filter(t => t.type === 'hotspot').length;
  const bestSun = Math.max(...c.tiles.map(t => t.sun)),
    bestWind = Math.max(...c.tiles.filter(t => !WATERS.includes(t.type)).map(t => t.wind));
  const lines = [
    `<p><b>${esc(c.name)}</b> is a ${C.label.toLowerCase()} city of ${fmt(c.pop / 1000)}k people. ${C.desc} Demand peaks near <b>${fmt(Math.max(...dem))} MW at ${hh(peakH)}</b> and grows about 2.5% a day.</p>`,
    `<ul><li>Sun: ${ratingWord(bestSun).toLowerCase()} (best ${pct(bestSun)}).</li><li>Wind: ${ratingWord(bestWind).toLowerCase()} on land (best ${pct(bestWind)})${c.coast !== 'none' ? ', stronger offshore' : ''}.</li><li>${river ? `${river} river tiles, so hydro is possible.` : 'No river, so no hydro.'}</li>${S.mode === 'advanced' ? `<li>${hot ? `${hot} geothermal vent tiles.` : 'No geothermal vents.'}</li>` : ''}</ul>`,
    `<p>Value for money at the best sites:</p><div class="suit">${rows.map(r => `<span>${TECH[r.k].short}</span><i><em style="width:${Math.round(r.score * 100)}%"></em></i><b>${r.q ? pct(r.q) : 'none'}</b>`).join('')}</div>`,
    `<p>${mixAdvice(rows, peakH)}</p>`
  ];
  return lines.join('');
}
function mixAdvice(rows, peakH) {
  const top = rows
    .filter(r => r.score > 0)
    .slice(0, 2)
    .map(r => TECH[r.k].short.toLowerCase());
  const solarTop = rows[0]?.k === 'solar';
  return `My read: lead with <b>${top.join(' and ')}</b>. ${solarTop ? `Your peak is at ${hh(peakH)}, after the sun fades, so pair solar with <b>batteries</b>.` : 'Add a <b>battery</b> to smooth the dips.'} Keep one <b>gas plant</b> as backup for still or cloudy days${S.mode === 'advanced' ? ', and weigh the carbon charge before choosing coal' : ''}.`;
}
function nextMove() {
  const p = S.proj,
    c = S.city;
  const cheapest = Math.min(...techList().map(k => TECH[k].cost));
  if (!canPay(cheapest))
    return `<p>You have ${money(S.funds)}, which isn’t enough for any producer (the cheapest is ${money(cheapest)}). Run the day to earn more. Every MWh you deliver earns money.</p>`;
  if (!S.b.length) {
    const r = suitability()[0];
    showSites(r.k);
    return `<p>Start with a <b>${TECH[r.k].name.toLowerCase()}</b>. It gives the most clean energy per dollar here. I’ve circled the best sites on the map.</p>`;
  }
  const short = p.hours.filter(h => h.unmet > 1);
  if (short.length) {
    const night = short.filter(h => h.h >= 18 || h.h < 7).length,
      day = short.length - night;
    const sun = suitability().find(r => r.k === 'solar'),
      wind = suitability().find(r => r.k === 'wind');
    let k;
    if (night >= day) {
      k =
        p.curtailed > 150
          ? 'battery'
          : wind && wind.q > 0.55
            ? 'wind'
            : bestSites('hydro', 1).length && canPay(TECH.hydro.cost)
              ? 'hydro'
              : 'gas';
    } else k = sun && sun.q > 0.5 ? 'solar' : 'wind';
    if (!canPay(TECH[k].cost)) {
      const cheaper = ['solar', 'wind', 'battery', 'gas'].filter(x => techList().includes(x) && canPay(TECH[x].cost));
      if (cheaper.length) k = cheaper[0];
    }
    showSites(k);
    const why = {
      battery: `you are throwing away ${fmt(p.curtailed)} MWh of surplus that a battery could store`,
      wind: 'wind keeps blowing after dark',
      hydro: 'hydro can be saved for the hours that need it',
      gas: 'it can fill any gap on command',
      solar: 'the gaps are in daylight'
    }[k];
    return `<p>The projection shows <b>${short.length} short hour${short.length > 1 ? 's' : ''}</b>, ${night >= day ? 'mostly in the evening and night' : 'mostly in daylight'}, missing ${fmt(p.unmet)} MWh. Build a <b>${TECH[k].name.toLowerCase()}</b>, because ${why}. Best sites are circled.</p>`;
  }
  if (S.hard && S.projN1 && S.projN1.reliability < 0.97) {
    const firm = ['gas', 'battery', 'hydro', 'geothermal', 'biomass'].filter(
      k => techList().includes(k) && canPay(TECH[k].cost) && bestSites(k, 1).length
    );
    const k = firm.includes('battery') && p.curtailed > 150 ? 'battery' : firm[0];
    if (k) showSites(k);
    return `<p>Today is covered, but Meltdown plants break down. If your <b>${TECH[S.projN1.big.key].name.toLowerCase()}</b> trips, reliability falls to <b>${pct1(S.projN1.reliability)}</b>. Real grids keep enough reserve to lose their biggest unit, which engineers call N-1. ${k ? `A <b>${TECH[k].name.toLowerCase()}</b> would give you that spare. Best sites are circled.` : 'Save up for a spare plant.'}</p>`;
  }
  if (p.cleanShare * 100 < c.cleanTarget) {
    const r = suitability()[0];
    showSites(r.k);
    return `<p>Tomorrow looks fully supplied, but only ${pct(p.cleanShare)} of it is clean against a ${c.cleanTarget}% target. Add <b>${TECH[r.k].short.toLowerCase()}</b> so your fossil plants run less.</p>`;
  }
  const bad = c.forecast
    .slice(S.day + 1, S.day + 4)
    .find(w => ['calm', 'storm', 'drought', 'heat', 'cold'].includes(w));
  if (S.approval < 45) {
    const last = S.results.at(-1) || {};
    const why = last.backlash
      ? `the land lost to power plants (habitat ${Math.round(habitat())}/100)`
      : last.air < 70
        ? `smog (air quality ${Math.round(last.air)})`
        : 'past blackouts and emissions';
    return `<p>The grid looks reliable, but approval is only <b>${Math.round(S.approval)}%</b>, mainly because of ${why}. If it falls below ${minApproval()}% you lose the contract. ${last.backlash ? 'Sell your highest-impact plants, such as dams, coal and biomass, and replace them with compact ones like offshore wind, nuclear or batteries.' : 'Cut fossil output and avoid blackouts. Every clean, fully supplied day wins approval back.'}</p>`;
  }
  return `<p>You’re in good shape: ${pct1(p.reliability)} reliable and ${pct(p.cleanShare)} clean. ${bad ? `Watch out, the forecast shows <b>${weather(bad).label.toLowerCase()}</b> in the next few days. ${weatherAdvice[bad]}` : 'Demand keeps growing, so bank some funds for expansion.'}</p>`;
}
function starterGrid() {
  if (S.b.length || S.day > 1)
    return '<p>The starter grid is only for an empty city on day 1. Ask “What should I build?” for my next suggestion instead.</p>';
  const rows = suitability().filter(r => r.score > 0),
    budget = S.cheat ? 1500 : S.funds * 0.8,
    plan = [];
  let spend = 0;
  S.quiet = true;
  const add = k => {
    if (!techList().includes(k) || spend + TECH[k].cost > budget) return false;
    const site = bestSites(k, 1)[0];
    if (!site) return false;
    if (place(k, site.t)) {
      plan.push(k);
      spend += TECH[k].cost;
      return true;
    }
    return false;
  };
  add('gas');
  const top = rows.slice(0, 2).map(r => r.k);
  for (let i = 0; i < 8; i++) {
    const k = top[i % top.length];
    if (!k || !add(k)) break;
    if (S.proj.reliability > 0.99 && S.proj.cleanShare > 0.5) break;
  }
  if (rows[0]?.k === 'solar' || S.proj.curtailed > 100) add('battery');
  S.quiet = false;
  const counts = plan.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});
  S.highlights = [];
  return `<p>Here’s a starter grid for ${money(spend)}: ${Object.entries(counts)
    .map(([k, n]) => `${n} ${TECH[k].short.toLowerCase()}`)
    .join(
      ', '
    )}. I led with the best-value clean sources for this city and kept one gas plant as backup.</p><p>Projection: <b>${pct1(S.proj.reliability)} reliable, ${pct(S.proj.cleanShare)} clean</b>. You can undo any of it today for a full refund with Ctrl+Z or by tapping it.</p>`;
}
function showSites(k) {
  const s = bestSites(k, 3);
  S.highlights = s.map(x => x.t);
  S.highlightUntil = performance.now() + 9000;
  if (S.mode === 'basic' || !S.armed) arm(k);
}
function explainGrid() {
  const p = S.proj;
  if (!S.b.length)
    return '<p>Your grid is empty. Every hour on the chart is red shortfall. Drag a producer onto the map to begin.</p>';
  const mix = SRC_ORDER.filter(k => p.bySource[k] > 0)
    .map(k => `${TECH[k].short} ${pct(p.bySource[k] / Math.max(1, p.served))}`)
    .join(', ');
  const worst = p.hours.reduce((a, b) => (b.unmet > a.unmet ? b : a));
  return (
    `<p>For day ${S.day} I project <b>${pct1(p.reliability)} reliability</b> and ${pct(p.cleanShare)} clean power. Energy mix: ${mix}.</p>` +
    (worst.unmet > 1
      ? `<p>The weakest hour is <b>${hh(worst.h)}</b>, short by ${fmt(worst.unmet)} MW.</p>`
      : '<p>No hour is short.</p>') +
    (p.curtailed > 50 ? `<p>${fmt(p.curtailed)} MWh of surplus is wasted. Storage would capture it.</p>` : '') +
    `<p>Money: about ${money(p.revenue)} revenue against ${money(p.fuel + p.upkeep + p.carbon)} in running costs.</p>`
  );
}
function debrief(r) {
  const worst = r.hours.reduce((a, b) => (b.unmet > a.unmet ? b : a)),
    W = weather(r.weather);
  let s = `<p><b>Day ${r.day} (${W.label.toLowerCase()})</b>: ${pct1(r.reliability)} of demand met, ${pct(r.cleanShare)} clean, net ${money(r.net)}.</p>`;
  if (worst.unmet > 1) {
    const solarH = r.hours[worst.h].out.solar;
    const evening = worst.h >= 17 || worst.h < 6;
    s += `<p>The worst moment was <b>${hh(worst.h)}</b>, ${fmt(worst.unmet)} MW short. ${evening ? (r.bySource.solar > 0 ? 'Solar had faded by then, so stored or dispatchable power was needed.' : 'Night demand outran your always-on supply.') : solarH < 1 && r.bySource.solar > 0 ? 'Cloud cut your solar.' : 'Your daytime supply wasn’t enough.'} ${r.weather === 'calm' ? 'The still air starved your turbines.' : r.weather === 'drought' ? 'The drought limited your hydro.' : ''}</p>`;
  } else s += '<p>No blackouts. Well done.</p>';
  if (r.curtailed > 80)
    s += `<p>${fmt(r.curtailed)} MWh of surplus was wasted. A battery would store it for the evening.</p>`;
  if (r.air < 60) {
    const dirty = ['coal', 'biomass', 'gas'].filter(k => r.bySource[k] > 0).map(k => TECH[k].short.toLowerCase());
    s += `<p><b>Smog alert:</b> air quality fell to ${Math.round(r.air)}/100 from your ${dirty.join(' and ')} plants${r.disperse > 1 ? `, and the ${W.label.toLowerCase()} let it hang over the city` : ''}. Residents noticed.</p>`;
  }
  if (r.backlash)
    s += `<p><b>Nature backlash:</b> habitat has fallen to ${Math.round(habitat())}/100, and residents are protesting the land lost to power plants (approval −${r.backlash.toFixed(1)}). Sell or replace high-impact plants, or favour compact ones like nuclear, offshore wind and batteries.</p>`;
  if (r.derated)
    s +=
      '<p>The heat warmed the cooling water, so every steam plant (nuclear, coal, gas, biomass) lost 12% of its output.</p>';
  if (S.mode === 'advanced' && r.carbon > 3) s += `<p>Carbon charges cost ${money(r.carbon)}.</p>`;
  const nx = S.city.forecast[S.day + 1];
  if (nx && S.day < S.city.days) s += `<p>Next: <b>${weather(nx).label}</b>. ${weatherAdvice[nx]}</p>`;
  const evN = eventOn(S.day + 1);
  if (evN && S.day < S.city.days)
    s += `<div class="eventcard"><b>Heads up for day ${evN.day}: ${esc(evN.title)}</b>${esc(evN.text)}</div>`;
  return s;
}
const firstBuilds = new Set();
function onBuildComment(b, t) {
  if (firstBuilds.has(b.key)) return;
  firstBuilds.add(b.key);
  const d = TECH[b.key];
  const notes = {
    solar: `Good choice for daytime. This site rates ${pct(b.q)}. Remember it goes quiet after sunset.`,
    wind: `This site rates ${pct(b.q)} for wind. Turbines work day and night, but only when it blows.`,
    hydro: `A dam on the river gives you clean power you can save for the peak. Its reservoir floods ${b.flood ? b.flood.length : 0} tiles upstream, the biggest habitat cost of any producer.`,
    gas: 'Gas is your safety net. Each MWh burns fuel and emits CO₂, so it runs only when needed.',
    battery: 'Batteries fill up on surplus and empty into the evening peak. They don’t make energy themselves.',
    offshore: `Offshore winds rate ${pct(b.q)} here. Steadier than on land.`,
    geothermal: 'Geothermal runs flat out all day, rain or shine.',
    nuclear:
      'Nuclear takes two days to come online. Then it runs between 50% and 100%, following demand with clean air and no CO₂. It needs cooling water, so heatwaves trim its output.',
    biomass: `With ${pct(b.q)} forest fuel nearby, this plant can follow demand.`,
    coal: 'Coal will now run at 40% or more all day. Watch the smog drift downwind on the map.'
  };
  say(
    `<p><b>${d.name} built.</b> ${notes[b.key]}${b.loss > 0.06 ? ` It’s far from the city, so ${pct(b.loss)} is lost on the lines.` : ''}</p>`
  );
}
/* ---------- Volta: how it works ---------- */
$('aiInfo').onclick = () => {
  modal(`<h2>How Volta works</h2>
<p>Volta is a rule-based grid companion. Every message comes from the game’s own simulation maths, not from a generative AI model.</p>
<ul><li><b>Quick buttons.</b> Analyse the city, What should I build?, Build me a starter grid, Show best sites and Explain my grid read the live game state and answer from the simulation.</li>
<li><b>Site rankings and circles</b> score every tile for sun, wind, water, heat and fuel.</li>
<li><b>Build comments and daily debriefs</b> explain what each producer did and why the day went the way it did.</li></ul>
<p>Because it is built-in, Volta gives the same advice every time for the same city, works offline and sends nothing anywhere. There are no API keys in the code.</p>
<p><b>Its limits:</b> Game costs and outputs are illustrative, not real prices. Check important facts in the Energy Academy or a trusted source.</p>
<div class="btns"><button class="btn primary" id="mOk">Back to the game</button></div>`);
  $('mOk').onclick = closeModal;
};
$('quick').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !b.dataset.q || !S.city) return;
  const q = b.dataset.q;
  say(`<p>${esc(b.textContent)}</p>`, true);
  if (q === 'starter') say(starterGrid());
  else if (q === 'analyse') say(analyseCity());
  else if (q === 'next') say(nextMove());
  else if (q === 'explain') say(explainGrid());
  else {
    const k = S.armed || suitability()[0].k;
    showSites(k);
    say(
      `<p>The three best ${TECH[k].name.toLowerCase()} sites are circled on the map. Pick another producer card first to see its best sites instead.</p>`
    );
  }
});
