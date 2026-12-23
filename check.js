// Runs whole nights without a browser and checks the village behaves.  node check.js [nights]
const assert = require('assert');
const { createVillage, NIGHT, W, GY } = require('./village.js');
const N = +process.argv[2] || 60, play = n => { const s = createVillage(n); while (!s.done) { s.tick(); s.events.length = 0; } return s; };
let snowmen = 0, sky = 0, ms = Date.now(); const depths = [];
for (let n = 1; n <= N; n++) {
  const s = play(n), said = s.diary.map(d => d.text).join('\n'), at = `night ${n}`;
  assert.equal(s.t, NIGHT, at);
  assert(s.lamps.every(l => !l.lit), at + ': a lamp was left burning');
  assert(/lit the last lamp/.test(said), at + ': lamps never lit');
  assert(s.fir.lit && s.fir.hung === s.fir.spots.length, at + ': tree unfinished');
  assert(!s.people.some(p => p.fox), at + ': the fox got stuck');
  assert(!/undefined|NaN|null/.test(said), at + ': broken sentence\n' + said);
  for (const p of s.people) assert(p.x > -10 && p.x < W + 10, `${at}: ${p.name} walked off the map`);
  for (const p of s.people) if (p.human && !['baker'].includes(p.role)) assert(p.inside, `${at}: ${p.name} still out: ${p.doing}`);
  for (let i = 0; i < s.snow.length; i++) assert(!(s.snow[i] && s.solid[i]), at + ': snow inside a roof');
  for (let i = 0; i < s.snow.length - W; i++) assert(!s.snow[i] || s.snow[i + W] || s.solid[i + W], at + ': snow hanging in the air');
  assert.equal(s.snowman.done, /finished the snowman/.test(said), at);
  { // bread left on a step is found by the next resident through the door
    const left = (said.match(/left .* on the step/g) || []).length, found = (said.match(/found .* on the step/g) || []).length;
    assert.equal(left - found, s.items.length, at + ': a parcel went missing');
  }
  snowmen += s.snowman.done; sky += /will not be believed/.test(said);
  depths.push(s.ground.reduce((a, b) => a + b, 0) / W);
}
assert.deepEqual(play(5).diary, play(5).diary, 'same night, same diary');
{ // waking someone up is recorded
  const s = createVillage(3); while (s.t < 700) s.tick();
  const h = s.houses[1]; s.flip(h, h.windows.find(w => w.floor === 'up')); for (let i = 0; i < 90; i++) s.tick();
  assert(/woke/.test(s.diary.map(d => d.text).join()));
}
{ // the two special nights, every year for a while
  const dayOf = (y, d) => Math.round((Date.UTC(y, 11, d) - Date.UTC(2020, 0, 1)) / 864e5), text = s => s.diary.map(d => d.text).join('\n');
  for (let y = 2020; y < 2040; y++) {
    const a = play(dayOf(y, 24)), sang = /(.*) sang round the tree/.exec(text(a));
    assert(sang && a.people.filter(p => p.human).every(p => sang[1].includes(p.name)), y + ': somebody missed the carols\n' + text(a));
    const b = play(dayOf(y, 31)); assert(/came in with \d+ fireworks.* watched/.test(text(b)) && !/crossed the sky/.test(text(b)), y + ': no new year\n' + text(b));
    for (const s of [a, b]) for (const p of s.people) if (p.human && p.role !== 'baker') assert(p.inside, `${y}: ${p.name} never got home: ${p.doing}`);
  }
}
{ // wind puts lamps out; an awake lamplighter relights them, a sleeping one does not
  const blow = at => { const s = createVillage(3); while (s.t < at) s.tick(); for (let i = 0; i < 90; i++) { s.gust = 90; s.tick(); } return s; };
  const early = blow(165); assert(early.lamps.some(l => !l.lit)); while (early.t < 200) early.tick(); while (early.t < 290) early.tick();
  assert(early.lamps.every(l => l.lit), 'lamps should be relit in the evening');
  const late = blow(600); while (late.t < 700) late.tick(); assert(late.lamps.some(l => !l.lit), 'nobody was up to relight them');
}
console.log(`${N} nights ok in ${Date.now() - ms} ms. ${snowmen} snowmen finished, sleigh seen on ${sky}. Street snow ${Math.min(...depths).toFixed(1)} to ${Math.max(...depths).toFixed(1)} deep.`);
if (process.argv[3]) for (const d of play(+process.argv[3]).diary) console.log(d.time, d.text);
