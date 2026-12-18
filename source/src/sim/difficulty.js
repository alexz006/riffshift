// Shared by the offline menus, browser simulation and Node server.
// Numeric preset IDs are stored in saves, keep their order.
const DEFAULT_LEVEL = 1;
const BOT_NEAR = 20, BOT_FAR = 200; // metres of race progress, linear between endpoints
// Behind/ahead add to or subtract from base bot torque, all relative to stock torque.
const DIFFICULTY = Object.freeze([
  { name: 'Rookie',  armour: 2,   baseTorque: 0.70,  behind: 0.05,  ahead: 0.30, corner: 0.60 },
  { name: 'Veteran', armour: 1.5, baseTorque: 0.775, behind: 0.25,  ahead: 0.20, corner: 0.725 },
  { name: 'Warrior', armour: 1,   baseTorque: 0.85,  behind: 0.45,  ahead: 0.10, corner: 0.85 }
].map(Object.freeze));
const validLevel = (id) => Number.isInteger(id) && id >= 0 && id < DIFFICULTY.length;
const localLevel = (id) => validLevel(id) ? id : DEFAULT_LEVEL;
