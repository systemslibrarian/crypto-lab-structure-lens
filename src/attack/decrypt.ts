/**
 * What a recovered key multiple is worth, shown rather than asserted.
 *
 * The page encrypts a random message under the toy public key with textbook
 * NTRU encryption (Hoffstein, Pipher and Silverman, 1998), p = 3:
 *
 *   c = 3·h·r + m  (mod q),   r ternary, m ∈ {0,1}^n.
 *
 * Decryption needs any short pair (X, Y) with h·X ≡ Y (mod q) — the secret
 * (f, g) is one such pair, and so is the attacker's (X, Y) = u·(f, g):
 *
 *   X·c ≡ 3·Y·r + X·m  (mod q).
 *
 * When X and Y are short the right side is far below q/2, so centring X·c
 * gives it exactly over Z. Reducing mod 3 leaves X·m (mod 3), and m is X·c
 * divided by X in F_3[x]/(x^n + 1). Only X, c and q are used: nothing here
 * reads the secret.
 *
 * x^n + 1 has two irreducible factors of degree n/2 over F_3 for n a power of
 * two ≥ 4 (3 has order n/2 modulo 2n), so a nonzero X fails to be invertible
 * mod 3 only with probability about 2·3^(−n/2). The function reports that case
 * as null rather than guess.
 */
import { center, invertModQ, modq, mul, scale, add, type Poly } from '../ring/poly';
import { ternary, type RandomSource } from '../ring/rand';

export const P = 3n;

export interface ToyCiphertext {
  readonly message: Poly;
  readonly c: Poly;
}

/** n uniform bits, drawn from the page's random source. */
export function randomBits(n: number, rng: RandomSource): Poly {
  const bytes = rng.bytes(Math.ceil(n / 8));
  return Array.from({ length: n }, (_, i) => BigInt((bytes[i >> 3]! >> (i & 7)) & 1));
}

/** Textbook NTRU encryption under the public key h: c = 3·h·r + m (mod q). */
export function toyEncrypt(h: Poly, q: bigint, rng: RandomSource): ToyCiphertext {
  const n = h.length;
  const message = randomBits(n, rng);
  const r = ternary(n, rng);
  const c = modq(add(scale(mul(h, r), P), message), q);
  return { message, c };
}

/**
 * Decrypt with a short X (the secret f, or a recovered multiple of it):
 * centre X·c mod q, reduce mod 3, divide by X mod 3. Returns the message
 * bits, or null when X is not invertible mod 3.
 */
export function decryptWith(X: Poly, c: Poly, q: bigint): Poly | null {
  const t = center(mul(X, c), q);
  const xInv = invertModQ(modq(X, P), P);
  if (!xInv) return null;
  return modq(mul(modq(t, P), xInv), P);
}

/** How many of the message's coefficients the decryption got right. */
export function bitsMatching(a: Poly, b: Poly): number {
  let k = 0;
  for (let i = 0; i < a.length; i++) if (a[i] === b[i]) k++;
  return k;
}
