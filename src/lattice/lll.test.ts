import { describe, expect, it } from 'vitest';
import { IntLLL, lllReduce } from './lll';

/**
 * The integer LLL is verified by routes that share no arithmetic with the
 * engine:
 *
 *  1. A planted shortest vector — a row of the input, but not the first one —
 *     must come out as the first row of the reduced basis.
 *  2. The engine's derived state (the Gram determinants D, the scaled
 *     coefficients lam = μ·D and the scaled orthogonal vectors B) is checked
 *     against a from-scratch rational Gram–Schmidt over exact BigInt
 *     fractions, together with the two properties that define a reduced
 *     basis — |μ| ≤ 1/2 and the Lovász condition at δ = 99/100 — and the
 *     invariant that reduction preserves the lattice, via a determinant
 *     computed here by fraction Gauss elimination.
 */

/** An exact fraction [numerator, denominator]: denominator > 0, gcd(|num|, den) = 1. */
type Frac = readonly [numerator: bigint, denominator: bigint];

function frac(num: bigint, den: bigint): Frac {
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  let a = num < 0n ? -num : num;
  let b = den;
  while (b !== 0n) {
    const t = a % b;
    a = b;
    b = t;
  }
  const g = a === 0n ? 1n : a;
  return [num / g, den / g];
}

const fAdd = (x: Frac, y: Frac): Frac => frac(x[0] * y[1] + y[0] * x[1], x[1] * y[1]);
const fSub = (x: Frac, y: Frac): Frac => frac(x[0] * y[1] - y[0] * x[1], x[1] * y[1]);
const fMul = (x: Frac, y: Frac): Frac => frac(x[0] * y[0], x[1] * y[1]);
const fDiv = (x: Frac, y: Frac): Frac => frac(x[0] * y[1], x[1] * y[0]);
/** Equality without normalising: a·d = c·b. */
const fEquiv = (x: Frac, y: Frac): boolean => x[0] * y[1] === y[0] * x[1];

/** ⟨a, b⟩ for fraction vectors. */
const dotF = (a: readonly Frac[], b: readonly Frac[]): Frac => {
  let s: Frac = [0n, 1n];
  for (let i = 0; i < a.length; i++) s = fAdd(s, fMul(a[i]!, b[i]!));
  return s;
};

/** An integer vector seen as a fraction vector, for dotting against b*. */
const asFrac = (a: readonly bigint[]): Frac[] => a.map((v): Frac => [v, 1n]);

/**
 * From-scratch rational Gram–Schmidt: the orthogonal vectors b*ᵢ as exact
 * fractions, μᵢⱼ = ⟨bᵢ, b*ⱼ⟩ / ‖b*ⱼ‖², and the Gram determinants
 * D[j] = ∏_{i≤j} ‖b*ᵢ‖² — integers, being determinants of Gram matrices.
 */
function rationalGS(rows: readonly (readonly bigint[])[]): { mu: Frac[][]; bstar: Frac[][]; D: bigint[] } {
  const d = rows.length;
  const mu: Frac[][] = [];
  const bstar: Frac[][] = [];
  const D: bigint[] = [];
  for (let i = 0; i < d; i++) {
    const muRow: Frac[] = [];
    let orth = rows[i]!.map((v): Frac => [v, 1n]);
    for (let j = 0; j < i; j++) {
      const bs = bstar[j]!;
      const m = fDiv(dotF(asFrac(rows[i]!), bs), dotF(bs, bs));
      muRow.push(m);
      orth = orth.map((f, k) => fSub(f, fMul(m, bs[k]!)));
    }
    mu.push(muRow);
    bstar.push(orth);
    const prev: Frac = i === 0 ? [1n, 1n] : [D[i - 1]!, 1n];
    const dj = fMul(prev, dotF(orth, orth));
    if (dj[1] !== 1n) throw new Error('rationalGS: a Gram determinant came out non-integral');
    D.push(dj[0]);
  }
  return { mu, bstar, D };
}

/** |det| by Gaussian elimination over exact fractions, independent of the engine. */
function absDet(rows: readonly (readonly bigint[])[]): bigint {
  const m = rows.map((r) => r.map((c): Frac => [c, 1n]));
  const n = m.length;
  let det: Frac = [1n, 1n];
  for (let k = 0; k < n; k++) {
    let piv = k;
    while (piv < n && m[piv]![k]![0] === 0n) piv++;
    if (piv === n) return 0n;
    if (piv !== k) {
      const t = m[k]!;
      m[k] = m[piv]!;
      m[piv] = t;
    }
    det = fMul(det, m[k]![k]!);
    const inv = fDiv([1n, 1n], m[k]![k]!);
    for (let i = k + 1; i < n; i++) {
      const f = fMul(m[i]![k]!, inv);
      for (let j = k; j < n; j++) m[i]![j] = fSub(m[i]![j]!, fMul(f, m[k]![j]!));
    }
  }
  return det[0] < 0n ? -det[0] : det[0];
}

describe('the integer LLL', () => {
  it('finds the planted shortest vector, which is not the first row of the input', () => {
    // The lattice spanned by 100·e₂, 100·e₃ and the planted (1, 2, 3): the
    // shortest vector in it is the planted one (norm² 14), but it arrives last.
    const basis = [
      [0n, 0n, 100n],
      [0n, 100n, 0n],
      [1n, 2n, 3n],
    ];
    const { basis: reduced, swaps } = lllReduce(basis);
    // Reduction actually happened: rows were exchanged.
    expect(swaps).toBeGreaterThan(0);
    // The first row is the planted vector, up to sign, and nothing longer.
    const first = reduced[0]!;
    expect(first[0]! * first[0]! + first[1]! * first[1]! + first[2]! * first[2]!).toBe(14n);
    expect(first.map((c) => (c < 0n ? -c : c))).toEqual([1n, 2n, 3n]);
  });

  it('keeps the Gram determinants, the μ·D coefficients and the lattice itself consistent', () => {
    // Three bases, each forcing swaps, so the swap update is on the path. The
    // first is the planted basis; the other two have no special shape.
    const bases = [
      [
        [0n, 0n, 100n],
        [0n, 100n, 0n],
        [1n, 2n, 3n],
      ],
      [
        [5n, 3n, 8n],
        [2n, 7n, 1n],
        [4n, 1n, 9n],
      ],
      [
        [7n, 1n, 3n, 2n],
        [1n, 9n, 2n, 8n],
        [3n, 2n, 8n, 1n],
        [2n, 8n, 1n, 7n],
      ],
    ];
    for (const basis of bases) {
      const engine = new IntLLL(basis);
      engine.run();
      expect(engine.swaps, 'the basis must have forced at least one swap').toBeGreaterThan(0);
      const { b, D, lam, B } = engine.snapshot();
      const d = basis.length;
      const rg = rationalGS(b);
      // The engine's Gram determinants are the from-scratch rational ones.
      for (let j = 0; j < d; j++) expect(D[j], `D[${j}]`).toBe(rg.D[j]);
      // lam[i][j] = μ[i][j]·D[j], exactly.
      for (let i = 0; i < d; i++) {
        for (let j = 0; j < i; j++) {
          const m = fMul(rg.mu[i]![j]!, [D[j]!, 1n]);
          expect(fEquiv([lam[i]![j]!, 1n], m), `lam[${i}][${j}] = μ·D`).toBe(true);
        }
      }
      // Size-reduced: |μ| ≤ 1/2, i.e. 2·|lam[i][j]| ≤ D[j].
      for (let i = 0; i < d; i++) {
        for (let j = 0; j < i; j++) {
          const l = lam[i]![j]!;
          expect(2n * (l < 0n ? -l : l) <= D[j]!, `|μ[${i}][${j}]| ≤ 1/2`).toBe(true);
        }
      }
      // The Lovász condition at δ = 99/100 holds at every position.
      for (let k = 1; k < d; k++) {
        const dm2 = k >= 2 ? D[k - 2]! : 1n;
        const lhs = dm2 * D[k]! + lam[k]![k - 1]! ** 2n;
        expect(100n * lhs >= 99n * D[k - 1]! ** 2n, `Lovász at position ${k}`).toBe(true);
      }
      // The scaled orthogonal vectors are D[j−1]·b*ⱼ.
      for (let j = 0; j < d; j++) {
        const prev = j === 0 ? 1n : D[j - 1]!;
        for (let t = 0; t < b[0]!.length; t++) {
          expect(fEquiv([B[j]![t]!, 1n], fMul(rg.bstar[j]![t]!, [prev, 1n])), `B[${j}][${t}] = D·b*`).toBe(true);
        }
      }
      // And it is the same lattice: |det| is unchanged.
      expect(absDet(basis)).toBe(absDet(b));
    }
  });
});
