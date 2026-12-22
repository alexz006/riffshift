// The car: a rigid body on four sprung wheels (rrr3d GameCar, Px28Wheel, GPLv3). One step is SIM_DT.
const SIM_HZ = 60, SIM_DT = 1 / SIM_HZ;
const G_ACC = 20;            // gravity, m/s2 (rrr3d Physx cDefGravity)
const MAX_STEER = PI / 6;    // rrr3d GameCar::cMaxSteerAngle
// input bits per step, steering separate: -127..127, left positive
const IN_ACCEL = 1, IN_BACK = 2, IN_BRAKE = 4, IN_RESET = 8, IN_MINE = 16, IN_BOOST = 32, IN_FIRE = 64;
// car state slots in the race array, CAR_N per car
const CAR_N = 67;
const C_FROST = 66; // speed limit remaining in ticks
const C_EXTRA = 60; // three optional mounts: remaining charges, cooldown (seconds) per mount
const C_PX = 0, C_PY = 1, C_PZ = 2;            // centre of mass
const C_QX = 3, C_QY = 4, C_QZ = 5, C_QW = 6;  // attitude
const C_VX = 7, C_VY = 8, C_VZ = 9;            // velocity
const C_WX = 10, C_WY = 11, C_WZ = 12;         // angular velocity, world axes
const C_AX = 13;                               // 4: wheel spin, rad/s (FL, FR, RL, RR)
const BACK_PULL = 0.85; // reverse pull as a share of first gear (own)
const MAX_BACK = 50 / 3.6; // max reverse speed, m/s (own)
const C_STEER = 17, C_GEAR = 18, C_RPM = 19;   // gear: -1 neutral, 0 reverse, 1.. forward
const C_FLAGS = 20;                            // 1 wheel down, 2 driven wheel down, 4 body contact, 8 wall
const C_SPRING = 21, C_CLUTCH = 22;            // jump and lost-grip timers
const C_TILE = 23, C_LAST = 24, C_LASTX = 25;  // current tile (-1 none), last tile in order, position along it
const C_LAPS = 26;                             // start line crossings
const C_INV0 = 27, C_INV = 28;                 // wrong way: start (-1 none), flag
const C_DEAD = 29;                             // > 0: seconds to respawn
const C_FIN = 30;                              // finish step, -1 before
const C_HINT = 31;                             // tile hint for wheel rays
const C_SUSP = 32;                             // 4: wheel drop below mount, m
const C_SLIP = 36;                             // 4: tyre slip, max of long and lat
const C_ROLL = 40;                             // 4: wheel roll angle
const C_HIT = 44;                              // hardest knock this step, m/s
const C_LAPT = 45, C_BEST = 46;                // lap start step, best lap in steps (0 none)
const C_LIFE = 47;                             // armour left, 0 wrecked
const C_WEAR = 48;                             // 4: wear of front, rear, left, right, 0..1
const C_AMMO = 52, C_SHOT = 53;                // mines left, seconds to next mine
const C_SPIN = 54;                             // spin to apply once on lost grip (carClutch)
const C_KNOCK = 55;                            // armour lost this step
const C_GUN = 58, C_GUNT = 59;                 // gun charges left, seconds to next shot
const C_NITRO = 56, C_JET = 57;                // nitro charges left, flame seconds left

// Relative workshop.xml speed gains scale quadratic drag in the campaign.
const TYRE_V = [42, 45, 48];
const CAR_BASE = {
  modelScale: 1, // visual scale about the road contact plane
  mass: 2000,
  // body box about the centre of mass: half length, half width, bottom, top
  hx: 1.75, hy: 0.85, z0: 0.2, z1: 1.2,
  wheelR: 0.43, tyreW: 0.2, travel: 0.30, spring: 140000,
  damper: 6000,        // own (rrr3d 1000)
  stop: 6,             // bump stop stiffness, times the spring (own)
  invWheelMass: 0.1,
  wx: [1.25, 1.25, -1.15, -1.15], wy: [0.78, -0.78, 0.78, -0.78], wz: 0.559, // wheel mounts
  lead: [1, 1, 0, 0], steer: [1, 1, 0, 0], // front-wheel drive (rrr3d DataBase frontWheelDrive)
  steerSpeed: 3.5, steerRot: 3.5, flyYTorque: PI / 6, clampX: PI / 12, clampY: PI / 6,
  gravEngine: 0,
  tireSpring: 2,       // multiple of the weight share above which a pressed wheel loses grip (rrr3d first tyres, 0: no limit)
  maxTorque: 1000,     // rrr3d engine 900 + exhaust 100, applied to each driven wheel
  drag: 2.0, // quadratic air resistance, N at 1 m/s
  maxRPM: 7000, idleRPM: 1000, SEM: 0.7, gearDiff: 3.42, gears: [1.5, 2.66, 1.78, 1.30, 1.00, 0.74], brakeTorque: 7500, restTorque: 400,
  longTire: [0.5, 6.5, 3, 6.4], latTire: [0.3, 2, 2, 1.5], // peak slip, peak grip, far slip, far grip (rrr3d workshop.xml, first tyres)
  gripZ: 0.16,         // tyre grip acts this far below the centre of mass, m (own)
  turnScale: 1,        // share of the tyres' side grip the steering may use (own)
  driftAngle: 0.6,     // max drift angle at full lock, rad (own)
  life: 50,            // armour (rrr3d Workshop::LoadArmors)
  // gun (rrr3d Garage::LoadCars, Proj::CalcSpeed): n charges, hurt, speed over the car m/s, life s, every s, turn rad/s,
  // look 0 streak 1 rocket 2 ball 3 wave, col 0 fire 1 green 2 blue, at muzzles, min speed over the car
  gun: { n: 10, hurt: 5, speed: 50, life: 10, every: 0.2, turn: 0, look: 0, at: [[1.9, 0, 0.35]] },

  mines: 7,            // mines, refilled at the line
  mineHurt: 10,
  nitro: 7,            // nitro charges, refilled at the line
  nitroKick: 10,       // speed added per charge, m/s (rrr3d hyperdrive)
  nitroPush: 0.45,     // ease thrust in and out over 27 simulation steps
  nitroTime: 1.5,      // flame and cooldown, s (rrr3d shotDelay)
  spikes: 0,           // 1: lays spikes instead of mines
  cluster: 0,          // 1: cluster mine, splits into four
};
// Short suspension of tracked and hover cars (rrr3d DataBase.cpp guseniza, podushka)
// Shorter grip lever for centre turns.
const SHORT_SUSPENSION = { travel: 0.1, spring: 625000, damper: 25000, gripZ: 0.05 };

// Car types: changes to CAR_BASE (own, engine and side grip from rrr3d). Indices are stored in saves.
const DIRT_SCALE = 0.9212;
// Shared by the truck mesh, simulation and beam rendering.
// Rotate about the fixed beam origin.
const FROST_PITCH = PI / 24, FROST_X = -.218, FROST_Y = .804, FROST_Z = 1.9091107968384045, FROST_RADIUS = .052;
const CAR_TYPES = [
  { name: 'Mauler', id: 'marauder', slots: 0, from: 0, note: 'the all-rounder', d: { driveR: 0.42947, gun: { n: 28, hurt: 6, speed: 50, life: 10, every: 0.06, turn: 0, col: 1, at: [[1.9, 0, 0.35]] }, out: [2.03, -2.1, 0.99, 0.5, 0.35], spikes: 1, wheelR: 0.47, tyreW: 0.25, hy: 0.95, wy: [0.86, -0.86, 0.86, -0.86], life: 40 } },
  { name: 'Dust Demon', id: 'dirtdevil', slots: 1, from: 0, note: 'compact and tough', d: { drag: 2.5, driveR: 0.377869, travel: 0.20, gun: { n: 7, hurt: 6, speed: 40, life: 12.5, every: 0.2, turn: 0, col: 2, at: [[2.2, 0.7, 0.4], [2.2, -0.7, 0.4]] }, modelScale: DIRT_SCALE, out: [2.32, -2.145, 1.22, 0.55, 0.41].map(v => v * DIRT_SCALE), spikes: 1, hy: 0.9, z1: 1.5, wheelR: 0.52, tyreW: 0.27, wx: [1.2, 1.2, -1.2, -1.2], wy: [0.93, -0.93, 0.93, -0.93], longTire: [0.45, 6.75, 3, 6.65], life: 42 } },
  { name: 'Aeroblade', id: 'airblade', slots: 2, from: 0, note: 'quick, thin armour', d: { drag: 1.7, driveR: 0.493731, travel: 0.25, gun: { n: 7, hurt: 7, speed: 40, life: 12.5, every: 0.2, turn: 0, look: 1, at: [[1.9, 0.6, 0.3], [1.9, -0.6, 0.3]] }, out: [2.17, -1.98, 0.99, 0.25, 0.3], hy: 0.8, maxTorque: 1200, longTire: [0.7, 6.5, 3, 6.4], latTire: [0.3, 2.25, 2, 1.75], life: 70 } },
  { name: 'Battle Tread', id: 'guseniza', slots: 2, from: 2, note: 'tracked drive, high cornering grip', d: { turnScale: .75, mineHurt: 15, drag: 3.0, driveR: 0.34, suspension: SHORT_SUSPENSION, steer: [0, 0, 0, 0], gun: { n: 7, hurt: 30, speed: 40, life: 12.5, every: 1.1, turn: 0, look: 1, at: [[2.0, 0, 0.5]] }, out: [2.13, -2.14, 1.36, 0.3, 0.15], hy: 1.2, wheelR: 0.4, maxTorque: 1400, longTire: [0.4, 7, 3, 6.4], latTire: [0.1, 5.5, 0.4, 2.25], tireSpring: 0, driftAngle: 0.35, life: 90 } },
  { name: 'Havex', id: 'podushka', slots: 2, from: 4, note: 'the most grip, lets go at once', d: { turnScale: .75, skidOnly: 1, mineHurt: 18, drag: 1.9, driveR: 0.34, suspension: SHORT_SUSPENSION, steer: [0, 0, 0, 0], gun: { n: 7, hurt: 9, speed: 30, min: 20, life: 5, every: 0.2, turn: 4 * PI, look: 2, lob: 10.5 /* own: launch speed upward */, at: [[1.9, 0, 0.45]] }, out: [1.93, -2.0, 1.07, 0.7, 0.5], cluster: 1, hy: 0.95, longTire: [0.3, 7, 3, 6.4], latTire: [0.1, 6, 0.4, 2], tireSpring: 0, driftAngle: 0.85, life: 85 } },
  { name: 'Mantix', id: 'manticora', slots: 2, from: 0, note: 'low canopy, sharp handling', d: { clampY: PI / 9, drag: 2.9, driveR: .341597, travel: .25, wheelR: .49, tyreW: .221, wx: [1.25, 1.25, -1.24, -1.24], wy: [.925, -.925, .928, -.928], hy: .96, maxTorque: 1400, longTire: [.45, 6.5, 3, 6.4], latTire: [.3, 2.25, 2, 1.75], life: 65, gun: { n: 7, hurt: 7, speed: 40, life: 12.5, every: .2, turn: 0, col: 2, at: [[.475,.226,1.35],[.475,-.226,1.35]] }, out: [2.24,-2.13,1.14,.281,.46] } },
  { name: 'Monster X', id: 'monstertruck', slots: 3, from: 3, note: 'all-wheel drive, heavy armour', d: {
    modelScale: .9021, mass: 2500, mineHurt: 15, hx: 1.94, hy: 1.24, z0: .14, z1: 2.27, out: [2.16, -2.13, 1.39, .36, .44],
    lead: [1, 1, 1, 1], driveR: .626865, wheelR: .734, tyreW: .33, wx: [1.32, 1.32, -1.32, -1.32], wy: [1.1, -1.1, 1.1, -1.1],
    suspension: { travel: .65, spring: 120000, damper: 9500, gripZ: .12 }, steerSpeed: 4, steerRot: PI, clampY: PI / 9, flyYTorque: 0,
    maxRPM: 3750, maxTorque: 1750, drag: 2.4, longTire: [.5, 8, 3, 7.9], latTire: [.3, 3, 2, 1], life: 100,
    gun: { n: 7, hurt: 31, speed: 0, life: 1, every: 1.1, look: 4, reach: 25, at: [[FROST_X,FROST_Y,FROST_Z],[FROST_X,-FROST_Y,FROST_Z]] }
  } },
  { name: 'Doom Driver', id: 'devildriver', slots: 3, from: 5, note: 'gravity drive, immune to spinouts', d: {
    modelScale: .96, hx: 1.91, hy: 1.03, z0: .18, z1: 1.48, out: [2.12,-2.14,1.14,.42,.49],
    gravEngine: 1, clutchImmunity: 1, mineHurt: 18, lead: [1,1,1,1], driveR: .342, wheelR: .52,
    suspension: { travel: .4, spring: 140000, damper: 15000, gripZ: .07 },
    wx: [1.29,1.29,-1.29,-1.29], wy: [.83,-.83,.83,-.83], steerRot: 4, clampY: PI/12, flyYTorque: 0,
    maxTorque: 800, perWheel: true, drag: 2.45, latTire: [.3,3,2,2.5], tireSpring: 0, life: 105, cluster: 1,
    gun: { n: 7, hurt: 110, hit: 18, speed: 40, life: 5, every: .3, look: 3, at: [[2.105,0,.62]] }
  } },
  // Reward car: locked third-tier parts, no consumables (garage.xml).
  { name: 'Stallion', id: 'mustang', slots: 0, from: 0, note: 'fixed V8, no weapons or boost', d: {
    hx: 1.905, hy: .875, z0: .26, z1: 1.6, out: [2.30,-2.03,.96,.29,.24],
    lead: [1,1,1,1], driveR: .352351, wheelR: .47, tyreW: .177, steerSpeed: 4,
    wx: [1.366,1.366,-1.052,-1.052], wy: [.76,-.76,.76,-.76],
    suspension: { travel: .2, spring: 150000, damper: 23000, gripZ: .045 },
    maxTorque: 1500, perWheel: true, drag: 2.85, longTire: [.5,6,3,5.9], latTire: [.3,3.5,2,2], tireSpring: 8, life: 80,
    mines: 0, nitro: 0, gun: { n: 0, hurt: 0, at: [] }
  } },
];
// zCar: Havex's engine, tyres and loadout (rrr3d), longer and wider wheelbase.
CAR_TYPES.push({ name: 'zCar', id: 'xCar', slots: 2, from: 4, note: 'wide-track coupe, high grip', d: {
  ...CAR_TYPES[4].d, steer: CAR_BASE.steer, driftAngle: 0.4, suspension: { ...SHORT_SUSPENSION, gripZ: 0.08 },
  hx: 1.94, hy: 1.02, z0: .15, z1: 1.36, out: [2.145,-2.085,1.083,.424,.402],
  wheelR: .425, tyreW: .158, wx: [1.237,1.237,-1.349,-1.349], wy: [.856,-.861,.856,-.861],
  flyYTorque: 0, gun: { ...CAR_TYPES[4].d.gun, at: [[2.165,0,.49]] }
} });
// drivers: mul multiplies a car number, add adds to it. Rival car types per place (rrr3d Planet::InsertCar).
const BOSS_CARS = [0, 2, 3, 3, 4, 4]; // single and network races
const PLANET_RIVALS = [[0, 1, 5], [0, 1, 5, 2], [1, 5, 2, 3], [5, 2, 3, 6], [3, 6, 4, 9], [4, 9, 7]];
// Draw without replacement, boss counted in the first set.
// Types are sent by the server at race start.
function rivalCars(planet, count, seed) {
  if (!count) return [];
  const pool = PLANET_RIVALS[planet], types = [BOSS_CARS[planet]];
  let bag = pool.filter(t => t !== types[0]);
  while (types.length < count) {
    if (!bag.length) bag = pool.slice();
    const index = floor(hash2(seed, types.length) * bag.length);
    types.push(bag.splice(index, 1)[0]);
  }
  return types;
}
// car speed relative to rrr3d's, by planet (scales pad speed)
const SHOT_K = [59 / 67, 59 / 70, 59 / 74, 59 / 74, 59 / 74, 59 / 74];
const carOn = (type, planet) => (CAR_TYPES[type].from || 0) <= planet;
// Planet of first availability, then price, with the Stallion of network races last.
// CAR_TYPES indices are save and network identifiers.
const CAR_ORDER = [0, 1, 5, 2, 3, 6, 4, 9, 7, 8];
// Fallback for a late car, Stallion excluded.
function fitPlanetCar(type, planet) {
  if (carOn(type, planet)) return type;
  return CAR_ORDER.findLast(t => CAR_TYPES[t].id !== 'mustang' && carOn(t, planet));
}
// One rank per listed skill, shared by the menu and physics.
function pilotSkills(keys) {
  const labels = { A: 'acceleration', S: 'top speed', J: 'jump', H: 'handling' };
  const mul = {};
  if (keys.includes('A')) mul.launch = 1.08;
  if (keys.includes('S')) mul.drag = 0.9;
  if (keys.includes('J')) mul.airGravity = 0.9;
  if (keys.includes('H')) mul.turnGrip = 1.08;
  return { perk: [...keys].map(k => '+1 ' + labels[k]).join(' · '), mul, add: {} };
}
const DRIVERS = [
  { name: 'Cyberfalcon', face: 0, ...pilotSkills('AJ') },
  { name: 'Blake Saunders', face: 2, ...pilotSkills('AS') },
  { name: 'Jack Badrocks', face: 3, ...pilotSkills('AH') },
  { name: 'Ivan Zephyr', face: 6, ...pilotSkills('JS') },
  { name: 'Shredder', face: 8, perk: 'much armour, a heavy car', mul: { life: 1.3, mass: 1.08 }, add: {} },
  { name: 'Viper McRay', face: 4, perk: 'armour, one more mine', mul: { life: 1.12 }, add: { mines: 1 } },
  { name: 'Katrina Lynx', face: 7, ...pilotSkills('JH') },
  { name: 'Tarkin', face: 1, ...pilotSkills('SH') },
  { name: 'Ragehorn', face: 12, perk: 'armour, heavy, slower to turn', mul: { life: 1.35, mass: 1.1, turnGrip: 0.97 }, add: {} },
  { name: 'Rift', face: 9, perk: 'the sharpest turn-in', mul: { turnGrip: 1.11, life: 0.92 }, add: {} },
  { name: 'Roadrage Kenny', face: 13, perk: 'the most engine, thin armour', mul: { maxTorque: 1.09, life: 0.85 }, add: {} },
  { name: 'Olrik', face: 11, ...pilotSkills('ASH') },
  { name: 'Grinder Z91', face: 10, perk: 'the thickest armour, a heavy car', mul: { life: 1.4, mass: 1.12 }, add: {} },
  { name: 'Captain Maddock', face: 16, perk: 'brakes and turn-in', mul: { brakeTorque: 1.3, turnGrip: 1.06 }, add: {} },
  { name: 'J. D. Slade', face: 15, perk: 'two more mines, less engine', mul: { maxTorque: 0.97 }, add: { mines: 2 } },
  { name: 'Gorbo', face: 5, perk: 'three more mines, thin armour', mul: { life: 0.88 }, add: { mines: 3 } },
  { name: 'Butcher Frostbone', face: 14, perk: 'stronger brakes, some armour', mul: { brakeTorque: 1.25, life: 1.08 }, add: {} },
];
// build a car desc: base, type changes, overrides, driver perks. o: { type, driver, ... }
const TURN_GRIP = 15.1; // steering's most lateral acceleration per unit of the tyres' peak side grip, m/s2 (own)
const carDesc = (o) => { const type = (o && o.type) | 0, d = Object.assign({ launch: 1, airGravity: 1 }, CAR_BASE, CAR_TYPES[type].d, o); d.type = type;
  if (!(o && o.turnGrip)) d.turnGrip = TURN_GRIP * d.latTire[1] * d.turnScale;
  // Fixed tracks and hover contacts turn with the hull about its centre of mass.
  d.steerPivot = d.steer.some(Boolean) ? d.wx[2] : 0;
  // Scale drive torque to chassis mass and driven wheels before adding driver weight.
  d.driven = d.lead[0] + d.lead[1] + d.lead[2] + d.lead[3];
  const driveScale = (d.mass / CAR_BASE.mass) * 2 / d.driven;
  if (o && o.driver !== undefined) { const dr = DRIVERS[o.driver]; for (const k in dr.mul) d[k] *= dr.mul[k]; for (const k in dr.add) if (CAR_TYPES[type].d[k] !== 0) d[k] += dr.add[k]; }
  // Full workshop torque on each gravity-drive contact (rrr3d GameCar::WheelsProgress).
  d.wheelTorque = d.perWheel ? d.maxTorque : d.maxTorque * driveScale;
  // Keep the model's ride height when travel and static sag change.
  const load = d.mass * G_ACC / 4, baseSpring = CAR_BASE.spring / CAR_BASE.mass;
  if (d.suspension) {
    Object.assign(d, d.suspension);
    d.wz += d.travel - CAR_BASE.travel + G_ACC / (4 * baseSpring) - load / d.spring;
  } else {
    d.wz += d.travel - CAR_BASE.travel;
    d.spring = baseSpring * d.mass; d.damper = CAR_BASE.damper / CAR_BASE.mass * d.mass;
  }
  const m = d.mass / 12, lx = 2 * d.hx, ly = 2 * d.hy, lz = d.z1 - d.z0;
  d.ii = [1 / (m * (ly * ly + lz * lz)), 1 / (m * (lx * lx + lz * lz)), 1 / (m * (lx * lx + ly * ly))];
  d.restZ = d.wheelR + d.travel - load / d.spring - d.wz;
  // Match the outline and mounts to the mesh about the road plane, keep the original inertia.
  // Dust Demon has its own scaled collision outline.
  const scale = d.modelScale;
  if (scale !== 1 && CAR_TYPES[type].id !== 'dirtdevil') {
    const height = z => (z + d.restZ) * scale - d.restZ;
    d.hx *= scale; d.hy *= scale; d.z0 = height(d.z0); d.z1 = height(d.z1);
    d.out = d.out.map(v => v * scale);
    d.gun = { ...d.gun, at: d.gun.at.map(([x,y,z]) => [x * scale, y * scale, height(z)]) };
  }
  return d;
};

// tyre grip vs slip curve (PhysX NxTireFunctionDesc::hermiteEval)
function tireMu(t, s) {
  s = abs(s);
  if (s < t[0]) { const a = s / t[0]; return t[1] * (-a * a * a + a * a + a); }
  if (s < t[2]) { const a = (s - t[0]) / (t[2] - t[0]), d = t[3] - t[1]; return -2 * d * a * a * a + 3 * d * a * a + t[1]; }
  return t[3];
}

// body being stepped: rotation columns, velocities, inverse mass and inertia
let cb00, cb01, cb02, cb10, cb11, cb12, cb20, cb21, cb22, cbVx, cbVy, cbVz, cbWx, cbWy, cbWz, cbIm, cbI0, cbI1, cbI2, cbT0, cbT1, cbT2;
function cbBasis(C, o) {
  const x = C[o + C_QX], y = C[o + C_QY], z = C[o + C_QZ], w = C[o + C_QW];
  cb00 = 1 - 2 * (y * y + z * z); cb01 = 2 * (x * y - w * z); cb02 = 2 * (x * z + w * y);
  cb10 = 2 * (x * y + w * z); cb11 = 1 - 2 * (x * x + z * z); cb12 = 2 * (y * z - w * x);
  cb20 = 2 * (x * z - w * y); cb21 = 2 * (y * z + w * x); cb22 = 1 - 2 * (x * x + y * y);
}
// world inverse inertia times a vector, into cbT
function cbInvI(x, y, z) {
  const lx = (cb00 * x + cb10 * y + cb20 * z) * cbI0, ly = (cb01 * x + cb11 * y + cb21 * z) * cbI1, lz = (cb02 * x + cb12 * y + cb22 * z) * cbI2;
  cbT0 = cb00 * lx + cb01 * ly + cb02 * lz; cbT1 = cb10 * lx + cb11 * ly + cb12 * lz; cbT2 = cb20 * lx + cb21 * ly + cb22 * lz;
}
// effective inverse mass along d at lever r
function cbEff(rx, ry, rz, dx, dy, dz) {
  cbInvI(ry * dz - rz * dy, rz * dx - rx * dz, rx * dy - ry * dx);
  return cbIm + (cbT1 * rz - cbT2 * ry) * dx + (cbT2 * rx - cbT0 * rz) * dy + (cbT0 * ry - cbT1 * rx) * dz;
}
function cbPush(jx, jy, jz, rx, ry, rz) {
  cbVx += jx * cbIm; cbVy += jy * cbIm; cbVz += jz * cbIm;
  cbInvI(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx);
  cbWx += cbT0; cbWy += cbT1; cbWz += cbT2;
}
// set attitude from fixed-axis x, y, z angles (roll, pitch, heading)
function carSetEuler(C, o, a, b, g) {
  const ca = cos(a / 2), sa = sin(a / 2), cbb = cos(b / 2), sb = sin(b / 2), cg = cos(g / 2), sg = sin(g / 2);
  C[o + C_QW] = cg * cbb * ca + sg * sb * sa; C[o + C_QX] = cg * cbb * sa - sg * sb * ca;
  C[o + C_QY] = cg * sb * ca + sg * cbb * sa; C[o + C_QZ] = sg * cbb * ca - cg * sb * sa;
}

// Used by the drivetrain and the pilot's next-step speed estimate.
function carDriveTorque(d, gear, speed, kT) {
  const launch = 1 + (d.launch - 1) * max(0, 1 - abs(speed) / 30);
  return launch * d.wheelTorque * d.gears[gear] * d.gearDiff * d.SEM * 1.15 * kT;
}

// One step of one car. btn: IN_* bits, steerIn: -127..127, lvl: share of throttle, brake or reverse 0..255.
function carStep(race, ci, btn, steerIn, lvl = 255) {
  const C = race.cars, o = ci * CAR_N, d = race.desc[ci], tr = race.track, dt = SIM_DT;
  cbIm = 1 / d.mass; cbI0 = d.ii[0]; cbI1 = d.ii[1]; cbI2 = d.ii[2];
  cbBasis(C, o);
  cbVx = C[o + C_VX]; cbVy = C[o + C_VY]; cbVz = C[o + C_VZ]; cbWx = C[o + C_WX]; cbWy = C[o + C_WY]; cbWz = C[o + C_WZ];
  const flags = C[o + C_FLAGS], anyC = flags & 1, leadC = flags & 2, lw = d.lead[0] ? 0 : 2;
  C[o + C_SPRING] = max(0, C[o + C_SPRING] - dt); C[o + C_CLUTCH] = max(0, C[o + C_CLUTCH] - dt);
  const clutch = C[o + C_CLUTCH] > 0;

  // engine and brakes (rrr3d GameCar::MotorProgress)
  let speed = cbVx * cb00 + cbVy * cb10 + cbVz * cb20; if (abs(speed) < 1) speed = 0;
  let gear = C[o + C_GEAR], motorT = 0, brakeT = d.restTorque;
  // Difficulty affects bot torque only.
  const kT = race.kTorque ? race.kTorque[ci] : 1;
  const torque = (g) => carDriveTorque(d, g, speed, kT);
  const rpmNow = () => gear < 0 ? d.idleRPM : min(abs(C[o + C_AX + lw]) * d.gears[gear] * d.gearDiff * 60 / TAU, d.maxRPM);
  let rpm; const kL = lvl / 255, brakeL = lvl === 255 ? d.brakeTorque : d.restTorque + (d.brakeTorque - d.restTorque) * kL;
  if (btn & IN_BRAKE) { gear = -1; rpm = rpmNow(); brakeT = brakeL; }
  else if (btn & IN_ACCEL) {
    if (speed < 0) { gear = -1; rpm = rpmNow(); brakeT = brakeL; }
    else { if (gear < 1) gear = 1; rpm = rpmNow(); motorT = torque(gear) * kL; }
  } else if (btn & IN_BACK) {
    if (speed > 0) { rpm = rpmNow(); brakeT = brakeL; }
    else { gear = 0; rpm = rpmNow(); if (rpm < d.maxRPM && speed > -MAX_BACK) motorT = -torque(1) * BACK_PULL * kL; }  } else rpm = rpmNow();
  // gearbox, driven wheel down only (rrr3d GameCar::TransmissionProgress)
  if ((flags & 16) && gear > 0) { if (rpm < d.maxRPM / 1.8) { if (gear > 1) gear--; } else if (rpm >= d.maxRPM && gear < d.gears.length - 1) gear++; }
  C[o + C_GEAR] = gear; C[o + C_RPM] = rpm;
  // steering (rrr3d GameCar::WheelsProgress)
  let st = C[o + C_STEER]; const want = clamp(steerIn / 127, -1, 1) * MAX_STEER;
  if (want > 0) st = min(max(st, 0) + d.steerSpeed * dt, want); else if (want < 0) st = max(min(st, 0) - d.steerSpeed * dt, want); else st = 0;
  C[o + C_STEER] = st;
  // in the air cap roll and pitch rates (rrr3d GameCar::StabilizeForce)
  if (!anyC) {
    let lx = cb00 * cbWx + cb10 * cbWy + cb20 * cbWz, ly = cb01 * cbWx + cb11 * cbWy + cb21 * cbWz; const lz = cb02 * cbWx + cb12 * cbWy + cb22 * cbWz;
    lx = clamp(lx, -2 * d.clampX, 2 * d.clampX); ly = clamp(ly, -2 * d.clampY, 2 * d.clampY);
    cbWx = cb00 * lx + cb01 * ly + cb02 * lz; cbWy = cb10 * lx + cb11 * ly + cb12 * lz; cbWz = cb20 * lx + cb21 * ly + cb22 * lz;
  }
  // clamp roll and pitch relative to the road below
  { const b = asin(clamp(-cb20, -1, 1)), a = atan2(cb21, cb22), yaw = atan2(cb10, cb00), cy = cos(yaw), sy = sin(yaw);
    let a0 = 0, b0 = 0;
    if (C[o + C_HINT] >= 0 && trackRay(tr, C[o + C_PX], C[o + C_PY], C[o + C_PZ] + 1.5, 0, 0, -1, 8, C[o + C_HINT])) {
      const nx = TR_HIT[1], ny = TR_HIT[2], nz = TR_HIT[3]; a0 = atan2(nx * sy - ny * cy, nz); b0 = asin(clamp(nx * cy + ny * sy, -1, 1));
    }
    if (abs(a - a0) > d.clampX || abs(b - b0) > d.clampY) { carSetEuler(C, o, clamp(a, a0 - d.clampX, a0 + d.clampX), clamp(b, b0 - d.clampY, b0 + d.clampY), yaw); cbBasis(C, o); } }
  // Steering yaws the car about its pivot, rate capped by turnGrip (own).
  let stPhys = st;
  if ((d.gravEngine ? anyC : leadC) && st !== 0 && !clutch) {
    // drift: full turn rate until the slide nears driftAngle, then grip-limited
    const full = clamp(speed / 10, -1, 1) * st / MAX_STEER * d.steerRot, fwd = max(abs(speed), 1), slip = -sign(full) * (cbVx * cb01 + cbVy * cb11 + cbVz * cb21) / fwd;
    // past the tyres' peak slip lower the grip limit with their grip
    const slide = atan(slip), lt = d.latTire, most = d.turnGrip * (slip > lt[0] ? tireMu(lt, slip) / lt[1] : 1) / fwd;
    const lim = most + (speed > 0 ? d.steerRot * clamp(1 - slide / (d.driftAngle * abs(st) / MAX_STEER), 0, 1) : 0), rate = clamp(full, -lim, lim);
    const a = rate * dt, bx = d.steerPivot;
    if (bx !== 0) {
      if (abs(speed) > 3) stPhys = clamp(atan((d.wx[0] - bx) * rate / speed), -abs(st), abs(st));
      const ox = bx * (1 - cos(a)), oy = -bx * sin(a);
      C[o + C_PX] += cb00 * ox + cb01 * oy; C[o + C_PY] += cb10 * ox + cb11 * oy; C[o + C_PZ] += cb20 * ox + cb21 * oy;
    }
    const h = a / 2, sz = sin(h), cz = cos(h), x = C[o + C_QX], y = C[o + C_QY], z = C[o + C_QZ], w = C[o + C_QW];
    C[o + C_QX] = x * cz + y * sz; C[o + C_QY] = y * cz - x * sz; C[o + C_QZ] = z * cz + w * sz; C[o + C_QW] = w * cz - z * sz;
    cbBasis(C, o);
  }
  // airborne: double gravity, nose down (rrr3d GameCar::JumpProgress)
  cbVz -= G_ACC * dt;
  if (!anyC) {
    cbVz -= G_ACC * dt * (cbVz > 0 ? d.airGravity : 1);
    if (hypot(cbVx, cbVy) > 1 && d.flyYTorque && C[o + C_SPRING] === 0) { const a = d.flyYTorque * dt; cbWx += cb01 * a; cbWy += cb11 * a; cbWz += cb21 * a; }
  }

  // F = drag * speed², against the full velocity, on the ground and in flight.
  const dragFactor = max(0, 1 - d.drag * hypot(cbVx, cbVy, cbVz) * cbIm * dt);
  cbVx *= dragFactor; cbVy *= dragFactor; cbVz *= dragFactor;

  // wheels (rrr3d Px28Wheel WheelShape::step)
  const px = C[o + C_PX], py = C[o + C_PY], pz = C[o + C_PZ], hint = C[o + C_HINT];
  // db.xml rolling radius for wheel inertia, gearing and tyre forces.
  // Align the contact ray and ride height with the visible wheel.
  const R = d.driveR, invIw = 2 * d.invWheelMass / (R * R), reach = d.travel + d.wheelR, ux = cb02, uy = cb12, uz = cb22;
  let nf = 0;
  const railTop = trackWallHeight(tr), tall = hint >= 0 && d.restZ + d.z0 > railTop;
  for (let w = 0; w < 4; w++) {
    const mx = d.wx[w], my = d.wy[w], mz = d.wz;
    const rx = cb00 * mx + cb01 * my + cb02 * mz, ry = cb10 * mx + cb11 * my + cb12 * mz, rz = cb20 * mx + cb21 * my + cb22 * mz;
    // engine stops at the gear's top revolutions (own)
    const touched = C[o + C_SUSP + w] < d.travel; // down last step
    let ax = C[o + C_AX + w]; const top = gear >= 0 ? d.maxRPM * TAU / 60 / (d.gears[gear] * d.gearDiff) : 0;
    if (d.lead[w] && motorT !== 0 && ax * sign(motorT) < top) ax += motorT * invIw * dt;
    let down = trackRay(tr, px + rx, py + ry, pz + rz, -ux, -uy, -uz, reach, hint);
    if (!down && tall) { // the tyre of a car higher than the rail rolls on the rail
      let t = d.wz + d.restZ; for (let pass = 0; pass < 2; pass++) t = (pz + rz - railZ(tr, hint, px + rx - ux * t, py + ry - uy * t, railTop)) / max(uz, .5); // the ray's end, found twice
      if (t <= reach) { down = true; TR_HIT[0] = max(t, 0); TR_HIT[1] = RAIL_N[0]; TR_HIT[2] = RAIL_N[1]; TR_HIT[3] = RAIL_N[2]; TR_HIT[4] = hint; }
    }
    if (!down) {
      const b = brakeT * invIw * dt; ax = ax > 0 ? max(0, ax - b) : min(0, ax + b);
      if (d.lead[w] && gear >= 0) ax = clamp(ax, -top, top);
      C[o + C_AX + w] = ax; C[o + C_SUSP + w] = d.travel; C[o + C_SLIP + w] = 0; continue;
    }
    const t = TR_HIT[0], nx = TR_HIT[1], ny = TR_HIT[2], nz = TR_HIT[3];
    // bump stop past full travel (own)
    const comp = max(0, d.travel - (t - d.wheelR)), over = max(0, comp - d.travel), kS = over > 0 ? d.spring * d.stop : d.spring;
    let cx = rx - ux * t, cy = ry - uy * t, cz = rz - uz * t; // contact lever
    let vx = cbVx + cbWy * cz - cbWz * cy, vy = cbVy + cbWz * cx - cbWx * cz, vz = cbVz + cbWx * cy - cbWy * cx;
    // implicit spring, rate: how fast the ray to the road shortens, 0 for a tilted body moving along the road (own)
    const wN = cbEff(cx, cy, cz, ux, uy, uz), rate = -(vx * nx + vy * ny + vz * nz) / max(ux * nx + uy * ny + uz * nz, 0.5);
    // stop returns little on rebound
    const cS = over > 0 ? d.damper * d.stop : d.damper, back = over > 0 && rate < 0 ? 0.3 : 1;
    let N = max(0, (d.spring * (comp - over) + d.spring * d.stop * over * back + cS * rate) / (1 + dt * cS * wN + dt * dt * kS * wN));
    // grip load capped at 1.5 times the wheel's weight share (rrr3d GameCar contact rule)
    const share = d.mass * G_ACC * abs(nz) / 4;
    cbPush(ux * N * dt, uy * N * dt, uz * N * dt, cx, cy, cz);
    // no tyre grip while the grip is lost or the wheel is pressed past tireSpring (rrr3d CarWheel::onWheelContact)
    N = clutch || (d.tireSpring > 0 && N / share > d.tireSpring) ? 0 : min(N, share * 1.5);
    nf |= d.lead[w] ? (w === lw ? 19 : 3) : 1; // 16: gearbox reference wheel
    // tyre forward and side axes on the road plane
    const sa = d.steer[w] ? stPhys : 0, ca = cos(sa), sn = sin(sa);
    let fx = cb00 * ca + cb01 * sn, fy = cb10 * ca + cb11 * sn, fz = cb20 * ca + cb21 * sn;
    const fn = fx * nx + fy * ny + fz * nz; fx -= nx * fn; fy -= ny * fn; fz -= nz * fn;
    const fl = hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    const lx = ny * fz - nz * fy, ly = nz * fx - nx * fz, lz = nx * fy - ny * fx;
    // grip point at gripZ below the centre of mass
    { const up = cx * ux + cy * uy + cz * uz + d.gripZ; cx -= ux * up; cy -= uy * up; cz -= uz * up; }
    vx = cbVx + cbWy * cz - cbWz * cy; vy = cbVy + cbWz * cx - cbWx * cz; vz = cbVz + cbWx * cy - cbWy * cx;
    const fs = vx * fx + vy * fy + vz * fz, ls = vx * lx + vy * ly + vz * lz;
    const lngSlip = (ax * R - fs) / max(abs(fs), abs(ax * R), 1e-4), latSlip = ls / max(abs(fs), 1e-4);
    const still = touched && hypot(vx, vy, vz) * dt < 0.025; // nearly still: static grip
    const lngMu = still ? d.longTire[1] : tireMu(d.longTire, lngSlip), latMu = still ? d.latTire[1] : tireMu(d.latTire, latSlip), cap = N * dt;
    // longitudinal impulse matching tread to road, grip-capped, brake may lock the wheel
    const ref = ax !== 0 ? ax : fs, a2 = ax - sign(ref) * brakeT * invIw * dt, lngW = cbEff(cx, cy, cz, fx, fy, fz);
    let J = clamp((a2 * R - fs) / (lngW + R * R * invIw), -lngMu * cap, lngMu * cap), a3 = a2 - J * R * invIw;
    if (brakeT > 0 && (ref === 0 || a3 * ref < 0)) { a3 = 0; J = clamp(-fs / lngW, -lngMu * cap, lngMu * cap); }
    cbPush(fx * J, fy * J, fz * J, cx, cy, cz);
    // lateral impulse stopping side motion, grip-capped
    const Jt = clamp(-ls / cbEff(cx, cy, cz, lx, ly, lz), -latMu * cap, latMu * cap);
    cbPush(lx * Jt, ly * Jt, lz * Jt, cx, cy, cz);
    // shown slip: lateral, or 1 when longitudinal grip ran out
    C[o + C_AX + w] = a3; C[o + C_SUSP + w] = t - d.wheelR; C[o + C_SLIP + w] = still ? 0 : max(abs(J) >= lngMu * cap && cap > 0 ? 1 : 0, abs(latSlip));
  }
  const rollStep = dt * R / (d.wheelR * d.modelScale);
  for (let w = 0; w < 4; w++) C[o + C_ROLL + w] = (C[o + C_ROLL + w] + C[o + C_AX + w] * rollStep) % TAU;

  // keep the body's lower corners above the road, no friction
  let knock = 0;
  const floorN = hint >= 0 && (tr.isl[hint] > 0 || tr.isl[(hint + 1) % tr.n] > 0) ? 20 : 10;
  for (let k = 0; k < floorN; k++) { // corners, then the floor's sides at the middle and the quarters
    let bx = k < 4 ? (k < 2 ? d.hx : -d.hx) : [0, -0.5, 0.5][(k - 4) >> 1] * d.hx, by = k & 1 ? -d.hy : d.hy; const bz = d.z0;
    if (k > 9) { // the floor above each edge of an island's deck
      bx = ((k - 10) % 5 - 2) * .5 * d.hx;
      const x = px + cb00 * bx + cb02 * bz, y = py + cb10 * bx + cb12 * bz; by = 0;
      for (let pass = 0; pass < 2; pass++) { // again with the width beside the point found
        const half = islandHalf(tr, hint, x + cb01 * by, y + cb11 * by) - ISLE_STEP, turn = cb11 * tr.dx[ISLE_AT] - cb01 * tr.dy[ISLE_AT];
        by = half < 0 || abs(turn) < .2 ? 99 : ((k < 15 ? half : -half) - trackSide(tr, ISLE_AT, x, y)) / turn; if (abs(by) >= d.hy) break;
      }
      if (abs(by) >= d.hy) continue;
    }
    const rx = cb00 * bx + cb01 * by + cb02 * bz, ry = cb10 * bx + cb11 * by + cb12 * bz, rz = cb20 * bx + cb21 * by + cb22 * bz;
    if (!trackRay(tr, px + rx, py + ry, pz + rz + 2, 0, 0, -1, 2, hint)) continue;
    const depth = 2 - TR_HIT[0], nx = TR_HIT[1], ny = TR_HIT[2], nz = TR_HIT[3];
    if (k > 9) { // slide the car off the edge so it does not hang on its floor
      const sg = k < 15 ? 1 : -1, ox = -tr.dy[ISLE_AT] * sg, oy = tr.dx[ISLE_AT] * sg;
      const slide = ISLE_SLIDE - cbVx * ox - cbVy * oy;
      if (slide > 0 && tr.isl[(ISLE_AT + tr.n - 1) % tr.n] && tr.isl[(ISLE_AT + 2) % tr.n]) { const J = slide / cbEff(0, 0, 0, ox, oy, 0); cbPush(ox * J, oy * J, 0, 0, 0, 0); }
    }
    const vn = (cbVx + cbWy * rz - cbWz * ry) * nx + (cbVy + cbWz * rx - cbWx * rz) * ny + (cbVz + cbWx * ry - cbWy * rx) * nz;
    const need = min(depth * 0.2 / dt, 3) - vn; if (need <= 0) continue;
    const J = need / cbEff(rx, ry, rz, nx, ny, nz); cbPush(nx * J, ny * J, nz * J, rx, ry, rz);
    nf |= 4; knock = max(knock, -vn);
  }
  if (tall) for (let k = 0; k < 20; k++) { // the floor rests on the top of a rail it is over, sampled across and along
    const s = k < 10 ? 0 : 1, across = k % 10 < 5, part = (k % 5 - 2) * .5, bz = d.z0, q = tr.quad;
    for (let t = hint - 1; t <= hint + 1; t++) {
      const i = ((t % tr.n) + tr.n) % tr.n, A = i * 12 + (s ? 3 : 0), B = i * 12 + (s ? 6 : 9); if ((tr.gap[i] >> s & 1) && !lowerRail(tr, i)) continue;
      const ex = q[B] - q[A], ey = q[B + 1] - q[A + 1], el = hypot(ex, ey), ox = (s ? ey : -ey) / el, oy = (s ? -ex : ex) / el;
      const turn = across ? cb01 * ox + cb11 * oy : cb00 * ox + cb10 * oy; if (abs(turn) < .2) continue;
      let bx = across ? part * d.hx : 0, by = across ? 0 : part * d.hy;
      const move = (RAIL_IN - (px + cb00 * bx + cb01 * by + cb02 * bz - q[A]) * ox - (py + cb10 * bx + cb11 * by + cb12 * bz - q[A + 1]) * oy) / turn;
      if (across) by = move; else bx = move; if (abs(by) >= d.hy || abs(bx) >= d.hx) continue;
      const rx = cb00 * bx + cb01 * by + cb02 * bz, ry = cb10 * bx + cb11 * by + cb12 * bz, rz = cb20 * bx + cb21 * by + cb22 * bz;
      const u = ((px + rx - q[A]) * ex + (py + ry - q[A + 1]) * ey) / (el * el), cu = (i * 2 + s) * 2; if (u < 0 || u >= 1 || u < tr.cut[cu] || u > tr.cut[cu + 1]) continue;
      const depth = railBase(tr, i, A, B, u) + railTop - pz - rz; if (depth <= 0 || depth > RAIL_SINK) break;
      const vn = cbVz + cbWx * ry - cbWy * rx, need = min(depth * 0.2 / dt, 3) - vn; if (need <= 0) break;
      const J = need / cbEff(rx, ry, rz, 0, 0, 1); cbPush(0, 0, J, rx, ry, rz); nf |= 4; knock = max(knock, -vn); break;
    }
  }

  // drop yaw spin (rrr3d angDamping), or with lost grip set it once (rrr3d LockClutch)
  if (!clutch) { const s = cbWx * cb02 + cbWy * cb12 + cbWz * cb22; cbWx -= cb02 * s; cbWy -= cb12 * s; cbWz -= cb22 * s; }
  else if (C[o + C_SPIN] !== 0) { const s = C[o + C_SPIN] * d.mass * d.ii[2] - (cbWx * cb02 + cbWy * cb12 + cbWz * cb22); cbWx += cb02 * s; cbWy += cb12 * s; cbWz += cb22 * s; C[o + C_SPIN] = 0; }
  { const k = 1 - 0.05 * dt; cbWx *= k; cbWy *= k; cbWz *= k; } // PhysX default angular damping
  // integrate
  let qx = C[o + C_QX], qy = C[o + C_QY], qz = C[o + C_QZ], qw = C[o + C_QW];
  { const hx2 = cbWx * dt / 2, hy2 = cbWy * dt / 2, hz2 = cbWz * dt / 2;
    const x = qx + hx2 * qw + hy2 * qz - hz2 * qy, y = qy - hx2 * qz + hy2 * qw + hz2 * qx, z = qz + hx2 * qy - hy2 * qx + hz2 * qw, w = qw - hx2 * qx - hy2 * qy - hz2 * qz, l = hypot(x, y, z, w);
    qx = x / l; qy = y / l; qz = z / l; qw = w / l; }
  C[o + C_QX] = qx; C[o + C_QY] = qy; C[o + C_QZ] = qz; C[o + C_QW] = qw;
  C[o + C_PX] = px + cbVx * dt; C[o + C_PY] = py + cbVy * dt; C[o + C_PZ] = pz + cbVz * dt;
  cbBasis(C, o);

  // walls
  C[o + C_KNOCK] = 0;
  const driving = (nf & 1) && (btn & IN_ACCEL) && !(btn & (IN_BACK | IN_BRAKE));
  if (hint >= 0) knock = max(knock, carWalls(race, ci, hint, driving, steerIn) ? (nf |= 12, C[o + C_HIT]) : 0);
  if (C[o + C_CLUTCH] === 0) { const s = cbWx * cb02 + cbWy * cb12 + cbWz * cb22; cbWx -= cb02 * s; cbWy -= cb12 * s; cbWz -= cb22 * s; }
  C[o + C_VX] = cbVx; C[o + C_VY] = cbVy; C[o + C_VZ] = cbVz; C[o + C_WX] = cbWx; C[o + C_WY] = cbWy; C[o + C_WZ] = cbWz;
  C[o + C_FLAGS] = nf; C[o + C_HIT] = knock;
}

// Side walls on every tile edge, knock response as rrr3d GameCar::OnContact spring borders. Knock speed in C_HIT.
const WALL_LEVER = 0.3, WALL_TURN = 3 * D2R; // knock lever share, nose turn at 10 m/s
// wall damage (rrr3d touchBorderDamage), friction, grind and wear rates (own)
const WALL_FAST = 16, WALL_HARD = 8, WALL_HURT = 5, WALL_MU = 0.5, WALL_GRIND = 0.08, WALL_DENT = 0.03, WALL_SCRAPE = 0.012;
// lose grip briefly and spin once (rrr3d GameCar::LockClutch)
function carClutch(race, ci, strength, time = 0.38) { const C = race.cars, o = ci * CAR_N; if (race.desc[ci].clutchImmunity || C[o + C_CLUTCH] > 0) return; C[o + C_CLUTCH] = time; C[o + C_SPIN] = race.desc[ci].skidOnly ? 0 : strength; }
// island half width beside a point, 0 outside its length. The tile goes to ISLE_AT
let ISLE_AT = 0;
function islandHalf(tr, hint, x, y) {
  for (let t = hint - 1; t <= hint + 1; t++) {
    const n = tr.n, i = ((t % n) + n) % n; if (!tr.islandDeck[i]) continue;
    const a = ((x - tr.px[i]) * tr.dx[i] + (y - tr.py[i]) * tr.dy[i]) / tr.dl[i];
    if (a >= 0 && a < 1) { ISLE_AT = i; return mix(tr.isl[i], tr.isl[(i + 1) % n], a); }
  }
  return 0;
}
const ISLE_SLIDE = 1.5; // sideways speed given to a floor resting on a deck edge
const ISLE_STEP = 0.3, ISLE_DEEP = 1.5, ISLE_LIFT = 0.25; // floor height that counts as on the deck, deepest side contact, rise of a floor already carried by the deck
const RAIL_FACE = 0.05, RAIL_IN = 0.24, RAIL_OUT = 0.97, RAIL_SINK = 0.3; // for a floor higher than the rail: depth where the face is met, the top's near and far edge beyond the road edge, deepest rest on the top
// height of the rail under a point beyond the road edge, -Infinity off the rail. Its normal goes to RAIL_N
const RAIL_N = [0, 0, 1];
function railZ(tr, hint, x, y, high) {
  const q = tr.quad;
  for (let t = hint - 3; t <= hint + 3; t++) for (let s = 0; s < 2; s++) {
    const i = ((t % tr.n) + tr.n) % tr.n, A = i * 12 + (s ? 3 : 0), B = i * 12 + (s ? 6 : 9); if ((tr.gap[i] >> s & 1) && !lowerRail(tr, i)) continue;
    const ex = q[B] - q[A], ey = q[B + 1] - q[A + 1], el = hypot(ex, ey), over = ((x - q[A]) * (s ? ey : -ey) + (y - q[A + 1]) * (s ? -ex : ex)) / el; if (over <= 0 || over >= RAIL_OUT) continue;
    const u = ((x - q[A]) * ex + (y - q[A + 1]) * ey) / (el * el), cu = (i * 2 + s) * 2; if (u < 0 || u >= 1 || u < tr.cut[cu] || u > tr.cut[cu + 1]) continue;
    const lean = over < RAIL_IN ? high / RAIL_IN : 0, nl = hypot(lean, 1); RAIL_N[0] = (s ? -ey : ey) / el * lean / nl; RAIL_N[1] = (s ? ex : -ex) / el * lean / nl; RAIL_N[2] = 1 / nl;
    return railBase(tr, i, A, B, u) + high * min(1, over / RAIL_IN);
  }
  return -Infinity;
}
// how far a point from zLo to zHi is inside the road's end at a hole, 0 if it is outside. FACE_N: the way out
const FACE_STEP = 0.25, FACE_DEPTH = 3, FACE_N = [0, 0];
function faceDepth(tr, hint, px, py, pz, x, y, zLo, zHi, pad) {
  const n = tr.n; let best = 0;
  for (let t = hint - 3; t <= hint + 3; t++) {
    const i = ((t % n) + n) % n; if (!(tr.gap[i] & 4)) continue;
    // At a broken bridge only the takeoff face exists, down to the lower road.
    const riser = tr.under[i];
    // Allow rocking on the upper lip, but stop cars launched back into it at speed.
    if (riser && pz > (tr.pz[i] + tr.uz[i]) * .5 && cbVx * tr.mx[i] + cbVy * tr.my[i] > -2) continue;
    for (let e = 0; e < (riser ? 1 : 2); e++) {
      const b = e ? (i + 1) % n : i, s = e ? b : (i + n - 1) % n, sg = e ? 1 : -1; if (tr.gap[s] & 4) continue;
      const mx = sg * tr.mx[b], my = sg * tr.my[b], out = (x - tr.px[b]) * mx + (y - tr.py[b]) * my + pad;
      if (out <= best || out > FACE_DEPTH || (px - tr.px[b]) * mx + (py - tr.py[b]) * my >= 0 || abs(trackSide(tr, s, x, y)) > tr.w[b]) continue;
      const top = trackSheetZ(tr, s, x, y); if (zLo >= top || zHi <= (riser ? tr.uz[i] : top - FACE_DEPTH)) continue;
      best = out; FACE_N[0] = -mx; FACE_N[1] = -my;
    }
  }
  return best;
}
function carWalls(race, ci, hint, driving, steer) {
  const C = race.cars, o = ci * CAR_N, d = race.desc[ci], tr = race.track, n = tr.n, q = tr.quad;
  const wallHeight = trackWallHeight(tr);
  // After the centre leaves the road, ignore only the back face of
  // the rail it cleared. A falling corner must not pull the car back.
  const offRoad = C[o + C_TILE] < 0, tall = d.restZ + d.z0 > wallHeight;
  // speed into the rail at which a tyre mounts it (a wheel striking a step without bounce), for a floor higher than the rail
  const climb = !tall ? 0 : d.wheelR > wallHeight ? sqrt(2 * G_ACC * wallHeight) * d.wheelR / (d.wheelR - wallHeight) : Infinity, tyreZ = C[o + C_PZ] + d.wz - d.travel - d.wheelR;
  let hit = false, worst = 0, ends = false;
  for (let t = hint - 3; t <= hint + 3; t++) { const i = ((t % n) + n) % n; if (tr.gap[i] & 4) ends = true; }
  for (let pass = 0; pass < 2; pass++) {
    let best = 0, bnx = 0, bny = 0, brx = 0, bry = 0;
    const px = C[o + C_PX], py = C[o + C_PY], pz = C[o + C_PZ];
    // outline: front, back, half width, corner cuts along and across
    const O = d.out, oxF = O[0], oxR = O[1], oy = O[2];
    // Use the full corners too for island walls. Wheels and floor sample the ramps and deck.
    for (let k = 0; k < 12; k++) {
      const cut = k & 4, bx = (k & 2 ? oxR : oxF) + (cut ? (k & 2 ? O[3] : -O[3]) : 0), by = (k & 1 ? -1 : 1) * (oy - (cut || k > 7 ? 0 : O[4]));
      const rx = cb00 * bx + cb01 * by + cb02 * d.z0, ry = cb10 * bx + cb11 * by + cb12 * d.z0, cz = pz + cb20 * bx + cb21 * by + cb22 * d.z0;
      const x = px + rx, y = py + ry;
      if (ends && k < 8) { const f = faceDepth(tr, hint, px, py, pz, x, y, cz + FACE_STEP, cz + cb22 * (d.z1 - d.z0), 0); if (f > best) { best = f; bnx = FACE_N[0]; bny = FACE_N[1]; brx = rx; bry = ry; } }
      if (k < 8) for (let t = hint - 3; t <= hint + 3; t++) {
        const i = ((t % n) + n) % n, e = i * 12;
        if ((x - tr.px[i]) * tr.mx[i] + (y - tr.py[i]) * tr.my[i] < 0) continue;
        const j = (i + 1) % n; if ((x - tr.px[j]) * tr.mx[j] + (y - tr.py[j]) * tr.my[j] >= 0) continue;
        for (let s = 0; s < 2; s++) {
          if ((tr.gap[i] >> s & 1) && !lowerRail(tr, i)) continue; // no wall
          // left (s = 0) or right edge, normal onto the road
          const A = e + (s ? 3 : 0), B = e + (s ? 6 : 9), ex = q[B] - q[A], ey = q[B + 1] - q[A + 1], el = hypot(ex, ey);
          const nx = (s ? -ey : ey) / el, ny = (s ? ex : -ex) / el, out = -((x - q[A]) * nx + (y - q[A + 1]) * ny);
          if (out <= 0 || out > 4) continue;
          if (offRoad && (px - q[A]) * nx + (py - q[A + 1]) * ny < 0) continue;
          const uu = ((x - q[A]) * ex + (y - q[A + 1]) * ey) / (el * el), cu = (i * 2 + s) * 2; if (uu < tr.cut[cu] || uu > tr.cut[cu + 1]) continue; // wall cut
          const u = clamp(uu, 0, 1), top = railBase(tr, i, A, B, u) + wallHeight;
          const into = -(C[o + C_VX] * nx + C[o + C_VY] * ny);
          if (tall ? out > RAIL_FACE + max(0, into) / SIM_HZ || into >= climb || tyreZ > top : cz > top) continue; // it flew over, or its tyres mount the rail
          if (out > best) { best = out; bnx = nx; bny = ny; brx = rx; bry = ry; }
        }
      }
      // island sides stop the body like a wall, as high as the deck at that place
      for (let t = hint - 3; t <= hint + 3; t++) {
        const i = ((t % n) + n) % n, j = (i + 1) % n; if (!tr.islandDeck?.[i]) continue;
        const len = tr.dl[i], a = (x - tr.px[i]) * tr.dx[i] + (y - tr.py[i]) * tr.dy[i]; if (a < 0 || a >= len) continue;
        const grow = (tr.isl[j] - tr.isl[i]) / len, nl = hypot(1, grow), sd = trackSide(tr, i, x, y), sc = trackSide(tr, i, px, py);
        const sg = abs(sc) > .3 ? sign(sc) : sd < 0 ? -1 : 1, out = (mix(tr.isl[i], tr.isl[j], a / len) - sg * sd) / nl; if (out <= 0 || out > ISLE_DEEP) continue;
        const rise = min(1, tr.isl[(i + n - 1) % n] ? 1 : (a - ISLE_CORNER) / ISLE_RUN, tr.isl[(j + 1) % n] ? 1 : (len - a - ISLE_CORNER) / ISLE_RUN);
        if (cz > trackZ(tr, i, a / len) + min(TRACK_WALL * rise - ISLE_STEP, d.restZ + d.z0 + ISLE_LIFT)) continue;
        if (out > best) { best = out; bnx = (-tr.dx[i] * grow - tr.dy[i] * sg) / nl; bny = (-tr.dy[i] * grow + tr.dx[i] * sg) / nl; brx = rx; bry = ry; }
      }
    }

    if (ends) for (let w = 0; w < 4; w++) { // a wheel with its centre below the road's end
      const h = d.wz - C[o + C_SUSP + w], rx = cb00 * d.wx[w] + cb01 * d.wy[w] + cb02 * h, ry = cb10 * d.wx[w] + cb11 * d.wy[w] + cb12 * h, z = pz + cb20 * d.wx[w] + cb21 * d.wy[w] + cb22 * h;
      const f = faceDepth(tr, hint, px, py, pz, px + rx, py + ry, z, z + d.wheelR, d.wheelR); if (f > best) { best = f; bnx = FACE_N[0]; bny = FACE_N[1]; brx = rx; bry = ry; }
    }
    // inner wall corners against the body outline
    for (let t = hint - 3; t <= hint + 3; t++) {
      const i = ((t % n) + n) % n, e = i * 12, ep = ((i + n - 1) % n) * 12;
      for (let s = 0; s < 2; s++) {
        const A = e + (s ? 3 : 0), Ap = ep + (s ? 3 : 0), B = e + (s ? 6 : 9), cr = (q[A] - q[Ap]) * (q[B + 1] - q[A + 1]) - (q[A + 1] - q[Ap + 1]) * (q[B] - q[A]);
        if ((s ? -cr : cr) < 0.02 || (tr.gap[i] | tr.gap[(i + n - 1) % n]) >> s & 1) continue;        const dx = q[A] - px, dy = q[A + 1] - py, lx = dx * cb00 + dy * cb10, ly = dx * cb01 + dy * cb11;
        if (lx >= oxF || lx <= oxR || abs(ly) >= oy || (tall ? tyreZ : pz + cb22 * d.z0) > q[A + 2] + wallHeight) continue;
        if ((oxF - lx) / O[3] + (oy - abs(ly)) / O[4] < 1 || (lx - oxR) / O[3] + (oy - abs(ly)) / O[4] < 1) continue; // in a cut corner
        // push out along the corner's mean wall normal
        const e0x = q[A] - q[Ap], e0y = q[A + 1] - q[Ap + 1], l0 = hypot(e0x, e0y) || 1, e1x = q[B] - q[A], e1y = q[B + 1] - q[A + 1], l1 = hypot(e1x, e1y) || 1, sg = s ? -1 : 1;
        let wnx = sg * (e0y / l0 + e1y / l1), wny = -sg * (e0x / l0 + e1x / l1); const wl = hypot(wnx, wny) || 1; wnx /= wl; wny /= wl;
        if (offRoad && dx * wnx + dy * wny > 0) continue;
        if (tall && -(C[o + C_VX] * wnx + C[o + C_VY] * wny) >= climb) continue;
        const nlx = wnx * cb00 + wny * cb10, nly = wnx * cb01 + wny * cb11;
        const tx = nlx > 1e-6 ? (lx - oxR) / nlx : nlx < -1e-6 ? (oxF - lx) / -nlx : 99, ty = nly > 1e-6 ? (ly + oy) / nly : nly < -1e-6 ? (oy - ly) / -nly : 99, dep = min(tx, ty, 0.3);
        if (dep <= best) continue;
        best = dep; bnx = wnx; bny = wny; brx = dx; bry = dy;
      }
    }
    if (best <= 0) break;
    hit = true;
    C[o + C_PX] += bnx * best; C[o + C_PY] += bny * best;
    C[o + C_CLUTCH] = 0; // wall contact restores grip (rrr3d OnContact)
    // car side hit, for wear
    const nf = cb00 * bnx + cb10 * bny, nl = cb01 * bnx + cb11 * bny, zone = C_WEAR + (abs(nf) > abs(nl) ? (nf < 0 ? 0 : 1) : (nl < 0 ? 2 : 3));
    if (pass === 0) C[o + zone] = min(1, C[o + zone] + abs(cbVx * bny - cbVy * bnx) * SIM_DT * WALL_SCRAPE);
    // knock at centre-of-mass height, lever scaled by WALL_LEVER
    brx *= WALL_LEVER; bry *= WALL_LEVER;
    const vn = (cbVx - cbWz * bry) * bnx + (cbVy + cbWz * brx) * bny;
    if (vn < 0) {
      // Free a nose pinned against the wall at walking speed.
      const sp = hypot(cbVx, cbVy, cbVz);
      const slide = driving && nf < 0 ? clamp((7 - sp) / 4, 0, 1) * min(1, -nf * 3) : 0;
      if (pass === 0) {
        let turn = sign(brx * bny - bry * bnx) * WALL_TURN * min(1, -vn / 10);
        if (slide > 0) {
          // Prefer the nearer tangent, head-on follow steering or the course direction.
          const along = cb10 * bnx - cb00 * bny;
          const course = tr.dy[hint] * bnx - tr.dx[hint] * bny;
          const dir = abs(along) > .3 ? sign(along) : abs(steer) > 15 ? -sign(steer) :
            abs(course) > .5 ? sign(course) : (trackSide(tr, hint, px, py) < 0 ? -1 : 1) * sign(tr.dx[hint] * bnx + tr.dy[hint] * bny);
          // Fixed contacts: no sideways pull on the nose.
          const wallRate = d.steerPivot === 0 && abs(steer) > 15 ? 90 : 70;
          turn = mix(turn, -dir * wallRate * D2R * SIM_DT, slide);
        }
        const h = turn / 2, s = sin(h), c = cos(h), x = C[o + C_QX], y = C[o + C_QY], z = C[o + C_QZ], w = C[o + C_QW];
        C[o + C_QX] = c * x - s * y; C[o + C_QY] = c * y + s * x; C[o + C_QZ] = c * z + s * w; C[o + C_QW] = c * w - s * z; cbBasis(C, o);
      }
      worst = max(worst, -vn);
      if (-vn > 3) C[o + zone] = min(1, C[o + zone] + -vn * WALL_DENT);
      const J = -vn / cbEff(brx, bry, 0, bnx, bny, 0); // no bounce
      if (sp > WALL_FAST && -vn > WALL_HARD) { C[o + C_LIFE] = max(0, C[o + C_LIFE] - WALL_HURT); C[o + C_KNOCK] += WALL_HURT; }
      { // wall friction and grinding damage (own)
        const tx = -bny, ty = bnx, vt = cbVx * tx + cbVy * ty, dv = min(abs(vt), WALL_MU * (1 - slide) * J * cbIm) * sign(vt); cbVx -= tx * dv; cbVy -= ty * dv;
        if (pass === 0 && abs(vt) > 5) { const g = WALL_GRIND * abs(vt) * SIM_DT; C[o + C_LIFE] = max(0, C[o + C_LIFE] - g); C[o + C_KNOCK] += g; } }
      cbPush(bnx * J, bny * J, 0, brx, bry, 0);
      if (race.springBorders && sp > 16) {
        const tx0 = cbVx / sp, ty0 = cbVy / sp, tn = abs(tx0 * bnx + ty0 * bny);
        if (tn > 0.1 && (cb00 * bnx + cb10 * bny < 0.707 || cb00 * tx0 + cb10 * ty0 < -0.707)) {
          // spring border: half speed along the wall, 4..14 m/s off it
          let tx = -bny, ty = bnx; if (tx * cbVx + ty * cbVy < 0) { tx = -tx; ty = -ty; }
          const vN = clamp(abs(cbVx * bnx + cbVy * bny), 4, 14), vT = tn < 0.995 ? (tx * tx0 + ty * ty0) * sp * 0.5 : 0;
          cbVx = bnx * vN + tx * vT; cbVy = bny * vN + ty * vT; cbVz = 0;
        }
      }
    }
  }
  C[o + C_HIT] = worst;
  return hit;
}

// place a car on tile i at fraction c, `side` m left of centre
function carPlace(race, ci, i, c, side) {
  clearHeapContacts(race, ci);
  const C = race.cars, o = ci * CAR_N, d = race.desc[ci], tr = race.track, j = (i + 1) % tr.n;
  const x = mix(tr.px[i], tr.px[j], c) - tr.dy[i] * side, y = mix(tr.py[i], tr.py[j], c) + tr.dx[i] * side;
  let z = trackZ(tr, i, c), nx = 0, ny = 0, nz = 1;
  if (trackRay(tr, x, y, z + 20, 0, 0, -1, 40, i)) { z = z + 20 - TR_HIT[0]; nx = TR_HIT[1]; ny = TR_HIT[2]; nz = TR_HIT[3]; }
  // nose along the tile, roll and pitch from the surface
  let fx = tr.dx[i], fy = tr.dy[i], fz = -(fx * nx + fy * ny) / nz; const fl = hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
  const lz = nx * fy - ny * fx; // (n x f).z
  C[o + C_PX] = x + nx * d.restZ; C[o + C_PY] = y + ny * d.restZ; C[o + C_PZ] = z + nz * d.restZ;
  carSetEuler(C, o, clamp(atan2(lz, nz), -d.clampX, d.clampX), clamp(asin(clamp(-fz, -1, 1)), -d.clampY, d.clampY), atan2(fy, fx));
  for (let k = C_VX; k <= C_STEER; k++) C[o + k] = 0;
  C[o + C_GEAR] = -1; C[o + C_RPM] = d.idleRPM; C[o + C_FLAGS] = 3; C[o + C_SPRING] = 0; C[o + C_CLUTCH] = 0; C[o + C_HINT] = i; C[o + C_HIT] = 0; C[o + C_FROST] = 0;
  for (let w = 0; w < 4; w++) { C[o + C_SUSP + w] = d.restZ + d.wz - d.wheelR; C[o + C_SLIP + w] = 0; }
}
