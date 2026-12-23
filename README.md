# Lamplight

A small village that lives through one winter night, 16:00 to 08:00, in about twelve minutes.
Open `index.html` in a browser. There is nothing to install or build.

- Snow is simulated flake by flake. It piles up on roofs, slides off, and gets trodden down in the street.
- Seven people, a cat and a fox go about their own evening. The diary only records things that happened
  in the simulation, so if it says 17 snowballs hit, 17 did.
- Click a window to flip its light (it can wake people), a roof or tree to knock its snow off, the clock
  to ring the bell. Drag to make wind. Point at anyone to see what they are doing.
- On Christmas Eve everyone sings round the tree, and on New Year's Eve there are fireworks. Some clear
  nights have northern lights.
- Strong wind, yours or the weather's, can blow out the street lamps. The lamplighter will relight them if awake.
- Tonight's village comes from today's date, and its moon has tonight's real phase.
  `index.html#night-1234` always replays the same night, if you leave it alone. Nights are counted in days
  from 1 January 2020, so `#night-2549` is Christmas Eve 2026 and `#night-2556` is New Year's Eve.

| File | What it does |
| --- | --- |
| `village.js` | The simulation. No browser needed. |
| `paint.js` | Lighting, sky, river and sprites, drawn pixel by pixel |
| `sound.js` | Wind, music box and bell, synthesised |
| `check.js` | `node check.js 60` plays 60 whole nights and checks them; `node check.js 1 1234` also prints night 1234's diary |
