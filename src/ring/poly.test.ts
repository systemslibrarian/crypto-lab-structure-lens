import { describe, expect, it } from 'vitest';
import {
  center,
  embed,
  equal,
  fromNumbers,
  invertModQ,
  isPowerOfTwo,
  log2Norm,
  modq,
  mul,
  mulMod,
  negateX,
  normDown,
  normSq,
  rotate,
  zero,
} from './poly';
import { isPrime, nextPrime } from './primes';
import { seededRandom, ternary, uniformModQ } from './rand';

/**
 * The ring tests re-derive each property a different way from the code under
 * test: the negacyclic product against an evaluation at a root of x^n + 1
 * over F_p, the norm against the automorphism it is defined by, and the
 * inverse against the definition of an inverse.
 */

const rng = seededRandom('poly-tests');

describe('negacyclic multiplication', () => {
  it('matches schoolbook multiplication followed by reduction by x^n + 1', () => {
    for (const n of [2, 4, 8, 16]) {
      const a = ternary(n, rng);
      const b = ternary(n, rng);
      // Independent route: full product of degree 2n−2, then fold.
      const full = Array.from({ length: 2 * n - 1 }, () => 0n);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) full[i + j]! += a[i]! * b[j]!;
      const folded = zero(n);
      full.forEach((c, k) => {
        if (k < n) folded[k]! += c;
        else folded[k - n]! -= c;
      });
      expect(mul(a, b)).toEqual(folded);
    }
  });

  it('agrees with evaluation at a 2n-th root of unity mod p', () => {
    // If w^n = −1 mod p then (a·b)(w) = a(w)·b(w) mod p, and the negacyclic
    // reduction is exactly what makes that true.
    const n = 8;
    const p = 17n; // 17 = 2·8 + 1, so a primitive 16th root of unity exists
    let w = 0n;
    for (let c = 2n; c < p; c++) {
      let pow = 1n;
      for (let i = 0; i < n; i++) pow = (pow * c) % p;
      if (pow === p - 1n) {
        w = c;
        break;
      }
    }
    expect(w).not.toBe(0n);
    const evalAt = (poly: readonly bigint[]): bigint => {
      let acc = 0n;
      let pow = 1n;
      for (const c of poly) {
        acc = (acc + c * pow) % p;
        pow = (pow * w) % p;
      }
      return ((acc % p) + p) % p;
    };
    for (let t = 0; t < 20; t++) {
      const a = ternary(n, rng);
      const b = ternary(n, rng);
      expect(evalAt(mul(a, b))).toBe((evalAt(a) * evalAt(b)) % p);
    }
  });

  it('x^n = −1: multiplying by x n times negates', () => {
    for (const n of [2, 4, 8]) {
      const a = ternary(n, rng);
      let cur = a.slice();
      for (let i = 0; i < n; i++) cur = mul(cur, fromNumbers([0, 1, ...Array.from({ length: n - 2 }, () => 0)].slice(0, n)));
      expect(cur).toEqual(a.map((c) => -c));
    }
  });
});

describe('rotation', () => {
  it('rotate(a, i) equals multiplication by x^i', () => {
    const n = 8;
    const a = ternary(n, rng);
    for (let i = 0; i < 2 * n; i++) {
      const xi = zero(n);
      // x^i with i ≥ n folds to −x^(i−n)
      if (i < n) xi[i] = 1n;
      else xi[i - n] = -1n;
      expect(rotate(a, i)).toEqual(mul(a, xi));
    }
  });

  it('every rotation has the same length, and 2n rotations give n independent pairs', () => {
    const n = 8;
    const a = ternary(n, rng);
    const target = normSq(a);
    for (let i = 0; i < 2 * n; i++) expect(normSq(rotate(a, i))).toBe(target);
    // Rotation by n is negation, so there are n distinct up to sign.
    expect(rotate(a, n)).toEqual(a.map((c) => -c));
  });
});

describe('the relative norm', () => {
  it('is a(x)·a(−x), and kills every odd coefficient', () => {
    for (const n of [2, 4, 8, 16]) {
      const a = ternary(n, rng);
      const product = mul(a, negateX(a));
      for (let i = 1; i < n; i += 2) expect(product[i]).toBe(0n);
      expect(normDown(a)).toEqual(product.filter((_, i) => i % 2 === 0));
      expect(normDown(a)).toHaveLength(n / 2);
    }
  });

  it('is multiplicative: N(ab) = N(a)·N(b) in the subring', () => {
    const n = 8;
    for (let t = 0; t < 10; t++) {
      const a = ternary(n, rng);
      const b = ternary(n, rng);
      expect(normDown(mul(a, b))).toEqual(mul(normDown(a), normDown(b)));
    }
  });

  it('fixes the subring pointwise up to squaring: N(embed(c)) = c²', () => {
    const half = 4;
    const c = ternary(half, rng);
    expect(normDown(embed(c, 2))).toEqual(mul(c, c));
  });

  it('carries the key relation down: N(h)·N(f) = N(g) mod q', () => {
    const n = 16;
    const q = nextPrime(1n << 20n);
    for (let t = 0; t < 5; t++) {
      const f = ternary(n, rng);
      const g = ternary(n, rng);
      const fi = invertModQ(f, q);
      if (!fi) continue;
      const h = mulMod(g, fi, q);
      expect(center(mul(h, f), q)).toEqual(g);
      // One step down, mod q throughout.
      const hd = modq(normDown(h), q);
      expect(modq(mul(hd, normDown(f)), q)).toEqual(modq(normDown(g), q));
    }
  });
});

describe('inversion mod q', () => {
  it('a · a⁻¹ = 1 whenever an inverse is reported', () => {
    const q = nextPrime(1n << 12n);
    let found = 0;
    for (let t = 0; t < 40; t++) {
      const a = ternary(8, rng);
      const inv = invertModQ(a, q);
      if (!inv) continue;
      found++;
      const one = zero(8);
      one[0] = 1n;
      expect(mulMod(a, inv, q)).toEqual(one);
    }
    expect(found).toBeGreaterThan(20);
  });

  it('reports null exactly when no inverse exists, checked by brute force in a tiny ring', () => {
    // n = 2, q = 5: 25 polynomials, so every inverse can be found by search.
    const q = 5n;
    const all: bigint[][] = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) all.push([BigInt(i), BigInt(j)]);
    const one = [1n, 0n];
    for (const a of all) {
      const bruteForce = all.some((b) => equal(mulMod(a, b, q), one));
      expect(invertModQ(a, q) !== null).toBe(bruteForce);
    }
  });
});

describe('centring and norms', () => {
  it('center maps into (−q/2, q/2] and preserves the class mod q', () => {
    const q = 3329n;
    const vals = uniformModQ(200, 3329, rng).map(BigInt);
    const c = center(vals, q);
    c.forEach((x, i) => {
      expect(x > -q / 2n && x <= q / 2n).toBe(true);
      expect(((x - vals[i]!) % q + q) % q).toBe(0n);
    });
  });

  it('log2Norm agrees with Math.hypot on small inputs', () => {
    const a = fromNumbers([3, 4]);
    expect(log2Norm(a)).toBeCloseTo(Math.log2(5), 12);
    const b = fromNumbers([1, 1, 1, 1]);
    expect(log2Norm(a, b)).toBeCloseTo(Math.log2(Math.sqrt(29)), 12);
  });

  it('log2Norm stays exact far past 2^53', () => {
    const big = (1n << 200n) + 1n;
    expect(log2Norm([big])).toBeCloseTo(200, 6);
  });
});

describe('primes', () => {
  it('agrees with trial division below 5000', () => {
    const sieve = new Uint8Array(5000).fill(1);
    sieve[0] = sieve[1] = 0;
    for (let i = 2; i * i < 5000; i++) if (sieve[i]) for (let j = i * i; j < 5000; j += i) sieve[j] = 0;
    for (let i = 0; i < 5000; i++) expect(isPrime(BigInt(i))).toBe(sieve[i] === 1);
  });

  it('nextPrime returns the immediate successor', () => {
    expect(nextPrime(3328n)).toBe(3329n);
    const p = nextPrime(1n << 30n);
    expect(isPrime(p)).toBe(true);
    for (let c = (1n << 30n) + 1n; c < p; c++) expect(isPrime(c)).toBe(false);
  });

  it('knows ML-KEM\u2019s and Falcon\u2019s moduli are prime', () => {
    expect(isPrime(3329n)).toBe(true);
    expect(isPrime(12289n)).toBe(true);
  });

  it('isPowerOfTwo accepts only powers of two', () => {
    for (let i = 1; i < 300; i++) expect(isPowerOfTwo(i)).toBe((i & (i - 1)) === 0);
  });
});

describe('the seeded stream', () => {
  it('is deterministic and independent of how it is split', () => {
    const a = seededRandom('split');
    const b = seededRandom('split');
    const whole = a.bytes(64);
    const pieces = [b.bytes(8), b.bytes(24), b.bytes(32)];
    expect(Array.from(whole)).toEqual(pieces.flatMap((p) => Array.from(p)));
  });

  it('ternary draws from {−1, 0, 1} with every value appearing', () => {
    const t = ternary(3000, seededRandom('ternary'));
    expect(new Set(t.map(Number))).toEqual(new Set([-1, 0, 1]));
    for (const v of [-1n, 0n, 1n]) {
      const share = t.filter((c) => c === v).length / t.length;
      expect(Math.abs(share - 1 / 3)).toBeLessThan(0.05);
    }
  });

  it('uniformModQ stays in range and covers it', () => {
    const vals = uniformModQ(4000, 3329, seededRandom('uniform'));
    expect(Math.min(...vals)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...vals)).toBeLessThan(3329);
    expect(new Set(vals).size).toBeGreaterThan(1500);
  });
});
