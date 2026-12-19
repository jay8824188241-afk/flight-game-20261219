// missions.js — the three mail sorties: ring courses, weather, fuel and scoring rules.
// Each sortie is a chain of glowing gates down the river valley, then a landing on the
// strip at Larkspur Field. Coordinates are metres in world space (x east, z north).

export const RUNWAY = {
  // Larkspur Field: a single grass-and-gravel strip running north, threshold at z = 5200.
  x: 0, zStart: 5200, zEnd: 6100, width: 46, elevation: 118, headingDeg: 0,
};

function gate(x, y, z, radius) { return { x, y, z, radius }; }

export const MISSIONS = [
  {
    id: 'dawn-mail',
    name: 'Sortie 1 · Dawn Mail',
    brief: 'Six wide gates down the valley, then land at Larkspur Field.',
    fuel: 100, wind: 0, parTime: 150,
    start: { x: 0, y: 430, z: -420, headingDeg: 0, speed: 62 },
    gates: [
      gate(0, 400, 350, 62), gate(-260, 380, 1150, 58), gate(240, 350, 1950, 56),
      gate(-180, 330, 2750, 54), gate(160, 300, 3550, 52), gate(0, 270, 4350, 50),
    ],
  },
  {
    id: 'canyon-slalom',
    name: 'Sortie 2 · Canyon Slalom',
    brief: 'Eight tighter gates that weave between the ridges. Mind the walls.',
    fuel: 92, wind: 3, parTime: 170,
    start: { x: -120, y: 470, z: -520, headingDeg: 4, speed: 66 },
    gates: [
      gate(-320, 420, 250, 48), gate(300, 390, 950, 46), gate(-360, 360, 1650, 44),
      gate(340, 340, 2350, 44), gate(-300, 315, 3050, 42), gate(260, 295, 3750, 42),
      gate(-140, 275, 4450, 40), gate(0, 250, 4950, 40),
    ],
  },
  {
    id: 'storm-post',
    name: 'Sortie 3 · Storm Post',
    brief: 'Crosswind, low fuel, small gates. The urgent parcel still has to land.',
    fuel: 74, wind: 9, parTime: 160,
    start: { x: 160, y: 450, z: -520, headingDeg: -4, speed: 68 },
    gates: [
      gate(260, 400, 300, 42), gate(-300, 370, 1100, 40), gate(320, 345, 1900, 38),
      gate(-260, 320, 2700, 38), gate(200, 295, 3500, 36), gate(-120, 272, 4250, 36),
      gate(0, 248, 4900, 36),
    ],
  },
];

// Landing grade from touchdown quality: sink rate, speed, alignment and centreline offset.
export function gradeLanding({ sink, speed, headingErrorDeg, centreOffset }) {
  let points = 100;
  points -= Math.max(0, sink - 1.6) * 14;
  points -= Math.max(0, speed - 34) * 1.6;
  points -= Math.abs(headingErrorDeg) * 1.1;
  points -= Math.abs(centreOffset) * 0.9;
  points = Math.max(0, Math.round(points));
  const letter = points >= 88 ? 'S' : points >= 74 ? 'A' : points >= 58 ? 'B' : points >= 40 ? 'C' : 'D';
  const word = { S: 'Feather touchdown', A: 'Smooth arrival', B: 'Firm but tidy', C: 'Bounced it in', D: 'Any landing you walk from' }[letter];
  return { points, letter, word };
}

// Final score: gates dominate, then landing craft, time against par, and fuel saved.
export function scoreSortie({ gatesHit, gatesTotal, landingPoints, seconds, parTime, fuelLeft, hull }) {
  const gateScore = gatesHit * 1000;
  const timeScore = Math.max(0, Math.round((parTime - seconds) * 12));
  const careScore = Math.round(fuelLeft * 4 + hull * 5);
  return {
    gateScore, timeScore, careScore,
    landingScore: landingPoints * 10,
    total: gateScore + landingPoints * 10 + timeScore + careScore,
    complete: gatesHit === gatesTotal,
  };
}
