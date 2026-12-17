/* ENERGIA: everyday life on the map: cars on the streets, people on the pavements and animals grazing
   in the countryside, in both the 2D and the 3D view.
   It is only decoration: it never reads or changes the game's random numbers or its state, so every city
   (and the demo) plays exactly the same at any Quality level. The Quality slider sets how much is drawn:
   Still shows none of it, Low only a few cars, Medium adds people and animals, High fills the map.
   Positions are in tile units with (0, 0) at the map's top-left corner; a projection P(x, y) turns them
   into canvas pixels, so one set of code draws both views. */
'use strict';

// the most of each kind drawn at each Quality level (Still, Low, Medium, High)
const LIFE_CAP = {
  cars: [0, 10, 26, 60],
  people: [0, 0, 36, 110],
  animals: [0, 0, 18, 46]
};
const CAR_COLORS = ['#d9473a', '#f2f0ea', '#2f6fb3', '#f0b43a', '#3c4652', '#5fae6b', '#9aa3ad'];
const SHIRTS = ['#e8583d', '#3b82c4', '#f2c94c', '#5fb27a', '#b062c4', '#f4f1ea', '#2d3a4a'];
const SKIN = ['#f1c9a5', '#d9a47c', '#a8714d', '#6e4a33'];
let life = null,
  lifeSig = '';

// pick the streets, pavements and fields once per map (and again when a plant goes up on one of them)
function lifeBuild() {
  const city = S.city,
    free = t => t && !t.b && !t.flooded,
    isCity = t => free(t) && CITY.includes(t.type),
    // a fixed shuffle that depends only on the map, not on the game's random numbers
    mix = (arr, k) =>
      arr
        .map((a, i) => [hash(i, arr.length, k), a])
        .sort((p, q) => p[0] - q[0])
        .map(p => p[1]);
  // streets run along the edge of every row and column of two or more city tiles in a line
  const streets = [];
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0, x0 = -1; x <= MAP_W; x++) {
      const c = x < MAP_W && isCity(tileAt(city, x, y));
      if (c && x0 < 0) x0 = x;
      if (!c && x0 >= 0) {
        if (x - x0 >= 2) streets.push({ h: true, a: x0, b: x, at: y + 0.95 });
        x0 = -1;
      }
    }
  for (let x = 0; x < MAP_W; x++)
    for (let y = 0, y0 = -1; y <= MAP_H; y++) {
      const c = y < MAP_H && isCity(tileAt(city, x, y));
      if (c && y0 < 0) y0 = y;
      if (!c && y0 >= 0) {
        if (y - y0 >= 2) streets.push({ h: false, a: y0, b: y, at: x + 0.95 });
        y0 = -1;
      }
    }
  // longer streets first, so the few cars at Low quality drive along the main roads
  const roads = mix(streets, 81).sort((p, q) => q.b - q.a - (p.b - p.a));
  const cars = [];
  if (roads.length)
    for (let i = 0; i < LIFE_CAP.cars[3]; i++) {
      const r = roads[i % roads.length];
      cars.push({
        r,
        dir: hash(i, 1, 82) < 0.5 ? 1 : -1,
        v: 0.45 + hash(i, 2, 82) * 0.5, // tiles a second
        off: hash(i, 3, 82) * 40,
        col: CAR_COLORS[Math.floor(hash(i, 4, 82) * CAR_COLORS.length)]
      });
    }
  // people stroll along the pavements of homes and shops, and on beaches near town
  const walk = mix(
    city.tiles.filter(
      t =>
        free(t) && (t.type === 'residential' || t.type === 'commercial' || (t.type === 'beach' && (t.cityD ?? 99) < 5))
    ),
    83
  );
  const people = [];
  if (walk.length)
    for (let i = 0; i < LIFE_CAP.people[3]; i++) {
      const t = walk[i % walk.length],
        h = hash(i, 5, 84) < 0.5;
      people.push({
        t,
        h,
        at: (h ? t.y : t.x) + (t.type === 'beach' ? 0.3 + hash(i, 6, 84) * 0.5 : 0.86),
        a: (h ? t.x : t.y) + 0.1,
        v: 0.05 + hash(i, 7, 84) * 0.06,
        off: hash(i, 8, 84) * 10,
        shirt: SHIRTS[Math.floor(hash(i, 9, 84) * SHIRTS.length)],
        skin: SKIN[Math.floor(hash(i, 10, 84) * SKIN.length)],
        shop: t.type === 'commercial'
      });
    }
  // animals graze in small herds out in the countryside, away from town
  const north = city.climate === 'northern',
    fields = mix(
      city.tiles.filter(
        t => free(t) && ['plains', 'forest', 'hills', 'desert'].includes(t.type) && (t.cityD ?? 99) >= 2
      ),
      85
    );
  const animals = [];
  for (let i = 0, f = 0; animals.length < LIFE_CAP.animals[3] && f < fields.length; f++) {
    const t = fields[f],
      kind =
        t.type === 'forest'
          ? north
            ? 'reindeer'
            : 'deer'
          : t.type === 'hills'
            ? 'goat'
            : t.type === 'desert'
              ? 'camel'
              : hash(t.x, t.y, 86) < 0.55
                ? 'sheep'
                : 'cow',
      herd = kind === 'camel' || kind === 'deer' ? 2 : 3;
    for (let j = 0; j < herd && animals.length < LIFE_CAP.animals[3]; j++, i++)
      animals.push({
        kind,
        cx: t.x + 0.3 + hash(i, 1, 87) * 0.4,
        cy: t.y + 0.35 + hash(i, 2, 87) * 0.4,
        off: hash(i, 3, 87) * 50,
        r: 0.06 + hash(i, 4, 87) * 0.1
      });
  }
  return { cars, people, animals, lit: [] };
}

// the day's light: 0 in daylight (and before the day runs), 1 at deep night
const lifeDark = () => (S.running ? Math.max(0, 1 - Math.min(1, sunShape(S.hour) * 2.2)) : 0);

/* Draw the cars, people and animals. u is a tile's width on screen in pixels, P(x, y) projects a map point
   to the canvas, and W, H are the canvas size, so off-screen life is skipped when the 3D view is zoomed in. */
function drawLife(time, fx, u, P, wx, hid = null) {
  if (life) life.lit.length = 0;
  if (fx < 1 || S.layer !== 'none' || !S.city) return;
  const sig = cacheGen + '|' + S.city.seed + '|' + MAP_W + '|' + S.b.map(b => b.x + ',' + b.y).join(';');
  if (sig !== lifeSig || !life) {
    lifeSig = sig;
    life = lifeBuild();
  }
  const W = canvas.width,
    H = canvas.height,
    seen = (x, y) => x > -u && y > -u && x < W + u && y < H + u,
    dark = lifeDark(),
    wet = wx === 'storm';
  life.u = u;
  // cars: a small body with a darker roof, keeping to their own side of the street
  const nCars = Math.round(LIFE_CAP.cars[fx] * (1 - dark * 0.35));
  if (u >= 3)
    for (let i = 0; i < nCars && i < life.cars.length; i++) {
      const c = life.cars[i],
        r = c.r,
        len = r.b - r.a,
        p = (time * c.v + c.off) % (len + 0.3),
        along = c.dir > 0 ? r.a - 0.15 + p : r.b + 0.15 - p,
        lane = r.at + (c.dir > 0 ? 0.03 : -0.03),
        L = 0.11,
        Wd = 0.055;
      if (along < r.a || along > r.b) continue; // between trips, just off the end of the street
      const pt = (a, l) => (r.h ? P(a, l) : P(l, a)),
        [mx, my] = pt(along, lane);
      if (!seen(mx, my) || (hid && (r.h ? hid(along, lane) : hid(lane, along)))) continue;
      const q = [
        pt(along - L, lane - Wd),
        pt(along + L, lane - Wd),
        pt(along + L, lane + Wd),
        pt(along - L, lane + Wd)
      ];
      ctx.fillStyle = c.col;
      ctx.beginPath();
      ctx.moveTo(q[0][0], q[0][1]);
      for (let j = 1; j < 4; j++) ctx.lineTo(q[j][0], q[j][1]);
      ctx.closePath();
      ctx.fill();
      if (u >= 10) {
        const roof = [pt(along - L * 0.35, lane - Wd * 0.6), pt(along + L * 0.3, lane + Wd * 0.6)];
        ctx.fillStyle = 'rgba(30,40,52,.55)';
        ctx.beginPath();
        ctx.moveTo(roof[0][0], roof[0][1]);
        ctx.lineTo(...pt(along + L * 0.3, lane - Wd * 0.6));
        ctx.lineTo(roof[1][0], roof[1][1]);
        ctx.lineTo(...pt(along - L * 0.35, lane + Wd * 0.6));
        ctx.closePath();
        ctx.fill();
      }
      // remember where the lamps are for the night pass
      if (dark > 0.3) life.lit.push(pt(along + c.dir * L, lane), pt(along - c.dir * L, lane));
    }
  // people: a shirt and a head, walking up and down the pavement; most go home after dark or in the rain
  const nPeople = Math.round(LIFE_CAP.people[fx] * (1 - dark * 0.8) * (wet ? 0.45 : 1));
  if (u >= 7) {
    const z = Math.max(1, u * 0.04);
    for (let i = 0; i < nPeople && i < life.people.length; i++) {
      const m = life.people[i],
        k = (time * m.v + m.off) % 2,
        a = m.a + (k < 1 ? k : 2 - k) * 0.8, // there and back along the tile
        [x, y] = m.h ? P(a, m.at) : P(m.at, a);
      if (!seen(x, y) || (hid && (m.h ? hid(a, m.at) : hid(m.at, a)))) continue;
      const step = Math.abs(Math.sin(time * 7 + m.off)) * z * 0.5;
      ctx.fillStyle = m.shirt;
      ctx.fillRect(x - z * 0.6, y - z * 2.2 - step, z * 1.2, z * 1.6);
      ctx.fillStyle = m.skin;
      ctx.fillRect(x - z * 0.45, y - z * 3.1 - step, z * 0.9, z * 0.9);
      if (wet && u >= 14) {
        // an umbrella
        ctx.fillStyle = m.shirt;
        ctx.beginPath();
        ctx.arc(x, y - z * 3.3 - step, z * 1.5, Math.PI, 0);
        ctx.fill();
      }
    }
  }
  // animals: grazing slowly in small circles, heads down now and then
  const nAnimals = LIFE_CAP.animals[fx];
  if (u >= 6) {
    const z = Math.max(1, u * 0.045);
    for (let i = 0; i < nAnimals && i < life.animals.length; i++) {
      const n = life.animals[i],
        ang = time * 0.12 + n.off,
        ax = n.cx + Math.cos(ang) * n.r,
        ay = n.cy + Math.sin(ang) * n.r * 0.6,
        [x, y] = P(ax, ay);
      if (!seen(x, y) || (hid && hid(ax, ay))) continue;
      const face = Math.sin(ang) > 0 ? -1 : 1, // which way it walks round
        graze = Math.sin(time * 0.9 + n.off * 3) > 0.3 ? z * 0.5 : 0;
      drawAnimal(n.kind, x, y, z, face, graze);
    }
  }
}
// one animal standing at (x, y) on screen, facing left (-1) or right (1)
function drawAnimal(kind, x, y, z, face, graze) {
  const A = {
    sheep: ['#f4f1ea', '#3a3430', 1.6, 1.1],
    cow: ['#f2efe9', '#2d2a28', 2.1, 1.3],
    deer: ['#a26a3c', '#7a4e2a', 1.9, 1.2],
    reindeer: ['#8c7a68', '#5c4c3e', 1.9, 1.2],
    goat: ['#d9d2c4', '#6a5f54', 1.6, 1.1],
    camel: ['#d0a56a', '#a87d48', 2.4, 1.8]
  }[kind];
  const [body, head, w, h] = A;
  // legs
  ctx.fillStyle = head;
  ctx.fillRect(x - z * w * 0.4, y - z * 0.8, z * 0.3, z * 0.8);
  ctx.fillRect(x + z * w * 0.25, y - z * 0.8, z * 0.3, z * 0.8);
  // body
  ctx.fillStyle = body;
  ctx.fillRect(x - (z * w) / 2, y - z * (0.8 + h), z * w, z * h);
  if (kind === 'cow') {
    ctx.fillStyle = head;
    ctx.fillRect(x - z * 0.2, y - z * (0.6 + h), z * 0.5, z * 0.5);
  }
  if (kind === 'camel') {
    ctx.fillStyle = body;
    ctx.fillRect(x - z * 0.5, y - z * (1.3 + h), z * 0.9, z * 0.6);
  }
  // head, lowered while grazing
  ctx.fillStyle = kind === 'sheep' || kind === 'cow' ? head : body;
  const hx = x + (face * z * w) / 2 + (face > 0 ? 0 : -z * 0.8),
    hy = y - z * (0.6 + h) - z * 0.5 + graze;
  ctx.fillRect(hx, hy, z * 0.8, z * 0.8);
  if ((kind === 'deer' || kind === 'reindeer') && !graze) {
    // antlers
    ctx.fillStyle = '#5a412a';
    ctx.fillRect(hx + z * 0.1, hy - z * 0.6, z * 0.18, z * 0.6);
    ctx.fillRect(hx + z * 0.5, hy - z * 0.6, z * 0.18, z * 0.6);
  }
}
// headlights and tail lights, drawn over the night shade so they glow in the dark
function drawLifeLights() {
  if (!life || !life.lit.length) return;
  const dark = lifeDark();
  if (dark <= 0.3) return;
  const z = Math.max(1.2, life.u * 0.06);
  ctx.globalAlpha = Math.min(1, dark * 1.4);
  for (let i = 0; i < life.lit.length; i += 2) {
    const [fx, fy] = life.lit[i],
      [bx, by] = life.lit[i + 1];
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(fx - z / 2, fy - z / 2, z, z);
    ctx.fillStyle = '#ff4a3a';
    ctx.fillRect(bx - z * 0.4, by - z * 0.4, z * 0.8, z * 0.8);
  }
  ctx.globalAlpha = 1;
}
