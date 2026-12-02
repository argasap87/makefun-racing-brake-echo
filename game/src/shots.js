// BRAKE ECHO CIRCUIT — shots.js
// Deterministic screenshot scenes. Each one drives the REAL game forward
// with the REAL rules — the autopilot holds the same keys a human would —
// until the world reaches the wanted moment, then freezes it for the shot.
// ?shot=start|race|echo|end&seed=1
//
//   start — title screen with the three car cards.
//   race  — dense mid-race: Lap 2, the pack bunched at the hairpin.
//   echo  — the Echo boost firing out of an apex, speed lines on.
//   end   — results screen with the final position and times.

import { autopilot, nextCorner, startRace, updateWorld } from './world.js';

const DT = 1 / 60;
const MAX_STEPS = 60 * 300; // 5 minutes of simulated racing, worst case

function applyCtl(input, ctl) {
  input.setVirtual('up', !!ctl.accel);
  input.setVirtual('down', !!ctl.brake);
  input.setVirtual('left', !!ctl.left);
  input.setVirtual('right', !!ctl.right);
}

function stepAutopilot(world, input, steps) {
  for (let i = 0; i < steps; i++) {
    const ctl = autopilot(world, world.player, DT, { echo: false });
    applyCtl(input, ctl);
    updateWorld(world, input, DT);
    if (world.state === 'finished') return true;
  }
  return false;
}

function hairpinCorner(world) {
  let best = world.track.corners[0];
  for (const c of world.track.corners) {
    if (c.sharpness > best.sharpness) best = c;
  }
  return best;
}

export function setupShot(world, input, name) {
  const seed = world.seed;
  if (name === 'start') {
    world.state = 'title';
    return { shot: 'start', seed, note: 'title screen' };
  }

  // Every other shot starts the race and lets the autopilot drive.
  startRace(world);
  // Countdown first.
  for (let i = 0; i < 60 * 4; i++) updateWorld(world, input, DT);
  input.clearVirtual();

  if (name === 'race') {
    // The densest moment: lap 2, the pack at the hairpin, the player's Echo
    // boost firing out of the apex — speed lines, sparks and the ECHO!
    // flash all in the frame. Closer camera than the game uses.
    world.shotZoom = 1.6;
    const hairpin = hairpinCorner(world);
    let steps = 0;
    let fired = false;
    let fallback = null;
    while (steps < MAX_STEPS) {
      const ctl = autopilot(world, world.player, DT, { echo: false });
      applyCtl(input, ctl);
      updateWorld(world, input, DT);
      steps++;
      if (world.state === 'finished') break;
      if (world.player.lap >= 2) {
        let d = (hairpin.apexRel - world.player.s) % world.track.length;
        if (d < 0) d += world.track.length;
        if (d < 220 && !fallback) fallback = { steps, lap: world.player.lap };
        if (d < 200 && world.player.echoBoost > 0.4) { fired = true; break; }
      }
    }
    // A few more frames of boost so the speed lines read in the frame.
    if (fired) stepAutopilot(world, input, 12);
    input.clearVirtual();
    return { shot: 'race', seed, steps, lap: world.player.lap, fired, fallback: fallback || null, note: 'lap 2 hairpin, echo boost firing' };
  }

  if (name === 'echo') {
    world.shotZoom = 1.15;
    let steps = 0;
    let firedAt = -1;
    while (steps < MAX_STEPS) {
      const ctl = autopilot(world, world.player, DT, { echo: false });
      applyCtl(input, ctl);
      updateWorld(world, input, DT);
      steps++;
      if (world.state === 'finished') break;
      if (world.player.echoBoost > 0.5) { firedAt = steps; break; }
    }
    // A few more frames of boost so the speed lines read in the frame.
    if (firedAt >= 0) stepAutopilot(world, input, 14);
    input.clearVirtual();
    return { shot: 'echo', seed, steps, firedAt, boosts: world.player.echoBoosts, note: 'echo boost firing' };
  }

  if (name === 'end') {
    const done = stepAutopilot(world, input, MAX_STEPS);
    input.clearVirtual();
    return {
      shot: 'end', seed, done,
      position: world.results ? world.results.position : null,
      totalMs: world.results ? world.results.totalMs : null,
      note: 'results screen',
    };
  }

  world.state = 'title';
  return { shot: 'start', seed, note: 'unknown shot, fell back to title' };
}

export { nextCorner };
