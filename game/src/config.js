// BRAKE ECHO CIRCUIT — config.js
// Every tunable number for the game lives here: the track shape, the three
// cars' grip profiles, the Echo braking windows, the AI field and the HUD.
// Nothing in here touches the DOM or the canvas; world.js reads it.

export const WORLD = {
  width: 2600,
  height: 1700,
  roadHalfWidth: 58,
  // Catmull-Rom control points, in driving order (clockwise from above).
  // Bottom straight -> right sweeper -> hairpin (top right) -> S-section
  // (top middle) -> top-left sweep -> left side back to the straight.
  controlPoints: [
    [700, 1400], [1100, 1400], [1900, 1400], [2220, 1360],
    [2380, 1150], [2400, 850], [2320, 600], [2150, 470],
    [1930, 440], [1780, 540], [1750, 650], [1640, 640], [1580, 560],
    [1420, 470], [1240, 560], [1080, 480], [900, 430],
    [640, 470], [450, 640], [360, 900], [330, 1150],
    [360, 1300], [480, 1390],
  ],
  samples: 720, // centreline samples around the loop
  startIndex: 0, // sample index of the start/finish line
};

export const RACE = {
  laps: 3,
  countdownMs: 3000,
  // km/h shown = px/s * this factor
  speedFactor: 0.62,
};

// The three selectable cars. brakeWindow is how far (in track units) before a
// corner apex the Echo charge window opens: FEATHER brakes earliest, STICKY
// latest — each car's optimal braking point genuinely differs.
export const CARS = [
  {
    id: 'feather',
    name: 'FEATHER',
    tag: 'Brakes early · high grip',
    color: '#ffcf3d',
    dark: '#c79a00',
    topSpeed: 470,
    accel: 430,
    grip: 1.18,
    slide: 0.25,
    brakeWindow: 175,
    chargeRate: 1.25,
    desc: 'Feather-light. Plants itself in corners and brakes earliest — charge the Echo long before the apex.',
  },
  {
    id: 'balanced',
    name: 'BALANCED',
    tag: 'The all-rounder',
    color: '#37e08b',
    dark: '#0f9d58',
    topSpeed: 505,
    accel: 460,
    grip: 1.0,
    slide: 0.45,
    brakeWindow: 135,
    chargeRate: 1.45,
    desc: 'Even in every corner. A forgiving window and a steady charge — the honest way round.',
  },
  {
    id: 'sticky',
    name: 'STICKY',
    tag: 'Brakes late · fastest',
    color: '#ff5d7a',
    dark: '#c2183f',
    topSpeed: 545,
    accel: 500,
    grip: 0.86,
    slide: 0.7,
    brakeWindow: 95,
    chargeRate: 2.0,
    desc: 'The fastest car here — and the slipperiest. Brake late, trust the slide, cash the Echo at the apex.',
  },
];

// The five AI rivals: name, car colour, pace (1 = reference pace) and how
// far off the racing line they sit. Distinct pace lines keep the field close.
export const RIVALS = [
  { name: 'VEX', color: '#7c5cff', pace: 0.985, lane: -26 },
  { name: 'NOVA', color: '#ff8a3d', pace: 0.965, lane: 24 },
  { name: 'JUNO', color: '#3dd6ff', pace: 0.95, lane: -12 },
  { name: 'ORIN', color: '#e84dff', pace: 0.935, lane: 30 },
  { name: 'KIP', color: '#9dff3d', pace: 0.92, lane: 0 },
];

export const ECHO = {
  // Charge builds only while braking inside [apex - brakeWindow, apex - 12].
  apexSlack: 12, // units before the apex where the window ends
  fireSlack: 48, // release within this distance of the apex to fire
  minChargeToFire: 0.25,
  boostSeconds: 1.15,
  boostTopSpeed: 1.32, // top-speed multiplier while boosting
  boostAccel: 1.8,
  scrubDecel: 620, // extra decel when braking late, inside the corner
};

export const HUD = {
  canvasWidth: 1280,
  canvasHeight: 720,
  cameraScale: 0.95,
};
