// BRAKE ECHO CIRCUIT — render.js
// Every pixel the player sees: the grass and trees, the asphalt with its
// braking-zone chevrons and checkered start line, the six cars, skid marks,
// drift puffs and boost speed lines, the HUD (lap, position, speed, timer,
// Echo meter), the title screen, the countdown lights and the results table.
// It only reads world state — it never changes it.

import { WORLD, RACE, CARS, ECHO, HUD } from './config.js';
import { mulberry32, range } from './random.js';
import { positionOf, gapToAhead, nextCorner, fmtTime } from './world.js';

const TAU = Math.PI * 2;

function buildDecor(track, seed) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const trees = [];
  const dots = [];
  for (let i = 0; i < 90; i++) {
    const x = range(rng, 40, WORLD.width - 40);
    const y = range(rng, 40, WORLD.height - 40);
    // Keep decorations off the road.
    let clear = true;
    for (let k = 0; k < track.points.length; k += 6) {
      const p = track.points[k];
      if (Math.hypot(p[0] - x, p[1] - y) < WORLD.roadHalfWidth + 46) { clear = false; break; }
    }
    if (clear) trees.push({ x, y, r: 10 + rng() * 14, hue: rng() });
  }
  for (let i = 0; i < 260; i++) {
    const x = range(rng, 0, WORLD.width);
    const y = range(rng, 0, WORLD.height);
    dots.push({ x, y, r: 1 + rng() * 2.5, light: rng() > 0.5 });
  }
  // Grandstand + tyre stacks near the start/finish straight.
  const stands = [];
  const sp = track.points[track.startIndex];
  const st = track.tangents[track.startIndex];
  for (let i = 0; i < 5; i++) {
    stands.push({
      x: sp[0] - st[1] * (WORLD.roadHalfWidth + 34) + st[0] * (i * 52 - 104),
      y: sp[1] + st[0] * (WORLD.roadHalfWidth + 34) + st[1] * (i * 52 - 104),
      a: Math.atan2(st[1], st[0]),
    });
  }
  return { trees, dots, stands };
}

function drawCar(ctx, car, scale) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const L = 38, W = 20;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, -L / 2 + 2, -W / 2 + 3, L, W, 7);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -L / 2, -W / 2, L, W, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Nose stripe + cockpit + spoiler: the silhouette tells cars apart.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(L / 2 - 9, -3, 6, 6);
  ctx.fillStyle = '#101826';
  roundRect(ctx, -4, -7, 12, 14, 3);
  ctx.fill();
  ctx.fillStyle = car.color;
  ctx.fillRect(-L / 2 - 2, -W / 2 - 1, 4, W + 2);
  // Rear wing.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(-L / 2 - 4, -W / 2 - 3, 3, W + 6);
  // Boost glow.
  if (car.echoBoost > 0) {
    ctx.strokeStyle = `rgba(80,220,255,${0.5 + 0.5 * Math.sin(car.echoBoost * 30)})`;
    ctx.lineWidth = 3;
    roundRect(ctx, -L / 2 - 3, -W / 2 - 3, L + 6, W + 6, 9);
    ctx.stroke();
  }
  ctx.restore();
  // Name tag above the car (readable at a glance, off the road surface).
  ctx.save();
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(car.name, car.x + 1, car.y - 17);
  ctx.fillStyle = '#fff';
  ctx.fillText(car.name, car.x, car.y - 18);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTrack(ctx, world, cam) {
  const track = world.track;
  const pts = track.points;
  const n = pts.length;
  // Asphalt ribbon.
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n];
    if (i === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath();
  ctx.strokeStyle = '#2b2f38';
  ctx.lineWidth = WORLD.roadHalfWidth * 2;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Runoff edge.
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = WORLD.roadHalfWidth * 2 + 6;
  ctx.globalAlpha = 0.9;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#2b2f38';
  ctx.lineWidth = WORLD.roadHalfWidth * 2;
  ctx.stroke();
  // Centre dashed line.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 30]);
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n];
    if (i === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  // Edge lines.
  ctx.strokeStyle = '#ffd23d';
  ctx.lineWidth = 2.5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const idx = i % n;
      const p = pts[idx];
      const t = track.tangents[idx];
      const x = p[0] - t[1] * side * (WORLD.roadHalfWidth - 7);
      const y = p[1] + t[0] * side * (WORLD.roadHalfWidth - 7);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  // Braking-zone chevrons before every corner apex (the Echo windows).
  for (const c of track.corners) {
    const prof = world.player.profile;
    for (let d = prof.brakeWindow; d >= 30; d -= 26) {
      const s = c.apexS - d;
      const idx = Math.round(((s / track.step) % n + n) % n);
      const p = pts[idx];
      const t = track.tangents[idx];
      const a = Math.atan2(t[1], t[0]);
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(a);
      ctx.fillStyle = d <= 60 ? '#ff5d3d' : '#ffb13d';
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(10, -16);
      ctx.lineTo(20, 0);
      ctx.lineTo(10, 16);
      ctx.lineTo(2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  // Checkered start/finish line.
  const sp = pts[track.startIndex];
  const st = track.tangents[track.startIndex];
  const sa = Math.atan2(st[1], st[0]);
  ctx.save();
  ctx.translate(sp[0], sp[1]);
  ctx.rotate(sa);
  const half = WORLD.roadHalfWidth;
  const sq = 11.5;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 10; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(-sq + r * sq, -half + c * (half * 2 / 10), sq, half * 2 / 10);
    }
  }
  ctx.restore();
}

function drawWorld(ctx, world, cam, decor) {
  const { width, height } = ctx.canvas;
  ctx.save();
  // Camera: follow the player, look a little ahead of the nose.
  const px = world.player.x + Math.cos(world.player.angle) * 60;
  const py = world.player.y + Math.sin(world.player.angle) * 60;
  const scale = cam.scale;
  ctx.translate(width / 2, height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-px, -py);
  // Grass.
  ctx.fillStyle = '#3f9e4d';
  ctx.fillRect(px - width / scale, py - height / scale, (width / scale) * 2, (height / scale) * 2);
  for (const d of decor.dots) {
    ctx.fillStyle = d.light ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, TAU);
    ctx.fill();
  }
  // Trees.
  for (const t of decor.trees) {
    ctx.fillStyle = '#1d6b2f';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2f8f43';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.2, t.y - t.r * 0.2, t.r * 0.72, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(t.x + t.r * 0.35, t.y + t.r * 0.4, t.r * 0.5, 0, TAU);
    ctx.fill();
  }
  // Grandstand blocks.
  for (const s of decor.stands) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.a);
    ctx.fillStyle = '#dfe6ee';
    roundRect(ctx, -24, -14, 48, 28, 4);
    ctx.fill();
    ctx.fillStyle = '#ff5d7a';
    ctx.fillRect(-24, -14, 48, 8);
    ctx.fillStyle = '#33415c';
    for (let i = 0; i < 4; i++) ctx.fillRect(-20 + i * 11, -2, 6, 6);
    ctx.restore();
  }
  drawTrack(ctx, world, cam);
  // Skid marks.
  for (const m of world.skidMarks) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.a);
    ctx.globalAlpha = 0.5 * m.life;
    ctx.fillStyle = '#141414';
    ctx.fillRect(-8, -4, 16, 3);
    ctx.fillRect(-8, 1, 16, 3);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  // Drift puffs.
  for (const p of world.puffs) {
    ctx.globalAlpha = 0.55 * (p.life / p.max);
    ctx.fillStyle = p.color || '#e8e8e8';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (1.6 - p.life / p.max * 0.6), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Drift sparks.
  for (const s of world.sparks) {
    ctx.globalAlpha = s.life / s.max;
    ctx.strokeStyle = '#ffb13d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03);
    ctx.stroke();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(s.x, s.y, 1.6, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Speed lines while boosting.
  for (const s of world.speedLines) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.a);
    ctx.globalAlpha = 0.8 * (s.life / s.max);
    ctx.strokeStyle = '#aef3ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(6, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  // Cars: rivals first, player on top.
  const order = [...world.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of order) drawCar(ctx, car, scale);
  ctx.restore();
}

// ---------------------------------------------------------------- HUD -----

function pill(ctx, x, y, w, h, fill, stroke) {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawHud(ctx, world) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const p = world.player;
  const { rank } = positionOf(world, p);
  const gap = gapToAhead(world, p);
  const speedKmh = Math.round(Math.abs(p.speed) * RACE.speedFactor);
  ctx.save();
  ctx.textBaseline = 'middle';
  // Top bar.
  pill(ctx, 14, 12, 560, 54, 'rgba(10,14,24,0.82)', 'rgba(255,255,255,0.25)');
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(p.lap, RACE.laps)}/${RACE.laps}`, 30, 40);
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillStyle = rank === 1 ? '#ffd23d' : '#fff';
  ctx.fillText(`P${rank}`, 185, 40);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText(gap > 0 ? `+${(gap * 0.02).toFixed(1)}s ahead` : 'LEADING', 245, 40);
  ctx.fillStyle = '#fff';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${speedKmh}`, 530, 38);
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillStyle = '#9fd8ff';
  ctx.textAlign = 'left';
  ctx.fillText('km/h', 538, 40);
  ctx.textAlign = 'left';
  // Timer + best lap, top right.
  pill(ctx, W - 320, 12, 306, 54, 'rgba(10,14,24,0.82)', 'rgba(255,255,255,0.25)');
  ctx.fillStyle = '#fff';
  ctx.font = '900 26px system-ui, sans-serif';
  ctx.textAlign = 'right';
  const elapsed = world.state === 'race' || world.state === 'finished'
    ? world.timeMs - world.raceStartMs : 0;
  ctx.fillText(fmtTime(elapsed), W - 30, 34);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#9fd8ff';
  ctx.fillText(`BEST ${fmtTime(p.bestLapMs)}`, W - 30, 56);
  ctx.textAlign = 'left';
  // Echo meter, bottom centre — always visible while racing, glowing when
  // charged. Hidden on the results screen so it never collides with the
  // restart line.
  if (world.state !== 'finished') {
  const mw = 420, mh = 34;
  const mx = (W - mw) / 2, my = H - 58;
  const charge = p.echoCharge;
  const ready = p.echoReady;
  pill(ctx, mx - 6, my - 6, mw + 12, mh + 12, 'rgba(10,14,24,0.82)', ready ? '#ffd23d' : 'rgba(255,255,255,0.25)');
  const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
  grad.addColorStop(0, '#37c8ff');
  grad.addColorStop(1, '#ffd23d');
  ctx.fillStyle = '#1a2233';
  roundRect(ctx, mx, my, mw, mh, 8);
  ctx.fill();
  if (charge > 0.01) {
    ctx.fillStyle = grad;
    roundRect(ctx, mx, my, mw * charge, mh, 8);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const label = p.echoBoost > 0 ? 'ECHO! BOOSTING' : ready ? 'ECHO READY — release at the apex!' : 'ECHO — brake early before the corner';
  ctx.fillText(label, W / 2, my + mh / 2 + 1);
  // Next-corner hint: distance to the apex + whether the window is open.
  const { corner, dist } = nextCorner(world, p);
  if (corner && world.state === 'race' && p.echoBoost <= 0) {
    const inWindow = dist <= p.profile.brakeWindow && dist >= ECHO.apexSlack;
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillStyle = inWindow ? '#ffd23d' : '#cfe6ff';
    ctx.textAlign = 'center';
    ctx.fillText(
      inWindow ? `BRAKE NOW — apex in ${Math.round(dist)}m` : `Next corner: apex in ${Math.round(dist)}m`,
      W / 2, H - 84,
    );
  }
  }
  // Flash text.
  if (world.flashText) {
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(world.flashText, W / 2 + 3, 190);
    ctx.fillStyle = '#ffd23d';
    ctx.fillText(world.flashText, W / 2, 187);
  }
  // Countdown.
  if (world.state === 'countdown') {
    const n = world.countdownShown;
    ctx.font = '900 120px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = n === 0 ? '#37e08b' : '#fff';
    ctx.fillText(n > 0 ? String(n) : 'GO!', W / 2, H / 2 - 40);
    // Lights.
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(W / 2 - 60 + i * 60, H / 2 + 60, 22, 0, TAU);
      ctx.fillStyle = i < 3 - n ? '#ff3d3d' : '#2b2f38';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  // Mute + pause hint, bottom left.
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.textAlign = 'left';
  ctx.fillText(`M mute ${world.muted ? '(off)' : '(on)'} · P pause · R restart`, 16, H - 18);
  // Minimap, bottom right.
  drawMinimap(ctx, world, W - 176, H - 128, 160, 112);
  ctx.restore();
}

function drawMinimap(ctx, world, x, y, w, h) {
  const track = world.track;
  const sx = w / WORLD.width;
  const sy = h / WORLD.height;
  ctx.save();
  pill(ctx, x - 8, y - 8, w + 16, h + 16, 'rgba(10,14,24,0.72)', 'rgba(255,255,255,0.25)');
  ctx.beginPath();
  for (let i = 0; i <= track.points.length; i++) {
    const p = track.points[i % track.points.length];
    const px = x + p[0] * sx;
    const py = y + p[1] * sy;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const car of world.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(x + car.x * sx, y + car.y * sy, car.isPlayer ? 5 : 3.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

// ------------------------------------------------------------- screens ----

function drawTitle(ctx, world, selected) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.save();
  // Backdrop: the track, dimmed, with cars parked on the grid.
  drawWorld(ctx, world, { scale: 0.42 }, world._decor);
  ctx.fillStyle = 'rgba(8,12,22,0.62)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd23d';
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillText('BRAKE ECHO', W / 2, 108);
  ctx.fillStyle = '#fff';
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillText('CIRCUIT', W / 2, 182);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('Your brakes sing: brake early and the corner pays you back in speed.', W / 2, 238);
  ctx.fillStyle = '#fff';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText('Brake 0.5–1s before the apex to charge the Echo — release at the apex for a boost.', W / 2, 268);
  // Car cards.
  const cw = 330, ch = 190, gap = 26;
  const total = cw * 3 + gap * 2;
  const x0 = (W - total) / 2;
  const y0 = 310;
  CARS.forEach((car, i) => {
    const x = x0 + i * (cw + gap);
    const sel = i === selected;
    pill(ctx, x, y0, cw, ch, sel ? 'rgba(255,210,61,0.16)' : 'rgba(10,14,24,0.85)', sel ? '#ffd23d' : 'rgba(255,255,255,0.3)');
    ctx.fillStyle = car.color;
    roundRect(ctx, x + 22, y0 + 20, 60, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#101826';
    roundRect(ctx, x + 34, y0 + 28, 18, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(car.name, x + 96, y0 + 36);
    ctx.fillStyle = '#9fd8ff';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText(car.tag, x + 22, y0 + 72);
    // Stat bars: top speed / grip / brake window.
    const stats = [
      ['TOP SPEED', car.topSpeed / 545],
      ['GRIP', car.grip / 1.18],
      ['EARLY BRAKE', car.brakeWindow / 175],
    ];
    stats.forEach(([label, v], si) => {
      const by = y0 + 102 + si * 24;
      ctx.fillStyle = '#cfe6ff';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(label, x + 22, by);
      ctx.fillStyle = '#1a2233';
      roundRect(ctx, x + 130, by - 7, 178, 12, 6);
      ctx.fill();
      ctx.fillStyle = car.color;
      roundRect(ctx, x + 130, by - 7, 178 * v, 12, 6);
      ctx.fill();
    });
    if (sel) {
      ctx.fillStyle = '#ffd23d';
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('▼ SELECTED — press SPACE to race', x + cw / 2, y0 + ch - 16);
    }
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#fff';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText('1 / 2 / 3 or click to pick a car — 5 rivals, 3 laps, one singing brake pedal.', W / 2, 548);
  ctx.fillStyle = '#cfe6ff';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText('↑ accelerate · ↓ brake · ← → steer · P pause · M mute', W / 2, 582);
  ctx.fillStyle = '#ffd23d';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('PRESS SPACE TO START', W / 2, 636);
  ctx.restore();
}

function drawPaused(ctx) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,22,0.66)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText('PAUSED', W / 2, H / 2 - 30);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('P to resume · R to restart the race', W / 2, H / 2 + 30);
  ctx.restore();
}

function drawResults(ctx, world) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const r = world.results;
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,22,0.78)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23d';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText(`FINISH — P${r.position} OF 6`, W / 2, 96);
  ctx.fillStyle = '#fff';
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillText(`Total time ${fmtTime(r.totalMs)}   ·   Best lap ${fmtTime(r.bestLapMs)}   ·   Echo boosts ${r.echoBoosts}`, W / 2, 152);
  // Table.
  const x0 = W / 2 - 330, y0 = 200;
  ctx.textAlign = 'left';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillStyle = '#9fd8ff';
  ctx.fillText('POS', x0, y0);
  ctx.fillText('DRIVER', x0 + 90, y0);
  ctx.fillText('TIME', x0 + 330, y0);
  ctx.fillText('BEST LAP', x0 + 480, y0);
  r.table.forEach((row, i) => {
    const y = y0 + 44 + i * 40;
    const isYou = row.name === 'YOU';
    if (isYou) {
      pill(ctx, x0 - 14, y - 24, 700, 38, 'rgba(255,210,61,0.18)', '#ffd23d');
    }
    ctx.fillStyle = isYou ? '#ffd23d' : '#fff';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText(`P${row.pos}`, x0, y);
    ctx.fillText(row.name, x0 + 90, y);
    ctx.fillStyle = '#cfe6ff';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText(fmtTime(row.time), x0 + 330, y);
    ctx.fillText(fmtTime(row.best), x0 + 480, y);
  });
  ctx.fillStyle = '#ffd23d';
  ctx.font = '900 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('R or SPACE — race again', W / 2, H - 56);
  ctx.restore();
}

// ------------------------------------------------------------ entry -------

export function createRenderer(world) {
  const decor = buildDecor(world.track, world.seed);
  world._decor = decor;
  return {
    decor,
    render(ctx, selectedCar) {
      const W = ctx.canvas.width;
      const H = ctx.canvas.height;
      ctx.clearRect(0, 0, W, H);
      if (world.state === 'title') {
        drawTitle(ctx, world, selectedCar);
        return;
      }
      // A shot scene may ask for a closer camera (world.shotZoom) — the
      // game itself always uses HUD.cameraScale.
      drawWorld(ctx, world, { scale: world.shotZoom || HUD.cameraScale }, decor);
      drawHud(ctx, world);
      if (world.state === 'paused') drawPaused(ctx);
      if (world.state === 'finished') drawResults(ctx, world);
    },
  };
}
