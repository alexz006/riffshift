// Points table of the players' book.
export const TABLE = 100;
const nameOf = (p) => p.nick || 'Guest-' + (1000 + p.id * 7919 % 9000);
// top: the book's answer {list, me, above}. Returns rows [nick, points] and the asker's place from 1 (0: no points yet)
export function tableOf({ list, me, above }) {
  const all = list.map((p) => [nameOf(p), p.earned, p.id]).slice(0, TABLE), at = me ? all.findIndex((r) => r[2] === me.id) : -1;
  return { rows: all.map(([nick, points]) => [nick, points]), place: !me || !me.earned ? 0 : at >= 0 ? at + 1 : above + 1, ...(me && me.earned ? { mine: [nameOf(me), me.earned] } : {}) };
}
