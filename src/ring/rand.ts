/**
 * Randomness. The page draws keys from crypto.getRandomValues. Tests and the
 * pinned fixtures draw from a SHAKE128 stream keyed by a seed string, so a
 * failure can be replayed exactly.
 */
import { shake128 } from '@noble/hashes/sha3.js';

export interface RandomSource {
  bytes(n: number): Uint8Array;
}

export const secureRandom: RandomSource = {
  bytes(n: number): Uint8Array {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i += 65536) crypto.getRandomValues(out.subarray(i, Math.min(n, i + 65536)));
    return out;
  },
};

/** A deterministic stream: SHAKE128(seed), read forward. */
export function seededRandom(seed: string): RandomSource {
  const enc = new TextEncoder().encode(seed);
  let produced = 0;
  let buffer = new Uint8Array(0);
  return {
    bytes(n: number): Uint8Array {
      if (produced + n > buffer.length) {
        const want = Math.max(2 * buffer.length, produced + n, 4096);
        buffer = shake128(enc, { dkLen: want });
      }
      const out = buffer.slice(produced, produced + n);
      produced += n;
      return out;
    },
  };
}

/** n coefficients uniform in {−1, 0, 1}, by rejection on single bytes. */
export function ternary(n: number, rng: RandomSource): bigint[] {
  const out: bigint[] = [];
  while (out.length < n) {
    for (const byte of rng.bytes(n)) {
      if (byte >= 255) continue; // 255 = 3·85: keep 0..254 so mod 3 is exactly uniform
      out.push(BigInt((byte % 3) - 1));
      if (out.length === n) break;
    }
  }
  return out;
}

/** Uniform integers in [0, q) for q < 2^16, by rejection on 16-bit words. */
export function uniformModQ(count: number, q: number, rng: RandomSource): number[] {
  if (!(q > 1 && q < 65536)) throw new RangeError('uniformModQ: q must be below 2^16');
  const limit = Math.floor(65536 / q) * q;
  const out: number[] = [];
  while (out.length < count) {
    const raw = rng.bytes(2 * (count - out.length) + 8);
    for (let i = 0; i + 1 < raw.length && out.length < count; i += 2) {
      const w = raw[i]! | (raw[i + 1]! << 8);
      if (w < limit) out.push(w % q);
    }
  }
  return out;
}
