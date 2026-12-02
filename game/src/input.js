// BRAKE ECHO CIRCUIT — input.js
// Keyboard + mouse state, nothing else. The game polls `held` each frame;
// `pressed` fires once per key-down so menus can react to a single tap.
// A `virtual` channel lets the deterministic shot scenes and the play-test
// harness drive the car exactly like a human holding keys.

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'space',
  KeyP: 'pause', Escape: 'pause',
  KeyR: 'restart',
  KeyM: 'mute',
  Digit1: 'car1', Digit2: 'car2', Digit3: 'car3',
  Enter: 'enter',
};

export function createInput() {
  const held = new Set();
  const pressedQueue = [];
  const virtual = new Set();
  let mouse = { x: 0, y: 0, clicked: false, clickedAt: null };

  function keyName(e) {
    return KEYMAP[e.code] || null;
  }

  function onKeyDown(e) {
    const name = keyName(e);
    if (!name) return;
    if (['up', 'down', 'left', 'right', 'space'].includes(name)) e.preventDefault();
    if (!held.has(name)) pressedQueue.push(name);
    held.add(name);
  }

  function onKeyUp(e) {
    const name = keyName(e);
    if (name) held.delete(name);
  }

  function onMouseMove(e) {
    const rect = e.target.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
  }

  function onMouseDown(e) {
    onMouseMove(e);
    mouse.clicked = true;
    mouse.clickedAt = { x: mouse.x, y: mouse.y };
  }

  function attach(target) {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    target.addEventListener('mousemove', onMouseMove);
    target.addEventListener('mousedown', onMouseDown);
  }

  function isDown(name) {
    return held.has(name) || virtual.has(name);
  }

  function takePressed() {
    const out = pressedQueue.splice(0, pressedQueue.length);
    return out;
  }

  function takeClick() {
    if (!mouse.clicked) return null;
    mouse.clicked = false;
    const at = mouse.clickedAt;
    mouse.clickedAt = null;
    return at;
  }

  // Virtual (scripted) input: used by the shot autopilot and headless tests.
  function setVirtual(name, down) {
    if (down) virtual.add(name);
    else virtual.delete(name);
  }

  function clearVirtual() {
    virtual.clear();
  }

  return {
    attach, isDown, takePressed, takeClick, setVirtual, clearVirtual,
    get mouse() { return mouse; },
  };
}
