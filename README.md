[![Make the best racing game competition](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/argasap87/makefun-racing-brake-echo/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/argasap87/makefun-racing-brake-echo/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# BRAKE ECHO CIRCUIT

**Your brakes sing: brake early and the corner pays you back in speed.**

A top-down 2D racing game for the make.fun "Make the best racing game" bounty. Brake 0.5–1s before a corner apex to charge the Echo, release at the apex for a boost — the corner rewards the patient driver, not the late braker.

## The hook

- **Brake-Echo meter:** holding brake (Down/S) in the window before a corner apex fills the Echo charge (glowing meter + rising tone). Release exactly at the apex and the car fires a short boost. Brake too late, inside the corner, and you get no charge — just scrubbed speed and screaming tyres. Brake too early and the charge leaks away.
- **3 cars, 3 braking points:** FEATHER brakes earliest with high grip and lower top speed; STICKY brakes latest, is the fastest, and slides; BALANCED sits in the middle. Each car's optimal braking point genuinely differs.
- **5 AI rivals** (VEX, NOVA, JUNO, ORIN, KIP) with distinct pace lines and racing lanes, 3 laps, live position (P1–P6), gap to the car ahead, lap counter, speed readout, race timer and best lap.
- **Corners you can read:** braking-zone chevrons painted on the track before every corner, tyre screech marks and drift puffs when you overcook one, drift sparks, speed lines and a cyan boost trail when the Echo fires.
- A flowing loop with a hairpin, an S-section and a long straight, and a checkered start/finish line that means something: crossing it advances the lap and ends the race after Lap 3.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake (charge the Echo) |
| ← → / A D | Steer |
| 1 / 2 / 3 or click | Pick a car on the title screen |
| Space / click | Start the race, restart after the finish |
| P | Pause |
| R | Restart the race |
| M | Mute |

Title screen (car select) → 3-2-1 countdown → race → results screen with final position, total time, best lap and Echo boosts used. WebAudio bleeps only (oscillators, no assets): echo-charge rising tone, boost whoosh, screech, finish fanfare. A screen-reader status line announces lap, position and race-over.

## How to run

No build step, no network — plain static files:

```sh
node serve.ts
# open http://localhost:8080
```

Or serve `game/` with any static HTTP server and open `game/index.html`.

Deterministic screenshot scenes (real game code, autopilot driving the real rules):

- `?shot=start&seed=1` — title screen with car select
- `?shot=race&seed=1` — Lap 2, pack bunched at the hairpin, Echo boost firing
- `?shot=echo&seed=1` — Echo boost firing out of an apex
- `?shot=end&seed=1` — results screen

## Files

- `game/index.html` + `game/src/` — the game, split by job: `config.js` (tuning, track, cars), `random.js` (seeded RNG), `input.js` (keyboard/mouse), `world.js` (track, physics, Echo rules, AI, race state), `render.js` (all drawing), `shots.js` (deterministic scenes), `main.js` (loop, screens, sound)
- `main.ts` — hands the entry in (copies `game/` + `screenshots/`, writes `dossier.json`)
- `screenshots/` — 4 real renders of the game in a browser
- `shots.json` — the shot list
- `vendor/makefun-game.ts` — the kit's vendored library, unchanged
