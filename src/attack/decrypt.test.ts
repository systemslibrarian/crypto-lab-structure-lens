import { describe, expect, it } from 'vitest';
import { invertModQ, modq } from '../ring/poly';
import { nextPrime } from '../ring/primes';
import { seededRandom, ternary } from '../ring/rand';
import { bitsMatching, decryptWith, P, toyEncrypt } from './decrypt';
import { OVERSTRETCHED_Q, attackKeygen, runSubfieldAttack } from './subfield';

/**
 * "A multiple of the key is enough to break the scheme" is a claim, so it is
 * tested by doing it: textbook NTRU ciphertexts under the toy key, decrypted
 * first with the secret f (the reference route) and then with the attacker's
 * recovered X, which is computed from public data only. A short X that is NOT
 * on the key's line must fail, or the demonstration would prove nothing.
 */

const N = 32;
const M = 8;
const Q60 = nextPrime(1n << 60n);

describe('textbook NTRU decryption', () => {
  it('the secret f decrypts its own ciphertexts (the reference route)', () => {
    // Keygen does not require f invertible mod 3; take the first seed where it is.
    let found = false;
    for (let s = 0; s < 20 && !found; s++) {
      const key = attackKeygen(N, Q60, seededRandom(`decrypt-ref-${s}`));
      if (!invertModQ(modq(key.f, P), P)) continue;
      found = true;
      const rng = seededRandom(`decrypt-ref-msg-${s}`);
      for (let t = 0; t < 5; t++) {
        const { message, c } = toyEncrypt(key.h, Q60, rng);
        expect(decryptWith(key.f, c, Q60)).toEqual(message);
      }
    }
    expect(found).toBe(true);
  });

  it('recovers the message with the recovered multiple, using only X, c and q', async () => {
    const key = attackKeygen(N, Q60, seededRandom('subfield-e2e'));
    const out = await runSubfieldAttack(key, M);
    expect(out.ok).toBe(true);
    const rng = seededRandom('decrypt-attacker-msg');
    for (let t = 0; t < 5; t++) {
      const { message, c } = toyEncrypt(key.h, Q60, rng);
      const got = decryptWith(out.attackerX!, c, Q60);
      expect(got).not.toBeNull();
      expect(bitsMatching(got!, message)).toBe(N);
    }
  });

  it('a short X off the key\u2019s line does not decrypt', () => {
    const key = attackKeygen(N, Q60, seededRandom('decrypt-wrong'));
    const rng = seededRandom('decrypt-wrong-msg');
    for (let t = 0; t < 10; t++) {
      const { message, c } = toyEncrypt(key.h, Q60, rng);
      const got = decryptWith(ternary(N, rng), c, Q60);
      if (got) expect(bitsMatching(got, message)).toBeLessThan(N);
    }
  });

  it('decrypts at the page\u2019s own parameters, on a key that needed the public rescale', async () => {
    const key = attackKeygen(128, OVERSTRETCHED_Q, seededRandom('run8-77'));
    const out = await runSubfieldAttack(key, 8);
    expect(out.d).toBe(257n);
    const { message, c } = toyEncrypt(key.h, OVERSTRETCHED_Q, seededRandom('decrypt-page-msg'));
    const got = decryptWith(out.attackerX!, c, OVERSTRETCHED_Q);
    expect(got).not.toBeNull();
    expect(bitsMatching(got!, message)).toBe(128);
  });
});
