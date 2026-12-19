// aircraft.js — the mail plane: an arcade flight model with throttle discipline,
// stall behaviour, fuel burn and crosswind, plus the chase-view drawing of the
// little cream-and-red courier with its spinning propeller and lit nav lights.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DEG = Math.PI / 180;

export function newAircraft(start, fuel) {
  return {
    x: start.x, y: start.y, z: start.z,
    heading: start.headingDeg * DEG, pitch: 0, roll: 0,
    speed: start.speed, throttle: 0.62,
    fuel, hull: 100, flaps: false, onGround: false,
    verticalSpeed: 0, stalled: false, propAngle: 0, gear: 0,
  };
}

export function forwardVector(p) {
  const cp = Math.cos(p.pitch);
  return { x: Math.sin(p.heading) * cp, y: Math.sin(p.pitch), z: Math.cos(p.heading) * cp };
}

export function headingDeg(p) {
  return ((p.heading / DEG) % 360 + 360) % 360;
}

// One physics step. controls: pitch/roll in -1..1, throttleDelta, brake. Returns events.
export function stepFlight(p, controls, dt, wind, time) {
  const events = [];
  p.throttle = clamp(p.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  if (p.fuel <= 0) p.throttle = 0;

  // Bank into the turn; heading follows the bank like a real coordinated turn.
  const maxBank = 58 * DEG;
  const targetRoll = controls.roll * maxBank;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4);
  if (!p.onGround) {
    p.heading += Math.tan(p.roll) * 9.81 / Math.max(24, p.speed) * dt;
  } else {
    p.heading += controls.roll * dt * 0.35 * clamp(p.speed / 30, 0, 1);
  }

  // Elevator: pitch chases the stick, with a gentle return to level flight.
  const targetPitch = controls.pitch * 26 * DEG;
  p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 2.6);

  // Speed: throttle sets the cruise, climbing bleeds it, diving buys it back.
  const cruise = 20 + p.throttle * 66 - (p.flaps ? 9 : 0);
  let accel = (cruise - p.speed) * 0.22 - Math.sin(p.pitch) * 16;
  if (p.onGround) accel = p.throttle * 14 - p.speed * 0.08 - (controls.brake ? 16 : 0);
  p.speed = clamp(p.speed + accel * dt, 0, 118);

  // Stall: too slow with the nose up and the wing lets go.
  const stallSpeed = p.flaps ? 27 : 33;
  p.stalled = !p.onGround && p.speed < stallSpeed;
  if (p.stalled) {
    p.pitch += (-16 * DEG - p.pitch) * dt * 1.8;
    events.push('stall');
  }

  const fwd = forwardVector(p);
  const gust = wind > 0 ? Math.sin(time * 0.7) * wind * 0.35 : 0;
  p.x += (fwd.x * p.speed + wind + gust) * dt;
  p.z += fwd.z * p.speed * dt;
  p.verticalSpeed = p.onGround ? 0 : fwd.y * p.speed - (p.stalled ? 9 : 0);
  p.y += p.verticalSpeed * dt;

  // Fuel burn rewards a light throttle hand; flaps and gear follow the approach.
  if (!p.onGround || p.throttle > 0.05) p.fuel = Math.max(0, p.fuel - dt * (0.32 + p.throttle * 0.85));
  const wantGear = (p.flaps || p.speed < 46) ? 1 : 0;
  p.gear += (wantGear - p.gear) * Math.min(1, dt * 1.6);
  p.propAngle += dt * (6 + p.throttle * 46);
  return events;
}

// The courier from behind: cream fuselage, red cheatline, high wing, tail feathers,
// glass canopy, blurred propeller disc and blinking navigation lights.
export function drawAircraft(ctx, cx, cy, scale, p, time) {
  ctx.save();
  ctx.translate(cx, cy + Math.sin(time * 2.1) * 2.2);
  ctx.rotate(p.roll * 0.88);
  const s = scale;
  const poly = (pts, fill) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  };

  // Propeller disc at the nose, facing the chase camera as a shimmering circle
  // with one blurred blade pair sweeping across it.
  ctx.beginPath();
  ctx.arc(0, -30 * s, 47 * s, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,44,52,0.13)'; ctx.fill();
  ctx.strokeStyle = 'rgba(40,44,52,0.30)'; ctx.lineWidth = 1.6 * s; ctx.stroke();
  const bx = Math.cos(p.propAngle) * 45, by = Math.sin(p.propAngle) * 45;
  ctx.beginPath();
  ctx.moveTo(-bx * s, (-30 - by) * s); ctx.lineTo(bx * s, (-30 + by) * s);
  ctx.strokeStyle = 'rgba(30,32,38,0.50)'; ctx.lineWidth = 4 * s; ctx.stroke();

  // Main wing with red tips and aileron hinge lines.
  poly([[-118, -6], [-30, -20], [30, -20], [118, -6], [112, 8], [28, -2], [-28, -2], [-112, 8]], '#e8dfc8');
  poly([[-118, -6], [-92, -10], [-90, 4], [-112, 8]], '#c0392b');
  poly([[118, -6], [92, -10], [90, 4], [112, 8]], '#c0392b');
  ctx.strokeStyle = 'rgba(90,80,60,0.5)'; ctx.lineWidth = 1.2 * s;
  ctx.beginPath(); ctx.moveTo(-88 * s, 2 * s); ctx.lineTo(-34 * s, -4 * s);
  ctx.moveTo(88 * s, 2 * s); ctx.lineTo(34 * s, -4 * s); ctx.stroke();
  if (p.flaps) { // drooped flaps on approach
    poly([[-70, 4], [-32, -2], [-32, 10], [-68, 14]], '#d8cdb0');
    poly([[70, 4], [32, -2], [32, 10], [68, 14]], '#d8cdb0');
  }

  // Fuselage tapering to the tail, red cheatline along the flank.
  poly([[-17, -34], [17, -34], [13, 26], [5, 58], [-5, 58], [-13, 26]], '#f2ead6');
  poly([[-16, -18], [16, -18], [14, 2], [-14, 2]], '#c0392b');
  poly([[-13, 24], [13, 24], [6, 56], [-6, 56]], '#e2d7ba');

  // Glass canopy with a dawn highlight.
  ctx.beginPath(); ctx.ellipse(0, -22 * s, 11.5 * s, 17 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2c4a63'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(-4 * s, -28 * s, 4.5 * s, 8 * s, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(190,225,250,0.75)'; ctx.fill();

  // Tailplane and fin with the courier's sun badge.
  poly([[-46, 48], [-8, 40], [8, 40], [46, 48], [42, 58], [-42, 58]], '#e8dfc8');
  poly([[-46, 48], [-34, 45], [-33, 57], [-42, 58]], '#c0392b');
  poly([[46, 48], [34, 45], [33, 57], [42, 58]], '#c0392b');
  poly([[-4, 58], [0, 22], [5, 58]], '#c0392b');
  ctx.beginPath(); ctx.arc(0, 46 * s, 6.5 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#f5b041'; ctx.fill();
  ctx.fillStyle = '#7e5109'; ctx.font = `bold ${8 * s}px sans-serif`;
  ctx.textAlign = 'center'; ctx.fillText('DC', 0, 49 * s);

  // Mail sacks strapped behind the canopy.
  poly([[-12, 8], [12, 8], [10, 22], [-10, 22]], '#a67c52');
  ctx.strokeStyle = '#6e4f2a'; ctx.lineWidth = 1.6 * s;
  ctx.beginPath(); ctx.moveTo(-11 * s, 15 * s); ctx.lineTo(11 * s, 15 * s); ctx.stroke();

  // Fixed gear legs and wheels, lowered on approach.
  if (p.gear > 0.08) {
    const drop = p.gear;
    ctx.strokeStyle = '#4a4a4a'; ctx.lineWidth = 3.4 * s;
    ctx.beginPath();
    ctx.moveTo(-14 * s, 6 * s); ctx.lineTo(-24 * s, (6 + 26 * drop) * s);
    ctx.moveTo(14 * s, 6 * s); ctx.lineTo(24 * s, (6 + 26 * drop) * s);
    ctx.stroke();
    for (const wx of [-24, 24]) {
      ctx.beginPath(); ctx.ellipse(wx * s, (12 + 26 * drop) * s, 6 * s, 8.5 * s, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#22252a'; ctx.fill();
      ctx.beginPath(); ctx.arc(wx * s, (12 + 26 * drop) * s, 2.6 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#b8bcc2'; ctx.fill();
    }
  }

  // Navigation lights: red port, green starboard, white tail strobe.
  const blink = (time % 1.2) < 0.12;
  const light = (x, y, colour, r) => {
    ctx.beginPath(); ctx.arc(x * s, y * s, r * s, 0, Math.PI * 2);
    ctx.fillStyle = colour; ctx.fill();
  };
  light(-116, 0, '#ff3b30', 3.4); light(116, 0, '#2ecc71', 3.4);
  if (blink) light(0, 58, '#ffffff', 4.2);

  // Exhaust shimmer and damage smoke.
  if (p.throttle > 0.55) {
    ctx.beginPath(); ctx.ellipse(9 * s, 2 * s, 3 * s, 12 * s, 0.25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,170,80,0.35)'; ctx.fill();
  }
  if (p.hull < 55) {
    for (let i = 0; i < 4; i++) {
      const t = (time * 0.9 + i * 0.25) % 1;
      ctx.beginPath(); ctx.arc((6 + t * 16) * s, (0 + t * 44) * s, (5 + t * 13) * s, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(60,60,66,${0.34 * (1 - t)})`; ctx.fill();
    }
  }
  ctx.restore();
}
