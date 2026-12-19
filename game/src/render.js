// render.js — chase-camera 3D on a 2D canvas: dawn sky and sun, distant ridges, a
// projected terrain mesh with the river, the Larkspur strip with markings and PAPI
// lights, pines and farmhouses, drifting clouds, glowing mail gates and the courier.

import { terrainHeight, terrainColour, propsNear, cloudsNear } from './world.js';
import { RUNWAY } from './missions.js';
import { drawAircraft } from './aircraft.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const rgb = (c, fog = 0) => {
  const f = [196, 216, 232];
  return `rgb(${Math.round(mix(c[0], f[0], fog))},${Math.round(mix(c[1], f[1], fog))},${Math.round(mix(c[2], f[2], fog))})`;
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const focal = H * 0.98;

  // Camera sits behind and above the courier, looking past it down the valley;
  // it banks at half the aircraft's roll so turns feel flown, not fought.
  function makeCamera(p, shake) {
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const cam = { x: p.x - fx * 105, y: p.y + 30, z: p.z - fz * 105 };
    const look = { x: p.x + fx * 260, y: p.y + Math.sin(p.pitch) * 120 - 6, z: p.z + fz * 260 };
    let fwd = norm(sub(look, cam));
    let right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
    let up = cross(right, fwd);
    const bank = -p.roll * 0.42 + shake;
    const cb = Math.cos(bank), sb = Math.sin(bank);
    const r2 = add(scale(right, cb), scale(up, sb));
    const u2 = add(scale(up, cb), scale(right, -sb));
    right = r2; up = u2;
    return { cam, fwd, right, up };
  }
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
  const scale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const norm = (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return scale(a, 1 / l); };

  function projector(camera) {
    return (pt) => {
      const rel = sub(pt, camera.cam);
      const cz = dot(rel, camera.fwd);
      if (cz < 6) return null;
      return {
        x: W / 2 + dot(rel, camera.right) / cz * focal,
        y: H / 2 - dot(rel, camera.up) / cz * focal,
        z: cz,
      };
    };
  }

  function drawSky(camera, project, time) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#3d6ea5'); grad.addColorStop(0.42, '#7fb0d6');
    grad.addColorStop(0.68, '#cfe3ee'); grad.addColorStop(0.8, '#f6d9ae'); grad.addColorStop(1, '#e8c9a0');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // Dawn sun in the east with a warm halo.
    const sunDir = { x: Math.sin(1.75) * 4000, y: 620, z: Math.cos(1.75) * 4000 };
    const sun = project(add(camera.cam, sunDir));
    if (sun) {
      const halo = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 230);
      halo.addColorStop(0, 'rgba(255,236,190,0.95)');
      halo.addColorStop(0.18, 'rgba(255,205,130,0.55)');
      halo.addColorStop(1, 'rgba(255,205,130,0)');
      ctx.fillStyle = halo; ctx.fillRect(sun.x - 240, sun.y - 240, 480, 480);
      ctx.beginPath(); ctx.arc(sun.x, sun.y, 30, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3cf'; ctx.fill();
    }
    void time;
  }

  function drawFarRidges(p, project) {
    for (const [dist, colour, lift] of [[5600, 'rgba(96,124,158,0.75)', 60], [4300, 'rgba(78,112,120,0.85)', 30]]) {
      ctx.beginPath();
      let started = false;
      for (let i = -24; i <= 24; i++) {
        const ang = p.heading + i * 0.045;
        const x = p.x + Math.sin(ang) * dist, z = p.z + Math.cos(ang) * dist;
        const pt = project({ x, y: terrainHeight(x, z) + lift, z });
        if (!pt) continue;
        if (!started) { ctx.moveTo(pt.x, pt.y); started = true; } else ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineTo(W + 80, H); ctx.lineTo(-80, H); ctx.closePath();
      ctx.fillStyle = colour; ctx.fill();
    }
  }

  function drawTerrain(p, project) {
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const rx = fz, rz = -fx; // right-hand lateral axis
    const rows = 44, cols = 42;
    const grid = [];
    for (let r = 0; r <= rows; r++) {
      const d = -160 + Math.pow(r / rows, 1.55) * 3600;
      const halfW = 520 + Math.max(0, d) * 1.05;
      const row = [];
      for (let c = 0; c <= cols; c++) {
        const lat = (c / cols * 2 - 1) * halfW;
        const x = p.x + fx * d + rx * lat;
        const z = p.z + fz * d + rz * lat;
        const h = terrainHeight(x, z);
        row.push({ x, z, h, d, pt: project({ x, y: h, z }) });
      }
      grid.push(row);
    }
    for (let r = rows - 1; r >= 0; r--) {
      for (let c = 0; c < cols; c++) {
        const a = grid[r][c], b = grid[r][c + 1], e = grid[r + 1][c + 1], f = grid[r + 1][c];
        if (!a.pt || !b.pt || !e.pt || !f.pt) continue;
        const slope = Math.abs(e.h - a.h) / 90 + Math.abs(b.h - a.h) / 90;
        const fog = clamp((a.d - 700) / 2900, 0, 0.82);
        ctx.beginPath();
        ctx.moveTo(a.pt.x, a.pt.y); ctx.lineTo(b.pt.x, b.pt.y);
        ctx.lineTo(e.pt.x, e.pt.y); ctx.lineTo(f.pt.x, f.pt.y);
        ctx.closePath();
        ctx.fillStyle = rgb(terrainColour(a.x, a.z, a.h, slope), fog);
        ctx.fill();
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.1; ctx.stroke();
      }
    }
  }

  function quad(project, pts, fill) {
    const ps = pts.map(project);
    if (ps.some((q) => !q)) return null;
    ctx.beginPath();
    ps.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    return ps;
  }

  function drawRunway(p, project, time) {
    const y = RUNWAY.elevation + 1.2, hw = RUNWAY.width / 2;
    const { x, zStart, zEnd } = RUNWAY;
    // Apron, strip, threshold piano keys, centreline dashes and the big 36.
    quad(project, [
      { x: x - hw - 55, y: y - 0.6, z: zStart - 30 }, { x: x + hw + 130, y: y - 0.6, z: zStart - 30 },
      { x: x + hw + 130, y: y - 0.6, z: zEnd + 40 }, { x: x - hw - 55, y: y - 0.6, z: zEnd + 40 },
    ], '#9aa08e');
    quad(project, [
      { x: x - hw, y, z: zStart }, { x: x + hw, y, z: zStart },
      { x: x + hw, y, z: zEnd }, { x: x - hw, y, z: zEnd },
    ], '#565b60');
    for (let i = 0; i < 6; i++) {
      const bx = x - hw + 5 + i * 7.2;
      quad(project, [
        { x: bx, y: y + 0.3, z: zStart + 8 }, { x: bx + 3.6, y: y + 0.3, z: zStart + 8 },
        { x: bx + 3.6, y: y + 0.3, z: zStart + 44 }, { x: bx, y: y + 0.3, z: zStart + 44 },
      ], '#f4f6f2');
    }
    for (let z = zStart + 90; z < zEnd - 60; z += 90) {
      quad(project, [
        { x: x - 1.1, y: y + 0.3, z }, { x: x + 1.1, y: y + 0.3, z },
        { x: x + 1.1, y: y + 0.3, z: z + 42 }, { x: x - 1.1, y: y + 0.3, z: z + 42 },
      ], '#f4f6f2');
    }
    // Edge lights and a sequenced approach-light rabbit running to the threshold.
    for (let z = zStart; z <= zEnd; z += 75) {
      for (const sx of [-hw - 3, hw + 3]) {
        const pt = project({ x: x + sx, y: y + 1.6, z });
        if (pt) { ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(140 / pt.z, 1, 3.4), 0, Math.PI * 2); ctx.fillStyle = '#ffe9a8'; ctx.fill(); }
      }
    }
    for (let i = 0; i < 7; i++) {
      const z = zStart - 40 - i * 55;
      const pt = project({ x, y: y + 2, z });
      if (!pt) continue;
      const lit = Math.floor(time * 3) % 7 === i;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(220 / pt.z, 1.4, 5), 0, Math.PI * 2);
      ctx.fillStyle = lit ? '#ffffff' : 'rgba(255,240,200,0.65)'; ctx.fill();
    }
    // PAPI: two white, two red when on the glidepath.
    const glide = Math.atan2(p.y - y, Math.max(1, zStart - p.z)) * 180 / Math.PI;
    for (let i = 0; i < 4; i++) {
      const pt = project({ x: x - hw - 16 - i * 7, y: y + 2.2, z: zStart + 120 });
      if (!pt) continue;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(260 / pt.z, 1.6, 5.5), 0, Math.PI * 2);
      ctx.fillStyle = glide > 2.2 + i * 0.55 ? '#ffffff' : '#ff4438'; ctx.fill();
    }
    drawBuilding(project, x + 120, zStart + 260, 54, 40, 17, '#b8a88e', '#8a4a38');
    drawBuilding(project, x + 128, zStart + 420, 70, 46, 14, '#a8b0b4', '#5d6d74');
    drawTower(project, x + 105, zStart + 90, y);
    // Windsock showing the crosswind.
    const sockBase = project({ x: x - hw - 42, y, z: zStart + 200 });
    const sockTop = project({ x: x - hw - 42, y: y + 15, z: zStart + 200 });
    if (sockBase && sockTop) {
      ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y);
      ctx.lineTo(sockTop.x + 20, sockTop.y + 3 + Math.sin(time * 3) * 2);
      ctx.lineTo(sockTop.x, sockTop.y + 7); ctx.closePath();
      ctx.fillStyle = '#e67e22'; ctx.fill();
    }
  }

  function drawBuilding(project, x, z, w, d, h, wall, roof) {
    const y = terrainHeight(x, z);
    quad(project, [
      { x: x - w / 2, y, z: z - d / 2 }, { x: x + w / 2, y, z: z - d / 2 },
      { x: x + w / 2, y: y + h, z: z - d / 2 }, { x: x - w / 2, y: y + h, z: z - d / 2 },
    ], wall);
    quad(project, [
      { x: x - w / 2 - 3, y: y + h, z: z - d / 2 - 3 }, { x: x + w / 2 + 3, y: y + h, z: z - d / 2 - 3 },
      { x: x, y: y + h + h * 0.45, z: z + d / 2 }, { x: x - w / 2 - 3, y: y + h, z: z + d / 2 },
    ], roof);
  }

  function drawTower(project, x, z, groundY) {
    quad(project, [
      { x: x - 7, y: groundY, z }, { x: x + 7, y: groundY, z },
      { x: x + 5, y: groundY + 30, z }, { x: x - 5, y: groundY + 30, z },
    ], '#d8d2c2');
    quad(project, [
      { x: x - 10, y: groundY + 30, z }, { x: x + 10, y: groundY + 30, z },
      { x: x + 10, y: groundY + 39, z }, { x: x - 10, y: groundY + 39, z },
    ], '#2c4a63');
  }

  function drawProps(p, project) {
    const props = propsNear(p.x, p.z + 500, 1900)
      .map((prop) => ({ prop, pt: project({ x: prop.x, y: prop.h, z: prop.z }) }))
      .filter((e) => e.pt && e.pt.z < 2400)
      .sort((a, b) => b.pt.z - a.pt.z);
    for (const { prop, pt } of props) {
      const size = clamp(focal * 23 * prop.size / pt.z, 1.5, 110);
      const fog = clamp((pt.z - 700) / 2000, 0, 0.75);
      if (prop.kind === 'pine') {
        ctx.fillStyle = rgb([96, 70, 48], fog);
        ctx.fillRect(pt.x - size * 0.05, pt.y - size * 0.3, size * 0.1, size * 0.3);
        ctx.fillStyle = rgb([38, 92, 52], fog);
        for (let tier = 0; tier < 3; tier++) {
          const wdt = size * (0.62 - tier * 0.16), base = pt.y - size * (0.22 + tier * 0.3);
          ctx.beginPath();
          ctx.moveTo(pt.x - wdt / 2, base); ctx.lineTo(pt.x + wdt / 2, base);
          ctx.lineTo(pt.x, base - size * 0.52); ctx.closePath(); ctx.fill();
        }
      } else if (prop.kind === 'house') {
        const wdt = size * 1.5, hgt = size * 0.72;
        ctx.fillStyle = rgb([232, 222, 198], fog);
        ctx.fillRect(pt.x - wdt / 2, pt.y - hgt, wdt, hgt);
        ctx.beginPath();
        ctx.moveTo(pt.x - wdt * 0.58, pt.y - hgt); ctx.lineTo(pt.x + wdt * 0.58, pt.y - hgt);
        ctx.lineTo(pt.x, pt.y - hgt * 1.62); ctx.closePath();
        ctx.fillStyle = rgb([154, 74, 56], fog); ctx.fill();
        ctx.fillStyle = 'rgba(255,214,120,0.9)';
        ctx.fillRect(pt.x - wdt * 0.28, pt.y - hgt * 0.62, wdt * 0.16, hgt * 0.3);
        ctx.fillRect(pt.x + wdt * 0.12, pt.y - hgt * 0.62, wdt * 0.16, hgt * 0.3);
      } else {
        ctx.beginPath(); ctx.ellipse(pt.x, pt.y - size * 0.18, size * 0.42, size * 0.24, 0, 0, Math.PI * 2);
        ctx.fillStyle = rgb([206, 178, 102], fog); ctx.fill();
      }
    }
  }

  function drawClouds(p, project, time) {
    const clouds = cloudsNear(p.x, p.z, time)
      .map((c) => ({ c, pt: project({ x: c.x, y: c.y, z: c.z }) }))
      .filter((e) => e.pt && e.pt.z > 220)
      .sort((a, b) => b.pt.z - a.pt.z);
    for (const { c, pt } of clouds) {
      const wdt = clamp(focal * c.size / pt.z, 24, 460);
      ctx.fillStyle = 'rgba(255,252,248,0.88)';
      for (let i = 0; i < 5; i++) {
        const off = (i - 2) * wdt * 0.21;
        const r = wdt * (0.2 - Math.abs(i - 2) * 0.035);
        ctx.beginPath();
        ctx.ellipse(pt.x + off, pt.y + Math.sin(c.seed + i) * wdt * 0.03, r, r * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(214,226,238,0.55)';
      ctx.beginPath(); ctx.ellipse(pt.x, pt.y + wdt * 0.07, wdt * 0.42, wdt * 0.1, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawGates(state, project, time) {
    const { mission, gateIndex, gatesHit } = state;
    const ordered = mission.gates.map((g, i) => ({ g, i }))
      .sort((a, b) => Math.hypot(b.g.x - state.plane.x, b.g.z - state.plane.z) - Math.hypot(a.g.x - state.plane.x, a.g.z - state.plane.z));
    for (const { g, i } of ordered) {
      const prev = mission.gates[i - 1] || { x: mission.start.x, z: mission.start.z };
      const next = mission.gates[i + 1] || { x: RUNWAY.x, z: RUNWAY.zStart };
      let nx = next.x - prev.x, nz = next.z - prev.z;
      const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const rx = nz, rz = -nx;
      const isNext = i === gateIndex;
      const done = gatesHit[i];
      const pulse = isNext ? 1 + Math.sin(time * 4.2) * 0.035 : 1;
      const pts = [];
      for (let s = 0; s <= 40; s++) {
        const a = s / 40 * Math.PI * 2;
        pts.push(project({
          x: g.x + rx * Math.cos(a) * g.radius * pulse,
          y: g.y + Math.sin(a) * g.radius * pulse,
          z: g.z + rz * Math.cos(a) * g.radius * pulse,
        }));
      }
      if (pts.some((q) => !q)) continue;
      const centre = project(g);
      if (centre && isNext) {
        ctx.beginPath(); ctx.arc(centre.x, centre.y, clamp(focal * g.radius / centre.z, 6, 330), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,190,60,0.10)'; ctx.fill();
      }
      ctx.beginPath();
      pts.forEach((q, s) => s ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
      ctx.closePath();
      ctx.strokeStyle = done ? 'rgba(80,220,130,0.55)' : isNext ? '#ffb52e' : 'rgba(90,210,235,0.75)';
      ctx.lineWidth = clamp(900 / (centre?.z || 900), 2, 13);
      ctx.shadowColor = isNext ? 'rgba(255,170,30,0.9)' : 'transparent';
      ctx.shadowBlur = isNext ? 18 : 0;
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Beacons at the cardinal points and the gate number overhead.
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const q = project({ x: g.x + rx * Math.cos(a) * g.radius, y: g.y + Math.sin(a) * g.radius, z: g.z + rz * Math.cos(a) * g.radius });
        if (q) { ctx.beginPath(); ctx.arc(q.x, q.y, clamp(500 / q.z, 1.6, 6), 0, Math.PI * 2); ctx.fillStyle = done ? '#50dc82' : isNext ? '#ffe29a' : '#bdeffb'; ctx.fill(); }
      }
      if (centre && centre.z < 2600) {
        ctx.font = `bold ${clamp(15000 / centre.z, 11, 30)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = done ? 'rgba(140,255,180,0.9)' : isNext ? '#ffdf8a' : 'rgba(200,240,255,0.85)';
        ctx.fillText(done ? '✓' : String(i + 1), centre.x, centre.y - clamp(focal * g.radius / centre.z, 8, 330) - 8);
      }
    }
  }

  function drawShadow(p, project) {
    const groundY = terrainHeight(p.x, p.z);
    const pt = project({ x: p.x, y: groundY + 1, z: p.z });
    if (!pt) return;
    const heightAbove = clamp(p.y - groundY, 0, 500);
    const wdt = clamp(focal * 26 / pt.z, 8, 190) * (1 + heightAbove / 900);
    ctx.beginPath(); ctx.ellipse(pt.x, pt.y, wdt, wdt * 0.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(20,34,24,${0.34 * (1 - heightAbove / 620)})`; ctx.fill();
  }

  // Full scene: sky to courier. HUD and overlays are drawn by hud.js afterwards.
  function drawScene(state) {
    const p = state.plane;
    const camera = makeCamera(p, state.shake || 0);
    const project = projector(camera);
    drawSky(camera, project, state.time);
    drawFarRidges(p, project);
    drawTerrain(p, project);
    drawRunway(p, project, state.time);
    drawProps(p, project);
    drawShadow(p, project);
    drawGates(state, project, state.time);
    drawClouds(p, project, state.time);
    const planeY = H * 0.60 + clamp(p.pitch, -0.4, 0.4) * 46;
    drawAircraft(ctx, W / 2, planeY, 1.28, p, state.time);
    // Soft vignette to seat the instruments.
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vig.addColorStop(0, 'rgba(10,16,26,0)'); vig.addColorStop(1, 'rgba(10,16,26,0.30)');
    ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
    return { project };
  }

  return { drawScene, ctx, W, H };
}
