/* ENERGIA: the Energy Academy, a chapter per producer with a quick check at the end. */
'use strict';
/* ---------- Energy Academy ---------- */
let acIdx = 0,
  acAnim = 0;
function openAcademy(i = 0, starting = false) {
  acIdx = i;
  $('academy').hidden = false;
  $('academy').dataset.starting = starting ? '1' : '';
  renderAcademy();
}
const acDone = () => store.json('energia-academy', []);
function renderAcademy() {
  const done = acDone(),
    ch = ACADEMY[acIdx],
    starting = $('academy').dataset.starting === '1';
  $('acNav').innerHTML =
    `<h2>Energy Academy</h2><p>${done.length}/${ACADEMY.length} chapters checked</p>` +
    ACADEMY.map(
      (a, i) =>
        `<button data-i="${i}" class="${i === acIdx ? 'on' : ''} ${done.includes(a.id) ? 'done' : ''}"><span class="ck">${done.includes(a.id) ? '✓' : ''}</span>${esc(a.title)}</button>`
    ).join('');
  $('acNav')
    .querySelectorAll('button')
    .forEach(
      b =>
        (b.onclick = () => {
          acIdx = +b.dataset.i;
          renderAcademy();
        })
    );
  const d = ch.tech ? TECH[ch.tech] : null;
  $('acBody').innerHTML =
    `<div class="achero"><div><h2>${esc(ch.title)}</h2>${d ? `<span class="tag" style="border-left:6px solid ${d.color}">${d.kind === 'variable' ? 'Variable' : d.kind === 'storage' ? 'Storage' : d.kind === 'baseload' ? 'Baseload' : 'Dispatchable'} · ${d.adv ? 'Advanced' : 'Basic & Advanced'} · ${money(d.cost)} · ${capLabel(d)}</span>` : `<span class="tag">${acIdx === 0 ? 'Start here' : 'Concept'}</span>`}</div><canvas id="acCanvas" width="400" height="320"></canvas></div>
  <h3>How it works</h3><ol>${ch.how.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
  <div class="pc" style="margin-top:14px"><div><h3>Advantages</h3><ul>${ch.pros.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div><div><h3>Disadvantages</h3><ul>${ch.cons.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>
  ${d ? `<h3>Environmental footprint</h3><p>${esc(d.impact)} Habitat cost in ENERGIA: −${d.habitat}${d.air ? `, smoke ${d.air} per MWh` : ''}.</p>` : ''}
  <h3>Where it suits</h3><p>${esc(ch.env)}</p>
  <h3>Key numbers</h3><table class="nums">${ch.nums.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>
  <div class="ingame"><b>In ENERGIA:</b> ${esc(ch.game)}</div>
  <div class="quiz"><b>Quick check:</b> ${esc(ch.q.text)}<div class="opts">${ch.q.options.map((o, i) => `<button data-o="${i}">${esc(o)}</button>`).join('')}</div><p id="qFb" aria-live="polite"></p></div>
  <div class="acfoot"><button class="btn" id="acPrev" ${acIdx === 0 ? 'disabled' : ''}>Previous</button>${starting ? '<button class="btn" id="acSkip">Skip to the game</button>' : ''}<button class="btn primary" id="acNext">${acIdx === ACADEMY.length - 1 ? (starting ? 'Start the game' : 'Close') : 'Next chapter'}</button></div>`;
  $('acBody').scrollTop = 0;
  $('acBody')
    .querySelectorAll('[data-o]')
    .forEach(
      b =>
        (b.onclick = () => {
          const i = +b.dataset.o,
            ok = i === ch.q.a;
          b.classList.add(ok ? 'right' : 'wrong');
          if (ok) {
            const dd = acDone();
            if (!dd.includes(ch.id)) {
              dd.push(ch.id);
              store.set('energia-academy', JSON.stringify(dd));
            }
            if (ACADEMY.every(a => acDone().includes(a.id))) unlock('scholar');
            $('acBody')
              .querySelectorAll('[data-o]')
              .forEach(x => (x.disabled = true));
            $('acNav').querySelectorAll('button')[acIdx].classList.add('done');
            $('acNav').querySelector('p').textContent = `${acDone().length}/${ACADEMY.length} chapters checked`;
          }
          $('qFb').textContent = (ok ? 'Correct. ' : 'Not quite. ') + (ok ? ch.q.why : 'Try another answer.');
        })
    );
  $('acPrev').onclick = () => {
    acIdx--;
    renderAcademy();
  };
  $('acNext').onclick = () => {
    if (acIdx < ACADEMY.length - 1) {
      acIdx++;
      renderAcademy();
    } else closeAcademy();
  };
  if ($('acSkip')) $('acSkip').onclick = closeAcademy;
  cancelAnimationFrame(acAnim);
  const cv = $('acCanvas'),
    g = cv.getContext('2d');
  // the ground behind the picture: sea, river, volcanic rock, sand or grass
  const terr = { offshore: '#3a86ad', hydro: '#3b8fc4', geothermal: '#b5683f', solar: '#e3c589' }[ch.tech] || '#9cc27a';
  const loop = now => {
    // reduced motion: one still picture instead of a looping animation
    const ms = RM.matches ? 0 : now;
    g.fillStyle = terr;
    g.fillRect(0, 0, 400, 320);
    if (ch.tech) drawSprite(g, ch.tech, 60, 20, 280, ms / 1000, 0.8, (Math.sin(ms / 1500) + 1) / 2);
    else {
      ['solar', 'wind', 'gas', 'battery'].forEach((k, i) =>
        drawSprite(g, k, 20 + (i % 2) * 190, 10 + (i >> 1) * 150, 150, ms / 1000, 0.8, 0.6)
      );
    }
    if (!RM.matches) acAnim = requestAnimationFrame(loop);
  };
  acAnim = requestAnimationFrame(loop);
}
let acAfter = null; // runs once the opening Academy closes (the first-day guide waits for it)
function closeAcademy() {
  cancelAnimationFrame(acAnim);
  $('academy').hidden = true;
  if ($('academy').dataset.starting === '1') {
    $('academy').dataset.starting = '';
    say('<p>Academy done. Every producer is now in your tray. Tap a chapter any time from the Academy button.</p>');
    const next = acAfter;
    acAfter = null;
    if (next) setTimeout(next, 300);
  }
}
$('acClose').onclick = closeAcademy;
$('academyBtn').onclick = () => openAcademy(acIdx);
