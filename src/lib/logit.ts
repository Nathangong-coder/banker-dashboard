/**
 * A small logistic model with shrinkage: how much each trait of an email (its bank type, the hour…) moves the chance of a
 * yes, with the others held still. `pull` = about how many emails' worth of doubt each trait starts with, so a trait seen
 * twice stays near the average. Used by lib/tieCompare.ts and lib/compare.ts. Pure.
 */
export interface Fit {
  of: number;
  /** The weight of a trait (0 = never seen). */
  weight: (trait: string) => number;
  chance: (traits: string[]) => number;
}

/** Solves A x = b (small, symmetric, positive definite here). */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k;
    [m[i], m[p]] = [m[p], m[i]];
    for (let k = i + 1; k < n; k++) {
      const f = m[k][i] / m[i][i];
      for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (m[i][n] - x.reduce((a, v, j) => (j > i ? a + m[i][j] * v : a), 0)) / m[i][i];
  return x;
}

export function fitLogit(list: { yes: boolean; traits: string[] }[], pull: (trait: string) => number): Fit {
  const names = [...new Set(list.flatMap((x) => x.traits))];
  const at = new Map(names.map((n, i) => [n, i + 1]));
  const pulls = [0.25, ...names.map(pull)];
  const d = names.length + 1;
  const cols = (k: string[]) => [0, ...k.flatMap((n) => at.get(n) ?? [])];
  const data = list.map((x) => ({ y: x.yes ? 1 : 0, c: cols(x.traits) }));
  // Half a yes and half a no on top, so 0% or 100% stays finite.
  const mean = (data.reduce((a, x) => a + x.y, 0) + 0.5) / (data.length + 1);
  const w = new Array<number>(d).fill(0);
  const base = (w[0] = Math.log(mean / (1 - mean)));
  const p = (c: number[]) => 1 / (1 + Math.exp(-c.reduce((a, i) => a + w[i], 0)));
  for (let step = 0; step < 15; step++) {
    const H = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => (i === j ? pulls[i] : 0)));
    const g = w.map((v, i) => -pulls[i] * (i ? v : v - base));
    for (const x of data) {
      const q = p(x.c);
      for (const i of x.c) {
        g[i] += x.y - q;
        for (const j of x.c) H[i][j] += q * (1 - q);
      }
    }
    const move = solve(H, g);
    move.forEach((v, i) => (w[i] += Math.max(-2, Math.min(2, v))));
    if (move.every((v) => Math.abs(v) < 1e-6)) break;
  }
  return { of: list.length, weight: (n) => (at.has(n) ? w[at.get(n)!] : 0), chance: (k) => p(cols(k)) };
}
