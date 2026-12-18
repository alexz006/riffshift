// Stand-in players' book: new player per connection unless it brings a cookie, see as().
import { COOKIE } from '../../server/me.mjs';
export function riders() {
  const known = new Map(); let ids = 0;
  const make = () => ({ id: ++ids, device: ids, earned: 0, coded: 0 });
  return { known, enter: (key) => { if (!key) return make(); if (!known.has(key)) known.set(key, make()); return { ...known.get(key) }; },
    add(id, points) { for (const p of known.values()) if (p.id === id) return p.earned += points; return points; }, nick() {} };
}
export const as = (key) => ({ headers: { Cookie: `${COOKIE}=${key}` } });
