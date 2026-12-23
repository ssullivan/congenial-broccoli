// The village itself: geometry, snow, weather and people. No DOM, no Math.random:
// the same night number always plays out the same way until somebody meddles.
(function (root) {
'use strict';
const W = 480, H = 240, GY = 172, RIVER = 184;
const NIGHT = 960;            // minutes, 16:00 to 08:00
const DT = 1 / 30;            // seconds per tick
const MIN_PER_SEC = 4 / 3;    // village minutes per real second at 1x: a night takes 12 minutes
const hm = (h, m = 0) => (h * 60 + m - 960 + 1440) % 1440;
const clock = t => {
  const m = (Math.floor(t) + 960) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const count = (n, one, many = one + 's') => (NUM[n] || n) + ' ' + (n === 1 ? one : many);
const cap = s => s[0].toUpperCase() + s.slice(1);
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

function rng(seed) {          // mulberry32
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function createVillage(night) {
  const R = rng(night * 7919 + 13);
  const rnd = (a, b) => a + R() * (b - a);
  const int = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = a => a[Math.floor(R() * a.length)];
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // Night numbers count days from 1 January 2020, so every night has a date, and two of them are special.
  const date = new Date(Date.UTC(2020, 0, 1 + night)), md = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  const carols = md === 1224, newYear = md === 1231;

  const S = {
    date, carols, newYear, singing: false, mitten: null, aurora: 0, rockets: [], sparks: [], flash: null,
    night, t: 0, ticks: 0, done: false, diary: [], people: [], houses: [], lamps: [],
    px: new Uint32Array(W * H),      // painted colour, 0 = nothing built here
    solid: new Uint8Array(W * H),    // things snow can rest on
    snow: new Uint8Array(W * H),     // snow resting on them
    ground: new Uint8Array(W),       // snow depth along the street
    flakes: [], balls: [], items: [], meteor: null, sled: null,
    gust: 0, snowfall: 1, bells: 0, events: [],
    stats: { thrown: 0, hits: 0, meteors: 0, shed: 0 },
  };
  const log = text => S.diary.push({ t: S.t, time: clock(S.t), text });
  S.log = log;

  // ---------- building ----------
  const put = (x, y, c, solid) => {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    S.px[y * W + x] = c; if (solid) S.solid[y * W + x] = 1;
  };
  const rect = (x, y, w, h, c, solid) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c, solid); };
  const shade = (c, f) => {
    const g = v => clamp(Math.round(v * f), 1, 255);
    return g(c >> 16) << 16 | g(c >> 8 & 255) << 8 | g(c & 255);
  };

  const WALLS = [0xb5533f, 0xd6a96a, 0x6f8f86, 0xc9bda6, 0x8a5a6b, 0x5f7a94, 0xc27a4a, 0xa8a06a];
  const ROOFS = [0x4a3038, 0x3a3f4d, 0x5a3a2c, 0x3d4a42];
  const DOORS = [0x7a1f2b, 0x1f5a55, 0x2f3f6b, 0xd9a441, 0x3f6b3a];
  const walls = shuffle(WALLS);

  function house(x, w, tall, name) {
    const wall = walls.pop(), roof = pick(ROOFS), cx = x + (w >> 1);
    const h = { id: S.houses.length, x, w, name, windows: [], tall, wall, step: [], residents: [], oven: false };
    const wallH = tall ? 33 : 19, top = GY - wallH;
    for (let j = 0; j < wallH; j++) for (let i = 0; i < w; i++) {
      const course = (j % 4 === 3) || ((i + (j >> 2) * 3) % 7 === 0 && j % 4 !== 3 && !(j & 1));
      put(x + i, top + j, shade(wall, course ? .86 : i < 1 || i >= w - 1 ? .75 : 1));
    }
    if (tall) {                       // ridge along the street
      for (let j = 0; j < 14; j++) {
        const inset = 13 - j;
        rect(x - 3 + inset, top - 14 + j, w + 6 - 2 * inset, 1, shade(roof, j % 3 === 2 ? .78 : 1), true);
      }
      h.top = top - 14;
      rect(x - 2, top, w + 4, 1, shade(wall, .5));
    } else {                          // gable end facing us
      const half = w / 2 + 3;
      for (let i = -3; i < w + 3; i++) {
        const y0 = Math.round(top - (half - Math.abs(x + i + .5 - (x + w / 2))));
        for (let y = y0; y < top + 1; y++) {
          const edge = y < y0 + 4;
          if (edge) put(x + i, y, shade(roof, y === y0 + 3 ? .7 : 1), true);
          else if (i >= 0 && i < w) put(x + i, y, shade(wall, (y & 3) === 3 ? .86 : .95));
        }
      }
      h.top = Math.round(top - half);
    }
    // chimney
    const side = R() < .5 ? -1 : 1, chx = Math.round(cx + side * w * .24) - 2;
    let cy = 0; while (!S.solid[cy * W + chx + 2]) cy++;
    const chTop = cy - 9;
    for (let y = chTop; y < cy + 5; y++) for (let i = 0; i < 5; i++)
      if (!S.solid[y * W + chx + i]) put(chx + i, y, shade(0x8a4a3c, (y + i) % 3 ? 1 : .8), true);
    rect(chx - 1, chTop, 7, 2, 0x5a3a34, true);
    h.chimney = { x: chx + 2, y: chTop - 1 };
    // door, windows
    const doorLeft = R() < .5, dx = doorLeft ? x + 6 : x + w - 14, dc = pick(DOORS);
    rect(dx - 1, GY - 14, 10, 14, shade(wall, .55));
    rect(dx, GY - 13, 8, 13, dc);
    rect(dx + 3, GY - 13, 1, 13, shade(dc, .75));
    put(dx + (doorLeft ? 6 : 1), GY - 6, 0xf0d890);
    h.door = dx + 4;
    const win = (wx, wy, ww, wh, floor) => {
      rect(wx - 1, wy - 1, ww + 2, wh + 2, 0xe9e2d2); rect(wx, wy, ww, wh, 0x1b2a33);
      rect(wx - 2, wy + wh + 1, ww + 4, 1, shade(wall, .6), true);
      h.windows.push({ x: wx, y: wy, w: ww, h: wh, floor, lit: false });
    };
    const x0 = doorLeft ? dx + 13 : x + 5, x1 = doorLeft ? x + w - 5 : dx - 5;
    const n = x1 - x0 > 24 ? 2 : 1, ww = n === 2 ? 9 : 11;
    for (let i = 0; i < n; i++) win(Math.round(x0 + (x1 - x0) * (i + .5) / n - ww / 2), GY - 13, ww, 8, 'down');
    if (tall) for (let i = 0; i < 3; i++) win(Math.round(x + w * (i + .5) / 3 - 3.5), top + 4, 7, 8, 'up');
    else win(cx - 3, top - 10, 7, 8, 'up');
    S.houses.push(h);
    return h;
  }

  function chapel(x) {
    const st = 0x9a94a0, top = GY - 58;
    for (let j = 0; j < 58; j++) for (let i = 0; i < 18; i++) put(x + i, top + j, shade(st, (j % 5 === 4 || (i + (j / 5 | 0) * 4) % 9 === 0) ? .84 : 1));
    for (let j = 0; j < 26; j++) { const half = 1 + j * 10 / 25; for (let i = Math.floor(9 - half); i < Math.ceil(9 + half); i++) put(x + i, top - 26 + j, shade(0x3f5a58, i < 9 ? 1 : .8), true); }
    rect(x + 8, top - 34, 2, 9, 0xd9b65a); rect(x + 6, top - 31, 6, 1, 0xd9b65a);
    // nave
    for (let j = 0; j < 24; j++) for (let i = 18; i < 40; i++) put(x + i, GY - 24 + j, shade(st, (j % 5 === 4) ? .8 : .92));
    for (let j = 0; j < 12; j++) rect(x + 18, GY - 36 + j, 13 + j, 1, shade(0x3a3f4d, j % 3 === 2 ? .8 : 1), true);
    S.chapel = { x, clock: { x: x + 9, y: top + 11 }, windows: [{ x: x + 22, y: GY - 18, w: 4, h: 11 }, { x: x + 31, y: GY - 18, w: 4, h: 11 }] };
    for (const w of S.chapel.windows) { rect(w.x - 1, w.y - 1, w.w + 2, w.h + 2, shade(st, .6)); rect(w.x, w.y, w.w, w.h, 0x25323c); }
    rect(x + 5, GY - 14, 8, 14, 0x5a4030); rect(x + 8, GY - 14, 1, 14, 0x3a2a20);
    for (let y = -6; y <= 6; y++) for (let i = -6; i <= 6; i++) if (y * y + i * i < 40) put(x + 9 + i, top + 11 + y, y * y + i * i > 26 ? 0x4a4650 : 0xf2ead2);
  }

  function fir(cx, h, half, deco) {
    rect(cx - 1, GY - 5, 3, 5, 0x4a3226);
    const tiers = 5, th = h / tiers, spots = [];
    for (let k = 0; k < tiers; k++) for (let j = 0; j < th + 3; j++) {
      const y = Math.round(GY - 4 - h + k * th + j), r = (k * .72 + .25 + j / th) * half / (tiers * .78);
      for (let i = -Math.round(r); i <= Math.round(r); i++)
        put(cx + i, y, shade(0x2f5a40, (i * 7 + y * 5) % 4 === 0 ? .72 : i < 0 ? 1.08 : .92), true);
    }
    if (deco) {
      for (let k = 0; k < 5; k++) for (let i = 0; i < 2 + (k > 1) + (k > 3); i++) {
        const n = 2 + (k > 1) + (k > 3), y = Math.round(GY - 4 - h + (k + .85) * th), r = half * (.22 + k * .17);
        spots.unshift({ x: Math.round(cx + (n === 1 ? 0 : -r + 2 * r * i / (n - 1)) * .85), y, c: (k + i) % 4 });
      }
      S.fir = { x: cx, y: GY - 5 - h, spots, hung: 0, lit: false, half };
    }
  }

  function bareTree(x, h) {
    const limb = (x, y, a, len, w) => {
      for (let i = 0; i < len; i++) { x += Math.cos(a); y += Math.sin(a); rect(Math.round(x), Math.round(y), w, 1, 0x4a3a3a, true); }
      if (len > 4) { limb(x, y, a - rnd(.35, .75), len * rnd(.6, .75), Math.max(1, w - 1)); limb(x, y, a + rnd(.35, .75), len * rnd(.6, .75), Math.max(1, w - 1)); }
    };
    limb(x, GY, -Math.PI / 2 + rnd(-.1, .1), h, 3);
  }

  bareTree(12, 17);
  fir(469, 40, 11);
  house(24, int(42, 48), R() < .5);
  house(84, int(44, 48), true);
  chapel(146);
  fir(226, 56, 18, true);
  house(262, 52, false, 'the bakery');
  house(332, int(40, 44), R() < .6);
  house(391, int(46, 54), R() < .4);
  const bakery = S.houses[2];
  // the bakery's striped awning and hanging sign
  { const w = bakery.windows.filter(w => w.floor === 'down'), a = w[0].x - 3, b = w[w.length - 1].x + w[w.length - 1].w + 3;
    for (let i = a; i < b; i++) for (let j = 0; j < 4; j++) put(i, w[0].y - 5 + j, (i - a >> 2) & 1 ? 0xf0e6d6 : 0xb83a3a, true); }
  for (const x of [78, 139, 190, 252, 323, 384, 454]) {
    rect(x, GY - 24, 1, 24, 0x2a3238); rect(x - 1, GY - 2, 3, 2, 0x2a3238);
    rect(x - 2, GY - 30, 5, 1, 0x2a3238, true); rect(x - 1, GY - 31, 3, 1, 0x2a3238, true); rect(x - 2, GY - 25, 5, 1, 0x2a3238);
    S.lamps.push({ x, y: GY - 27, lit: false });
  }
  S.snowman = { x: 201, mass: 0, need: 44, done: false };

  // yesterday's snow
  const ph = rnd(0, 9), old = rnd(1.6, 3.6);
  for (let x = 0; x < W; x++) S.ground[x] = Math.round(old + Math.sin(x * .07 + ph) + Math.sin(x * .19 + ph * 2) * .6);
  for (let x = 0; x < W; x++) for (let y = 1; y < GY; y++)
    if (S.solid[y * W + x] && !S.solid[(y - 1) * W + x] && !S.px[(y - 1) * W + x]) S.snow[(y - 1) * W + x] = 1;

  // ---------- weather ----------
  const w1 = rnd(0, 6.28), w2 = rnd(0, 6.28), bias = rnd(.4, .68);
  S.cloudAt = t => clamp(bias + .42 * Math.sin(t / 120 + w1) + .22 * Math.sin(t / 47 + w2), 0, 1);
  S.wind = 0;
  const squall = R() < .35 ? { t: rnd(110, 700), dir: pick([-1, 1]), left: 1.6 } : null;
  // The northern lights pick the clearest part of the night, if there is one.
  let northern = null;
  if (R() < .5) {
    let best = 1; for (let t = 300; t < 660; t += 10) { const c = (S.cloudAt(t - 25) + S.cloudAt(t) + S.cloudAt(t + 25)) / 3; if (c < best) { best = c; northern = t; } }
    if (best > .22) northern = null;
  }

  const blocked = (x, y) => x < 0 || x >= W || y >= GY || S.solid[y * W + x] || S.snow[y * W + x];
  function settleRoof(x, y) {
    for (let n = 0; y > 0 && blocked(x, y); n++, y--) if (n > 4) return;   // blown into something from the side
    for (let n = 0; n < H; n++) {
      if (y < 0) return;
      if (!blocked(x, y + 1)) { y++; continue; }
      const l = x > 0 && !blocked(x - 1, y) && !blocked(x - 1, y + 1) && !blocked(x - 1, y + 2);
      const r = x < W - 1 && !blocked(x + 1, y) && !blocked(x + 1, y + 1) && !blocked(x + 1, y + 2);
      if (!l && !r) break;
      x += l && r ? (R() < .5 ? -1 : 1) : l ? -1 : 1;
      y++;
    }
    if (y >= GY - 1) return settleGround(x);
    S.snow[y * W + x] = 1;
    let depth = 0; while (S.snow[(y + depth) * W + x]) depth++;
    if (depth > 7) knock(x, y, 7, 2);
  }
  function settleGround(x) {
    const g = S.ground;
    for (let n = 0; n < 12; n++) {
      const l = x > 0 ? g[x - 1] : 99, r = x < W - 1 ? g[x + 1] : 99;
      if (l < g[x] - 1 && l <= r) x--; else if (r < g[x] - 1) x++; else break;
    }
    if (g[x] < 16) g[x]++;
  }
  // Shake loose the snow near (x, y). Returns how much came down.
  function knock(x, y, radius, keep = 0) {
    let n = 0;
    for (let i = Math.max(0, x - radius); i <= Math.min(W - 1, x + radius); i++) {
      let left = 0;
      let end = Math.max(0, y - 14); while (end > 0 && S.snow[(end - 1) * W + i]) end--;
      for (let j = Math.min(GY - 1, y + 14); j >= end; j--) {
        const k = j * W + i;
        if (!S.snow[k]) continue;
        if (left < keep) { left++; continue; }
        S.snow[k] = 0; n++;
        S.flakes.push({ x: i, y: j, vy: rnd(28, 60), drift: rnd(-5, 5), front: true, stick: true, clump: true });
      }
    }
    if (n) { S.stats.shed += n; S.events.push('thump'); }
    return n;
  }
  S.knock = knock;

  function weather() {
    const cloud = S.cloud = S.cloudAt(S.t);
    S.gust *= .985;
    if (squall && S.t > squall.t && squall.left > 0) { squall.left -= DT; S.gust = squall.dir * 55; }
    if (Math.abs(S.gust) > 42) for (const l of S.lamps) if (l.lit && R() < DT * .3) { l.lit = false; blown.push(l); }
    S.aurora = northern ? clamp(1.4 - Math.abs(S.t - northern) / 38, 0, 1) * clamp(1.5 - cloud * 3, 0, 1) : 0;
    S.wind = 5 * Math.sin(S.t / 33 + w1) + 3 * Math.sin(S.t / 9 + w2) + S.gust;
    S.falling = clamp((cloud - .38) / .45, 0, 1) * S.snowfall;
    const rate = S.falling * 85 * DT;
    for (let n = Math.floor(rate + R()); n > 0; n--)
      S.flakes.push({ x: rnd(-40, W + 40), y: -2, vy: rnd(14, 30), drift: rnd(-4, 4), front: R() < .45, stick: R() < .15, ph: rnd(0, 6) });
    const F = S.flakes; let keep = 0;
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      f.y += f.vy * DT;
      f.x += (S.wind * (f.clump ? .2 : 1) + f.drift + (f.clump ? 0 : Math.sin(f.y * .12 + f.ph) * 5)) * DT;
      const x = Math.floor(f.x), y = Math.floor(f.y);
      if (x < 0 || x >= W || y < 0) { if (y < GY && x > -60 && x < W + 60) F[keep++] = f; continue; }
      if (y >= GY - 1 - S.ground[x]) { if (f.stick) settleGround(x); continue; }
      if (!f.front && blocked(x, y)) { if (f.stick) settleRoof(x, Math.max(0, y - 1)); continue; }
      F[keep++] = f;
    }
    F.length = keep;
    // falling stars, when there is sky to see them in
    if (S.meteor) { const m = S.meteor; m.x += m.vx * DT; m.y += m.vy * DT; if ((m.life -= DT) < 0) S.meteor = null; }
    else if (cloud < .42 && S.t > 120 && S.t < 830 && R() < DT / 14) {
      S.meteor = { x: rnd(60, 420), y: rnd(8, 45), vx: rnd(60, 120) * pick([-1, 1]), vy: rnd(18, 40), life: .9 };
      S.stats.meteors++;
      for (const p of S.people) if (p.gazing) p.seen++;
    }
  }

  // The wind has a moment to finish what it is doing, then it goes in the diary once.
  let blown = [];
  function windDamage() {
    if (!blown.length || Math.abs(S.gust) > 42) return;
    const left = S.lamps.filter(l => l.lit).length;
    log(`The wind blew out ${blown.length === 1 ? 'a lamp' : count(blown.length, 'lamp')}. ${left ? cap(NUM[left]) + (left === 1 ? ' is' : ' are') + ' still burning' : 'The street went dark'}.`);
    blown = [];
  }

  // ---------- people ----------
  const names = shuffle(['Odile', 'Bram', 'Tove', 'Anselm', 'Ines', 'Pell', 'Marit', 'Corin', 'Wren', 'Hale', 'Sunniva', 'Ivo', 'Juno', 'Rafe', 'Edda', 'Noor']);
  const coats = shuffle([0xc23b3b, 0xe0a030, 0x3f8f7a, 0x5a6fb0, 0xb0508a, 0xd8d0c0, 0x7a9a3a, 0xd07040]);
  const person = (home, role, extra) => {
    const p = Object.assign({ name: names.pop(), role, home, x: home.door, inside: home, room: 'down', awake: true, coat: coats.pop(), speed: 14, tall: 9, dir: 1, moving: false, doing: 'at home', step: 0, seen: 0, human: true }, extra);
    S.people.push(p); if (p.human) home.residents.push(p); return p;
  };
  const [H0, H1, , H3, H4] = S.houses;
  const lighter = person(H0, 'lamplighter', { speed: 15 });
  const parent = person(H1, 'parent');
  const kids = [person(H1, 'child', { tall: 6, speed: 17 }), person(H1, 'child', { tall: 6, speed: 16 })];
  const baker = person(bakery, 'baker');
  const post = person(H3, 'postal worker', { speed: 16 });
  const gazer = person(H4, 'stargazer', { speed: 11 });
  H0.name = `${lighter.name}'s house`; H1.name = `${parent.name}'s house`; H3.name = `${post.name}'s house`; H4.name = `${gazer.name}'s house`;
  const cat = person(H0, 'cat', { name: 'the cat', human: false, cat: true, tall: 3, speed: 15, inside: null, x: rnd(30, 440), coat: pick([0x3a3038, 0xd08a48, 0xb8b0a8]) });
  const awakeIn = h => S.people.filter(p => p.human && p.inside === h && p.awake);
  S.awakeIn = awakeIn;

  function* wait(m) { const e = S.t + m; while (S.t < e) yield; }
  function* until(t) { while (S.t < t) yield; }
  function* walk(p, x, stop) {
    p.moving = true;
    while (Math.abs(p.x - x) > .6) {
      if (stop && stop()) break;
      const px = clamp(Math.round(p.x), 0, W - 1), deep = S.ground[px];
      p.dir = Math.sign(x - p.x);
      p.x += p.dir * Math.min(Math.abs(x - p.x), p.speed / (1 + (p.human ? deep * .05 : deep * .02)) * DT);
      p.step += p.speed * DT;
      const nx = clamp(Math.round(p.x), 0, W - 1);
      if (nx !== px) {                              // feet flatten bumps, and now and then leave a print
        const g = S.ground, l = Math.max(0, nx - 1), r = Math.min(W - 1, nx + 1), low = g[l] < g[r] ? l : r;
        if (g[nx] > g[low] + 1) { g[nx]--; g[low]++; }
        else if (g[nx] > 2 && nx % 9 === 0 && g[nx] >= Math.max(g[l], g[r])) g[nx]--;
      }
      yield;
    }
    p.moving = false;
  }
  function* leave(p) {
    if (p.inside) { p.x = p.inside.door; p.inside = null; p.room = null; p.awake = true; yield* wait(1); }
    checkStep(p);
  }
  function checkStep(p) {
    const h = p.home;
    if (Math.abs(p.x - h.door) < 2 && h.step.length) {
      for (const it of h.step) { S.items.splice(S.items.indexOf(it), 1); log(`${p.name} found ${it.what} on the step${it.sniffed ? ', with a nose print on it' : ''}.`); }
      h.step = [];
    }
  }
  function* goIn(p, h) { yield* walk(p, h.door); checkStep(p); p.inside = h; p.room = 'down'; p.doing = h === p.home ? 'at home' : 'visiting ' + h.name; }
  function* sleep(p, wake) {
    p.room = 'up'; p.doing = 'getting ready for bed';
    yield* wait(rnd(14, 32));
    p.awake = false; p.poked = false; p.doing = 'asleep';
    while (S.t < wake) {
      if (p.poked) {
        p.poked = false; p.awake = true; p.doing = 'awake, and wondering about the light';
        yield* wait(rnd(8, 16));
        p.awake = false; p.poked = false; p.doing = 'asleep';
      }
      yield;
    }
    p.awake = true; p.room = 'down'; p.doing = 'having breakfast';
  }
  // Stand with everyone else in the square until it is over.
  function* together(p, from, to, x, doing) {
    yield* until(from);
    if (S.t > to - 12) return;
    yield* leave(p); p.doing = 'walking to the square'; yield* walk(p, x);
    p.dir = x > S.fir.x && carols ? -1 : 1; p.together = true; p.doing = doing;
    yield* until(to); p.together = false;
    p.doing = 'walking home'; yield* goIn(p, p.home);
  }
  const place = p => S.fir.x + ({ lamplighter: 21, parent: 27, 'postal worker': 33, stargazer: 39, baker: 45 }[p.role] || (p === kids[0] ? 9 : -10));
  function* sing(p) { if (carols) yield* together(p, hm(20, 12), hm(21, 18), place(p), 'singing round the tree'); }
  function* toast(p) { if (newYear) yield* together(p, hm(23, 22), hm(0, 24), place(p), 'waiting for midnight'); }

  // Knock at a door: someone awake takes it in, otherwise it waits on the step.
  function* deliver(p, h, what) {
    yield* walk(p, h.door + 5);
    yield* wait(3);
    const who = awakeIn(h)[0];
    if (who) log(`${p.name} brought ${what} to ${who.name}.`);
    else {
      const it = { x: h.door - 3 + h.step.length * 4, what, house: h, bread: p === baker };
      h.step.push(it); S.items.push(it);
      log(`${cap(h.name)} was dark, so ${p.name} left ${what} on the step.`);
    }
  }

  const life = [];
  const live = (p, gen) => life.push({ p, gen });

  // Indoors but keeping an eye on the street: a dark lamp gets seen to.
  function* mindLamps(p, t) {
    while (S.t < t) {
      const l = S.lamps.find(l => !l.lit);
      if (l && Math.abs(S.gust) < 5) {
        yield* wait(4); yield* leave(p); p.doing = 'going out to relight the lamps'; let n = 0;
        for (let l; (l = S.lamps.filter(l => !l.lit).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0]);) {
          yield* walk(p, l.x - 3); p.dir = 1; p.reach = true; yield* wait(3); p.reach = false; l.lit = true; n++; S.events.push('lamp');
        }
        log(`${p.name} went back out and relit ${n === 1 ? 'the lamp' : count(n, 'lamp')}.`);
        p.doing = 'walking home'; yield* goIn(p, p.home);
      }
      yield;
    }
  }

  live(lighter, function* (p) {
    p.doing = 'filling the oil can';
    yield* until(hm(16, int(8, 25)));
    const order = S.lamps.slice(); if (R() < .3) order.reverse();
    yield* leave(p); p.doing = 'lighting the lamps';
    for (const [i, l] of order.entries()) {
      yield* walk(p, l.x - 3); p.dir = 1; p.reach = true; yield* wait(3); p.reach = false; l.lit = true; S.events.push('lamp');
      if (i === 0) log(`${p.name} lit the first lamp.`);
      if (i === order.length - 1) {
        const n = S.lamps.filter(l => l.lit).length;
        log(`${p.name} lit the last lamp. ${n === order.length ? `All ${NUM[n]} are burning` : `The wind has already had ${NUM[order.length - n]} of them`}.`);
      }
    }
    p.doing = 'walking home'; yield* goIn(p, p.home);
    yield* mindLamps(p, hm(19, int(20, 50)));
    if (carols) yield* sing(p); else {      // an evening visit, if the neighbour is in
    yield* leave(p); p.doing = `walking over to see ${gazer.name}`;
    const h = gazer.home; yield* walk(p, h.door - 5); yield* wait(3);
    if (gazer.inside === h && gazer.awake) {
      yield* goIn(p, h); const from = S.t; yield* until(hm(21, int(0, 25)));
      log(`${p.name} and ${gazer.name} said goodnight after ${Math.round((S.t - from) / 5) * 5} minutes of talk.`);
      p.inside = null; p.x = h.door;
    } else log(`${p.name} knocked for ${gazer.name}, but nobody answered.`);
    p.doing = 'walking home'; yield* goIn(p, p.home); }
    yield* mindLamps(p, S.t + rnd(20, 60)); yield* toast(p);
    yield* sleep(p, hm(5, int(5, 15)));
    yield* until(hm(5, 32)); yield* leave(p); p.doing = 'putting out the lamps';
    const cold = S.lamps.filter(l => !l.lit).length;
    if (cold) log(`${p.name} came out to find ${cold === 1 ? 'one lamp' : count(cold, 'lamp')} already dark.`);
    for (const l of S.lamps.slice().reverse()) { yield* walk(p, l.x - 3); p.reach = true; yield* wait(1.5); p.reach = false; l.lit = false; }
    log(`${p.name} put out the last lamp.`);
    p.doing = 'walking home'; yield* goIn(p, p.home);
  });

  let called = false, angels = 0;
  kids.forEach((p, i) => live(p, function* (p) {
    const other = kids[1 - i], sm = S.snowman;
    p.doing = 'looking for mittens';
    yield* until(hm(16, 32) + i * 3 + rnd(0, 6)); yield* leave(p);
    const build = function* (over) {
      while (!over() && !sm.done) {
        p.doing = 'gathering snow for the snowman';
        let best = sm.x, score = -1;
        for (let n = 0; n < 9; n++) { const x = int(sm.x - 58, sm.x + 40); const s = S.ground[x] + S.ground[x + 1] + S.ground[x + 2] - Math.abs(x - sm.x) * .03; if (Math.abs(x - sm.x) > 9 && s > score) { score = s; best = x; } }
        yield* walk(p, best, over); if (over()) break;
        yield* wait(1.5);
        let got = 0; for (let x = best - 1; x <= best + 3; x++) while (S.ground[x] > 1 && got < 6) { S.ground[x]--; got++; }
        p.carry = got > 0;
        yield* walk(p, sm.x + (i ? 8 : -8), over); p.carry = false; p.dir = i ? -1 : 1;
        if (over()) break;
        yield* wait(1.5);
        if (!sm.done && got) { sm.mass += got; S.events.push('pat');
          if (sm.mass >= sm.need) { sm.done = true; log(`${kids[0].name} and ${kids[1].name} finished the snowman. It took ${sm.mass} handfuls of snow.`); } }
      }
    };
    yield* build(() => called);
    while (!called) {
      if (!S.mitten && S.t > hm(17, 40) && R() < .03) S.mitten = { x: clamp(Math.round(p.x), 170, 238), owner: p, t: S.t, state: 'lost', depth: S.ground[Math.round(p.x)] };
      if (R() < .25) {
        p.doing = 'making a snow angel'; p.lying = true; yield* wait(5); p.lying = false; angels++;
        for (let x = Math.round(p.x) - 4; x <= p.x + 4; x++) if (S.ground[x] > 1) S.ground[x]--;
      } else {
        p.doing = 'throwing snowballs'; yield* walk(p, sm.x + (i ? 18 : -22) + rnd(-12, 12), () => called); if (called) break;
        p.dir = Math.sign(other.x - p.x) || 1;
        if (!other.inside) { const d = other.x - p.x + rnd(-9, 9), T = .75; S.balls.push({ x: p.x, y: GY - 6 - S.ground[Math.round(p.x)], vx: d / T, vy: -34, by: p, at: other }); S.stats.thrown++; }
        yield* wait(rnd(2, 5));
      }
    }
    p.lying = false; p.doing = 'being called in for supper'; yield* goIn(p, p.home);
    if (S.mitten && S.mitten.owner === p) log(`${p.name} came in with one mitten.`);
    yield* sing(p); yield* toast(p);
    yield* until(hm(20, int(5, 25)) + i * 8); yield* sleep(p, hm(7, int(0, 12)));
    if (!sm.done) { yield* wait(5); yield* leave(p); yield* build(() => S.t > hm(7, 48)); yield* goIn(p, p.home); }
    else if (i === 0) { yield* wait(8); yield* leave(p); p.doing = 'checking on the snowman'; yield* walk(p, sm.x - 9); log(`${p.name} ran out to check on the snowman. Still there.`); yield* wait(6);
      const m = S.mitten, time = m && S.t + (Math.abs(m.x - p.x) + Math.abs(m.x - p.home.door)) / 8 + 6 < NIGHT;
      if (time && m.state === 'hung') { p.doing = 'fetching a mitten'; yield* walk(p, m.x - 2); yield* wait(2); m.state = 'home'; log(`${p.name} took ${m.owner === p ? 'the lost mitten' : m.owner.name + "'s mitten"} down from the lamp post.`); }
      else if (time && m.state === 'lost' && S.ground[m.x] <= m.depth + 1) { p.doing = 'digging for a mitten'; yield* walk(p, m.x); yield* wait(2); m.state = 'home'; log(`${p.name} found the mitten lying where it fell.`); }
 yield* goIn(p, p.home); }
  }));

  live(parent, function* (p) {
    p.doing = 'untangling the lights';
    yield* until(hm(16, int(45, 58))); yield* leave(p); const f = S.fir;
    p.doing = 'decorating the tree in the square'; p.carry = true;
    for (const s of f.spots) { yield* walk(p, clamp(s.x, f.x - 14, f.x + 14)); p.reach = true; p.ladder = Math.max(0, GY - 13 - s.y); yield* wait(4.5); f.hung++; p.ladder = 0; p.reach = false; }
    p.carry = false; yield* wait(3); f.lit = true; S.events.push('tree');
    log(`${p.name} hung the last bauble and switched on the tree.`);
    p.doing = 'admiring the tree'; yield* walk(p, f.x + 21); p.dir = -1; yield* until(Math.max(S.t + 8, hm(18, int(35, 55))));
    p.doing = 'calling the children in'; yield* walk(p, S.snowman.x + 14);
    called = true;
    const st = S.stats, bits = [];
    if (!S.snowman.done) bits.push('the snowman unfinished');
    if (st.thrown) bits.push(`${count(st.thrown, 'snowball')} thrown (${st.hits || 'none'} on target)`);
    if (angels) bits.push(count(angels, 'snow angel'));
    log(`${p.name} called ${kids[0].name} and ${kids[1].name} in for supper${bits.length ? ': ' + list(bits) : ''}.`);
    p.doing = 'walking home'; yield* goIn(p, p.home);
    yield* sing(p); yield* until(hm(22, int(0, 50))); yield* toast(p); yield* sleep(p, hm(6, int(30, 50)));
  });

  live(post, function* (p) {
    p.doing = 'sorting parcels'; yield* until(hm(18, int(0, 30)));
    const goods = shuffle(['a parcel tied with green string', 'a letter with too many stamps', 'a box that rattled', 'a very long thin parcel', 'a jar of plum jam', 'a parcel marked "not yet"', 'a tin of ginger biscuits']);
    yield* leave(p); p.carry = true; p.doing = 'on the evening round';
    for (const h of shuffle([H0, H1, bakery, H4])) yield* deliver(p, h, goods.pop());
    p.carry = false; p.doing = 'walking home'; yield* goIn(p, p.home);
    yield* sing(p); yield* until(hm(22, int(10, 50))); yield* toast(p); yield* sleep(p, hm(6, int(35, 55)));
    yield* wait(12); yield* leave(p); p.doing = 'shovelling the path'; p.shovel = true;
    const d = p.home.door; let moved = 0;
    for (let x = d - 10; x <= d + 10; x += 2) {
      yield* walk(p, x);
      for (let k = x; k < x + 2; k++) { const n = S.ground[k]; S.ground[k] = 0; moved += n; for (let q = 0; q < n; q++) settleGround(d + 14 + q % 5); }
      yield* wait(1.2);
    }
    p.shovel = false; log(`${p.name} shovelled ${moved} scoops of snow off the path.`);
    p.doing = 'walking home'; yield* goIn(p, p.home);
  });

  live(baker, function* (p) {
    p.doing = 'setting the dough'; yield* sing(p); yield* until(hm(20, int(0, 30)));
    yield* sleep(p, hm(3, int(5, 25)));
    p.home.oven = true; p.doing = 'baking';
    log(`${p.name} lit the oven. ${S.houses.some(h => h !== p.home && h.windows.some(w => w.lit)) ? 'Not quite the only light in town.' : 'Every other window in the village was dark.'}`);
    yield* until(hm(5, int(55, 65) - 5)); yield* leave(p); p.carry = true; p.doing = 'delivering bread';
    for (const h of [H3, H4, H1, H0]) yield* deliver(p, h, 'a warm loaf');
    p.carry = false; p.doing = 'walking back to the oven'; yield* goIn(p, p.home); p.doing = 'minding the shop';
  });

  live(gazer, function* (p) {
    p.doing = 'polishing a telescope'; yield* sing(p); yield* until(hm(21, int(35, 59))); yield* toast(p);
    const limit = hm(2, int(0, 40)); let out = 0;
    while (S.t < limit) {
      p.doing = 'at the window, waiting for the sky to clear';
      while (S.cloud > .4 && S.t < limit) yield;
      if (S.t >= limit) break;
      yield* leave(p); p.doing = 'going out to look at the stars'; yield* walk(p, 244 + rnd(0, 6));
      p.gazing = true; p.doing = 'looking at the stars'; p.seen = 0; const from = S.t;
      while (S.cloud < .5 && S.t < limit && S.t - from < 150) yield;
      p.gazing = false; out++;
      log(`${p.name} came in from ${Math.round(S.t - from)} minutes of stars, having counted ${p.seen ? count(p.seen, 'falling one') : 'no falling ones'}.`);
      p.doing = 'walking home'; yield* goIn(p, p.home); yield* wait(40);
    }
    if (!out) log(`${p.name} gave up on the sky. It never cleared.`);
    yield* sleep(p, hm(7, 40));
  });

  live(cat, function* (p) {
    const where = shuffle(S.houses); let i = 0;
    while (true) {
      const h = where[i++ % where.length];
      p.doing = 'going somewhere important'; yield* walk(p, h.door - 4); p.dir = 1;
      p.doing = `waiting outside ${h.name}`; p.sit = true; const from = S.t;
      while (S.t - from < 45 && !awakeIn(h).length) yield;
      yield* wait(4);
      const who = awakeIn(h)[0]; p.sit = false;
      if (!who) continue;
      if (S.t - from > 12 || i < 3) log(`${who.name} let the cat in.`);
      p.inside = h; p.room = 'down'; p.doing = `on the best chair in ${h.name}`; const since = S.t;
      yield* wait(rnd(70, 150));
      const asleep = !awakeIn(h).length;
      if (asleep) while (!awakeIn(h).length) yield;
      if (asleep) log(`The cat had been shut in at ${h.name} for ${count(Math.max(1, Math.round((S.t - since) / 60)), 'hour')}, and had no complaints.`);
      p.inside = null; p.x = h.door; yield* wait(rnd(5, 20));
    }
  });

  // the fox belongs to nobody
  live(null, function* () {
    yield* until(hm(1, 10) + rnd(0, 130));
    const d = pick([-1, 1]), p = { name: 'a fox', role: 'fox', cat: true, fox: true, x: d > 0 ? -8 : W + 8, dir: d, speed: 22, tall: 4, coat: 0xd0602a, step: 0, awake: true, inside: null, doing: 'passing through' };
    S.people.push(p);
    const stops = S.items.slice().sort((a, b) => d * (a.x - b.x));
    for (const it of stops) { yield* walk(p, it.x - d * 5); p.sit = true; p.doing = `sniffing ${it.what}`; it.sniffed = true; yield* wait(5); p.sit = false; p.doing = 'passing through'; }
    const m = S.mitten; let took = false;
    if (m && m.state === 'lost' && S.ground[m.x] <= m.depth + 1) { yield* walk(p, m.x); p.sit = true; yield* wait(4); p.sit = false; m.state = 'fox'; took = p.mouth = true; p.doing = 'carrying a mitten'; }
    yield* walk(p, 230); const saw = S.people.filter(q => q.human && q.awake && !q.inside).map(q => q.name);
    yield* walk(p, d > 0 ? W + 8 : -8);
    S.people.splice(S.people.indexOf(p), 1);
    log(`A fox crossed the village${stops.length ? ', stopping to smell ' + stops[0].what : ''}${took ? `${stops.length ? ',' : ''} and left with ${m.owner.name}'s mitten` : ''}. ${saw.length ? cap(list(saw)) + ' stood very still and watched it go.' : 'Only its tracks will say so.'}`);
  });

  // midnight
  live(null, function* () {
    yield* until(hm(0, 0));
    if (newYear) return yield* fireworks();
    S.sled = { x: -40, y: 34 }; S.events.push('sleigh'); const seen = new Set();
    while (S.sled.x < W + 60) {
      S.sled.x += 46 * DT; S.sled.y = 42 - 9 * Math.sin((S.sled.x + 40) / 580 * Math.PI);
      if (S.cloud < .7) for (const p of S.people) if (p.human && p.awake && !p.inside) seen.add(p.name);
      yield;
    }
    S.sled = null;
    const up = S.people.filter(p => p.human && p.awake).length;
    log(seen.size ? `Something crossed the sky at midnight. ${list([...seen])} saw it and will not be believed.`
      : `Something crossed the sky at midnight. ${up > 1 ? cap(count(up, 'person', 'people')) + ' were still up, and none of them saw it.' : up ? 'One person was still up, and missed it.' : 'Everyone was asleep.'}`);
  });

  function* fireworks() {
    const seen = new Set(); let n = 0, next = 0; S.events.push('newyear');
    while (S.t < hm(0, 22)) {
      if (S.t > next && S.t < hm(0, 19)) { n++; next = S.t + rnd(.2, 1.1); S.rockets.push({ x: rnd(60, 420), y: 118, vx: rnd(-7, 7), vy: -rnd(62, 88), fuse: rnd(.75, 1.05), c: int(0, 4) }); }
      for (const p of S.people) if (p.human && p.awake && !p.inside) seen.add(p.name);
      yield;
    }
    const slept = S.people.filter(p => p.human && !p.awake).map(p => p.name);
    log(`The new year came in with ${n} fireworks. ${seen.size ? list([...seen]) + ' watched from the street' : 'Nobody stood outside to see'}${slept.length ? `; ${list(slept)} slept through the lot` : ''}.`);
  }
  function sky() {
    for (const r of S.rockets) {
      r.x += r.vx * DT; r.y += r.vy * DT; r.vy += 12 * DT;
      if ((r.fuse -= DT) < 0) {
        r.dead = true; S.flash = { x: r.x, y: r.y, c: r.c, a: 1 }; S.events.push('boom');
        const v = rnd(26, 50), n = int(48, 80);
        for (let i = 0; i < n; i++) { const a = i / n * 6.283, k = v * (i % 3 ? 1 : .55) * rnd(.9, 1.05); S.sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * k, vy: Math.sin(a) * k, life: rnd(1.5, 2.7), c: i % 3 ? r.c : (r.c + 1) % 5 }); }
      }
    }
    S.rockets = S.rockets.filter(r => !r.dead);
    for (const s of S.sparks) { s.vx *= .975; s.vy = s.vy * .975 + 7 * DT; s.x += s.vx * DT; s.y += s.vy * DT; s.life -= DT; }
    S.sparks = S.sparks.filter(s => s.life > 0);
    if (S.flash && (S.flash.a -= DT * 1.6) < 0) S.flash = null;
  }
  function choir() {
    const now = S.people.filter(p => p.together).length; S.singing = carols && now >= 2;
    if (S.singing && !choir.was) choir.from = S.t;
    if (S.singing) for (const p of S.people) if (p.together) choir.who.add(p.name);
    if (!S.singing && choir.was) log(`${list([...choir.who])} sang round the tree for ${Math.round(S.t - choir.from)} minutes.`);
    choir.was = S.singing;
  }
  choir.who = new Set();
  // A mitten in the snow, for whoever walks by with their eyes open.
  function lostProperty() {
    const m = S.mitten; if (!m || m.state !== 'lost' || S.t < m.t + 75 || S.ground[m.x] > m.depth + 1) return;
    const p = S.people.find(p => p.human && !p.inside && p.moving && p.tall > 8 && Math.abs(p.x - m.x) < 1.5 && !(m.passed || (m.passed = new Set())).has(p)); if (!p) return;
    if (R() < .6) { m.passed.add(p); return; }      // walked straight past it
    const l = S.lamps.slice().sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
    m.state = 'hung'; m.x = l.x; log(`${p.name} found ${m.owner.name}'s mitten in the snow and hung it on a lamp post.`);
  }
  const glow = { min: 0, who: new Set() };
  function northernLights() {
    if (S.aurora > .25) { glow.min += DT * MIN_PER_SEC; for (const p of S.people) if (p.human && p.awake && !p.inside) glow.who.add(p.name); }
    else if (glow.min > 10) {
      log(`The northern lights came out over the hills for ${Math.round(glow.min)} minutes. ${glow.who.size ? list([...glow.who]) + ' saw them' : 'Nobody was outside'}.`);
      glow.min = 0; glow.who.clear();
    }
  }

  for (const l of life) l.gen = l.gen(l.p);

  function houses() {
    for (const h of S.houses) for (const floor of ['down', 'up']) {
      const want = S.people.some(p => p.human && p.awake && p.inside === h && p.room === floor);
      const key = 'was_' + floor;
      if (h[key] !== want) { h[key] = want; for (const w of h.windows) if (w.floor === floor) w.lit = want; }
    }
  }

  // Someone outside the village flips a light.
  S.flip = (h, w) => {
    w.lit = !w.lit;
    if (w.lit && w.floor === 'up') {
      const woken = h.residents.filter(p => !p.awake && p.inside === h && !p.poked);
      for (const p of woken) p.poked = true;
      if (woken.length) log(`A light came on by itself in ${h.name} and woke ${list(woken.map(p => p.name))}.`);
    }
  };

  log(`Dusk. ${old > 2.8 ? 'Deep snow already on the ground' : 'A thin old snow on the ground'}, and ${S.cloudAt(0) > .6 ? 'more on the way' : 'a clear sky for now'}.`);

  S.tick = () => {
    S.ticks++;
    weather();
    for (const b of S.balls) {
      b.x += b.vx * DT; b.y += b.vy * DT; b.vy += 90 * DT;
      const x = clamp(Math.round(b.x), 0, W - 1);
      if (!b.at.inside && Math.abs(b.x - b.at.x) < 2.5 && b.y > GY - 9 - S.ground[x]) { b.dead = true; S.stats.hits++; S.events.push('pat'); }
      else if (b.y >= GY - S.ground[x]) { b.dead = true; settleGround(x); }
    }
    S.balls = S.balls.filter(b => !b.dead);
    if (S.done) return;
    const hour = Math.floor(S.t / 60);
    S.t += DT * MIN_PER_SEC;
    if (Math.floor(S.t / 60) !== hour) S.events.push('bell');
    for (let i = life.length - 1; i >= 0; i--) if (life[i].gen.next().done) life.splice(i, 1);
    houses(); sky(); choir(); lostProperty(); northernLights(); windDamage();
    if (S.t >= NIGHT) {
      S.t = NIGHT; S.done = true;
      const d = S.ground.reduce((a, b) => a + b, 0) / W, dark = S.people.filter(p => p.human && !p.awake);
      log(`Morning. Snow lies ${d.toFixed(1)} deep on the street${dark.length ? `, and ${list(dark.map(p => p.name))} slept through all of this last part` : ', and everyone is up'}.`);
    }
  };
  S.tick();
  return S;
}

const api = { createVillage, clock, hm, W, H, GY, RIVER, NIGHT, DT };
if (typeof module !== 'undefined') module.exports = api; else root.Village = api;
})(this);
