/**
 * Primes for the modulus q. The NTRU key relation needs f to be invertible mod
 * q, which this lab computes over the field F_q, so q is prime.
 *
 * Miller–Rabin with the first thirteen prime bases is deterministic for every
 * n below 3.317·10^24 (Sorenson and Webster, 2015), which covers every q this
 * lab offers (the largest is just above 2^64).
 */

const BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
export const DETERMINISTIC_BOUND = 3_317_044_064_679_887_385_961_981n;

function powMod(b: bigint, e: bigint, m: bigint): bigint {
  let r = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return r;
}

export function isPrime(n: bigint): boolean {
  if (n < 2n) return false;
  for (const p of BASES) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  if (n >= DETERMINISTIC_BOUND) throw new RangeError('isPrime: outside the deterministic range');
  let d = n - 1n;
  let s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  outer: for (const a of BASES) {
    let x = powMod(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let i = 1; i < s; i++) {
      x = (x * x) % n;
      if (x === n - 1n) continue outer;
    }
    return false;
  }
  return true;
}

/** The smallest prime strictly greater than n. */
export function nextPrime(n: bigint): bigint {
  let c = n + 1n;
  while (!isPrime(c)) c++;
  return c;
}
