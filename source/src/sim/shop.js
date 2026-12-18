// Shop cars by rrr3d id: price, parts by level, charges. Level I and gun damage are filled in from CAR_TYPES below.
const SHOP = {
  marauder: { cost: 18000, engine: [, 1150, 1500], truba: [100, 150, 200], lat: [, 2.5, 3], far: [, 2, 2.5], armor: [, 65, 95], gun: [2750, 4, 28], mine: 4000, boost: 4000 },
  dirtdevil: { cost: 20000, engine: [, 1150, 1500], truba: [100, 150, 200], lat: [, 2.5, 3], far: [, 2, 2.5], armor: [, 67, 100], gun: [9000, 1, 7], mine: 4000, boost: 4000 },
  manticora: { cost: 85000, engine: [, 1600, 1900], truba: [100, 200, 300], lat: [, 2.75, 3.25], far: [, 2.25, 2.75], armor: [, 80, 105], gun: [10000, 1, 7], mine: 9000, boost: 14000 },
  airblade: { cost: 90000, engine: [, 1300, 1600], truba: [100, 200, 300], lat: [, 2.75, 3.25], far: [, 2.25, 2.75], armor: [, 85, 110], gun: [10000, 1, 7], mine: 9000, boost: 14000 },
  guseniza: { cost: 120000, engine: [, 1550, 1800], truba: [100, 150, 200], lat: [, 5.75, 6], far: [, 2.6, 3], armor: [, 105, 120], gun: [15000, 1, 7], mine: 15000, boost: 14000 },
  // Monster X's workshop torque scaled to normalized four-wheel drive.
  monstertruck: { cost: 150000, start: 1, engine: [, 2000, 2300], truba: [250, 325, 400], lat: [, 3.5, 4], far: [, 1.25, 1.5], armor: [, 120, 140], torqueScale: 5, gun: [17000, 1, 7], mine: 15000, boost: 14000 },
  devildriver: { cost: 165000, start: 2, engine: [, 950, 1050], truba: null, lat: [, 3.5, 4], far: [, 3, 3.5], armor: [, 125, 150], gun: [18000, 1, 7], mine: 18000, boost: 14000 },
  podushka: { cost: 135000, engine: [, 1150, 1350], truba: null, lat: [, 6.25, 6.5], far: [, 2.5, 3], armor: [, 100, 115], gun: [11000, 1, 7], mine: 18000, boost: 14000 },
};
SHOP.xCar = { ...SHOP.podushka };
for (const c of CAR_TYPES) {
  if (!SHOP[c.id]) continue;
  const s = SHOP[c.id], d = { ...CAR_BASE, ...c.d }, g = d.gun;
  s.free = c.slots; s.dmg = g.hit ?? g.hurt * (g.look === 4 ? 1 : g.at.length);
  s.engine[0] = d.maxTorque - (s.truba ? s.truba[0] : 0); s.lon = d.longTire[1]; s.slip = [d.latTire[0], d.latTire[2]];
  s.lat[0] = d.latTire[1]; s.far[0] = d.latTire[3]; s.armor[0] = d.life;
}
const shopOf = (type) => SHOP[CAR_TYPES[type].id];
const TYRE_SPRING = [2, 5, 8]; // load limit by tyre level for wheeled cars
const CHARGE_MAX = 7;
// Hover vehicles: speed and grip from the hover engine.
function campDesc(type, up, ch, driver) {
  const s = shopOf(type), b = Object.assign({}, CAR_BASE, CAR_TYPES[type].d), wl = s.truba ? up.w : up.e;
  return { type, driver, life: s.armor[up.a], maxTorque: s.engine[up.e] + (s.truba ? s.truba[up.t] : 0), latTire: [s.slip[0], s.lat[wl], s.slip[1], s.far[wl]],
    drag: b.drag * (TYRE_V[0] / TYRE_V[wl]) ** 2, tireSpring: b.tireSpring ? TYRE_SPRING[wl] : 0, mines: ch.mine, nitro: ch.boost,
    extras: ch.extras?.slice(0, s.free), module: ch.module, gun: Object.assign({}, b.gun, { n: ch.gun, step: s.gun[1] }) };
}
// Network race cars: every part at level III and all charges, the Stallion unchanged.
const netDesc = (type) => {
  const s = shopOf(type);
  return s ? campDesc(type, { e: 2, a: 2, w: 2, t: 2 }, { gun: s.gun[2], mine: CHARGE_MAX, boost: CHARGE_MAX }) : { type };
};
