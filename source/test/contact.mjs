// Car contact for the tests (carsHit rule): both alive and 1.2 m or less apart in height.
export const TOUCH = 0.5;
// Gap between two bodies seen from above, m. Below zero they overlap, 1e9: no contact possible.
export function bodyGap(S, race, A, i, j) {
  const p = i * S.CAR_N, q = j * S.CAR_N;
  if (A[p + S.C_DEAD] > 0 || A[q + S.C_DEAD] > 0 || Math.abs(A[p + S.C_PZ] - A[q + S.C_PZ]) > 1.2) return 1e9;
  const P = S.contactParts(A, p, race.desc[i].type), Q = S.contactParts(A, q, race.desc[j].type);
  const dx = A[q + S.C_PX] - A[p + S.C_PX], dy = A[q + S.C_PY] - A[p + S.C_PY];
  let gap = Infinity;
  for (const a of P.parts) for (const b of Q.parts) gap = Math.min(gap, S.partGap(a, b, dx, dy));
  return gap;
}
// Car i has another body within TOUCH.
export function touching(S, race, A, i) { for (let j = 0; j < race.n; j++) if (j !== i && bodyGap(S, race, A, i, j) < TOUCH) return true; return false; }
