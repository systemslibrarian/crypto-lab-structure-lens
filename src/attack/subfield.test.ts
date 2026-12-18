import { describe, expect, it } from 'vitest';
import { add, center, embed, equal, invertModQ, maxAbs, modq, mul, rotate } from '../ring/poly';
import { nextPrime } from '../ring/primes';
import { seededRandom, ternary } from '../ring/rand';
import {
  OVERSTRETCHED_Q,
  attackKeygen,
  isqrt,
  keyMultiple,
  liftCandidate,
  normDownTimes,
  normDownTimesExact,
  publicRescale,
  rationalReconstruct,
  runSubfieldAttack,
  shortBound,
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
 *    satisfies the public relation but is no multiple of f, a short pair that
 *    is not on the key's line, and a genuine multiple whose Y half has been
 *    corrupted by one unit — and a rotation of the key it must accept;
 *  - rational reconstruction is checked against fractions built by hand;
 *  - the end-to-end attack must succeed at an overstretched q and fail at a
 *    q too small for its depth, with the measured sizes explaining both
 *    verdicts;
 *  - two keys from a 150-run stress test at the page's own parameters, whose
 *    normed halves share a prime factor (ABD Theorem 2's coprimality
 *    hypothesis fails), must still be recovered — by the public rescale.
 */

const N = 32;
const M = 8;
const R = 2; // log2(N/M): two norm-downs take R_32 into R_8
const Q60 = nextPrime(1n << 60n); // overstretched for these sizes
const Q12 = nextPrime(1n << 12n); // too small for two norm-downs: the normed key is not short here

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
    // The normed key is an INTEGRAL multiple, so the public rescale is 1 ...
    const scaled = publicRescale(x, y, Q60);
    expect(scaled).not.toBeNull();
    expect(scaled!.d).toBe(1n);
    // ... and the referee accepts it with multiplier ∏_{σ≠id} σ(f), denominator 1.
    const rel = keyMultiple(scaled!.X, scaled!.Y, key.f, key.g, Q60);
    expect(rel).not.toBeNull();
    expect(rel!.b).toBe(1n);
    // Re-derived from the public key alone: h·x ≡ y (mod q).
    expect(equal(modq(mul(key.h, x), Q60), modq(y, Q60))).toBe(true);
  });
});

describe('the referee', () => {
  it('rejects a pair that is no multiple of the key, and one whose y half is corrupted', () => {
    const key = attackKeygen(N, Q60, seededRandom('subfield-referee'));
    const rng = seededRandom('subfield-referee-x');
    for (let t = 0; t < 20; t++) {
      // A random ternary x with y = h·x mod q: it satisfies the PUBLIC relation
      // but x is no multiple of f, and the referee must say so.
      const x = ternary(N, rng);
      const y = center(mul(key.h, x), Q60);
      expect(keyMultiple(x, y, key.f, key.g, Q60), `random ternary x, draw ${t}`).toBeNull();
      // A pair short in BOTH halves that is not on the key's line: only the
      // algebra can reject it, not the shortness rule.
      const yShort = ternary(N, rng);
      expect(keyMultiple(x, yShort, key.f, key.g, Q60), `short pair off the line, draw ${t}`).toBeNull();
    }
    // A genuine multiple of the key, whose Y half has been moved by one unit.
    const hp = normDownTimes(key.h, R, Q60);
    const hpLiftInv = invertModQ(embed(hp, N / M), Q60)!;
    const fp = normDownTimesExact(key.f, R);
    const gp = normDownTimesExact(key.g, R);
    const { x, y } = liftCandidate(hpLiftInv, key.h, Q60, N / M, fp, gp);
    const { X, Y } = publicRescale(x, y, Q60)!;
    expect(keyMultiple(X, Y, key.f, key.g, Q60), 'the uncorrupted pair is accepted').not.toBeNull();
    const corrupted = [...Y];
    corrupted[0]! += 1n;
    expect(keyMultiple(X, corrupted, key.f, key.g, Q60), 'the corrupted pair is rejected').toBeNull();
    // Right in the X half alone is not enough: (f, g + 1) is rejected.
    const gPlus = add(key.g, [1n, ...Array.from({ length: N - 1 }, () => 0n)]);
    expect(keyMultiple(key.f, gPlus, key.f, key.g, Q60), '(f, g + 1)').toBeNull();
  });

  it('accepts every rotation of the key, with multiplier x^i and denominator 1', () => {
    const key = attackKeygen(N, Q60, seededRandom('subfield-referee-rot'));
    for (const i of [0, 1, 7, N - 1, N + 3]) {
      const rel = keyMultiple(rotate(key.f, i), rotate(key.g, i), key.f, key.g, Q60);
      expect(rel, `rotation ${i}`).not.toBeNull();
      expect(rel!.b).toBe(1n);
      expect(equal(rel!.aNum, rotate([1n, ...Array.from({ length: N - 1 }, () => 0n)], i))).toBe(true);
    }
  });
});

describe('the public rescale', () => {
  it('rational reconstruction recovers hand-built fractions s/t mod q, in lowest terms', () => {
    const q = OVERSTRETCHED_Q;
    const bound = shortBound(q);
    expect(bound * bound <= q / 2n && (bound + 1n) * (bound + 1n) > q / 2n).toBe(true);
    for (const [s, t] of [[0n, 1n], [1n, 1n], [-5n, 1n], [123456789n, 257n], [-(1n << 50n), 7681n], [6n, 514n]] as const) {
      const a = (((s * invertModQ([t], q)![0]!) % q) + q) % q;
      const got = rationalReconstruct(a, q, bound);
      expect(got, `${s}/${t}`).not.toBeNull();
      // Compared as fractions: s·t' = s'·t, with t' > 0 in lowest terms.
      expect(got!.s * t).toBe(s * got!.t);
      expect(got!.t > 0n).toBe(true);
    }
    // 6/514 reduces to 3/257.
    const a = (6n * invertModQ([514n], q)![0]!) % q;
    expect(rationalReconstruct(a, q, bound)).toEqual({ s: 3n, t: 257n });
  });

  it('isqrt is the floor square root', () => {
    for (const v of [0n, 1n, 2n, 3n, 4n, 15n, 16n, 17n, (1n << 127n) - 80n, OVERSTRETCHED_Q]) {
      const r = isqrt(v);
      expect(r * r <= v && (r + 1n) * (r + 1n) > v, String(v)).toBe(true);
    }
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
    expect(equal(modq(mul(key.h, out.X!), Q60), modq(out.Y!, Q60))).toBe(true);
    // And the pair is short in both halves.
    expect(maxAbs(out.X!) < shortBound(Q60) && maxAbs(out.Y!) < shortBound(Q60)).toBe(true);
    // The relation is a small-denominator multiple of the key.
    expect(out.relation!.b === 1n || out.relation!.b === 2n).toBe(true);
    // The attacker's own pick, made without the secret, is the accepted row.
    expect(out.attackerRow).toBe(out.idx);
    // And the sizes say why it worked: the normed key is unusually short.
    expect(out.log2NormedKey).toBeLessThan(out.log2Heuristic);
  });

  it('fails at a q too small for its depth, judges every candidate, and says why', async () => {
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

describe('keys outside Theorem 2\u2019s coprimality hypothesis', () => {
  /**
   * Found by a 150-run stress test at the page's own parameters (n = 128,
   * m = 8, q = 2^128 − 159): 5 of 150 keys were rejected by the previous
   * referee, which searched only power-of-two denominators. In every one the
   * two normed halves shared a prime above 257 or 7681 — primes ≡ 1 mod 256,
   * which split completely in this ring — so LLL returned FRACTIONAL
   * multiples of the normed key. These two seeds must now be recovered, and
   * by the public rescale d, not by anything the referee knows.
   */
  for (const [seed, expectedD] of [['run8-77', 257n], ['run8-132', 7681n]] as const) {
    it(`recovers seed ${seed} with public rescale d = ${expectedD}`, async () => {
      const key = attackKeygen(128, OVERSTRETCHED_Q, seededRandom(seed));
      const out = await runSubfieldAttack(key, 8);
      expect(out.ok).toBe(true);
      expect(out.d).toBe(expectedD);
      expect(out.attackerRow).toBe(out.idx);
      // Re-derived from the public key alone: h·X ≡ Y (mod q), both short.
      expect(equal(modq(mul(key.h, out.X!), OVERSTRETCHED_Q), modq(out.Y!, OVERSTRETCHED_Q))).toBe(true);
      expect(maxAbs(out.Y!) < shortBound(OVERSTRETCHED_Q)).toBe(true);
    });
  }
});
