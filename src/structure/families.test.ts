import { describe, expect, it } from 'vitest';
import { center, mul } from '../ring/poly';
import { D, FAMILIES, K, Q, buildFamily, independentCount, siblings, toyNtruPublicKey } from './families';
import { DEPLOYED, EXPOSURES, FATIGUE_MIN_N, NTRU_INSTANCES, fatiguePoint, fatigueRatio } from './comparison';

/**
 * The headline claim of the structure grids is a COUNT: how many independent
 * numbers each family's public matrix is built from. These tests derive that
 * count a second way — by collecting the distinct values the grid reports as
 * its sources — and check the negacyclic pattern against the ring
 * multiplication in src/ring/poly.ts rather than against the builder.
 */

describe('the four public matrices', () => {
  it('are all the same size, so the grids compare like with like', () => {
    for (const family of FAMILIES) {
      const m = buildFamily(family, 'test-seed');
      expect(m.size).toBe(D);
      expect(m.cells).toHaveLength(D);
      for (const row of m.cells) expect(row).toHaveLength(D);
    }
  });

  it('carry every entry in [0, q)', () => {
    for (const family of FAMILIES) {
      for (const cell of buildFamily(family, 'range').cells.flat()) {
        expect(cell.value).toBeGreaterThanOrEqual(0);
        expect(cell.value).toBeLessThan(Q);
      }
    }
  });

  it('are built from the number of independent values the family implies', () => {
    const expected: Record<string, number> = {
      lwe: D * D,
      ring: D,
      module: K * K * (D / K),
      ntru: D,
    };
    for (const family of FAMILIES) {
      const m = buildFamily(family, 'counts');
      // Derived from the grid itself, not from m.seedNumbers.
      expect(independentCount(m)).toBe(expected[family]);
      // 256 cells either way: the structured families reuse their numbers.
      expect(m.cells.flat()).toHaveLength(D * D);
    }
  });

  it('reuse each number exactly as often as the structure dictates', () => {
    // Plain LWE: once. Ring and NTRU: D times, one per column. Module: each
    // number appears in one k-block, so D / K times.
    const perNumber: Record<string, number> = { lwe: 1, ring: D, module: D / K, ntru: D };
    for (const family of FAMILIES) {
      const m = buildFamily(family, 'reuse');
      for (let row = 0; row < D; row++) {
        for (let col = 0; col < D; col++) {
          expect(siblings(m, row, col)).toHaveLength(perNumber[family]!);
        }
      }
    }
  });

  it('match ring multiplication: the ring grid IS the matrix of "multiply by a"', () => {
    const m = buildFamily('ring', 'negacyclic');
    const a = m.seedNumbers.map(BigInt);
    // Column j of the matrix should be the coefficient vector of x^j · a.
    for (let j = 0; j < D; j++) {
      const xj = Array.from({ length: D }, (_, t) => (t === j ? 1n : 0n));
      const product = mul(a, xj).map((c) => ((c % BigInt(Q)) + BigInt(Q)) % BigInt(Q));
      const column = m.cells.map((row) => BigInt(row[j]!.value));
      expect(column).toEqual(product);
    }
  });

  it('record the sign each cell carries, and the wrapped half is negated', () => {
    const m = buildFamily('ring', 'signs');
    for (let i = 0; i < D; i++) {
      for (let j = 0; j < D; j++) {
        const cell = m.cells[i]![j]!;
        expect(cell.sign).toBe(i < j ? -1 : 1);
        const seed = m.seedNumbers[cell.source]!;
        // A negated cell holds (q − seed) mod q; a positive one holds the seed.
        expect(cell.value).toBe(cell.sign === 1 ? seed : (Q - seed) % Q);
      }
    }
  });

  it('place the module grid as K × K blocks of degree D / K', () => {
    const m = buildFamily('module', 'blocks');
    const n = D / K;
    for (let u = 0; u < K; u++) {
      for (let v = 0; v < K; v++) {
        // Every source index inside a block belongs to that block's range.
        const lo = (u * K + v) * n;
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            const src = m.cells[u * n + i]![v * n + j]!.source;
            expect(src).toBeGreaterThanOrEqual(lo);
            expect(src).toBeLessThan(lo + n);
          }
        }
      }
    }
  });

  it('are reproducible from the seed, and different seeds give different matrices', () => {
    for (const family of FAMILIES) {
      const a = buildFamily(family, 'same');
      const b = buildFamily(family, 'same');
      const c = buildFamily(family, 'other');
      expect(a.cells.flat().map((x) => x.value)).toEqual(b.cells.flat().map((x) => x.value));
      expect(a.cells.flat().map((x) => x.value)).not.toEqual(c.cells.flat().map((x) => x.value));
    }
  });
});

describe('the toy NTRU public key behind the fourth grid', () => {
  it('satisfies h·f = g mod q, which is what makes h a ratio rather than noise', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      const { f, g, h } = toyNtruPublicKey(seed, D, Q);
      expect(center(mul(h.map(BigInt), f.map(BigInt)), BigInt(Q))).toEqual(g.map(BigInt));
    }
  });

  it('has a short secret and a public key that is not short', () => {
    const { f, g, h } = toyNtruPublicKey('short', D, Q);
    for (const c of [...f, ...g]) expect(Math.abs(c)).toBeLessThanOrEqual(1);
    expect(Math.max(...h.map((c) => Math.abs(c)))).toBeGreaterThan(100);
  });
});

describe('the deployed parameter table', () => {
  it('names a source for every row and every exposure', () => {
    for (const row of DEPLOYED) expect(row.source).not.toBe('');
    for (const row of EXPOSURES) {
      expect(row.source).not.toBe('');
      expect(row.notEstablished.length).toBeGreaterThan(40);
    }
  });

  it('keeps ML-KEM\u2019s degree fixed and varies its rank, which is the point of the module family', () => {
    const mlkem = DEPLOYED.filter((d) => d.name.startsWith('ML-KEM'));
    expect(mlkem).toHaveLength(3);
    expect(new Set(mlkem.map((d) => d.degree))).toEqual(new Set([256]));
    expect(mlkem.map((d) => d.rank)).toEqual([2, 3, 4]);
    expect(new Set(mlkem.map((d) => d.q))).toEqual(new Set([3329]));
  });

  it('shows the structured families paying far less in key size than plain LWE', () => {
    const frodo = DEPLOYED.find((d) => d.name === 'FrodoKEM-976')!;
    const mlkem = DEPLOYED.find((d) => d.name === 'ML-KEM-768')!;
    expect(frodo.publicKeyBytes / mlkem.publicKeyBytes).toBeGreaterThan(10);
  });
});

describe('the fatigue point', () => {
  it('is 0.004·n^2.484, evaluated rather than tabulated', () => {
    // Independent re-derivation of the same formula via logarithms.
    for (const n of [128, 256, 512, 1024]) {
      expect(fatiguePoint(n)).toBeCloseTo(Math.exp(Math.log(0.004) + 2.484 * Math.log(n)), 6);
    }
  });

  it('sits far above Falcon\u2019s q at both of its degrees', () => {
    for (const name of ['Falcon-512', 'Falcon-1024']) {
      const row = DEPLOYED.find((d) => d.name === name)!;
      expect(row.degree).toBeGreaterThan(FATIGUE_MIN_N);
      expect(fatigueRatio(row.degree, row.q)).toBeGreaterThan(1);
    }
  });

  it('places Falcon-512 at roughly q/1.7 and Falcon-1024 at roughly q/10 of its threshold', () => {
    // The numbers the page prints, recomputed here from the formula.
    const f512 = DEPLOYED.find((d) => d.name === 'Falcon-512')!;
    const f1024 = DEPLOYED.find((d) => d.name === 'Falcon-1024')!;
    expect(fatigueRatio(f512.degree, f512.q)).toBeCloseTo(fatiguePoint(512) / 12289, 9);
    expect(fatigueRatio(f512.degree, f512.q)).toBeGreaterThan(1.5);
    expect(fatigueRatio(f512.degree, f512.q)).toBeLessThan(2.5);
    expect(fatigueRatio(f1024.degree, f1024.q)).toBeGreaterThan(8);
    expect(fatigueRatio(f1024.degree, f1024.q)).toBeLessThan(12);
  });

  it('separates the deployed instances from the one that was actually broken', () => {
    const below = NTRU_INSTANCES.filter((i) => i.q < fatiguePoint(i.degree));
    const above = NTRU_INSTANCES.filter((i) => i.q >= fatiguePoint(i.degree));
    // Both sides must be non-empty, or the exhibit can only ever tell one story.
    expect(below.map((i) => i.name)).toEqual(['Falcon-512', 'Falcon-1024']);
    expect(above).toHaveLength(1);
    expect(above[0]!.degree).toBe(4096);
    // ABD's instance sits orders of magnitude above its threshold.
    expect(above[0]!.q / fatiguePoint(above[0]!.degree)).toBeGreaterThan(1e45);
  });

  it('grows with the degree, so a larger ring tolerates a larger modulus', () => {
    const points = [128, 256, 512, 1024, 2048].map(fatiguePoint);
    for (let i = 1; i < points.length; i++) expect(points[i]!).toBeGreaterThan(points[i - 1]!);
  });
});
