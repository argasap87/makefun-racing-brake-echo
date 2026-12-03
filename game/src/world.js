// BRAKE ECHO CIRCUIT — world.js
// The race itself: the track centreline (Catmull-Rom spline), the cars'
// arcade physics, the Brake-Echo charge/boost rules, the five AI rivals'
// racing lines, lap counting, positions and the race timer. No drawing and
// no DOM here — render.js reads the state this file owns.

import { WORLD, RACE, CARS, RIVALS, ECHO } from './config.js';
import { mulberry32, range } from './random.js';

// ---------------------------------------------------------------- track ---

// Catmull-Rom sample of one segment.
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const pts = WORLD.controlPoints;
  const n = pts.length;
  const raw = [];
  const per = Math.max(4, Math.floor(WORLD.samples / n));
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k++) raw.push(catmull(p0, p1, p2, p3, k / per));
  }
  // Resample to even spacing so "distance along track" is uniform.
  const total = raw.length;
  const samples = [];
  const cum = [0];
  for (let i = 1; i <= total; i++) {
    const a = raw[i - 1];
    const b = raw[i % total];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[total];
  const step = length / WORLD.samples;
  let j = 0;
  for (let i = 0; i < WORLD.samples; i++) {
    const target = i * step;
    while (j < total - 1 && cum[j + 1] < target) j++;
    const a = raw[j];
    const b = raw[(j + 1) % total];
    const seg = cum[j + 1] - cum[j] || 1;
    const f = Math.min(1, Math.max(0, (target - cum[j]) / seg));
    samples.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  // Smooth the centreline (two passes of a 5-tap circular box blur). A
  // Catmull-Rom spline can hook or wiggle where control points turn sharply;
  // a 40-unit blur irons those cusps out while keeping the track's shape.
  for (let pass = 0; pass < 2; pass++) {
    const smoothed = samples.map((_, i) => {
      let sx = 0, sy = 0;
      for (let k = -2; k <= 2; k++) {
        const p = samples[(i + k + WORLD.samples) % WORLD.samples];
        sx += p[0]; sy += p[1];
      }
      return [sx / 5, sy / 5];
    });
    for (let i = 0; i < WORLD.samples; i++) samples[i] = smoothed[i];
  }
  // Tangent + curvature per sample (curvature = turn rate, sign = direction).
  const tangents = [];
  const curvature = [];
  for (let i = 0; i < WORLD.samples; i++) {
    const a = samples[(i - 1 + WORLD.samples) % WORLD.samples];
    const b = samples[(i + 1) % WORLD.samples];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    tangents.push([dx / len, dy / len]);
    const a2 = Math.atan2(samples[(i + 1) % WORLD.samples][1] - samples[i][1], samples[(i + 1) % WORLD.samples][0] - samples[i][0]);
    const a1 = Math.atan2(samples[i][1] - samples[(i - 1 + WORLD.samples) % WORLD.samples][1], samples[i][0] - samples[(i - 1 + WORLD.samples) % WORLD.samples][0]);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    curvature.push(d / step);
  }
  // Corners: local |curvature| maxima above a threshold, merged so each real
  // bend is one corner with one apex (its sharpest sample). apexS is the
  // absolute arc position; apexRel is measured from the start/finish line,
  // the same frame the cars' `s` lives in.
  const corners = [];
  const thresh = 0.0022;
  let i = 0;
  while (i < WORLD.samples) {
    if (Math.abs(curvature[i]) < thresh) { i++; continue; }
    let best = i;
    let k = i;
    while (k < WORLD.samples && Math.abs(curvature[k]) >= thresh * 0.55) {
      if (Math.abs(curvature[k]) > Math.abs(curvature[best])) best = k;
      k++;
    }
    const apexS = best * step;
    corners.push({ apexIndex: best, apexS, sharpness: Math.abs(curvature[best]) });
    i = Math.max(k, i + 1);
  }
  // Start/finish line: the sample nearest the middle of the bottom
  // straight, so the line sits on flat road, not on a corner entry.
  let startIndex = 0;
  let startD = Infinity;
  for (let si = 0; si < WORLD.samples; si++) {
    const d = (samples[si][0] - 1100) ** 2 + (samples[si][1] - 1400) ** 2;
    if (d < startD) { startD = d; startIndex = si; }
  }
  const startArc = startIndex * step;
  for (const c of corners) {
    c.apexRel = (((c.apexS - startArc) % length) + length) % length;
  }
  return { points: samples, tangents, curvature, length, step, corners, startIndex, startArc };
}

export function nearestIndex(track, x, y, hint) {
  // Local search around the last known index — cars never teleport.
  let best = hint;
  let bestD = Infinity;
  const n = track.points.length;
  for (let o = -24; o <= 24; o++) {
    const idx = (hint + o + n) % n;
    const p = track.points[idx];
    const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (d < bestD) { bestD = d; best = idx; }
  }
  return best;
}

// --------------------------------------------------------------- cars -----

function makeCar(profile, name, color, isPlayer, lane) {
  return {
    profile, name, color, isPlayer,
    x: 0, y: 0, angle: 0, speed: 0,
    s: 0, lap: 1, trackIndex: 0, lane: lane || 0,
    finished: false, finishTime: null,
    lapStart: 0, lastLapMs: null, bestLapMs: null,
    echoCharge: 0, echoBoost: 0, echoBoosts: 0, echoReady: false,
    screeching: false, offTrack: false, drift: 0,
    boostFlash: 0, wobble: 0,
  };
}

export function createWorld(seed, carIndex) {
  const rng = mulberry32(seed);
  const track = buildTrack();
  const playerProfile = CARS[carIndex];
  const cars = [];
  const player = makeCar(playerProfile, 'YOU', playerProfile.color, true, 0);
  cars.push(player);
  RIVALS.forEach((r) => {
    const c = makeCar(CARS[1], r.name, r.color, false, r.lane);
    c.pace = r.pace;
    c.jitter = range(rng, -0.02, 0.02);
    cars.push(c);
  });
  // Grid: player starts at the back (P6) so the race is a fight forward.
  const grid = [cars[1], cars[2], cars[3], cars[4], cars[5], cars[0]];
  grid.forEach((car, gi) => {
    const back = 34 + gi * 46;
    const idx = (track.startIndex - Math.round(back / track.step) + track.points.length) % track.points.length;
    const p = track.points[idx];
    const t = track.tangents[idx];
    const side = gi % 2 === 0 ? -1 : 1;
    car.x = p[0] - t[1] * side * 26;
    car.y = p[1] + t[0] * side * 26;
    car.angle = Math.atan2(t[1], t[0]);
    car.trackIndex = idx;
    // Grid sits behind the start line: s is negative here, so the first
    // crossing of the line starts lap 1 instead of counting a phantom lap.
    // s is measured from the start line (track.startArc), not from arc 0.
    car.s = idx * track.step - track.startArc;
    car.lapStart = 0;
  });
  return {
    seed, rng, track,
    cars, player,
    state: 'title', // title | countdown | race | paused | finished
    carIndex,
    timeMs: 0,
    countdownMs: 0,
    countdownShown: 3,
    raceStartMs: 0,
    results: null,
    skidMarks: [],
    puffs: [],
    sparks: [],
    speedLines: [],
    flashText: null, flashUntil: 0,
    message: null, messageUntil: 0,
    statusLine: 'BRAKE ECHO CIRCUIT — pick a car and press Space to race.',
    muted: false,
    events: [], // play-test / shot hooks read these: {type, atMs, ...}
  };
}

export function positionOf(world, car) {
  // Rank by total progress: laps completed, then distance along the lap.
  const total = (car.lap - 1) * world.track.length + car.s;
  const order = [...world.cars].sort((a, b) => {
    const ta = (a.lap - 1) * world.track.length + a.s;
    const tb = (b.lap - 1) * world.track.length + b.s;
    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return tb - ta;
  });
  return { rank: order.indexOf(car) + 1, total };
}

function gapToAhead(world, car) {
  const mine = (car.lap - 1) * world.track.length + car.s;
  let best = Infinity;
  for (const other of world.cars) {
    if (other === car) continue;
    const theirs = (other.lap - 1) * world.track.length + other.s;
    const d = theirs - mine;
    if (d > 0 && d < best) best = d;
  }
  return best === Infinity ? 0 : best;
}

// -------------------------------------------------------------- echo ------

// Distance (along the track, forward) from the car to the next corner apex.
export function nextCorner(world, car) {
  const track = world.track;
  let best = null;
  let bestD = Infinity;
  for (const c of track.corners) {
    // Distance forward to the apex, wrapped into [0, length).
    let d = (c.apexRel - car.s) % track.length;
    if (d < 0) d += track.length;
    if (d < bestD) { bestD = d; best = c; }
  }
  return { corner: best, dist: bestD };
}

function updateEcho(world, car, braking, dt) {
  const { corner, dist } = nextCorner(world, car);
  if (!corner) return;
  const windowStart = car.profile.brakeWindow;
  const inWindow = dist <= windowStart && dist >= ECHO.apexSlack;
  // In the corner = on a sharply curved piece of road right now (the bend
  // continues past the apex, so curvature — not apex distance — decides).
  const inCorner = Math.abs(world.track.curvature[car.trackIndex]) > 0.0022;
  if (braking && inWindow && car.speed > 140) {
    car.echoCharge = Math.min(1, car.echoCharge + car.profile.chargeRate * dt);
  } else if (braking && inCorner && car.speed > 120) {
    // Late brake: no charge, speed scrubbed, tyres scream.
    car.echoCharge = Math.max(0, car.echoCharge - 2.5 * dt);
    car.speed = Math.max(0, car.speed - ECHO.scrubDecel * dt);
    car.screeching = true;
  } else if (!braking) {
    car.echoCharge = Math.max(0, car.echoCharge - 0.9 * dt);
  } else {
    // Braking too early (before the window): the charge leaks away.
    car.echoCharge = Math.max(0, car.echoCharge - 1.6 * dt);
  }
  car.echoReady = car.echoCharge >= 0.8;
}

// Called once, on brake release, by the player (or autopilot) path.
export function tryFireEcho(world, car) {
  const { dist } = nextCorner(world, car);
  if (car.echoCharge >= ECHO.minChargeToFire && dist <= ECHO.fireSlack + ECHO.apexSlack && dist >= -30) {
    const firedCharge = car.echoCharge;
    car.echoBoost = ECHO.boostSeconds;
    car.echoBoosts++;
    car.boostFlash = 0.6;
    car.echoCharge = 0;
    world.events.push({ type: 'echo-fired', atMs: world.timeMs, charge: +firedCharge.toFixed(3) });
    if (car.isPlayer) {
      world.flashText = 'ECHO!';
      world.flashUntil = world.timeMs + 900;
    }
    return true;
  }
  return false;
}

// ------------------------------------------------------------ physics -----

function driveCar(world, car, ctl, dt) {
  const track = world.track;
  const prof = car.profile;
  const wasBraking = car._braking || false;
  const braking = !!ctl.brake;
  car._braking = braking;
  if (braking && !wasBraking && car.isPlayer) {
    // Brake pressed: nothing fires here — the release is what counts.
  }
  if (!braking && wasBraking && car.isPlayer) tryFireEcho(world, car);

  // Top speed: profile top speed, AI pace, boost multiplier.
  let top = prof.topSpeed;
  if (!car.isPlayer) top *= (car.pace || 1) + (car.jitter || 0);
  if (car.echoBoost > 0) top *= ECHO.boostTopSpeed;
  if (car.echoBoost > 0) car.echoBoost = Math.max(0, car.echoBoost - dt);

  const wasSpeed = car.speed;
  if (ctl.accel) {
    const a = prof.accel * (car.echoBoost > 0 ? ECHO.boostAccel : 1);
    car.speed = Math.min(top, car.speed + a * dt);
  } else if (!braking) {
    car.speed = Math.max(0, car.speed - 55 * dt); // coast drag
  }
  if (braking) {
    car.speed = Math.max(0, car.speed - 520 * dt);
  }
  // Steering: strong even at low speed (so tight corners are drivable),
  // scaled by grip; slippery cars drift wide.
  const speedRatio = Math.min(1, Math.abs(car.speed) / 320);
  const steerRate = 2.9 * prof.grip * (0.6 + 0.4 * speedRatio) * (car.speed >= 0 ? 1 : -1);
  const steer = (ctl.left ? -1 : 0) + (ctl.right ? 1 : 0);
  car.angle += steer * steerRate * dt;
  const sliding = Math.abs(steer) > 0 && Math.abs(car.speed) > 300;
  car.drift = sliding ? Math.min(1, car.drift + dt * 2) : Math.max(0, car.drift - dt * 3);
  const slideAngle = car.angle + steer * prof.slide * car.drift * 0.35;
  const vx = Math.cos(slideAngle) * car.speed;
  const vy = Math.sin(slideAngle) * car.speed;
  car.x += vx * dt;
  car.y += vy * dt;

  // Track keeping: distance to the centreline; off the road = heavy drag.
  const idx = nearestIndex(track, car.x, car.y, car.trackIndex);
  car.trackIndex = idx;
  const p = track.points[idx];
  const dx = car.x - p[0];
  const dy = car.y - p[1];
  const off = Math.hypot(dx, dy);
  const half = WORLD.roadHalfWidth;
  car.offTrack = off > half - 6;
  if (car.offTrack) {
    // Grass drag, and clamp the car to the road's edge so it slides along
    // the verge instead of getting pinned by a positional yank.
    car.speed = Math.max(0, car.speed - 260 * dt);
    const clamp = (half - 4) / Math.max(1, off);
    car.x = p[0] + dx * clamp;
    car.y = p[1] + dy * clamp;
  }
  // Progress along the track: project velocity onto the tangent.
  const t = track.tangents[idx];
  const ds = (vx * t[0] + vy * t[1]) * dt;
  car.s += ds;
  // Anti-stuck: a car at speed whose along-track progress has stalled (it
  // drove into the verge and the edge clamp is cancelling its velocity)
  // gets put back on the centreline at its nearest sample, speed halved.
  if (car.speed > 150 && Math.abs(ds) < 1.0) {
    car.stuck = (car.stuck || 0) + dt;
  } else {
    car.stuck = 0;
  }
  if ((car.stuck || 0) > 1.5) {
    car.stuck = 0;
    const rp = track.points[car.trackIndex];
    const rt = track.tangents[car.trackIndex];
    car.x = rp[0];
    car.y = rp[1];
    car.angle = Math.atan2(rt[1], rt[0]);
    car.speed = Math.max(150, car.speed * 0.4);
    car._braking = false;
    world.events.push({ type: 'respawn', atMs: world.timeMs, car: car.name });
    if (car.isPlayer) {
      world.message = 'Back on track!';
      world.messageUntil = world.timeMs + 1500;
    }
  }
  if (car.s >= track.length) {
    car.s -= track.length;
    car.lap++;
    const lapMs = world.timeMs - car.lapStart;
    car.lastLapMs = lapMs;
    if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    car.lapStart = world.timeMs;
    world.events.push({ type: 'lap', atMs: world.timeMs, car: car.name, lap: car.lap });
    if (car.isPlayer) {
      world.statusLine = car.lap > RACE.laps
        ? 'Race over.'
        : `Lap ${Math.min(car.lap, RACE.laps)} of ${RACE.laps}.`;
    }
    if (car.lap > RACE.laps && !car.finished) {
      car.finished = true;
      car.finishTime = world.timeMs - world.raceStartMs;
      world.events.push({ type: 'finish', atMs: world.timeMs, car: car.name, time: car.finishTime });
    }
  } else if (car.s < -track.length) {
    // Only a full lap backwards (reversing over the line) drops a lap.
    car.s += track.length;
    car.lap = Math.max(1, car.lap - 1);
  }

  // Screech / skid marks when braking late or drifting hard.
  car.screeching = car.screeching || (braking && car.speed > 260 && inCornerNow(world, car));
  if ((car.screeching && car.speed > 60) || (car.drift > 0.6 && car.speed > 280)) {
    const back = 14;
    const bx = car.x - Math.cos(car.angle) * back;
    const by = car.y - Math.sin(car.angle) * back;
    world.skidMarks.push({ x: bx, y: by, a: car.angle, life: 1 });
    if (world.skidMarks.length > 260) world.skidMarks.shift();
    if (world.rng() < 0.5) {
      world.puffs.push({ x: bx, y: by, r: 3 + world.rng() * 5, life: 0.7, max: 0.7 });
    }
    // Drift sparks: hot orange flecks off the rear tyres when the car is
    // really sliding — the frame reads "drift" without any sound.
    if (car.drift > 0.6 && car.speed > 280) {
      for (let k = 0; k < 3; k++) {
        world.sparks.push({
          x: bx + (world.rng() - 0.5) * 10,
          y: by + (world.rng() - 0.5) * 10,
          vx: (world.rng() - 0.5) * 160 - Math.cos(car.angle) * 120,
          vy: (world.rng() - 0.5) * 160 - Math.sin(car.angle) * 120,
          life: 0.4, max: 0.4,
        });
      }
      if (world.sparks.length > 240) world.sparks.splice(0, world.sparks.length - 240);
    }
  } else {
    car.screeching = false;
  }
  if (car.echoBoost > 0 && world.rng() < 0.7) {
    world.speedLines.push({
      x: car.x - Math.cos(car.angle) * (20 + world.rng() * 60),
      y: car.y - Math.sin(car.angle) * (20 + world.rng() * 60),
      a: car.angle, life: 0.35, max: 0.35,
    });
    // Boost trail: cyan exhaust puffs that read as motion blur behind the car.
    const bx = car.x - Math.cos(car.angle) * 22;
    const by = car.y - Math.sin(car.angle) * 22;
    world.puffs.push({ x: bx, y: by, r: 5 + world.rng() * 5, life: 0.5, max: 0.5, color: '#7fe7ff' });
    if (world.rng() < 0.4) {
      world.puffs.push({ x: bx, y: by, r: 4 + world.rng() * 4, life: 0.4, max: 0.4, color: '#ffd23d' });
    }
  }
  if (car.boostFlash > 0) car.boostFlash = Math.max(0, car.boostFlash - dt);
  if (wasSpeed > 0 && car.speed === 0) car.wobble = 0.2;
  return { braking };
}

function inCornerNow(world, car) {
  return Math.abs(world.track.curvature[car.trackIndex]) > 0.0022;
}

// ----------------------------------------------------------------- AI -----

// The autopilot: drives any car along the racing line, braking early before
// corners and firing the Echo at the apex. The player uses it in the
// deterministic shot scenes; the AI rivals use it every frame. Pass
// { echo: false } to steer/brake only — the caller's own echo handling
// (updateWorld, via the virtual input) then runs the charge/fire rules once.
export function autopilot(world, car, dt, opts) {
  const handleEcho = !opts || opts.echo !== false;
  const track = world.track;
  // Short lookahead: the car aims at a point just ahead on the centreline,
  // so it follows the road around a hairpin instead of cutting across the
  // inside of the U and driving into the verge.
  const look = 70 + car.speed * 0.12;
  const aheadIdx = (car.trackIndex + Math.round(look / track.step)) % track.points.length;
  const target = track.points[aheadIdx];
  // Racing line: aim slightly inside the next corner, offset by lane.
  const t = track.tangents[car.trackIndex];
  const nx = -t[1];
  const ny = t[0];
  const tx = target[0] + nx * car.lane;
  const ty = target[1] + ny * car.lane;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const ctl = { accel: true, brake: false, left: diff < -0.06, right: diff > 0.06 };
  // Corner speed: slow for the sharpest bend in the lookahead window.
  let maxCurve = 0;
  const scan = Math.round(look / track.step);
  for (let k = 0; k <= scan; k++) {
    const c = Math.abs(track.curvature[(car.trackIndex + k) % track.points.length]);
    if (c > maxCurve) maxCurve = c;
  }
  const cornerSpeed = maxCurve > 0.02 ? 220 : maxCurve > 0.008 ? 280 : maxCurve > 0.004 ? 360 : maxCurve > 0.0022 ? 430 : 9999;
  const { corner, dist } = nextCorner(world, car);
  const brakeAt = car.profile.brakeWindow + 30;
  if (corner && dist < brakeAt && car.speed > cornerSpeed * 0.9) {
    ctl.brake = true;
    ctl.accel = false;
  }
  if (corner && dist < 60 && car.speed < cornerSpeed) {
    ctl.accel = true;
    ctl.brake = false;
  }
  // Echo: brake early, release at the apex.
  if (!handleEcho) return ctl;
  const wasBraking = car._braking || false;
  if (ctl.brake) {
    updateEcho(world, car, true, dt);
  } else {
    if (wasBraking) tryFireEcho(world, car);
    updateEcho(world, car, false, dt);
  }
  return ctl;
}

function aiControl(world, car, dt) {
  // Rubber-band: rivals behind the player get a small pace lift so the field
  // stays close for the whole race; leaders ease off a touch.
  const { rank } = positionOf(world, car);
  const playerTotal = (world.player.lap - 1) * world.track.length + world.player.s;
  const myTotal = (car.lap - 1) * world.track.length + car.s;
  const gap = playerTotal - myTotal;
  let lift = 0;
  if (gap > 250) lift = 0.03; // player pulling away: rivals push
  else if (gap < -350) lift = -0.02; // rivals far ahead: ease off
  car._lift = lift;
  const savedPace = car.pace;
  car.pace = (car.pace || 1) + lift;
  const ctl = autopilot(world, car, dt);
  car.pace = savedPace;
  return ctl;
}

// ------------------------------------------------------------- update -----

export function updateWorld(world, input, dt) {
  world.timeMs += dt * 1000;
  // Decay particles / marks.
  for (const m of world.skidMarks) m.life -= dt * 0.08;
  world.skidMarks = world.skidMarks.filter((m) => m.life > 0);
  for (const p of world.puffs) p.life -= dt;
  world.puffs = world.puffs.filter((p) => p.life > 0);
  for (const s of world.sparks) { s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; }
  world.sparks = world.sparks.filter((s) => s.life > 0);
  for (const s of world.speedLines) s.life -= dt;
  world.speedLines = world.speedLines.filter((s) => s.life > 0);
  if (world.flashUntil && world.timeMs > world.flashUntil) world.flashText = null;
  if (world.messageUntil && world.timeMs > world.messageUntil) world.message = null;

  if (world.state === 'countdown') {
    world.countdownMs -= dt * 1000;
    const shown = Math.ceil(world.countdownMs / 1000);
    if (shown !== world.countdownShown && shown > 0) world.countdownShown = shown;
    if (world.countdownMs <= 0) {
      world.state = 'race';
      world.raceStartMs = world.timeMs;
      for (const c of world.cars) c.lapStart = world.timeMs;
      world.events.push({ type: 'go', atMs: world.timeMs });
      world.statusLine = 'GO! Lap 1 of 3.';
    }
    return;
  }
  if (world.state !== 'race') return;

  // Player.
  const p = world.player;
  const ctl = {
    accel: input.isDown('up'),
    brake: input.isDown('down'),
    left: input.isDown('left'),
    right: input.isDown('right'),
  };
  updateEcho(world, p, ctl.brake, dt);
  driveCar(world, p, ctl, dt);

  // AI rivals.
  for (const car of world.cars) {
    if (car.isPlayer || car.finished) continue;
    const c2 = aiControl(world, car, dt);
    driveCar(world, car, c2, dt);
  }
  // Finished rivals keep rolling slowly to the line.
  for (const car of world.cars) {
    if (car.isPlayer || !car.finished) continue;
    driveCar(world, car, { accel: true, brake: false, left: false, right: false }, dt);
  }

  // Race over when the player finishes, or when everyone has.
  if (p.finished && world.state === 'race') {
    finishRace(world);
  } else if (world.cars.every((c) => c.finished)) {
    finishRace(world);
  }
}

function finishRace(world) {
  world.state = 'finished';
  const elapsed = world.timeMs - world.raceStartMs;
  // Rivals still on track get a projected finish (remaining distance at
  // their current pace) so the table shows a time for everyone.
  for (const c of world.cars) {
    if (c.finished) continue;
    const remaining = (RACE.laps - c.lap) * world.track.length + (world.track.length - c.s);
    const pace = Math.max(150, c.speed);
    c.finishTime = elapsed + (remaining / pace) * 1000;
    c.projected = true;
  }
  const order = [...world.cars].sort((a, b) => (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity));
  const pos = order.indexOf(world.player) + 1;
  world.results = {
    position: pos,
    totalMs: world.player.finishTime,
    bestLapMs: world.player.bestLapMs,
    echoBoosts: world.player.echoBoosts,
    table: order.map((c, i) => ({
      pos: i + 1, name: c.name, time: c.finishTime, best: c.bestLapMs, boosts: c.echoBoosts,
    })),
  };
  world.events.push({ type: 'race-over', atMs: world.timeMs, position: pos });
  world.statusLine = `Race over — you finished P${pos}.`;
}

export function startRace(world) {
  world.state = 'countdown';
  world.countdownMs = RACE.countdownMs;
  world.countdownShown = 3;
  world.timeMs = 0;
  world.raceStartMs = 0;
  world.events.push({ type: 'countdown', atMs: 0 });
}

export function fmtTime(ms) {
  if (ms == null) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const mm = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(mm).padStart(3, '0')}`;
}

export { gapToAhead };
