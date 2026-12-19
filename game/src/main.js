// main.js — Dawn Courier game loop and rules: sortie state, gate threading, ground
// contact and landing judgement, crash and delivery debriefs, screenshot scenes.

import { MISSIONS, RUNWAY, gradeLanding, scoreSortie } from './missions.js';
import { newAircraft, stepFlight, headingDeg } from './aircraft.js';
import { terrainHeight, onRunway } from './world.js';
import { createRenderer } from './render.js';
import { drawHUD, drawTitle, drawDebrief, drawPause } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('sky');
const renderer = createRenderer(canvas);
const audio = createAudio();
const DEG = Math.PI / 180;

const state = {
  mode: 'title', // title | flying | paused | debrief
  selected: 0,
  mission: MISSIONS[0],
  plane: null,
  gateIndex: 0,
  gatesHit: [],
  elapsed: 0,
  time: 0,
  message: null,
  result: null,
  shake: 0,
  touchdown: null,
  frozen: false,
};

function say(text, seconds = 2.6) {
  state.message = { text, until: state.time + seconds };
}

function setupSortie(index) {
  state.selected = index;
  state.mission = MISSIONS[index];
  state.plane = newAircraft(state.mission.start, state.mission.fuel);
  state.gateIndex = 0;
  state.gatesHit = state.mission.gates.map(() => false);
  state.elapsed = 0;
  state.result = null;
  state.touchdown = null;
  state.message = null;
}

function startSortie(index) {
  setupSortie(index);
  state.mode = 'flying';
  say(`${state.mission.name.toUpperCase()} — THREAD GATE 1`, 3.2);
  audio.unlock();
}

// Scenic parked scene behind the title: airborne over the river at first light.
function titleScene() {
  setupSortie(state.selected);
  Object.assign(state.plane, { x: -60, y: 408, z: -180, heading: 3 * DEG, roll: -0.1, speed: 64, throttle: 0.66 });
  state.mode = 'title';
}

function finishSortie(crashed, reason) {
  const p = state.plane;
  const gatesHit = state.gatesHit.filter(Boolean).length;
  const grade = state.touchdown ? gradeLanding(state.touchdown) : { points: 0, letter: '—', word: '' };
  const score = scoreSortie({
    gatesHit, gatesTotal: state.mission.gates.length,
    landingPoints: crashed ? 0 : grade.points,
    seconds: state.elapsed, parTime: state.mission.parTime,
    fuelLeft: p.fuel, hull: Math.max(0, p.hull),
  });
  state.result = {
    crashed, reason, grade, score,
    gatesHit, gatesTotal: state.mission.gates.length,
    seconds: state.elapsed, fuelLeft: p.fuel, hull: Math.max(0, p.hull),
  };
  state.mode = 'debrief';
  audio.engine(0, false);
  if (crashed) audio.crash(); else audio.delivered();
}

// Threading the next gate: the flight segment must cross the gate's plane inside
// its radius. Clipping the rim costs hull; flying through the middle always counts.
function checkGate(prev) {
  const i = state.gateIndex;
  if (i >= state.mission.gates.length) return;
  const g = state.mission.gates[i];
  const p = state.plane;
  const before = state.mission.gates[i - 1] || state.mission.start;
  const after = state.mission.gates[i + 1] || { x: RUNWAY.x, z: RUNWAY.zStart };
  let nx = after.x - before.x, nz = after.z - before.z;
  const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
  const dPrev = (prev.x - g.x) * nx + (prev.z - g.z) * nz;
  const dNow = (p.x - g.x) * nx + (p.z - g.z) * nz;
  const centreDist = Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z);
  let crossedAt = null;
  if (dPrev < 0 && dNow >= 0) {
    const t = -dPrev / (dNow - dPrev || 1);
    crossedAt = {
      x: prev.x + (p.x - prev.x) * t,
      y: prev.y + (p.y - prev.y) * t,
      z: prev.z + (p.z - prev.z) * t,
    };
  }
  const radial = crossedAt ? Math.hypot(crossedAt.x - g.x, crossedAt.y - g.y, crossedAt.z - g.z) : Infinity;
  if (radial <= g.radius || centreDist < g.radius * 0.5) {
    state.gatesHit[i] = true;
    state.gateIndex++;
    audio.gate();
    if (state.gateIndex >= state.mission.gates.length) say('ALL GATES THREADED — LAND AT LARKSPUR 36', 3.6);
    else say(`GATE ${i + 1} THREADED  +1000`, 2.4);
  } else if (radial <= g.radius + 16) {
    p.hull -= 14;
    state.shake = 0.05;
    audio.clip();
    say('CLIPPED THE GATE RIM — HULL DAMAGE', 2.6);
    if (p.hull <= 0) finishSortie(true, 'The courier broke up after clipping one gate too many.');
  }
}

function checkGround(controls) {
  const p = state.plane;
  const groundY = terrainHeight(p.x, p.z);
  if (p.onGround) {
    p.y = (onRunway(p) ? RUNWAY.elevation : groundY) + 2.2;
    p.pitch += (0 - p.pitch) * 0.12;
    // Lift off again if the pilot powers up and rotates, e.g. after an early landing.
    if (p.speed > 35 && controls.pitch > 0.25) {
      p.onGround = false;
      p.y += 3;
      say('AIRBORNE AGAIN', 1.8);
      return;
    }
    const gatesDone = state.gateIndex >= state.mission.gates.length;
    if (gatesDone && onRunway(p) && p.speed < 6) finishSortie(false, '');
    else if (!gatesDone && p.speed < 3 && p.throttle < 0.05) {
      say('GATES REMAIN — THROTTLE UP AND TAKE OFF', 3);
    }
    return;
  }
  if (p.y > groundY + 2.2) return;

  const sink = -p.verticalSpeed;
  const headingError = Math.min(headingDeg(p), 360 - headingDeg(p));
  const gentle = sink < 6.5 && p.speed < 60 && Math.abs(p.roll) < 0.45;
  if (onRunway(p) && gentle && headingError < 28) {
    if (!state.touchdown) {
      state.touchdown = {
        sink, speed: p.speed, headingErrorDeg: headingError,
        centreOffset: p.x - RUNWAY.x,
      };
      audio.thud();
      say(sink < 2 ? 'TOUCHDOWN — ROLL IT OUT, BRAKE WITH B' : 'FIRM TOUCHDOWN — BRAKE WITH B', 3);
    }
    p.onGround = true;
    p.y = RUNWAY.elevation + 2.2;
    p.verticalSpeed = 0;
    if (sink > 4.5) p.hull -= 12;
  } else if (gentle && p.speed < 42 && sink < 3.5) {
    // A survivable forced landing in a meadow ends the sortie short of the strip.
    p.onGround = true;
    p.y = groundY + 2.2;
    p.hull -= 30;
    state.touchdown = { sink, speed: p.speed, headingErrorDeg: 40, centreOffset: 60 };
    finishSortie(false, '');
    state.result.grade = { points: 18, letter: 'D', word: 'Forced down in a meadow — post intact, pride dented' };
    state.result.score.landingScore = 180;
    state.result.score.total = state.result.score.gateScore + 180 + state.result.score.timeScore + state.result.score.careScore;
  } else {
    p.hull = 0;
    const where = onRunway(p) ? 'The arrival at Larkspur was more impact than landing.'
      : sink >= 6.5 ? 'The valley floor rose faster than the courier could climb.'
      : 'The courier struck the terrain at flying speed.';
    finishSortie(true, where);
  }
}

function update(dt) {
  const controls = input.sample();
  if (state.mode !== 'flying') return;
  state.elapsed += dt;
  const prev = { x: state.plane.x, y: state.plane.y, z: state.plane.z };
  const events = stepFlight(state.plane, controls, dt, state.mission.wind, state.time);
  const p = state.plane;
  p.y = Math.min(p.y, 1550);
  if (Math.abs(p.x) > 3300 || p.z < -1900 || p.z > 9200) say('TURN BACK — THE MAIL ROUTE IS IN THE VALLEY', 2);
  if (events.includes('stall')) state.shake = Math.max(state.shake, 0.012);
  checkGate(prev);
  if (state.mode === 'flying') checkGround(controls);
  audio.engine(p.throttle, state.mode === 'flying');
}

const input = createInput(canvas, {
  onKey(key) {
    audio.unlock();
    if (key === 'm') { say(audio.toggleMute() ? 'SOUND OFF' : 'SOUND ON', 1.4); return; }
    if (state.mode === 'title') {
      if (['1', '2', '3'].includes(key)) { state.selected = Number(key) - 1; titleScene(); }
      if (key === 'Enter' || key === ' ') startSortie(state.selected);
      return;
    }
    if (key === 'p' && (state.mode === 'flying' || state.mode === 'paused')) {
      state.mode = state.mode === 'flying' ? 'paused' : 'flying';
    } else if (key === 'r') startSortie(state.selected);
    else if (key === 't') titleScene();
    else if (key === 'f' && state.mode === 'flying') {
      state.plane.flaps = !state.plane.flaps;
      say(state.plane.flaps ? 'FLAPS DOWN — SLOWER, STEEPER, SAFER' : 'FLAPS UP', 1.8);
    } else if (key === 'Enter' && state.mode === 'debrief') startSortie(state.selected);
  },
  onPointer() {
    audio.unlock();
    if (state.mode === 'title' && !state.frozen) {
      // Clicking a sortie card selects it; clicking elsewhere takes off.
      const rect = canvas.getBoundingClientRect();
      const handler = (e) => {
        const x = (e.clientX - rect.left) / rect.width * canvas.width;
        const y = (e.clientY - rect.top) / rect.height * canvas.height;
        for (let i = 0; i < 3; i++) {
          if (x > 92 && x < 656 && y > 296 + i * 86 && y < 370 + i * 86) {
            state.selected = i; titleScene(); return;
          }
        }
        startSortie(state.selected);
      };
      canvas.addEventListener('pointerup', handler, { once: true });
    }
  },
  onWheel(delta) {
    if (state.mode === 'flying') {
      state.plane.throttle = Math.max(0, Math.min(1, state.plane.throttle + delta));
    }
  },
});

// Deterministic scenes for screenshots: ?shot=cover|title|approach|debrief
function applyShot(name) {
  state.frozen = true;
  state.time = 12.4;
  if (name === 'title') { titleScene(); return; }
  setupSortie(0);
  state.mode = 'flying';
  if (name === 'cover') {
    Object.assign(state.plane, {
      x: -148, y: 390, z: 862, heading: -22 * DEG, pitch: 0.02, roll: -0.17,
      speed: 64, throttle: 0.68, fuel: 79, gear: 0,
    });
    state.gatesHit[0] = true; state.gateIndex = 1; state.elapsed = 41;
    say('GATE 1 THREADED  +1000', 99);
  } else if (name === 'approach' || name === 'debrief') {
    Object.assign(state.plane, {
      x: 14, y: 212, z: 4580, heading: -2 * DEG, pitch: -0.055, roll: 0.03,
      speed: 37, throttle: 0.34, fuel: 43, flaps: true, gear: 1,
    });
    state.gatesHit = state.mission.gates.map(() => true);
    state.gateIndex = state.mission.gates.length;
    state.elapsed = 126;
    if (name === 'approach') say('FINAL — LARKSPUR 36 · FLAPS DOWN · GEAR DOWN', 99);
    else {
      state.touchdown = { sink: 1.9, speed: 31, headingErrorDeg: 3, centreOffset: 4 };
      state.plane.hull = 96;
      finishSortie(false, '');
    }
  }
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) applyShot(shot); else titleScene();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!state.frozen) {
    state.time += dt;
    if (state.mode === 'title') state.plane.propAngle += dt * 30;
    update(dt);
  }
  state.shake *= 0.88;
  renderer.drawScene(state);
  const { ctx, W, H } = renderer;
  if (state.mode === 'title') drawTitle(ctx, W, H, state);
  else {
    drawHUD(ctx, W, H, state);
    if (state.mode === 'paused') drawPause(ctx, W, H);
    if (state.mode === 'debrief') drawDebrief(ctx, W, H, state);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
