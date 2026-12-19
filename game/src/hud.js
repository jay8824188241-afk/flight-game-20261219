// hud.js — lit instruments and screens: compass tape, altitude and speed tapes with
// big digital readouts, artificial horizon, throttle/fuel/hull bars, route map,
// objective banner, warnings, plus the title and debrief overlays.

import { MISSIONS, RUNWAY } from './missions.js';
import { headingDeg } from './aircraft.js';
import { terrainHeight } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pad3 = (n) => String(Math.round(n)).padStart(3, '0');

function panel(ctx, x, y, w, h, r = 12, fill = 'rgba(13,24,38,0.88)') {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = 'rgba(160,205,240,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
}
function text(ctx, str, x, y, size, colour = '#eaf4ff', align = 'left', weight = '700') {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.fillStyle = colour; ctx.fillText(str, x, y);
}

function drawCompass(ctx, W, p) {
  const hdg = headingDeg(p);
  panel(ctx, W / 2 - 230, 14, 460, 54);
  const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -50; d <= 50; d += 5) {
    const deg = ((Math.round((hdg + d) / 5) * 5) % 360 + 360) % 360;
    const x = W / 2 + (deg - hdg + (deg - hdg > 180 ? -360 : deg - hdg < -180 ? 360 : 0)) * 4.2;
    if (x < W / 2 - 218 || x > W / 2 + 218) continue;
    ctx.strokeStyle = 'rgba(200,228,255,0.8)'; ctx.lineWidth = deg % 30 === 0 ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, 24); ctx.lineTo(x, deg % 30 === 0 ? 38 : 32); ctx.stroke();
    if (labels[deg]) text(ctx, labels[deg], x, 58, 15, deg === 0 ? '#ffd166' : '#cfe6ff', 'center');
    else if (deg % 30 === 0) text(ctx, pad3(deg), x, 58, 11, '#9fc2e2', 'center', '600');
  }
  ctx.beginPath();
  ctx.moveTo(W / 2 - 9, 14); ctx.lineTo(W / 2 + 9, 14); ctx.lineTo(W / 2, 27); ctx.closePath();
  ctx.fillStyle = '#ffb52e'; ctx.fill();
  panel(ctx, W / 2 - 62, 70, 124, 34, 8, 'rgba(13,24,38,0.85)');
  text(ctx, `HDG ${pad3(hdg)}°`, W / 2, 94, 21, '#ffffff', 'center', '800');
}

function drawTape(ctx, x, y, h, value, step, label, unit, colour) {
  panel(ctx, x, y, 96, h);
  text(ctx, label, x + 48, y + 24, 13, '#9fc2e2', 'center', '800');
  const mid = y + h / 2;
  for (let i = -5; i <= 5; i++) {
    const v = Math.round(value / step) * step + i * step;
    const yy = mid - (v - value) / step * 30;
    if (yy < y + 34 || yy > y + h - 40 || Math.abs(yy - mid) < 27) continue;
    ctx.strokeStyle = 'rgba(190,220,248,0.75)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 12, yy); ctx.lineTo(x + 30, yy); ctx.stroke();
    text(ctx, String(v), x + 86, yy + 4, 12, '#cfe6ff', 'right', '600');
  }
  panel(ctx, x + 4, mid - 21, 88, 42, 8, 'rgba(8,16,28,0.92)');
  text(ctx, String(Math.round(value)), x + 48, mid + 2, 25, colour, 'center', '800');
  text(ctx, unit, x + 48, mid + 17, 10, '#9fc2e2', 'center', '700');
}

function drawBar(ctx, x, y, w, label, frac, colour, valueText) {
  text(ctx, label, x, y + 4, 11, '#9fc2e2', 'left', '800');
  ctx.beginPath(); ctx.roundRect(x + 62, y - 8, w, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 62, y - 8, Math.max(6, w * clamp(frac, 0, 1)), 13, 6);
  ctx.fillStyle = colour; ctx.fill();
  text(ctx, valueText, x + 70 + w, y + 4, 12, '#eaf4ff', 'left', '700');
}

function drawHorizon(ctx, x, y, r, p) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y); ctx.rotate(-p.roll);
  const pitchPx = clamp(p.pitch, -0.5, 0.5) * r * 1.5;
  ctx.fillStyle = '#5d94c4'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5c38'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(170,212,248,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y); ctx.lineTo(x - r * 0.18, y); ctx.lineTo(x, y + r * 0.14);
  ctx.lineTo(x + r * 0.18, y); ctx.lineTo(x + r * 0.55, y); ctx.stroke();
  text(ctx, 'ATTITUDE', x, y + r + 17, 10, '#9fc2e2', 'center', '800');
}

function drawRouteMap(ctx, x, y, w, h, state) {
  panel(ctx, x, y, w, h);
  text(ctx, 'ROUTE', x + w / 2, y + 19, 11, '#9fc2e2', 'center', '800');
  const mx = (wx) => x + w / 2 + wx / 1500 * (w / 2 - 12);
  const mz = (wz) => y + h - 14 - (wz + 700) / 7000 * (h - 44);
  ctx.strokeStyle = 'rgba(110,190,235,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = -600; z <= 6200; z += 300) {
    const px = mx(Math.sin(z * 0.00055) * 340), py = mz(z);
    z === -600 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.stroke();
  state.mission.gates.forEach((g, i) => {
    ctx.beginPath(); ctx.arc(mx(g.x), mz(g.z), i === state.gateIndex ? 6 : 4.4, 0, Math.PI * 2);
    ctx.fillStyle = state.gatesHit[i] ? '#50dc82' : i === state.gateIndex ? '#ffb52e' : '#7fd4f2';
    ctx.fill();
  });
  ctx.fillStyle = '#e8edf2';
  ctx.fillRect(mx(RUNWAY.x) - 3, mz(RUNWAY.zEnd), 6, mz(RUNWAY.zStart) - mz(RUNWAY.zEnd));
  const p = state.plane;
  ctx.save(); ctx.translate(mx(p.x), mz(p.z)); ctx.rotate(p.heading);
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath(); ctx.fillStyle = '#ffd166'; ctx.fill(); ctx.restore();
}

export function drawHUD(ctx, W, H, state) {
  const p = state.plane;
  const altFt = p.y * 3.28084;
  const spdKt = p.speed * 1.94384;
  const aglFt = Math.max(0, (p.y - terrainHeight(p.x, p.z)) * 3.28084);

  drawCompass(ctx, W, p);
  drawTape(ctx, 18, 150, 330, altFt, 200, 'ALTITUDE', 'feet', '#7fe0a8');
  drawTape(ctx, W - 114, 150, 330, spdKt, 20, 'AIRSPEED', 'knots', '#ffd166');
  text(ctx, `AGL ${Math.round(aglFt)} ft`, 66, 506, 14, aglFt < 220 ? '#ff9d7a' : '#cfe6ff', 'center', '800');
  const vs = Math.round(p.verticalSpeed * 196.85);
  text(ctx, `V/S ${vs > 0 ? '+' : ''}${vs} fpm`, W - 66, 506, 14, '#cfe6ff', 'center', '800');

  // Objective pill with a bearing arrow to the next gate or the strip.
  const target = state.gateIndex < state.mission.gates.length
    ? state.mission.gates[state.gateIndex]
    : { x: RUNWAY.x, y: RUNWAY.elevation, z: RUNWAY.zStart };
  const dist = Math.round(Math.hypot(target.x - p.x, target.z - p.z));
  const bearing = Math.atan2(target.x - p.x, target.z - p.z);
  let rel = bearing - p.heading;
  panel(ctx, 18, 14, 330, 76);
  text(ctx, state.mission.name.toUpperCase(), 34, 40, 13, '#9fc2e2', 'left', '800');
  const goalText = state.gateIndex < state.mission.gates.length
    ? `GATE ${state.gateIndex + 1} OF ${state.mission.gates.length} · ${dist} m`
    : `LAND AT LARKSPUR · ${dist} m`;
  text(ctx, goalText, 34, 68, 20, '#ffffff', 'left', '800');
  ctx.save(); ctx.translate(316, 52); ctx.rotate(rel);
  ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(9, 10); ctx.lineTo(0, 4); ctx.lineTo(-9, 10);
  ctx.closePath(); ctx.fillStyle = '#ffb52e'; ctx.fill(); ctx.restore();

  // Gate pips and the clock.
  panel(ctx, W - 348, 14, 330, 76);
  text(ctx, 'MAIL GATES', W - 332, 40, 13, '#9fc2e2', 'left', '800');
  state.mission.gates.forEach((g, i) => {
    const x = W - 318 + i * 34;
    ctx.beginPath(); ctx.arc(x, 64, 11, 0, Math.PI * 2);
    ctx.strokeStyle = state.gatesHit[i] ? '#50dc82' : i === state.gateIndex ? '#ffb52e' : 'rgba(160,205,240,0.6)';
    ctx.lineWidth = 3; ctx.stroke();
    if (state.gatesHit[i]) text(ctx, '✓', x, 69, 13, '#50dc82', 'center', '800');
  });
  const mm = String(Math.floor(state.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(state.elapsed % 60)).padStart(2, '0');
  text(ctx, `${mm}:${ss}`, W - 34, 68, 22, '#ffffff', 'right', '800');

  // Bottom instrument cluster: throttle, fuel, hull, flaps and gear lamps.
  panel(ctx, W / 2 - 265, H - 108, 530, 88);
  drawBar(ctx, W / 2 - 238, H - 80, 300, 'THROTTLE', p.throttle, '#ffb52e', `${Math.round(p.throttle * 100)}%`);
  drawBar(ctx, W / 2 - 238, H - 54, 300, 'FUEL', p.fuel / 100, p.fuel < 22 ? '#ff6b5e' : '#58c7e8', `${Math.round(p.fuel)}%`);
  drawBar(ctx, W / 2 - 238, H - 28, 300, 'HULL', p.hull / 100, p.hull < 45 ? '#ff6b5e' : '#7fe0a8', `${Math.round(p.hull)}%`);
  text(ctx, p.flaps ? 'FLAPS ▼' : 'FLAPS —', W / 2 + 186, H - 54, 13, p.flaps ? '#ffd166' : '#8aa6c2', 'left', '800');
  text(ctx, p.gear > 0.7 ? 'GEAR ●' : 'GEAR ○', W / 2 + 186, H - 28, 13, p.gear > 0.7 ? '#7fe0a8' : '#8aa6c2', 'left', '800');

  drawHorizon(ctx, 96, H - 104, 56, p);
  drawRouteMap(ctx, W - 168, H - 212, 150, 196, state);

  // Flight-path marker at screen centre.
  ctx.strokeStyle = 'rgba(255,209,102,0.95)'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(W / 2, H * 0.46, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 34, H * 0.46); ctx.lineTo(W / 2 - 15, H * 0.46);
  ctx.moveTo(W / 2 + 15, H * 0.46); ctx.lineTo(W / 2 + 34, H * 0.46); ctx.stroke();

  // Warnings, centre-top under the compass.
  const warnings = [];
  if (p.stalled) warnings.push(['STALL — NOSE DOWN, ADD POWER', '#ff6b5e']);
  if (p.fuel <= 0) warnings.push(['ENGINE STARVED — GLIDE TO THE STRIP', '#ff6b5e']);
  else if (p.fuel < 22) warnings.push(['LOW FUEL', '#ffb52e']);
  if (aglFt < 200 && p.verticalSpeed < -4 && !p.onGround) warnings.push(['TERRAIN — CLIMB', '#ff6b5e']);
  if (state.mission.wind >= 8) warnings.push([`CROSSWIND ${state.mission.wind} m/s FROM THE WEST`, '#7fd4f2']);
  warnings.slice(0, 2).forEach(([msg, colour], i) => {
    if (Math.floor(state.time * 2.4) % 2 === 0 || i > 0) {
      panel(ctx, W / 2 - 215, 116 + i * 40, 430, 34, 9, 'rgba(60,18,14,0.78)');
      text(ctx, msg, W / 2, 139 + i * 40, 16, colour, 'center', '800');
    }
  });

  if (state.message && state.time < state.message.until) {
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    const w = Math.min(920, ctx.measureText(state.message.text).width + 64);
    panel(ctx, W / 2 - w / 2, H * 0.24, w, 52, 12, 'rgba(13,40,28,0.88)');
    text(ctx, state.message.text, W / 2, H * 0.24 + 35, 24, '#b8ffd2', 'center', '800');
  }
  text(ctx, 'W/S pitch · A/D bank · Shift/Ctrl throttle · F flaps · B brake · P pause · R restart · M mute',
    W / 2, H - 4, 11, 'rgba(220,238,255,0.75)', 'center', '600');
}

export function drawTitle(ctx, W, H, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(8,16,30,0.18)'); grad.addColorStop(1, 'rgba(8,16,30,0.62)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  panel(ctx, 54, 52, 640, 616, 18, 'rgba(10,20,34,0.86)');
  text(ctx, 'DAWN COURIER', 92, 138, 58, '#ffffff', 'left', '900');
  text(ctx, 'CANYON MAIL RUN', 94, 182, 30, '#ffb52e', 'left', '800');
  text(ctx, 'Thread the glowing gates down the river valley and put the', 94, 222, 17, '#cfe6ff', 'left', '500');
  text(ctx, 'morning post down gently at Larkspur Field. Watch your fuel,', 94, 246, 17, '#cfe6ff', 'left', '500');
  text(ctx, 'respect the stall, and mind the crosswind.', 94, 270, 17, '#cfe6ff', 'left', '500');

  MISSIONS.forEach((m, i) => {
    const y = 296 + i * 86;
    const selected = state.selected === i;
    panel(ctx, 92, y, 564, 74, 12, selected ? 'rgba(120,72,10,0.88)' : 'rgba(24,42,64,0.85)');
    text(ctx, `${i + 1}`, 118, y + 48, 30, selected ? '#ffd166' : '#7fa8cc', 'center', '900');
    text(ctx, m.name, 148, y + 32, 20, '#ffffff', 'left', '800');
    text(ctx, m.brief, 148, y + 56, 14, '#cfe6ff', 'left', '500');
  });

  text(ctx, 'W/S pitch · A/D bank & turn (arrow keys work too)', 94, 578, 15, '#eaf4ff', 'left', '600');
  text(ctx, 'Shift / Ctrl throttle · mouse drag steers · wheel = throttle', 94, 602, 15, '#eaf4ff', 'left', '600');
  text(ctx, 'F flaps · B brake · P pause · R restart', 94, 626, 15, '#eaf4ff', 'left', '600');
  panel(ctx, 880, H - 118, 346, 64, 14, 'rgba(178,92,12,0.94)');
  text(ctx, 'ENTER — TAKE OFF', 1053, H - 77, 24, '#ffffff', 'center', '900');
}

export function drawDebrief(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(8,16,30,0.45)'; ctx.fillRect(0, 0, W, H);
  const r = state.result;
  panel(ctx, W / 2 - 330, 86, 660, 548, 18, 'rgba(10,20,34,0.92)');
  if (r.crashed) {
    text(ctx, 'THE POST DID NOT ARRIVE', W / 2, 158, 34, '#ff9d7a', 'center', '900');
    text(ctx, r.reason, W / 2, 196, 18, '#cfe6ff', 'center', '500');
  } else {
    text(ctx, 'MAIL DELIVERED', W / 2, 150, 40, '#ffffff', 'center', '900');
    text(ctx, r.grade.word, W / 2, 188, 20, '#ffd166', 'center', '700');
    ctx.beginPath(); ctx.arc(W / 2, 262, 52, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffb52e'; ctx.lineWidth = 5; ctx.stroke();
    text(ctx, r.grade.letter, W / 2, 284, 62, '#ffd166', 'center', '900');
  }
  const rows = [
    ['Gates threaded', `${r.gatesHit} / ${r.gatesTotal}`, r.score.gateScore],
    ['Landing craft', `${r.grade ? r.grade.points : 0} / 100`, r.score.landingScore],
    ['Time bonus', `${Math.floor(r.seconds / 60)}:${String(Math.floor(r.seconds % 60)).padStart(2, '0')}`, r.score.timeScore],
    ['Fuel & hull saved', `${Math.round(r.fuelLeft)}% · ${Math.round(r.hull)}%`, r.score.careScore],
  ];
  rows.forEach(([label, value, pts], i) => {
    const y = 356 + i * 44;
    text(ctx, label, W / 2 - 260, y, 18, '#cfe6ff', 'left', '600');
    text(ctx, value, W / 2 + 60, y, 18, '#ffffff', 'right', '700');
    text(ctx, `+${pts}`, W / 2 + 260, y, 18, '#7fe0a8', 'right', '800');
  });
  ctx.strokeStyle = 'rgba(160,205,240,0.4)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(W / 2 - 260, 528); ctx.lineTo(W / 2 + 260, 528); ctx.stroke();
  text(ctx, 'TOTAL', W / 2 - 260, 568, 22, '#ffffff', 'left', '900');
  text(ctx, String(r.score.total), W / 2 + 260, 568, 30, '#ffd166', 'right', '900');
  text(ctx, 'ENTER — FLY IT AGAIN      T — CHOOSE SORTIE', W / 2, 612, 16, '#9fc2e2', 'center', '700');
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(8,16,30,0.5)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 220, H / 2 - 92, 440, 184, 16, 'rgba(10,20,34,0.92)');
  text(ctx, 'PAUSED', W / 2, H / 2 - 22, 40, '#ffffff', 'center', '900');
  text(ctx, 'P resume · R restart · T title', W / 2, H / 2 + 26, 17, '#cfe6ff', 'center', '600');
}
