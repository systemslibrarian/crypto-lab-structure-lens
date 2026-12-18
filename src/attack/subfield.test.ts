import { describe, expect, it } from 'vitest';
import { embed, equal, invertModQ, modq, mul } from '../ring/poly';
import { nextPrime } from '../ring/primes';
import { seededRandom, ternary } from '../ring/rand';
import {
  attackKeygen,
  keyMultiple,
  liftCandidate,
  normDownTimes,
  normDownTimesExact,
  runSubfieldAttack,
  subfieldLattice,
} from './subfield';

/**
 * The attack's tests, each re-deriving its claim by a route the attack code
 * does not use:
 *
 *  - the subfield lattice's rows are checked against the defining congruence
 *    h′·u ≡ v (mod q) with the ring's own multiplier;
 *  - the lift is fed the normed key itself, and the recovered pair is checked
 *    against the PUBLIC relation h·x ≡ y (mod q), computed from h alone;
 *  - the referee is fed pairs it must reject: a random ternary x that
 *    satisfies the public relation but is no multiple of f, and a genuine
 *    multiple whose y half has been corrupted by one unit;
 *  - the end-to-end attack must succeed at an overstretched q and fail at a
 *    moderate one, with the measured sizes explaining both verdicts.
 */

const N = 32;
const M = 8;
const R = 2; // log2(N/M): two norm-downs take R_32 into R_8
const Q60 = nextPrime(1n << 60n); // overstretched for these sizes
const Q12 = nextPrime(1n << 12n); // moderate: the normed key is not short here

/** The monomial x^i as a length-n coefficient list. */
const oneAt = (n: number, i: number): bigint[] => Array.from({ length: n }, (_, t) => (t === i ? 1n : 0n));

describe('the subfield lattice', () => {
  it('every basis row satisfies the subfield relation h′·u ≡ v (mod q)', () => {
    const key = attackKeygen(N, Q60, seededRandom('subfield-lattice'));
    const hp = normDownTimes(key.h, R, Q60);
    const rows = subfieldLattice(hp, Q60);
    expect(rows).toHaveLength(2 * M);
    for (const row of rows) {
      const u = row.slice(0, M);
      const v = row.slice(M);
      expect(equal(modq(mul(hp, u), Q60), modq(v, Q60)), `the row (${u.join(',')} | ${v.join(',')})`).toBe(true);
    }
    // Shape: the first m rows are (x^i, x^i·h′), the last m are (0, q·x^i).
    for (let i = 0; i < M; i++) {
      expect(rows[i]!.slice(0, M)).toEqual(oneAt(M, i));
      expect(rows[M + i]!.slice(M)).toEqual(oneAt(M, i).map((c) => c * Q60));
    }
  });
});

describe('the lift', () => {
  it('returns the key multiple when fed the normed key, and the public relation survives it', () => {
    const key = attackKeygen(N, Q60, seededRandom('subfield-lift'));
    const hp = normDownTimes(key.h, R, Q60);
    const hpLiftInv = invertModQ(embed(hp, N / M), Q60);
    expect(hpLiftInv).not.toBeNull();
    const fp = normDownTimesExact(key.f, R);
    const gp = normDownTimesExact(key.g, R);
    const { x, y } = liftCandidate(hpLiftInv!, key.h, Q60, N / M, fp, gp);
    // x is the canonical inclusion of the normed key: nothing happened to it.
    expect(equal(x, embed(fp, N / M))).toBe(true);
    // The referee accepts the lifted pair as a multiple of the true key.
    const rel = keyMultiple(x, key.f, key.g, y, Q60);
    expect(rel).not.toBeNull();
    expect(rel!.b === 1n || rel!.b === 2n).toBe(true);
    // Re-derived from the public key alone: h·x ≡ y (mod q).
    expect(equal(modq(mul(key.h, x), Q60), modq(y, Q60))).toBe(true);
  });
});

describe('the referee', () => {
  it('rejects a pair that is no multiple of the key, and one whose y half is corrupted', () => {
    const key = attackKeygen(N, Q60, seededRandom('subfield-referee'));
    const rng = seededRandom('subfield-referee-x');
    // A random ternary x with y = h·x mod q: it satisfies the PUBLIC relation
    // but x is no multiple of f, and the referee must say so.
    for (let t = 0; t < 20; t++) {
      const x = ternary(N, rng);
      const y = modq(mul(key.h, x), Q60);
      expect(keyMultiple(x, key.f, key.g, y, Q60), `random ternary x, draw ${t}`).toBeNull();
    }
    // A genuine multiple of the key, whose y half has been moved by one unit.
    const hp = normDownTimes(key.h, R, Q60);
    const hpLiftInv = invertModQ(embed(hp, N / M), Q60)!;
    const fp = normDownTimesExact(key.f, R);
    const gp = normDownTimesExact(key.g, R);
    const { x, y } = liftCandidate(hpLiftInv, key.h, Q60, N / M, fp, gp);
    expect(keyMultiple(x, key.f, key.g, y, Q60), 'the uncorrupted pair is accepted').not.toBeNull();
    const corrupted = [...y];
    corrupted[0]! += 1n;
    expect(keyMultiple(x, key.f, key.g, corrupted, Q60), 'the corrupted pair is rejected').toBeNull();
  });
});

describe('the attack, end to end', () => {
  it('recovers a key multiple at an overstretched q, and the public relation holds for the pair', async () => {
    const key = attackKeygen(N, Q60, seededRandom('subfield-e2e'));
    const out = await runSubfieldAttack(key, M);
    expect(out.ok).toBe(true);
    expect(out.why).toBe('key multiple recovered');
    expect(out.idx).not.toBeNull();
    expect(out.m).toBe(M);
    expect(out.dim).toBe(2 * M);
    expect(out.r).toBe(R);
    // The referee's checks are internal; re-derive the public one from h,
    // a route the attack never uses for its verdict.
    expect(equal(modq(mul(key.h, out.x!), Q60), modq(out.y!, Q60))).toBe(true);
    // The relation is a small-denominator multiple of the key.
    expect(out.relation!.b === 1n || out.relation!.b === 2n).toBe(true);
    // And the sizes say why it worked: the normed key is unusually short.
    expect(out.log2NormedKey).toBeLessThan(out.log2Heuristic);
  });

  it('fails at a moderate q, judges every candidate, and says why', async () => {
    const key = attackKeygen(N, Q12, seededRandom('subfield-e2e-moderate'));
    const out = await runSubfieldAttack(key, M);
    expect(out.ok).toBe(false);
    expect(out.why).toBe('no candidate is a multiple of the key');
    expect(out.candidatesChecked).toBe(2 * M);
    // The sizes say why it failed: the normed key is NOT unusually short —
    // it is longer than a random vector of the same lattice.
    expect(out.log2NormedKey).toBeGreaterThan(out.log2Heuristic);
  });
});
