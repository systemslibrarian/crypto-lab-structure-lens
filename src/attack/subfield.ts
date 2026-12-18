/**
 * The Albrecht–Bai–Ducas subfield attack (CRYPTO 2016, ePrint 2016/127),
 * executed live on a toy overstretched NTRU key the page generates itself.
 *
 * What the attack does, and what each piece here is:
 *
 *  1. NORM THE PUBLIC KEY DOWN. h lives in R_n = Z[x]/(x^n+1); the relative
 *     norm N(a) = a(x)·a(−x) maps R_n onto the subring R_m with m = n/2.
 *     Applied r = log2(n/m) times it takes h into R_m, and the key relation
 *     h·f = g (mod q) travels with it: h′·f′ = g′ (mod q) for
 *     (f′, g′) = (N^r f, N^r g) — §3.1 and §3.2 of the paper.
 *
 *  2. REDUCE THE SUBFIELD LATTICE. Λ = {(u,v) ∈ R_m² : h′·u ≡ v (mod q)} has
 *     dimension 2m instead of 2n. ABD's Theorem 2 (§3.2): if the ideals ⟨f′⟩
 *     and ⟨g′⟩ are coprime, any vector of Λ shorter than q/‖(f′,g′)‖ is of
 *     the form w·(f′,g′) for some w in the subring. When q is overstretched
 *     the normed key sits far below the Gaussian heuristic of Λ, LLL finds
 *     such vectors, and it finds them in dimension 2m rather than 2n. When q
 *     is too small for this depth the normed key is not unusually short at
 *     all, LLL returns generic vectors, and the attack fails — the two
 *     regimes this exhibit runs side by side.
 *
 *     The coprimality hypothesis is not decoration. For a few percent of
 *     keys the two normed halves share a prime factor — the prime above 2
 *     when f(1) and g(1) are both even, or a prime above 257, 769, 7681, …
 *     (primes ≡ 1 mod 2n split completely here) — and then the short vectors
 *     are FRACTIONAL multiples w·(f′,g′), with that prime in w's denominator.
 *
 *  3. LIFT (§3.3, equation 20). For a candidate (x′,y′) ∈ Λ:
 *       x = L(x′),   y = L(y′)·h·L(h′)^{-1} (mod q),
 *     where L is the canonical inclusion of R_m into R_n. If (x′,y′) =
 *     w·(f′,g′) with w integral, then (x,y) = u·(f,g) in R_n² for an
 *     integral u: a short multiple of the SECRET key, which is what the
 *     paper's attack recovers.
 *
 *  3′. RESCALE, FROM PUBLIC DATA ONLY. When w is fractional, x is still short
 *     but y ≡ (a/d)·g (mod q) with a/d not integral, so y is a residue near
 *     q in size. The attacker finds d from y alone: each coefficient y_i is
 *     s_i/t_i (mod q) for small s_i, t_i, recovered by rational reconstruction
 *     (the half-extended Euclidean algorithm, unique below √(q/2)); d is the
 *     lcm of the t_i. Then (X, Y) = (d·x, centre(d·y mod q)) is a short vector
 *     of the full NTRU lattice. For most keys d = 1 and nothing changes.
 *
 *  4. THE REFEREE. Nobody takes steps 3 and 3′ at their word. The referee
 *     receives the attacker's (X, Y) and decides, over the integers, whether
 *     it lies on the key's line: (X, Y) = (a/b)·(f, g) for an integral a and
 *     a small b. It computes the multiplier exactly with the Galois identity
 *       f^{-1} = (∏_{σ≠id} σ(f)) / N_{K/Q}(f),
 *     where the product runs over the non-trivial automorphisms
 *     σ_k: ζ ↦ ζ^k (k odd, k ≠ 1) of Q(ζ_2n). Both the product P and the field
 *     norm N = f·P are computed exactly over Z (N comes out a constant
 *     polynomial, which the code asserts — a free correctness check), so
 *     a/b = X·P/N in lowest terms, with no rational arithmetic anywhere. Then
 *     BOTH halves must hold exactly over Z: a·f = b·X and a·g = b·Y. A pair
 *     off the key's line fails the second equation even when the first
 *     passes, and the referee also refuses any pair that is not short in
 *     both halves.
 *
 * This is cryptanalysis of a toy key the page itself generated, at parameters
 * chosen to be overstretched on purpose. It recovers a multiple of that toy
 * key and of nothing else; no deployed scheme's parameters are in this
 * regime (Exhibit 4 shows where they sit).
 */
import { center, embed, equal, invertModQ, isZero, log2Norm, maxAbs, modq, mul, normDown, rotate, scale, zero, type Poly } from '../ring/poly';
import { ternary, type RandomSource } from '../ring/rand';
import { log2GaussianHeuristic, type ToyKey } from '../ntru/toy';
import { IntLLL } from '../lattice/lll';

/**
 * The overstretched modulus: 2^128 − 159, the largest prime below 2^128.
 * Hardcoded rather than searched for at run time, because `primes.ts` is only
 * deterministic below 3.317·10^24 ≈ 2^81. Verified offline by Miller–Rabin
 * against the first thirteen prime bases and two hundred random bases.
 */
export const OVERSTRETCHED_Q = (1n << 128n) - 159n;

/**
 * A key the attack can run against: like the toy key, but g must also be
 * invertible mod q, because the lift divides by L(h′) — and h′ = N^r(g)/N^r(f)
 * is invertible exactly when g is.
 */
export function attackKeygen(n: number, q: bigint, rng: RandomSource): ToyKey {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const f = ternary(n, rng);
    const g = ternary(n, rng);
    const fi = invertModQ(f, q);
    if (!fi) continue;
    const gi = invertModQ(g, q);
    if (!gi) continue; // the lift needs L(h') invertible mod q
    const h = modq(mul(g, fi), q);
    return { n, q, f, g, h };
  }
  throw new Error('attackKeygen: no key with f and g both invertible in 1000 attempts');
}

/** The relative norm applied r times, reduced mod q each time (h is public). */
export function normDownTimes(a: Poly, r: number, q: bigint): Poly {
  let out = a;
  for (let i = 0; i < r; i++) out = modq(normDown(out), q);
  return out;
}

/** The relative norm applied r times over Z (for measuring the secret). */
export function normDownTimesExact(a: Poly, r: number): Poly {
  let out = a;
  for (let i = 0; i < r; i++) out = normDown(out);
  return out;
}

/**
 * Basis rows of the subfield NTRU lattice {(u,v) ∈ R_m² : h′·u ≡ v (mod q)},
 * dimension 2m: the m rows (x^i, x^i·h′) and the m rows (0, q·x^i).
 */
export function subfieldLattice(hp: Poly, q: bigint): bigint[][] {
  const m = hp.length;
  const rows: bigint[][] = [];
  for (let i = 0; i < m; i++) {
    const u = zero(m);
    u[i] = 1n;
    rows.push([...u, ...modq(rotate(hp, i), q)]);
  }
  for (let i = 0; i < m; i++) {
    const u = zero(m);
    const v = zero(m);
    v[i] = q;
    rows.push([...u, ...v]);
  }
  return rows;
}

/** σ_k: the automorphism ζ ↦ ζ^k of Q(ζ_2n), acting on R_n: f(x) ↦ f(x^k). */
export function conjugate(f: Poly, k: number): Poly {
  const n = f.length;
  const out = zero(n);
  for (let i = 0; i < n; i++) {
    const c = f[i]!;
    if (c === 0n) continue;
    const e = (i * k) % (2 * n);
    if (e < n) out[e]! += c;
    else out[e - n]! -= c;
  }
  return out;
}

/**
 * P = ∏_{σ ≠ id} σ(f) over Z, and N = f·P = N_{K/Q}(f), which must be a
 * constant (an ordinary integer) because it is fixed by every automorphism.
 */
export function conjugateProduct(f: Poly): { product: Poly; norm: bigint } {
  const n = f.length;
  let p: Poly = zero(n);
  p[0] = 1n;
  for (let k = 3; k < 2 * n; k += 2) p = mul(p, conjugate(f, k));
  const nf = mul(f, p);
  for (let i = 1; i < n; i++) {
    if (nf[i]! !== 0n) throw new Error('conjugateProduct: the field norm is not constant; f or the ring is wrong');
  }
  return { product: p, norm: nf[0]! };
}

/** Integer square root: the largest r with r² ≤ n. */
export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new RangeError('isqrt: negative input');
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) break;
    x = y;
  }
  while (x * x > n) x -= 1n;
  while ((x + 1n) * (x + 1n) <= n) x += 1n;
  return x;
}

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

/**
 * The shortness bound used on both sides of the attack: ⌊√(q/2)⌋. Below it a
 * fraction s/t mod q is unique (rational reconstruction), and a lattice vector
 * with every coefficient below it is unmistakably short at this q.
 */
export function shortBound(q: bigint): bigint {
  return isqrt(q / 2n);
}

/**
 * Rational reconstruction: the fraction s/t (lowest terms, t > 0) with
 * s ≡ t·a (mod q) and |s|, t ≤ bound, by the half-extended Euclidean
 * algorithm; null when there is none. Unique whenever bound ≤ √(q/2).
 */
export function rationalReconstruct(a: bigint, q: bigint, bound: bigint): { s: bigint; t: bigint } | null {
  let r0 = q;
  let r1 = ((a % q) + q) % q;
  let t0 = 0n;
  let t1 = 1n;
  // Invariant: r_i ≡ t_i·a (mod q).
  while (r1 > bound) {
    const k = r0 / r1;
    [r0, r1] = [r1, r0 - k * r1];
    [t0, t1] = [t1, t0 - k * t1];
  }
  let s = r1;
  let t = t1;
  if (t < 0n) {
    s = -s;
    t = -t;
  }
  if (t === 0n || t > bound) return null;
  const c = gcd(s, t);
  return { s: s / c, t: t / c };
}

/**
 * Step 3′, from PUBLIC data only: find the smallest d that makes d·y short.
 * Each coefficient y_i is reconstructed as s_i/t_i (mod q); d is the lcm of
 * the t_i, and Y = centre(d·y mod q). Returns null when some coefficient has
 * no small fraction, or when the rescaled pair is not short — in which case
 * this candidate gives the attacker nothing.
 */
export function publicRescale(x: Poly, y: Poly, q: bigint): { d: bigint; X: Poly; Y: Poly } | null {
  const bound = shortBound(q);
  let d = 1n;
  for (const c of y) {
    const r = rationalReconstruct(c, q, bound);
    if (!r) return null;
    d = (d / gcd(d, r.t)) * r.t;
    if (d > bound) return null;
  }
  const X = scale(x, d);
  const Y = center(scale(y, d), q);
  if (isZero(X) || maxAbs(X) >= bound || maxAbs(Y) >= bound) return null;
  return { d, X, Y };
}

/** The largest multiplier denominator the referee will accept. */
export const MAX_MULTIPLIER_DENOMINATOR = 1n << 16n;

export interface KeyRelation {
  /** (X, Y) = (aNum/b)·(f, g) exactly over Z, with b ≤ MAX_MULTIPLIER_DENOMINATOR. */
  readonly aNum: Poly;
  readonly b: bigint;
  /** ‖aNum‖∞, for display. */
  readonly maxAbsA: bigint;
}

/**
 * The referee. Given the attacker's pair (X, Y) and the secret (f, g), decide
 * whether (X, Y) lies on the key's line: (X, Y) = (a/b)·(f, g) with a integral
 * and b small, BOTH halves exactly over Z, and (X, Y) short in both halves.
 *
 * The multiplier is computed, not searched for: a/b = X·f^{-1} = X·P/N in
 * lowest terms, by the Galois identity f^{-1} = (∏_{σ≠id} σ(f)) / N_{K/Q}(f),
 * with P and the integer norm N computed exactly over Z. Why b can exceed 1:
 * when ⟨f⟩ and ⟨g⟩ — or their norms ⟨f′⟩ and ⟨g′⟩ — share a prime factor, the
 * lattice contains fractional multiples of the key; ABD's Theorem 2 excludes
 * that case by hypothesis, and the referee reports the denominator it finds
 * rather than hiding it. A generic vector has b near N itself, astronomically
 * above the limit.
 */
export function keyMultiple(
  X: Poly,
  Y: Poly,
  f: Poly,
  g: Poly,
  q: bigint,
  /** Precomputed ∏σ(f) and N_{K/Q}(f); computed here when omitted. */
  conj: { product: Poly; norm: bigint } = conjugateProduct(f),
): KeyRelation | null {
  if (isZero(X)) return null;
  const bound = shortBound(q);
  if (maxAbs(X) >= bound || maxAbs(Y) >= bound) return null;
  const { product, norm } = conj;
  if (norm === 0n) return null;
  const absNorm = norm < 0n ? -norm : norm;
  const num = mul(X, product);
  let content = absNorm;
  for (const c of num) content = gcd(content, c);
  // a/b = num/N in lowest terms; b > 0.
  const b = absNorm / content;
  if (b > MAX_MULTIPLIER_DENOMINATOR) return null;
  const a = num.map((c) => (c * b) / norm);
  if (isZero(a)) return null;
  // a·f = b·X, exactly over Z.
  if (!equal(mul(a, f), scale(X, b))) return null;
  // a·g = b·Y, exactly over Z: the same multiplier must carry the other half.
  if (!equal(mul(a, g), scale(Y, b))) return null;
  return { aNum: a, b, maxAbsA: maxAbs(a) };
}

export interface AttackOutcome {
  /** True when the referee accepted a candidate as a multiple of the key. */
  readonly ok: boolean;
  /** Why it failed: 'no candidate is a multiple of the key' when the referee rejected everything. */
  readonly why: string;
  readonly key: ToyKey;
  /** Subfield degree m, lattice dimension 2m, norm-down steps r. */
  readonly m: number;
  readonly dim: number;
  readonly r: number;
  /** LLL swap count and the shortest reduced row (what reduction found). */
  readonly swaps: number;
  readonly log2ShortestRow: number;
  /** log2 ‖(N^r f, N^r g)‖ — the normed key, measured from the secret. */
  readonly log2NormedKey: number;
  /** log2 of the Gaussian heuristic of the subfield lattice at this q. */
  readonly log2Heuristic: number;
  /** On success: the accepted row index, its public rescale d, the proven relation, and the pair. */
  readonly idx: number | null;
  readonly d: bigint | null;
  readonly relation: KeyRelation | null;
  readonly X: Poly | null;
  readonly Y: Poly | null;
  /**
   * The attacker's own pick, made WITHOUT the secret: the first reduced row
   * whose publicly rescaled pair is short. This, not the referee's choice, is
   * what the decryption demonstration uses.
   */
  readonly attackerRow: number | null;
  readonly attackerX: Poly | null;
  /** How many of the 2m reduced rows the referee examined. */
  readonly candidatesChecked: number;
  readonly lllMs: number;
}

/**
 * ABD §3.3, equation 20: lift a subfield candidate (x′, y′) back to the full
 * ring, x = L(x′) and y = L(y′)·h·L(h′)^{-1} (mod q), where L(h′)^{-1} is the
 * inverse of the embedded normed public key, computed once per attack and
 * passed in. If the candidate is an integral multiple of the normed key, the
 * lifted pair is a multiple of the true key; if it is a fractional one,
 * publicRescale finishes the job.
 */
export function liftCandidate(
  hpLiftInv: Poly,
  h: Poly,
  q: bigint,
  step: number,
  xp: Poly,
  yp: Poly,
): { x: Poly; y: Poly } {
  const x = embed(xp, step);
  const y = modq(mul(modq(mul(embed(yp, step), hpLiftInv), q), h), q);
  return { x, y };
}

/**
 * Run the attack end to end. `yieldToUI` is called between chunks so the page
 * can repaint its progress line (the LLL at dimension 32 takes under a
 * minute); it receives a human-readable status and the swap count so far.
 */
export async function runSubfieldAttack(
  key: ToyKey,
  m: number,
  yieldToUI: (status: string, swaps: number) => Promise<void> = async () => {},
): Promise<AttackOutcome> {
  const n = key.n;
  const q = key.q;
  const r = Math.round(Math.log2(n / m));
  if (n !== m << r) throw new RangeError(`runSubfieldAttack: ${n} is not ${m} scaled by a power of two`);
  // 1. Norm the public key down into the subfield (public information only).
  const hp = normDownTimes(key.h, r, q);
  // 2. Build and reduce the subfield lattice.
  const basis = subfieldLattice(hp, q);
  await yieldToUI(`Reducing a dimension-${2 * m} lattice…`, 0);
  const engine = new IntLLL(basis);
  const t0 = Date.now();
  while (!engine.runFor(150)) await yieldToUI(`Reducing a dimension-${2 * m} lattice…`, engine.swaps);
  const lllMs = Date.now() - t0;
  const rows = engine.b;
  const log2ShortestRow = Math.min(...rows.map((row) => log2Norm(row.slice(0, m), row.slice(m))));
  // The referee's own measurement of the normed key, from the secret.
  const fp = normDownTimesExact(key.f, r);
  const gp = normDownTimesExact(key.g, r);
  const log2NormedKey = log2Norm(fp, gp);
  const log2Heuristic = log2GaussianHeuristic(m, q);
  // 3. Lift each reduced row back to R_n, rescale it publicly, and let the referee judge it.
  await yieldToUI('Lifting candidates and running the referee…', engine.swaps);
  const step = n / m;
  const hpLiftInv = invertModQ(embed(hp, step), q); // L(h')^{-1} mod q; exists because g is
  if (!hpLiftInv) throw new Error('runSubfieldAttack: L(h\u2032) is not invertible mod q');
  // The referee's Galois product ∏σ(f) does not depend on the candidate, so it
  // is computed once for the whole run rather than once per lifted row.
  const conj = conjugateProduct(key.f);
  let idx: number | null = null;
  let d: bigint | null = null;
  let relation: KeyRelation | null = null;
  let X: Poly | null = null;
  let Y: Poly | null = null;
  let attackerRow: number | null = null;
  let attackerX: Poly | null = null;
  let candidatesChecked = 0;
  for (let i = 0; i < rows.length && idx === null; i++) {
    const xp = rows[i]!.slice(0, m);
    const yp = rows[i]!.slice(m);
    const { x, y } = liftCandidate(hpLiftInv, key.h, q, step, xp, yp);
    // 3′. Public rescale. Where it finds nothing short, the candidate goes to
    // the referee unscaled, and the referee's shortness rule rejects it.
    const scaled = publicRescale(x, y, q);
    const di = scaled ? scaled.d : 1n;
    const Xi = scaled ? scaled.X : x;
    const Yi = scaled ? scaled.Y : center(y, q);
    if (scaled && attackerRow === null) {
      attackerRow = i;
      attackerX = scaled.X;
    }
    candidatesChecked++;
    const rel = keyMultiple(Xi, Yi, key.f, key.g, q, conj);
    if (rel) {
      idx = i;
      d = di;
      relation = rel;
      X = Xi;
      Y = Yi;
    }
  }
  return {
    ok: idx !== null,
    why: idx === null ? 'no candidate is a multiple of the key' : 'key multiple recovered',
    key,
    m,
    dim: 2 * m,
    r,
    swaps: engine.swaps,
    log2ShortestRow,
    log2NormedKey,
    log2Heuristic,
    idx,
    d,
    relation,
    X,
    Y,
    attackerRow,
    attackerX,
    candidatesChecked,
    lllMs,
  };
}
