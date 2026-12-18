import { describe, expect, it } from 'vitest';
import { log2Norm, normDown, rotate } from '../ring/poly';
import { nextPrime } from '../ring/primes';
import { seededRandom } from '../ring/rand';
import {
  log2GaussianHeuristic,
  log2q,
  log2qWhereKeyStandsOut,
  normLadder,
  relationHolds,
  rotationCheck,
  toyKeygen,
} from './toy';

const Q = nextPrime(1n << 20n);

describe('the toy key', () => {
  it('satisfies h·f = g mod q', () => {
    for (let s = 0; s < 5; s++) {
      const key = toyKeygen(16, Q, seededRandom(`key-${s}`));
      expect(relationHolds(key.h, key.q, key.f, key.g)).toBe(true);
      // And h alone is not short: it looks uniform.
      expect(log2Norm(key.h)).toBeGreaterThan(log2Norm(key.f) + 5);
    }
  });

  it('refuses a pair that does not satisfy the relation', () => {
    const key = toyKeygen(16, Q, seededRandom('refuse'));
    const wrong = key.g.slice();
    wrong[0] = wrong[0]! + 1n;
    expect(relationHolds(key.h, key.q, key.f, wrong)).toBe(false);
  });
});

describe('rotations of the key', () => {
  it('every rotation satisfies the relation, and the page computes the left side from h', () => {
    const key = toyKeygen(16, Q, seededRandom('rot'));
    for (let i = 0; i < 2 * key.n; i++) {
      const check = rotationCheck(key, i);
      expect(check.relation).toBe(true);
      // Independent re-derivation: x^i·g, reached by rotating g rather than
      // by multiplying h, must equal what the page computed from h.
      expect(check.lhs).toEqual(rotate(key.g, i));
    }
  });

  it('every rotation has the same length as the key', () => {
    const key = toyKeygen(16, Q, seededRandom('len'));
    const target = log2Norm(key.f, key.g);
    for (let i = 0; i < 2 * key.n; i++) {
      expect(rotationCheck(key, i).log2Length).toBeCloseTo(target, 12);
    }
  });

  it('marks exactly one rotation as the original', () => {
    const key = toyKeygen(16, Q, seededRandom('orig'));
    const originals = Array.from({ length: 2 * key.n }, (_, i) => rotationCheck(key, i)).filter((c) => c.isOriginal);
    expect(originals).toHaveLength(1);
    expect(originals[0]!.i).toBe(0);
  });

  it('rotating by n negates, so the 2n rotations are n pairs', () => {
    const key = toyKeygen(8, Q, seededRandom('pairs'));
    for (let i = 0; i < key.n; i++) {
      expect(rotationCheck(key, i + key.n).fi).toEqual(rotationCheck(key, i).fi.map((c) => -c));
    }
  });

  it('a rotation is a genuinely different vector, not the same one relabelled', () => {
    const key = toyKeygen(16, Q, seededRandom('distinct'));
    const seen = new Set(Array.from({ length: 2 * key.n }, (_, i) => rotationCheck(key, i).fi.join(',')));
    expect(seen.size).toBe(2 * key.n);
  });
});

describe('the norm ladder', () => {
  it('halves the degree at each step', () => {
    const key = toyKeygen(32, Q, seededRandom('ladder'));
    const steps = normLadder(key, 4);
    expect(steps.map((s) => s.m)).toEqual([32, 16, 8, 4, 2]);
    expect(steps.map((s) => s.dim)).toEqual([64, 32, 16, 8, 4]);
  });

  it('grows the key: each step roughly squares its coefficients', () => {
    const key = toyKeygen(32, Q, seededRandom('growth'));
    const steps = normLadder(key, 4);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!.log2Key).toBeGreaterThan(steps[i - 1]!.log2Key);
    }
    // Over four steps the length grows by a large factor, not a small one.
    expect(steps[4]!.log2Key - steps[0]!.log2Key).toBeGreaterThan(8);
  });

  it('measures the SAME polynomials the ring module produces', () => {
    // Independent route: norm f down by repeated application and compare.
    const key = toyKeygen(16, Q, seededRandom('same'));
    let f = key.f.slice();
    let g = key.g.slice();
    const steps = normLadder(key, 3);
    for (const step of steps) {
      expect(step.log2Key).toBeCloseTo(log2Norm(f, g), 12);
      f = f.length > 1 ? normDown(f) : f;
      g = g.length > 1 ? normDown(g) : g;
    }
  });
});

describe('the Gaussian heuristic', () => {
  it('scales as √q, so doubling log q adds half a bit per bit', () => {
    const a = log2GaussianHeuristic(256, 1n << 20n);
    const b = log2GaussianHeuristic(256, 1n << 40n);
    expect(b - a).toBeCloseTo(10, 9);
  });

  it('log2q is exact for powers of two and close for primes', () => {
    expect(log2q(1n << 40n)).toBeCloseTo(40, 12);
    expect(log2q(3329n)).toBeCloseTo(Math.log2(3329), 12);
    expect(log2q(1n << 200n)).toBeCloseTo(200, 9);
  });

  it('puts the ternary key below the heuristic only once q is large', () => {
    // The whole conditional nature of the overstretched results, in one test:
    // at a small q the key is NOT unusually short in its own lattice, and at a
    // large q it is. The crossover is what log2qWhereKeyStandsOut reports.
    const key = toyKeygen(32, Q, seededRandom('crossover'));
    const step = normLadder(key, 0)[0]!;
    const crossover = log2qWhereKeyStandsOut(step);
    const below = 2n ** BigInt(Math.floor(crossover) - 3);
    const above = 2n ** BigInt(Math.ceil(crossover) + 3);
    expect(step.log2Key).toBeGreaterThan(log2GaussianHeuristic(step.m, below));
    expect(step.log2Key).toBeLessThan(log2GaussianHeuristic(step.m, above));
  });

  it('reports a crossover that rises as the normed-down key grows', () => {
    const key = toyKeygen(32, Q, seededRandom('rising'));
    const crossovers = normLadder(key, 3).map(log2qWhereKeyStandsOut);
    for (let i = 1; i < crossovers.length; i++) {
      expect(crossovers[i]!).toBeGreaterThan(crossovers[i - 1]!);
    }
  });
});
