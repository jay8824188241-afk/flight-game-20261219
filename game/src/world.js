// world.js — the valley itself: a deterministic heightfield with a winding river,
// ridge lines on both sides, scattered pines, farmhouses and clouds. Everything is a
// pure function of position, so the terrain never pops and needs no stored map.

import { RUNWAY } from './missions.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, t) => { const s = clamp((t - a) / (b - a), 0, 1); return s * s * (3 - 2 * s); };

// Small deterministic hash so trees and houses land in the same place every frame.
export function hash2(a, b) {
  let h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

// The river meanders down the valley floor; the gate course roughly follows it.
export function riverCentreX(z) {
  return Math.sin(z * 0.00055) * 340 + Math.sin(z * 0.0016 + 1.7) * 120;
}

// Terrain height in metres. Valley floor near 110, ridges rising past 700 at the edges.
export function terrainHeight(x, z) {
  const side = Math.abs(x);
  const ridge = Math.pow(smooth(650, 2600, side), 1.6) * 780;
  const hills = Math.sin(x * 0.0016 + z * 0.0007) * 46 + Math.cos(z * 0.0011 - x * 0.0005) * 38;
  const detail = Math.sin(x * 0.011 + z * 0.006) * 7 + Math.cos(z * 0.013) * 5;
  const riverDip = -26 * Math.exp(-Math.pow((x - riverCentreX(z)) / 130, 2));
  let h = 118 + hills * smooth(150, 900, side) + ridge + detail * smooth(80, 500, side) + riverDip;
  // Flatten a shelf for Larkspur Field and its approach.
  const nearStrip = smooth(420, 120, Math.abs(x - RUNWAY.x)) * smooth(900, 250, Math.abs(z - 5650));
  h = h * (1 - nearStrip) + RUNWAY.elevation * nearStrip;
  return h;
}

export function isWater(x, z) {
  return Math.abs(x - riverCentreX(z)) < 74 && terrainHeight(x, z) < 122;
}

// Face colour by height, slope and moisture: river, sand, meadow, pine forest, rock, snow.
export function terrainColour(x, z, h, slope) {
  const riverDist = Math.abs(x - riverCentreX(z));
  if (riverDist < 58 && h < 124) return [58, 132, 184];                           // river
  if (riverDist < 130 && h < 130) return [198, 180, 130];                         // sandy bank
  if (h > 705) return [238, 242, 246];                                            // snow caps
  if (h > 540 || slope > 1.15) return [130, 118, 110];                            // bare rock
  if (h > 305) return [70, 112, 70];                                              // pine forest
  const patch = hash2(Math.floor(x / 260), Math.floor(z / 260));
  if (patch > 0.72) return [168, 172, 92];                                        // wheat field
  if (patch > 0.52) return [112, 158, 82];                                        // pasture
  return [88, 146, 78];                                                           // meadow
}

// Props are generated on a coarse grid around a point; each cell may hold a pine,
// a farmhouse with a red roof, or a hay bale, decided by its hash.
export function propsNear(cx, cz, radius) {
  const props = [];
  const cell = 170;
  const x0 = Math.floor((cx - radius) / cell), x1 = Math.floor((cx + radius) / cell);
  const z0 = Math.floor((cz - radius) / cell), z1 = Math.floor((cz + radius) / cell);
  for (let gx = x0; gx <= x1; gx++) {
    for (let gz = z0; gz <= z1; gz++) {
      const r = hash2(gx, gz);
      if (r < 0.34) continue;
      const x = gx * cell + hash2(gz, gx) * cell;
      const z = gz * cell + hash2(gx * 3, gz * 7) * cell;
      const h = terrainHeight(x, z);
      if (h > 430 || isWater(x, z)) continue;
      if (Math.abs(x - RUNWAY.x) < 90 && z > RUNWAY.zStart - 500 && z < RUNWAY.zEnd + 200) continue;
      const kind = r > 0.93 ? 'house' : r > 0.86 ? 'bale' : 'pine';
      props.push({ kind, x, z, h, size: 0.8 + hash2(gx * 5, gz * 11) * 0.7, seed: r });
    }
  }
  return props;
}

// Clouds drift slowly east; positions wrap in a big tile so the sky is never empty.
export function cloudsNear(cx, cz, time) {
  const clouds = [];
  const tile = 2600;
  for (let i = 0; i < 26; i++) {
    const bx = hash2(i, 41) * tile, bz = hash2(17, i) * tile;
    let x = cx + (((bx + time * 6 - cx) % tile) + tile) % tile - tile / 2;
    let z = cz + (((bz - cz) % tile) + tile) % tile - tile / 2;
    clouds.push({ x, z, y: 760 + hash2(i, 9) * 260, size: 130 + hash2(i, 23) * 190, seed: i });
  }
  return clouds;
}

export function distanceToRunwayThreshold(p) {
  return Math.hypot(p.x - RUNWAY.x, p.z - RUNWAY.zStart);
}

export function onRunway(p) {
  return Math.abs(p.x - RUNWAY.x) <= RUNWAY.width / 2 && p.z >= RUNWAY.zStart && p.z <= RUNWAY.zEnd;
}
