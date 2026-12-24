// Wind, a slow music box and a chapel bell, all synthesised. Nothing plays until asked.
window.createSound = function () {
  'use strict';
  let ac, master, windGain, next = 0, step = 0, on = false;
  const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19];     // minor pentatonic over D
  // Stille Nacht, Franz Xaver Gruber, 1818: [semitones above the tonic, beats], three beats to the bar
  const V = [[7, 1.5], [9, .5], [7, 1], [4, 3]];
  const CAROL = [...V, ...V, [14, 2], [14, 1], [11, 3], [12, 2], [12, 1], [7, 3], [9, 2], [9, 1], [12, 1.5], [11, .5], [9, 1], ...V, [9, 2], [9, 1], [12, 1.5], [11, .5], [9, 1], ...V,
    [14, 2], [14, 1], [17, 1.5], [14, .5], [11, 1], [12, 3], [16, 3], [12, 1.5], [7, .5], [4, 1], [7, 1.5], [5, .5], [2, 1], [0, 3], [null, 3]];
  let note = -1;
  const freq = n => 293.66 * Math.pow(2, n / 12);
  function start() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
    const len = ac.sampleRate * 4, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < len; i++) { b = b * .985 + (Math.random() * 2 - 1) * .015; d[i] = b * 6; }
    const fade = ac.sampleRate / 4; for (let i = 0; i < fade; i++) { const k = i / fade; d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = .25;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = .6;
    windGain = ac.createGain(); windGain.gain.value = .05; src.connect(f).connect(windGain).connect(master); src.start();
  }
  function tone(f, at, dur, vol, type = 'sine') {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .006); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
    o.connect(g).connect(master); o.start(at); o.stop(at + dur + .05);
  }
  const pluck = (n, at, v) => { tone(freq(n), at, 2.6, v); tone(freq(n) * 3.01, at, .7, v * .18); };
  // A soft knock that drops in pitch: it starts high enough for laptop speakers to carry it.
  function thud(vol, hz) {
    const at = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle';
    o.frequency.setValueAtTime(hz * 5, at); o.frequency.exponentialRampToValueAtTime(hz * 1.6, at + .16);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .008); g.gain.exponentialRampToValueAtTime(.0001, at + .34);
    o.connect(g).connect(master); o.start(at); o.stop(at + .4);
  }
  document.addEventListener('visibilitychange', () => { if (on && !document.hidden) ac.resume(); });      // it may also stop the sound while the page is away
  return {
    get on() { return on; },
    // An iPhone on silent mutes a page unless the page says it is playing something.
    toggle() { on = !on; if (navigator.audioSession) navigator.audioSession.type = on ? 'playback' : 'auto'; if (!ac) start(); ac.resume(); master.gain.setTargetAtTime(on ? 2.8 : 0, ac.currentTime, .3); next = Math.max(next, ac.currentTime + .4); return on; },
    // one call per frame
    update(S, playing) {
      if (!on || !ac) return;
      windGain.gain.setTargetAtTime(playing ? .016 + S.falling * .016 + Math.min(.07, Math.abs(S.gust) * .0012) : 0, ac.currentTime, .4);
      if (!playing) return;
      while (next < ac.currentTime + .15) {              // the tune follows the village: more windows lit, more notes
        const lit = S.houses.reduce((n, h) => n + h.windows.filter(w => w.lit).length, 0);
        if (S.singing) {
          note = (note + 1) % CAROL.length; const [n, beats] = CAROL[note];
          if (n !== null) { tone(freq(n - 7), next, beats * .5 + .5, .07, 'triangle'); tone(freq(n - 19), next, beats * .5 + .4, .03, 'triangle'); }
          next += beats * .5; continue;
        }
        note = -1;
        if (step % 16 === 0) pluck([-24, -28, -19, -21][(step >> 4) % 4] + 12, next, .07);
        if (Math.random() < .10 + Math.min(.38, lit * .035)) pluck(SCALE[Math.floor(Math.random() * SCALE.length)] + (Math.random() < .2 ? 12 : 0), next, .035 + Math.random() * .03);
        step++; next += .36;
      }
    },
    event(e, S) {
      if (!on || !ac) return; const t = ac.currentTime;
      if (e === 'bell') for (const [m, v, d] of [[1, .10, 5], [2.0, .05, 3.4], [2.41, .035, 2.4], [2.99, .03, 1.8]]) tone(146.8 * m, t, d, v);
      if (e === 'lamp') pluck(24, t, .03);
      if (e === 'tree') [0, 5, 7, 12, 17, 19, 24].forEach((n, i) => pluck(n, t + i * .09, .05));
      if (e === 'thump') thud(.16, 62);
      if (e === 'boom') { thud(.13, 48); for (let i = 0; i < 5; i++) tone(900 + Math.random() * 2600, t + .15 + Math.random() * .7, .07, .008); }
      if (e === 'newyear') for (let i = 0; i < 5; i++) for (const [m, v] of [[1, .07], [2, .035], [2.41, .02]]) tone((i % 2 ? 146.8 : 174.6) * m, t + i * 1.1, 3, v);
      if (e === 'pat') thud(.05, 130);
      if (e === 'sleigh') for (let i = 0; i < 46; i++) { const v = .012 * Math.sin((i + 1) / 47 * Math.PI); tone(3520 + (i % 3) * 330, t + i * .24, .16, v); tone(5270, t + i * .24 + .06, .1, v * .7); }
    },
  };
};
