// Turns the village into light: every pixel is paint x (sky light + lamplight), then dithered.
(function () {
'use strict';
const { W, H, GY, RIVER, NIGHT } = Village;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k;
const mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);

// t, sky top, sky at the horizon, light falling on things
const HOURS = [
  [0,   [.20, .30, .42], [.93, .60, .52], [.62, .56, .62]],
  [50,  [.09, .17, .27], [.62, .36, .42], [.36, .37, .47]],
  [120, [.03, .08, .13], [.09, .19, .25], [.17, .24, .31]],
  [800, [.03, .08, .13], [.08, .18, .24], [.16, .23, .30]],
  [890, [.12, .24, .35], [.72, .47, .50], [.40, .42, .52]],
  [960, [.36, .58, .68], [.99, .80, .68], [.86, .78, .76]],
];
function hour(t) {
  let i = 0; while (i < HOURS.length - 2 && HOURS[i + 1][0] < t) i++;
  const a = HOURS[i], b = HOURS[i + 1], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  return [1, 2, 3].map(n => mix3(a[n], b[n], k));
}

const FIRE = [[1, .42, .40], [1, .84, .45], [.45, .92, .80], [.95, .95, 1], [.92, .50, .85]];

window.createPainter = function (canvas) {
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(W, H), out = img.data;
  const C = new Float32Array(W * H * 3), L = new Float32Array(W * H * 3), paint = new Float32Array(W * H * 3);
  const FAR = new Float32Array(W), NEAR = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    FAR[x] = 104 + Math.sin(x * .013 + 1) * 13 + Math.sin(x * .034) * 6 + Math.sin(x * .11) * 1.2;
    const spike = (x * 7 % 9 < 5 ? Math.abs(x % 9 - 4) : 4) * 1.7 - (Math.sin(x * 12.9) * 43758 % 1) * 1.5;
    NEAR[x] = 134 + Math.sin(x * .019 + 4) * 9 + spike;
  }
  const stars = Array.from({ length: 170 }, () => ({ x: Math.random() * W | 0, y: Math.pow(Math.random(), 1.4) * 105 | 0, b: .3 + Math.random() * .7, p: Math.random() * 6 }));
  let S, smoke = [], phase = .5;

  function dot(x, y, r, g, b, a = 1) {        // light-emitting pixel, ignores the lamps
    x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= RIVER) return;
    const i = (y * W + x) * 3; C[i] = mix(C[i], r, a); C[i + 1] = mix(C[i + 1], g, a); C[i + 2] = mix(C[i + 2], b, a);
  }
  let amb;
  function lit(x, y, c, a = 1) {              // painted pixel, seen by whatever light there is
    x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= RIVER) return;
    const i = (y * W + x) * 3, r = (c >> 16) / 255, g = (c >> 8 & 255) / 255, b = (c & 255) / 255;
    C[i] = mix(C[i], r * (amb[0] + L[i]), a); C[i + 1] = mix(C[i + 1], g * (amb[1] + L[i + 1]), a); C[i + 2] = mix(C[i + 2], b * (amb[2] + L[i + 2]), a);
  }
  const box = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) lit(x + i, y + j, c); };
  function lamp(cx, cy, R, r, g, b) {
    const y1 = Math.min(RIVER - 1, cy + R), x1 = Math.min(W - 1, cx + R), R2 = R * R;
    for (let y = Math.max(0, Math.ceil(cy - R)); y <= y1; y++) for (let x = Math.max(0, Math.ceil(cx - R)); x <= x1; x++) {
      const d = (x - cx) ** 2 + (y - cy) ** 2; if (d >= R2) continue;
      const k = (1 - d / R2) ** 2, i = (y * W + x) * 3;
      L[i] += r * k; L[i + 1] += g * k; L[i + 2] += b * k;
    }
  }

  function setVillage(s) {
    S = s; smoke = [];
    phase = (((s.night - 23.9) / 29.5306) % 1 + 1) % 1;    // the real moon, if the night number is a real day
    for (let i = 0; i < W * H; i++) { const c = s.px[i]; paint[i * 3] = (c >> 16) / 255; paint[i * 3 + 1] = (c >> 8 & 255) / 255; paint[i * 3 + 2] = (c & 255) / 255; }
  }

  function person(p, now) {
    const x = Math.round(p.x), g = S.ground[clamp(x, 0, W - 1)], by = GY - Math.max(0, g - 1), leg = p.moving ? Math.floor(p.step / 2.2) % 2 : 0, d = p.dir;
    if (p.cat) {
      const c = p.coat, y = by - 1;
      if (p.sit) { box(x - 1, y - 3, 2, 4, c); box(x + (d > 0 ? 0 : -2), y - 5, 2, 2, c); lit(x + (d > 0 ? 0 : -1), y - 6, c); lit(x - 2 * d, y, p.fox ? 0xf0e8e0 : c); return; }
      box(x - 2, y - 2, p.fox ? 6 : 5, 2, c); lit(x - 2 + leg, y, c); lit(x + 2 - leg, y, c);
      box(d > 0 ? x + 3 : x - 4, y - 4, 2, 2, c); lit(d > 0 ? x + 3 : x - 3, y - 5, c);
      if (p.mouth) box(d > 0 ? x + 5 : x - 6, y - 3, 2, 2, 0xd8324a);
      if (p.fox) { box(d > 0 ? x - 5 : x + 4, y - 2, 3, 1, c); lit(d > 0 ? x - 6 : x + 7, y - 2, 0xf4ece4); } else { lit(x - 3 * d, y - 3, c); lit(x - 3 * d, y - 4, c); }
      return;
    }
    const small = p.tall < 8, up = p.ladder || 0, y = by - up;
    if (up) for (let j = 0; j < up + 4; j++) { lit(x - 2, by - 1 - j, 0x8a6a44); lit(x + 3, by - 1 - j, 0x8a6a44); if (j % 3 === 1) box(x - 1, by - 1 - j, 4, 1, 0x8a6a44); }
    if (p.lying) { const f = Math.floor(now * 3) % 2; box(x - 3, y - 1, 5, 1, p.coat); lit(x + 2, y - 1, 0xe8b890); lit(x - 1, y - 2 + f, p.coat); return; }
    const lh = small ? 1 : 2, bh = small ? 3 : 4;
    for (let j = 0; j < lh; j++) { lit(x - 1 + (leg && j === lh - 1 ? 1 : 0), y - 1 - j, 0x2a2430); lit(x + 1 - (leg && j === lh - 1 ? 1 : 0), y - 1 - j, 0x2a2430); }
    box(x - 1, y - lh - bh, 3, bh, p.coat);
    const hy = y - lh - bh - 2;
    box(x - (d < 0 ? 1 : 0), hy, 2, 2, 0xe8b890);
    box(x - 1, hy - 1, 3, 1, p.role === 'baker' ? 0xf4f0e8 : small ? 0xf0e0c8 : 0x3a2c3a);
    if (p.role === 'baker') box(x - 1, hy - 2, 3, 1, 0xf4f0e8);
    if (small) lit(x - (d < 0 ? 0 : 0), hy - 2, p.coat);
    const ay = y - lh - bh + 1;
    if (p.reach) { lit(x + 2 * d, ay - 1, p.coat); lit(x + 2 * d, ay - 2, p.coat); if (p.role === 'lamplighter') for (let j = 0; j < 14; j++) lit(x + 3, ay - 2 - j, 0x9a7a50); }
    if (p.gazing) { lit(x + 2 * d, hy, 0xc8a860); lit(x + 3 * d, hy - 1, 0xc8a860); lit(x + 4 * d, hy - 2, 0xc8a860); }
    if (p.carry) { if (small) box(x + (d > 0 ? 2 : -2), ay, 2, 2, 0xffffff); else box(x + (d > 0 ? 2 : -3), ay, 3, 3, 0xb88a54); }
    if (p.shovel) { const k = Math.floor(now * 3) % 2; for (let j = 0; j < 6; j++) lit(x + d * (2 + (j >> 1)), ay - 1 + j - k, 0x9a7a50); box(x + d * 4, ay + 4 - k, 2, 2, 0xa8b4bc); }
    if (lantern(p)) { const lx = x - 2 * d; lit(lx, ay + 1, 0x333333); dot(lx, ay + 2, 1, .86, .5); dot(lx, ay + 3, 1, .7, .3); }
  }
  const lantern = p => p.human && !p.inside && p.tall > 8 && !p.gazing && S.t > 60 && S.t < 890;

  function frame(now) {
    const t = S.t, cloud = S.cloud, [top, low, base] = hour(t), night = clamp(1 - Math.abs(t - 460) / 420, 0, 1), dark = clamp(night * 5, 0, 1);
    const grey = (base[0] + base[1] + base[2]) / 3, overcast = [grey * .62, grey * .74, grey * .84];
    const full = 1 - Math.abs(phase - .5) * 2, moonlight = (1 - cloud) * full * dark;
    amb = [base[0] + .05 * moonlight, base[1] + .10 * moonlight, base[2] + .15 * moonlight];

    // ---- light
    L.fill(0);
    const fl = (a, s = 1) => 1 - .05 * s + .05 * s * Math.sin(now * 9 + a * 7) * Math.sin(now * 5.3 + a * 3);
    S.lamps.forEach((l, i) => { if (l.lit) { const f = fl(i); lamp(l.x, l.y, 50, 1.05 * f, .70 * f, .36 * f); } });
    for (const h of S.houses) for (const w of h.windows) if (w.lit) {
      const oven = h.oven && w.floor === 'down', f = fl(w.x, oven ? 3 : .5);
      lamp(w.x + w.w / 2, w.y + w.h, oven ? 34 : 24, .62 * f, (oven ? .30 : .42) * f, .18 * f);
    }
    if (S.flash) { const f = S.flash, c = FIRE[f.c], a = f.a * f.a * .55; lamp(f.x, f.y + 30, 150, c[0] * a, c[1] * a, c[2] * a); }
    if (S.fir.lit) lamp(S.fir.x, S.fir.y + 34, 46, .46, .36, .30);
    if (dark > 0) for (const w of S.chapel.windows) lamp(w.x + 2, w.y + 8, 16, .22 * dark, .14 * dark, .2 * dark);
    for (const p of S.people) if (lantern(p)) { const k = p.together ? .3 : 1; lamp(p.x - 2 * p.dir, GY - 6, 20, .6 * k, .4 * k, .18 * k); }

    // ---- sky and hills
    const lowC = mix3(low, overcast, cloud * .75), topC = mix3(top, overcast, cloud * .75);
    for (let y = 0; y < GY; y++) {
      const k = Math.pow(clamp(y / 140, 0, 1), 1.7), r = mix(topC[0], lowC[0], k), g = mix(topC[1], lowC[1], k), b = mix(topC[2], lowC[2], k);
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3;
        if (y >= NEAR[x]) { const s = y - NEAR[x] < 1.6 ? .75 : .30; C[i] = s * amb[0] * .72; C[i + 1] = s * amb[1] * .86; C[i + 2] = s * amb[2] * .92; }
        else if (y >= FAR[x]) { const m = .45; C[i] = mix(.62 * amb[0], r, m); C[i + 1] = mix(.72 * amb[1], g, m); C[i + 2] = mix(.80 * amb[2], b, m); }
        else { C[i] = r; C[i + 1] = g; C[i + 2] = b; }
      }
    }
    const clear = clamp((1 - cloud) * 1.7 - .35, 0, 1) * dark;
    if (clear > 0) for (const s of stars) if (s.y < FAR[s.x] - 1) dot(s.x, s.y, .95, .97, 1, clear * s.b * (.7 + .3 * Math.sin(now * 2 + s.p)));
    const mx = 50 + t / NIGHT * 380, my = 54 - 21 * Math.sin(t / NIGHT * Math.PI), ma = clamp(1.25 - cloud, .06, 1) * clamp(dark + .25, 0, 1);
    for (let y = -26; y <= 26; y++) for (let x = -26; x <= 26; x++) {
      const d = Math.hypot(x, y); if (d > 26 || my + y >= FAR[clamp(Math.floor(mx + x), 0, W - 1)]) continue;
      if (d < 8.3) {
        const edge = Math.sqrt(Math.max(0, 69 - y * y)) * Math.cos(phase * 2 * Math.PI), on = phase < .5 ? x > edge : x < -edge;
        const crater = Math.hypot(x + 3, y + 1) < 2.4 || Math.hypot(x - 3, y - 3) < 1.7 || Math.hypot(x - 2, y + 4) < 1.3;
        if (on) dot(mx + x, my + y, crater ? .82 : .98, crater ? .84 : .96, crater ? .82 : .88, ma);
      } else dot(mx + x, my + y, .8, .9, .92, (1 - d / 26) ** 2 * .28 * ma * full);
    }
    if (S.aurora > 0) for (let x = 0; x < W; x++) {     // curtains: a bright hem and a long fade upward
      const fold = Math.sin(x * .021 + now * .10) * 13 + Math.sin(x * .053 - now * .17) * 6, hem = 82 + fold, tall = 42 + 16 * Math.sin(x * .037 + now * .13);
      const ray = (.62 + .38 * Math.sin(x * .33 + Math.sin(x * .05 + now * .3) * 4)) * (.55 + .45 * Math.sin(x * .017 - now * .08 + 1));
      for (let y = Math.max(0, Math.floor(hem - tall)); y < hem + 4 && y < FAR[x]; y++) {
        const u = (hem - y) / tall, k = (u < 0 ? 1 + u * tall / 4 : Math.pow(1 - u, 1.6)) * ray * S.aurora, i = (y * W + x) * 3;
        if (k > 0) { C[i] += k * mix(.06, .40, clamp(u * 1.3, 0, 1)); C[i + 1] += k * mix(.62, .16, clamp(u * 1.2, 0, 1)); C[i + 2] += k * mix(.36, .42, u < 0 ? 0 : u); }
      }
    }
    if (S.meteor) { const m = S.meteor; for (let k = 0; k < 14; k++) { const x = m.x - m.vx * k * .012, y = m.y - m.vy * k * .012; if (y < 90) dot(x, y, 1, 1, .95, (1 - k / 14) * clamp(m.life * 3, 0, 1)); } }
    for (const r of S.rockets) for (let k = 0; k < 6; k++) dot(r.x - r.vx * k * .02, r.y - r.vy * k * .02, 1, .8, .5, 1 - k / 6);
    for (const s of S.sparks) { const c = FIRE[s.c], a = clamp(s.life * 1.4, 0, 1); dot(s.x, s.y, c[0], c[1], c[2], a); for (let k = 1; k < 5; k++) dot(s.x - s.vx * k * .04, s.y - s.vy * k * .04, c[0], c[1], c[2], a * (.6 - k * .12)); }
    if (S.sled) {
      const a = clamp(1.3 - cloud, .15, .95), q = [.02, .05, .07], sx = S.sled.x, sy = S.sled.y;
      const near = Math.hypot(sx - mx, sy - my) < 40, c = near ? q : [.55, .68, .72];
      for (let k = 0; k < 4; k++) { const x = sx - k * 9, y = sy + Math.sin(now * 7 + k) * .8 + k * .7, f = Math.floor(now * 6 + k) % 2;
        for (let j = 0; j < 5; j++) dot(x + j, y, ...c, a); dot(x - 1 + f, y + 1, ...c, a); dot(x + 5 - f, y + 1, ...c, a); dot(x + 5, y - 1, ...c, a); dot(x + 6, y - 2, ...c, a); dot(x + 4, y - 3, ...c, a); dot(x + 6, y - 4, ...c, a);
        if (k === 0) dot(x + 7, y - 2, 1, .25, .25, 1); for (let j = -4; j < 0; j++) dot(x + j, y, ...c, a * .5); }
      const x = sx - 42, y = sy + 3; for (let j = 0; j < 9; j++) { dot(x + j - 4, y + 2, ...c, a); if (j < 7) dot(x + j - 3, y + 1, ...c, a); if (j < 6) dot(x + j - 3, y, ...c, a); }
      for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) dot(x + i, y - 1 - j, ...c, a); dot(x - 2, y - 1, ...c, a); dot(x - 3, y - 1, ...c, a);
    }

    // ---- the built village, its snow
    for (let y = 60; y < GY; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x, i = k * 3;
      if (S.snow[k]) { C[i] = .94 * (amb[0] * 1.12 + L[i]); C[i + 1] = .96 * (amb[1] * 1.12 + L[i + 1]); C[i + 2] = amb[2] * 1.15 + L[i + 2]; }
      else if (S.px[k]) { C[i] = paint[i] * (amb[0] + L[i]); C[i + 1] = paint[i + 1] * (amb[1] + L[i + 1]); C[i + 2] = paint[i + 2] * (amb[2] + L[i + 2]); }
      else { C[i] += L[i] * .13; C[i + 1] += L[i + 1] * .12; C[i + 2] += L[i + 2] * .11; }     // glow in the air
    }
    for (const h of S.houses) for (const w of h.windows) {
      if (!w.lit) continue;
      const oven = h.oven && w.floor === 'down', f = fl(w.x, oven ? 3 : .4), up = w.floor === 'up';
      for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
        const bar = x === w.w >> 1 || y === 3, k = (bar ? .5 : 1) * f * (1 - y * .02);
        const curtain = up && (x < 2 || x > w.w - 3) ? .78 : 1;
        dot(w.x + x, w.y + y, 1.0 * k, (oven ? .66 : .84) * k * curtain, (oven ? .28 : up ? .60 : .48) * k * curtain);
      }
      const who = S.people.filter(p => p.human && p.inside === h && p.awake && p.room === w.floor);
      who.forEach((p, n) => {
        const wins = h.windows.filter(v => v.floor === w.floor), span = wins[wins.length - 1].x + wins[wins.length - 1].w - wins[0].x;
        const x = Math.round(wins[0].x + (Math.sin(now * .22 + n * 2.1 + p.home.id) * .5 + .5) * span), hy = p.tall > 8 ? 2 : 4;
        for (let y = hy; y < w.h; y++) for (let q = -1; q <= 1; q++) { if (y < hy + 2 && q === 1) continue; const px = x + q - (y >= hy + 2 ? 0 : 0); if (px >= w.x && px < w.x + w.w) dot(px, w.y + y, .34, .17, .12, .85); }
      });
      if (S.chapel === h) break;
    }
    if (dark > 0) for (const w of S.chapel.windows) for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
      if (y === 0 && (x === 0 || x === 3)) continue;
      const c = [[.85, .30, .34], [.95, .75, .35], [.30, .60, .70]][(x >> 1) + (y >> 1) * 2 & 3] || [.45, .65, .45]; dot(w.x + x, w.y + y, ...c, .75 * dark);
    }
    { const c = S.chapel.clock, m = t + 960, hands = [[(m % 60) / 60, 5, .1], [(m % 720) / 720, 3, .1]];
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y < 22) dot(c.x + x, c.y + y, .96, .90, .72, .35 + .4 * dark);
      for (const [a, len, v] of hands) for (let r = 0; r < len; r++) dot(Math.round(c.x + Math.sin(a * 6.283) * r), Math.round(c.y - Math.cos(a * 6.283) * r), v, v * .8, v); }
    for (const l of S.lamps) for (let y = -2; y < 2; y++) for (let x = -1; x <= 1; x++) if (l.lit) dot(l.x + x, l.y + y, 1, .9, x ? .58 : .8); else lit(l.x + x, l.y + y, 0x55666c);
    const BA = [[1, .34, .32], [1, .82, .36], [.45, .85, .95], [.98, .95, .90]];
    S.fir.spots.slice(0, S.fir.hung).forEach((s, i) => {
      const c = BA[s.c], b = S.fir.lit ? .75 + .25 * Math.sin(now * 1.8 + i * 1.7) : 0;
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (b) dot(s.x + x, s.y + y, c[0] * b, c[1] * b, c[2] * b); else lit(s.x + x, s.y + y, (c[0] * 255 & 255) << 16 | (c[1] * 220 & 255) << 8 | c[2] * 200 & 255);
    });
    if (S.fir.lit) for (const [x, y] of [[0, -3], [0, -2], [-2, -1], [-1, -1], [0, -1], [1, -1], [2, -1], [0, 0], [-1, 0], [1, 0], [-1, 1], [1, 1]]) dot(S.fir.x + x, S.fir.y + y - 2, 1, .92, .55);
    for (const it of S.items) { const g = Math.max(0, S.ground[clamp(it.x, 0, W - 1)] - 1); if (it.bread) { box(it.x, GY - g - 2, 4, 2, 0xc88a48); lit(it.x + 1, GY - g - 2, 0xf0c888); } else { box(it.x, GY - g - 4, 4, 4, 0xb08050); box(it.x + 1, GY - g - 4, 1, 4, 0x3f8f5a); } }

    // smoke from any house with somebody up
    for (const h of S.houses) if (Math.random() < (h.oven ? .16 : S.awakeIn(h).length ? .06 : 0)) smoke.push({ x: h.chimney.x + Math.random() * 2, y: h.chimney.y, a: h.oven ? .5 : .34, r: 1 });
    for (const s of smoke) { s.y -= .16; s.x += S.wind * .006 + (Math.random() - .5) * .22; s.r += .012; s.a -= .0016;
      for (let y = -Math.ceil(s.r); y <= s.r; y++) for (let x = -Math.ceil(s.r); x <= s.r; x++) if (x * x + y * y <= s.r * s.r) lit(s.x + x, s.y + y, 0xc8ccd0, s.a * .5); }
    smoke = smoke.filter(s => s.a > 0 && s.y > 0);

    // snowman
    { const sm = S.snowman, k = clamp(sm.mass / sm.need, 0, 1), y0 = GY - Math.max(1, S.ground[sm.x]) + 1, white = 0xf6faff;
      const ball = (cy, r) => { for (let y = -Math.ceil(r); y <= r; y++) for (let x = -Math.ceil(r); x <= r; x++) if (x * x + y * y <= r * r + .6) lit(sm.x + x, cy + y, x > r * .4 ? 0xd4dfea : white); };
      if (k > 0) ball(y0 - 3, clamp(k / .5, .3, 1) * 4.3); if (k > .5) ball(y0 - 9, clamp((k - .5) / .3, .3, 1) * 3); if (k > .8) ball(y0 - 13, clamp((k - .8) / .2, .4, 1) * 2.2);
      if (sm.done) { box(sm.x - 3, y0 - 16, 7, 1, 0x2a2630); box(sm.x - 2, y0 - 20, 5, 4, 0x2a2630); box(sm.x - 2, y0 - 17, 5, 1, 0xc23b3b); lit(sm.x - 1, y0 - 14, 0x111111); lit(sm.x + 1, y0 - 14, 0x111111); lit(sm.x + 1, y0 - 13, 0xf08030); lit(sm.x + 2, y0 - 13, 0xf08030); lit(sm.x, y0 - 9, 0x222222); lit(sm.x, y0 - 7, 0x222222); for (let j = 0; j < 4; j++) { lit(sm.x - 4 - j, y0 - 9 - j, 0x5a4030); lit(sm.x + 4 + j, y0 - 9 - (j >> 1), 0x5a4030); } } }
    for (const p of S.people) if (!p.inside) person(p, now);
    { const m = S.mitten;
      if (m && m.state === 'lost' && S.ground[m.x] <= m.depth + 1) box(m.x, GY - S.ground[m.x] - 1, 2, 2, 0xd8324a);
      if (m && m.state === 'hung') { box(m.x + 1, GY - 17, 2, 3, 0xd8324a); lit(m.x + 3, GY - 16, 0xd8324a); } }
    if (S.singing) S.people.forEach((p, n) => {          // notes drift up from whoever is singing
      if (!p.together) return; const u = (now * .35 + n * .37) % 1, x = p.x + Math.sin(u * 6 + n) * 2, y = GY - 15 - u * 20, a = (1 - u) * .9;
      dot(x, y, 1, .93, .7, a); dot(x + 1, y, 1, .93, .7, a); dot(x + 1, y - 1, 1, .93, .7, a); dot(x + 1, y - 2, 1, .93, .7, a); dot(x + 2, y - 2, 1, .93, .7, a);
    });
    for (const b of S.balls) { lit(b.x, b.y, 0xffffff); lit(b.x + 1, b.y, 0xffffff); }

    // the street and the bank
    for (let x = 0; x < W; x++) {
      const g = S.ground[x];
      for (let y = GY - g; y < RIVER; y++) {
        const i = (y * W + x) * 3, d = y - (GY - g), s = y >= RIVER - 2 ? .5 : d < 1 ? 1 : .9 - Math.min(.22, d * .018) - ((x * 13 + y * 29) % 17 === 0 ? .06 : 0);
        C[i] = s * .93 * (amb[0] * 1.1 + L[i]); C[i + 1] = s * .96 * (amb[1] * 1.1 + L[i + 1]); C[i + 2] = s * (amb[2] * 1.15 + L[i + 2]);
      }
      if (g === 0) lit(x, GY, 0x8a7a70);
    }
    for (const f of S.flakes) { lit(f.x, f.y, 0xffffff, f.front ? .95 : .6); if (f.clump) lit(f.x + 1, f.y, 0xffffff, .8); }

    // ---- the river gives it all back, upside down
    for (let y = RIVER; y < H; y++) {
      const d = y - RIVER, sy = clamp(Math.floor(RIVER - 4 - d * 1.75), 0, RIVER - 1), amp = .5 + d * .055;
      for (let x = 0; x < W; x++) {
        const rip = Math.sin(y * 1.7 + now * 1.6 + Math.sin(x * .05 + now * .5) * 1.5) * amp + Math.sin(y * .6 - now * 1.1) * amp * .7;
        const sx = clamp(Math.round(x + rip), 0, W - 1), j = (sy * W + sx) * 3, i = (y * W + x) * 3, k = .74 - d * .005;
        C[i] = C[j] * k * .86 + .006; C[i + 1] = C[j + 1] * k * .97 + .022; C[i + 2] = C[j + 2] * k + .034;
        const ice = d < 5 && Math.sin(x * .09) * 2 + Math.sin(x * .23 + 2) * 1.5 + 1.6 > d;
        if (ice) { C[i] = mix(C[i], amb[0] * .9, .6); C[i + 1] = mix(C[i + 1], amb[1], .6); C[i + 2] = mix(C[i + 2], amb[2] * 1.1, .6); }
      }
    }
    for (let i = 0, n = W * H; i < n; i++) {
      const x = i % W, y = i / W | 0, b = BAYER[(y & 3) * 4 + (x & 3)], j = i * 3, o = i * 4;
      for (let c = 0; c < 3; c++) { let v = C[j + c]; v = v > .8 ? .8 + (1 - Math.exp((.8 - v) * 5)) * .2 : v; out[o + c] = Math.min(255, Math.floor(Math.max(0, v) * 28 + b) * 9.107); }
      out[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  return { setVillage, frame };
};
})();
