// input.js — keyboard and mouse flight controls. Keys set held-state flags the flight
// model reads each frame; dragging the mouse steers like a stick, the wheel is throttle.

export function createInput(canvas, hooks) {
  const held = new Set();
  const state = {
    pitch: 0, roll: 0, throttleDelta: 0,
    mousePitch: 0, mouseRoll: 0, dragging: false,
  };
  let lastX = 0, lastY = 0;

  const keyName = (e) => e.key.length === 1 ? e.key.toLowerCase() : e.key;

  window.addEventListener('keydown', (e) => {
    const k = keyName(e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k)) e.preventDefault();
    if (!e.repeat) hooks.onKey?.(k);
    held.add(k);
  });
  window.addEventListener('keyup', (e) => held.delete(keyName(e)));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    state.dragging = true; lastX = e.clientX; lastY = e.clientY;
    hooks.onPointer?.();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!state.dragging) return;
    const rect = canvas.getBoundingClientRect();
    state.mouseRoll = clamp((e.clientX - lastX) / rect.width * 3.2, -1, 1);
    state.mousePitch = clamp((lastY - e.clientY) / rect.height * 3.2, -1, 1);
  });
  const release = () => { state.dragging = false; state.mousePitch = 0; state.mouseRoll = 0; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    hooks.onWheel?.(e.deltaY < 0 ? 0.06 : -0.06);
  }, { passive: false });

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // Fold held keys and mouse drag into one control sample for this frame.
  state.sample = () => {
    const down = (...keys) => keys.some((k) => held.has(k));
    state.pitch = (down('w', 'ArrowUp') ? 1 : 0) + (down('s', 'ArrowDown') ? -1 : 0) + state.mousePitch;
    state.roll = (down('d', 'ArrowRight') ? 1 : 0) + (down('a', 'ArrowLeft') ? -1 : 0) + state.mouseRoll;
    state.throttleDelta = (down('Shift', '+', '=') ? 1 : 0) + (down('Control', '-', '_') ? -1 : 0);
    state.brake = down('b', ' ');
    state.pitch = clamp(state.pitch, -1, 1);
    state.roll = clamp(state.roll, -1, 1);
    return state;
  };
  return state;
}
