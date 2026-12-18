/**
 * Arithmetic in R = Z[x]/(x^n + 1), n a power of two, with BigInt coefficients.
 *
 * Every ring this lab uses is a power-of-two cyclotomic ring: the ring of
 * ML-KEM, ML-DSA and FN-DSA. A polynomial is an array of n coefficients,
 * index i holding the coefficient of x^i. Multiplication wraps with a sign:
 * x^n = -1, so the matrix of "multiply by a" is negacyclic.
 *
 * Nothing here reduces modulo q unless the function name says so. The attack
 * in this lab needs both worlds: the key relation h·f = g holds mod q, while
 * the success checks (x·g = y·f) are equalities over the integers.
 */

export type Poly = bigint[];

export function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && (n & (n - 1)) === 0;
}

export function zero(n: number): Poly {
  return Array.from({ length: n }, () => 0n);
}

export function fromNumbers(xs: readonly number[]): Poly {
  return xs.map((x) => BigInt(x));
}

/** Negacyclic product over Z: x^n = -1. */
export function mul(a: readonly bigint[], b: readonly bigint[]): Poly {
  const n = a.length;
  if (b.length !== n) throw new RangeError('mul: lengths differ');
  const r = zero(n);
  for (let i = 0; i < n; i++) {
    const ai = a[i]!;
    if (ai === 0n) continue;
    for (let j = 0; j < n; j++) {
      const bj = b[j]!;
      if (bj === 0n) continue;
      const k = i + j;
      if (k < n) r[k]! += ai * bj;
      else r[k - n]! -= ai * bj;
    }
  }
  return r;
}

export function add(a: readonly bigint[], b: readonly bigint[]): Poly {
  return a.map((x, i) => x + b[i]!);
}

export function sub(a: readonly bigint[], b: readonly bigint[]): Poly {
  return a.map((x, i) => x - b[i]!);
}

export function scale(a: readonly bigint[], c: bigint): Poly {
  return a.map((x) => x * c);
}

/** Reduce into [0, q). */
export function modq(a: readonly bigint[], q: bigint): Poly {
  return a.map((x) => ((x % q) + q) % q);
}

/** Reduce into the centred range (-q/2, q/2]. */
export function center(a: readonly bigint[], q: bigint): Poly {
  const half = q / 2n;
  return a.map((x) => {
    let r = ((x % q) + q) % q;
    if (r > half) r -= q;
    return r;
  });
}

export function mulMod(a: readonly bigint[], b: readonly bigint[], q: bigint): Poly {
  return modq(mul(a, b), q);
}

export function isZero(a: readonly bigint[]): boolean {
  return a.every((x) => x === 0n);
}

export function equal(a: readonly bigint[], b: readonly bigint[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function maxAbs(a: readonly bigint[]): bigint {
  let m = 0n;
  for (const x of a) {
    const v = x < 0n ? -x : x;
    if (v > m) m = v;
  }
  return m;
}

export function normSq(a: readonly bigint[]): bigint {
  let s = 0n;
  for (const x of a) s += x * x;
  return s;
}

/** log2 of the Euclidean norm, for display. Exact enough at any size. */
export function log2Norm(...parts: (readonly bigint[])[]): number {
  let s = 0n;
  for (const p of parts) s += normSq(p);
  if (s === 0n) return -Infinity;
  const bits = s.toString(2).length;
  const shift = Math.max(0, bits - 60);
  const top = Number(s >> BigInt(shift));
  return (Math.log2(top) + shift) / 2;
}

/** x^i · a in R (a negacyclic rotation: coefficients shift and wrap with a sign). */
export function rotate(a: readonly bigint[], i: number): Poly {
  const n = a.length;
  const s = ((i % (2 * n)) + 2 * n) % (2 * n);
  const r = zero(n);
  for (let j = 0; j < n; j++) {
    let k = j + s;
    let sign = 1n;
    while (k >= n) {
      k -= n;
      sign = -sign;
    }
    r[k] = sign * a[j]!;
  }
  return r;
}

/** a(−x): the image of a under the automorphism x ↦ −x. */
export function negateX(a: readonly bigint[]): Poly {
  return a.map((x, i) => (i % 2 === 0 ? x : -x));
}

/**
 * The relative norm from Q(ζ_2n) down to its index-2 subfield Q(ζ_n):
 * N(a) = a(x)·a(−x). That product is fixed by x ↦ −x, so its odd
 * coefficients are zero and it is a polynomial in y = x² of degree n/2, an
 * element of Z[y]/(y^(n/2) + 1). This is the "norming down" of
 * Albrecht–Bai–Ducas (CRYPTO 2016, §3.1), one step at a time.
 */
export function normDown(a: readonly bigint[]): Poly {
  const n = a.length;
  if (n < 2 || !isPowerOfTwo(n)) throw new RangeError('normDown: degree must be a power of two ≥ 2');
  const p = mul(a, negateX(a));
  for (let i = 1; i < n; i += 2) {
    if (p[i] !== 0n) throw new Error('normDown: an odd coefficient survived; the input is not in Z[x]/(x^n+1)');
  }
  return p.filter((_, i) => i % 2 === 0);
}

/**
 * The canonical inclusion of the subring Z[y]/(y^m + 1), y = x^step, into
 * Z[x]/(x^(m·step) + 1). ABD's lift L(x′) in §3.3.
 */
export function embed(a: readonly bigint[], step: number): Poly {
  const out = zero(a.length * step);
  a.forEach((c, i) => {
    out[i * step] = c;
  });
  return out;
}

/** Degree of a dense coefficient list, or -1 for the zero polynomial. */
function degreeOf(p: readonly bigint[]): number {
  for (let i = p.length - 1; i >= 0; i--) if (p[i] !== 0n) return i;
  return -1;
}

function modInverse(a: bigint, q: bigint): bigint {
  let [r0, r1] = [((a % q) + q) % q, q];
  let [s0, s1] = [1n, 0n];
  while (r1 !== 0n) {
    const t = r0 / r1;
    [r0, r1] = [r1, r0 - t * r1];
    [s0, s1] = [s1, s0 - t * s1];
  }
  if (r0 !== 1n) throw new RangeError('modInverse: not invertible');
  return ((s0 % q) + q) % q;
}

/**
 * Inverse of a in F_q[x]/(x^n + 1) for prime q, by the extended Euclidean
 * algorithm on polynomials over F_q. Returns null when a is not invertible
 * (it shares a factor with x^n + 1 mod q).
 */
export function invertModQ(a: readonly bigint[], q: bigint): Poly | null {
  const n = a.length;
  const norm = (p: bigint[]): bigint[] => p.map((x) => ((x % q) + q) % q);
  // Work with dense arrays of length n + 1 (degree up to n).
  let r0: bigint[] = norm([1n, ...Array.from({ length: n - 1 }, () => 0n), 1n]); // x^n + 1
  let r1: bigint[] = norm([...a, 0n]);
  let s0: bigint[] = Array.from({ length: n + 1 }, () => 0n);
  let s1: bigint[] = Array.from({ length: n + 1 }, () => 0n);
  s1[0] = 1n;
  while (degreeOf(r1) >= 0) {
    // (r0, s0) ← (r0 − t·r1, s0 − t·s1), long division of r0 by r1.
    const d1 = degreeOf(r1);
    const inv = modInverse(r1[d1]!, q);
    let rem = r0.slice();
    const quotient = Array.from({ length: n + 1 }, () => 0n);
    for (let d = degreeOf(rem); d >= d1; d = degreeOf(rem)) {
      const c = (rem[d]! * inv) % q;
      quotient[d - d1] = c;
      for (let i = 0; i <= d1; i++) rem[i + d - d1] = (((rem[i + d - d1]! - c * r1[i]!) % q) + q) % q;
    }
    const prod = Array.from({ length: 2 * n + 2 }, () => 0n);
    for (let i = 0; i <= n; i++) {
      if (quotient[i] === 0n) continue;
      for (let j = 0; j <= n; j++) prod[i + j]! += quotient[i]! * s1[j]!;
    }
    const sNext = s0.map((x, i) => (((x - prod[i]!) % q) + q) % q);
    [r0, r1] = [r1, rem];
    [s0, s1] = [s1, sNext];
  }
  if (degreeOf(r0) !== 0) return null;
  const c = modInverse(r0[0]!, q);
  // s0 has degree < n because deg(s0) ≤ n − deg(r_prev) and the last remainder is a unit.
  const out = s0.slice(0, n).map((x) => (x * c) % q);
  return out;
}
