/**
 * A toy NTRU key over Z[x]/(x^n + 1), and the two structural facts the lab
 * shows about it. Nothing here attacks a key: every function below either
 * builds a key or measures one the page generated itself.
 *
 *  1. ROTATIONS. If h·f = g (mod q) then h·(x^i·f) = x^i·g (mod q) for every
 *     i, because multiplication by x commutes. So one key brings 2n signed
 *     rotations, all the same length — n of them linearly independent. They
 *     span a sublattice of unusually small volume inside the NTRU lattice
 *     (Kirchner–Fouque, EUROCRYPT 2017, §2, Lattice Analysis: "all the shifts form a sublattice
 *     with small volume").
 *
 *  2. NORMING DOWN. The relative norm N(a) = a(x)·a(−x) maps the ring of
 *     degree n onto the subring of degree n/2 (Albrecht–Bai–Ducas, CRYPTO
 *     2016, §3.1). Applied to the key it halves the dimension of the
 *     problem, and roughly squares the key's size. The lab measures that
 *     growth on its own key; it does not run lattice reduction.
 */
import { center, equal, invertModQ, isZero, log2Norm, mul, mulMod, normDown, rotate, type Poly } from '../ring/poly';
import { ternary, type RandomSource } from '../ring/rand';

export interface ToyKey {
  readonly n: number;
  readonly q: bigint;
  readonly f: Poly;
  readonly g: Poly;
  readonly h: Poly;
}

export function toyKeygen(n: number, q: bigint, rng: RandomSource): ToyKey {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const f = ternary(n, rng);
    const g = ternary(n, rng);
    if (isZero(g)) continue;
    const fi = invertModQ(f, q);
    if (!fi) continue;
    return { n, q, f, g, h: mulMod(g, fi, q) };
  }
  throw new Error('toyKeygen: no invertible f in 1000 attempts');
}

/** h·a mod q, centred, compared with b: the key relation for the pair (a, b). */
export function relationHolds(h: readonly bigint[], q: bigint, a: readonly bigint[], b: readonly bigint[]): boolean {
  return equal(center(mul(h, a), q), b);
}

export interface RotationCheck {
  readonly i: number;
  readonly fi: Poly;
  readonly gi: Poly;
  /** h·(x^i f) mod q, centred: computed from h, not from g. */
  readonly lhs: Poly;
  readonly relation: boolean;
  readonly log2Length: number;
  readonly isOriginal: boolean;
}

export function rotationCheck(key: ToyKey, i: number): RotationCheck {
  const fi = rotate(key.f, i);
  const gi = rotate(key.g, i);
  const lhs = center(mul(key.h, fi), key.q);
  return {
    i,
    fi,
    gi,
    lhs,
    relation: equal(lhs, gi),
    log2Length: log2Norm(fi, gi),
    isOriginal: equal(fi, key.f) && equal(gi, key.g),
  };
}

export function log2q(q: bigint): number {
  const bits = q.toString(2).length;
  const shift = Math.max(0, bits - 53);
  return Math.log2(Number(q >> BigInt(shift))) + shift;
}

/**
 * The Gaussian heuristic for a lattice of dimension 2m and determinant q^m:
 * its shortest vectors are expected near √(2m / 2πe)·√q. A vector far below
 * that is "unusually short", which is what makes it findable.
 */
export function log2GaussianHeuristic(m: number, q: bigint): number {
  return 0.5 * Math.log2((2 * m) / (2 * Math.PI * Math.E)) + 0.5 * log2q(q);
}

export interface NormStep {
  /** Number of norm-downs applied. */
  readonly r: number;
  /** Ring degree after r steps, and the NTRU lattice dimension 2m. */
  readonly m: number;
  readonly dim: number;
  /** log2 ‖(N^r f, N^r g)‖, measured on the page's key. */
  readonly log2Key: number;
  /** log2 of the largest coefficient of N^r f. */
  readonly log2MaxCoeff: number;
}

/**
 * Norm the key's two halves down r = 0, 1, …, steps times and record the
 * degree and the size at each step. Uses the SECRET key only: this is the
 * referee's measurement of how big the normed-down key becomes.
 */
export function normLadder(key: ToyKey, steps: number): NormStep[] {
  const out: NormStep[] = [];
  let f: Poly = key.f.slice();
  let g: Poly = key.g.slice();
  for (let r = 0; r <= steps; r++) {
    const m = f.length;
    let max = 0n;
    for (const c of f) {
      const a = c < 0n ? -c : c;
      if (a > max) max = a;
    }
    out.push({ r, m, dim: 2 * m, log2Key: log2Norm(f, g), log2MaxCoeff: max === 0n ? 0 : Math.log2(Number(max)) });
    if (r < steps) {
      f = normDown(f);
      g = normDown(g);
    }
  }
  return out;
}

/**
 * The smallest log2 q at which the normed-down key is shorter than the
 * Gaussian heuristic of its own lattice: ‖key′‖ < √(2m/2πe)·√q. Below that
 * q the key is not even unusually short there. A necessary condition only,
 * and a heuristic one; it says nothing about the cost of finding the key.
 */
export function log2qWhereKeyStandsOut(step: NormStep): number {
  return 2 * (step.log2Key - 0.5 * Math.log2((2 * step.m) / (2 * Math.PI * Math.E)));
}
