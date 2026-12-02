// BRAKE ECHO CIRCUIT — main.js
// Wiring: the game loop, the screen state machine (title -> countdown ->
// race -> paused / finished), WebAudio bleeps (oscillators only, no assets),
// the deterministic screenshot mode (?shot=...), and the debug hook the
// headless play-test reads (window.__BRAKE_ECHO__).

import { HUD, CARS } from './config.js';
import { createInput } from './input.js';
import { createWorld, updateWorld, startRace, positionOf, fmtTime } from './world.js';
import { createRenderer } from './render.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1) || 1;
const shotName = params.get('shot');

const input = createInput();
input.attach(canvas);
let selectedCar = 1; // BALANCED by default
let world = createWorld(seed, selectedCar);
let renderer = createRenderer(world);

// ------------------------------------------------------------ sound -------

let audioCtx = null;
let chargeOsc = null;
let chargeGain = null;
let screechOsc = null;
let screechGain = null;

function ensureAudio() {
  if (audioCtx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();
    chargeOsc = audioCtx.createOscillator();
    chargeOsc.type = 'sine';
    chargeOsc.frequency.value = 220;
    chargeGain = audioCtx.createGain();
    chargeGain.gain.value = 0;
    chargeOsc.connect(chargeGain).connect(audioCtx.destination);
    chargeOsc.start();
    screechOsc = audioCtx.createOscillator();
    screechOsc.type = 'sawtooth';
    screechOsc.frequency.value = 880;
    screechGain = audioCtx.createGain();
    screechGain.gain.value = 0;
    screechOsc.connect(screechGain).connect(audioCtx.destination);
    screechOsc.start();
  } catch {
    audioCtx = null;
  }
}

function blip(freq, dur, type, vol, when = 0) {
  if (!audioCtx || world.muted) return;
  try {
    const t = audioCtx.currentTime + when;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol || 0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch { /* sound is decoration; never break the game */ }
}

function boostWhoosh() {
  if (!audioCtx || world.muted) return;
  try {
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(280, t);
    o.frequency.exponentialRampToValueAtTime(1500, t + 0.35);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + 0.45);
  } catch { /* ignore */ }
}

function fanfare() {
  [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.22, 'triangle', 0.08, i * 0.13));
}

function updateAudio() {
  if (!audioCtx) return;
  const p = world.player;
  try {
    if (world.muted) {
      chargeGain.gain.value = 0;
      screechGain.gain.value = 0;
      return;
    }
    const charging = world.state === 'race' && input.isDown('down') && p.echoCharge > 0.02;
    chargeGain.gain.value = charging ? 0.045 : 0;
    if (charging) chargeOsc.frequency.value = 220 + p.echoCharge * 660;
    const screech = world.state === 'race' && p.screeching && p.speed > 60;
    screechGain.gain.value = screech ? 0.025 : 0;
  } catch { /* ignore */ }
}

// -------------------------------------------------------- state machine ---

function resetRace() {
  world = createWorld(seed, selectedCar);
  renderer = createRenderer(world);
  exposeDebug();
}

function carCardAt(x, y) {
  // The three title-screen car cards, same geometry as render.js draws.
  const cw = 330, ch = 190, gap = 26;
  const total = cw * 3 + gap * 2;
  const x0 = (canvas.width - total) / 2;
  const y0 = 310;
  for (let i = 0; i < 3; i++) {
    const cx = x0 + i * (cw + gap);
    if (x >= cx && x <= cx + cw && y >= y0 && y <= y0 + ch) return i;
  }
  return -1;
}

function setStatus(text) {
  if (statusEl && statusEl.textContent !== text) statusEl.textContent = text;
}

function handlePressed(pressed) {
  for (const key of pressed) {
    if (key === 'mute') {
      world.muted = !world.muted;
      continue;
    }
    if (world.state === 'title') {
      if (key === 'car1') selectedCar = 0;
      else if (key === 'car2') selectedCar = 1;
      else if (key === 'car3') selectedCar = 2;
      else if (key === 'space' || key === 'enter' || key === 'up') {
        ensureAudio();
        resetRace();
        startRace(world);
        setStatus('GO! Lap 1 of 3.');
      }
    } else if (world.state === 'race') {
      if (key === 'pause') {
        world.state = 'paused';
        setStatus('Paused.');
      }
    } else if (world.state === 'paused') {
      if (key === 'pause') {
        world.state = 'race';
        setStatus(world.statusLine);
      } else if (key === 'restart') {
        resetRace();
        startRace(world);
      }
    } else if (world.state === 'finished') {
      if (key === 'restart' || key === 'space' || key === 'enter') {
        resetRace();
        startRace(world);
      }
    }
  }
  const click = input.takeClick();
  if (click && world.state === 'title') {
    ensureAudio();
    const card = carCardAt(click.x, click.y);
    if (card >= 0) {
      selectedCar = card;
      return;
    }
    resetRace();
    startRace(world);
  }
}

let lastBoosts = 0;
let lastState = world.state;

function tick(now) {
  const dt = Math.min(0.05, (now - tick.last) / 1000 || 0.016);
  tick.last = now;
  handlePressed(input.takePressed());
  if (world.state === 'race' || world.state === 'countdown') {
    updateWorld(world, input, dt);
  }
  if (world.player.echoBoosts > lastBoosts) {
    lastBoosts = world.player.echoBoosts;
    boostWhoosh();
  }
  if (world.state === 'finished' && lastState !== 'finished') fanfare();
  lastState = world.state;
  if (world.state === 'race') {
    const { rank } = positionOf(world, world.player);
    setStatus(`Lap ${Math.min(world.player.lap, 3)} of 3, position ${rank} of 6, ${Math.round(Math.abs(world.player.speed) * 0.62)} km/h.`);
  } else {
    setStatus(world.statusLine);
  }
  updateAudio();
  renderer.render(ctx, selectedCar);
  requestAnimationFrame(tick);
}
tick.last = 0;

// ------------------------------------------------------------ debug -------

function exposeDebug() {
  window.__BRAKE_ECHO__ = {
    world,
    input,
    selectedCar: () => selectedCar,
    snapshot() {
      const p = world.player;
      const { rank } = positionOf(world, p);
      return {
        state: world.state,
        lap: p.lap,
        position: rank,
        speedKmh: Math.round(Math.abs(p.speed) * 0.62),
        echoCharge: +p.echoCharge.toFixed(3),
        echoBoost: +p.echoBoost.toFixed(3),
        echoBoosts: p.echoBoosts,
        s: +p.s.toFixed(1),
        x: +p.x.toFixed(1),
        y: +p.y.toFixed(1),
        timeMs: Math.round(world.timeMs),
        results: world.results,
        events: world.events.slice(-12),
        cars: world.cars.map((c) => ({ name: c.name, lap: c.lap, s: +c.s.toFixed(1), speed: Math.round(c.speed) })),
      };
    },
  };
}
exposeDebug();

// -------------------------------------------------------------- boot ------

if (shotName) {
  // Deterministic screenshot mode: build the scene, draw one frame, stop.
  const info = setupShot(world, input, shotName);
  window.__shot = info;
  renderer.render(ctx, selectedCar);
  setStatus(world.statusLine);
  window.__shotReady = true;
} else {
  requestAnimationFrame(tick);
}
