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
 *     dimension 2m instead of 2n. Theorem 2: any of its vectors shorter than
 *     q/‖(f,g)‖ is of the form w·(f′,g′) for some w in the subring. When q is
 *     overstretched the normed key (f′,g′) sits far below the Gaussian
 *     heuristic of Λ, LLL finds such vectors, and it finds them in dimension
 *     2m rather than 2n. When q is moderate the normed key is not unusually
 *     short at all, LLL returns generic vectors, and the attack fails — the
 *     two regimes this exhibit runs side by side.
 *
 *  3. LIFT (§3.3, equation 20). For a candidate (x′,y′) ∈ Λ:
 *       x = L(x′),   y = L(y′)·h·L(h′)^{-1} (mod q),
 *     where L is the canonical inclusion of R_m into R_n. If (x′,y′) =
 *     w·(f′,g′), then (x,y) = u·(f,g) in R_n² for an integral u: a short
 *     multiple of the SECRET key, which is what the paper's attack recovers.
 *
 *  4. THE REFEREE. Nobody takes step 3's word for anything. For each lifted
 *     candidate the referee decides, over the integers, whether x really is
 *     an integral multiple of f — using the Galois-theoretic identity
 *       f^{-1} = (∏_{σ≠id} σ(f)) / N_{K/Q}(f),
 *     where the product runs over the non-trivial automorphisms
 *     σ_k: ζ ↦ ζ^k (k odd, k ≠ 1) of Q(ζ_2n). Both the product P and the
 *     field norm N = f·P are computed exactly over Z (N comes out a constant
 *     polynomial, which the code asserts — a free correctness check), so
 *     "x = u·f has an integral solution u" is the coefficientwise divisibility
 *     test N | (x·P), with no rational arithmetic anywhere. A candidate that
 *     passes must still prove itself twice more: u·f = x exactly over Z, and
 *     y ≡ u·g (mod q). A wrong pair fails at least one of the three.
 *
 * This is cryptanalysis of a toy key the page itself generated, at parameters
 * chosen to be overstretched on purpose. It recovers a multiple of that toy
 * key and of nothing else; no deployed scheme's parameters are in this
 * regime (Exhibit 4 shows where they sit).
 */
import { embed, equal, invertModQ, log2Norm, maxAbs, modq, mul, normDown, rotate, scale, zero, type Poly } from '../ring/poly';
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

export interface KeyRelation {
  /** x = (aNum/b)·f over Q, with b a small power of two (see keyMultiple). */
  readonly aNum: Poly;
  readonly b: bigint;
  /** ‖aNum‖∞, for display. */
  readonly maxAbsA: bigint;
}

/**
 * The referee. Given a lifted candidate (x, y) and the secret (f, g), decide
 * whether (x, y) is a rational multiple of (f, g): x = (a/b)·f over Q with a
 * small b, and y ≡ (a/b)·g (mod q).
 *
 * Why a denominator is needed at all: the rotation sublattice spanned by the
 * key's shifts is NOT primitive inside the NTRU lattice (Kirchner and Fouque,
 * EUROCRYPT 2017, §3 — "all the shifts form a sublattice with small volume",
 * and its closure is an overlattice). Concretely, in Z[x]/(x^m+1) the
 * all-ones polynomial t satisfies t·(x−1) = −2, so the lattice can contain
 * halves of key multiples; and the norm map itself can make every coefficient
 * of N^r(f) even (N^r(f) ≡ f(1)·(1,…,1) mod 2 once 2^r ≥ m), in which case
 * the PRIMITIVE short vector in the key's direction is (f′/2, g′/2). LLL
 * finds the primitive vector, so the referee tests b = 1, 2, 4, … and reports
 * which one succeeded. A generic vector is not a multiple for any small b.
 *
 * The integrality test itself is fraction-free, via the Galois identity
 * f^{-1} = (∏_{σ≠id} σ(f)) / N_{K/Q}(f): both the product P and the integer
 * norm N = f·P are computed exactly over Z, and "b·x = a·f for an integral a"
 * is the coefficientwise divisibility test N | (b·x·P).
 */
export function keyMultiple(
  x: Poly,
  f: Poly,
  g: Poly,
  y: Poly,
  q: bigint,
  /** Precomputed ∏σ(f) and N_{K/Q}(f); computed here when omitted. */
  conj: { product: Poly; norm: bigint } = conjugateProduct(f),
): KeyRelation | null {
  const { product, norm } = conj;
  if (norm === 0n) return null;
  const n = x.length;
  for (let e = 0; e <= 6; e++) {
    const b = 1n << BigInt(e);
    // a = b·x·f^{-1} = (b·x·P)/N, integral iff N divides every coefficient.
    const num = mul(scale(x, b), product);
    let integral = true;
    const a: Poly = zero(n);
    for (let i = 0; i < n; i++) {
      const c = num[i]!;
      if (c % norm !== 0n) {
        integral = false;
        break;
      }
      a[i] = c / norm;
    }
    if (!integral) continue;
    if (a.every((c) => c === 0n)) continue;
    // a·f = b·x, exactly over Z.
    if (!equal(mul(a, f), scale(x, b))) continue;
    // a·g ≡ b·y (mod b·q): the same key relation, carried by y.
    const ag = mul(a, g);
    const bq = b * q;
    let match = true;
    for (let i = 0; i < n; i++) {
      if ((ag[i]! - b * y[i]!) % bq !== 0n) {
        match = false;
        break;
      }
    }
    if (!match) continue;
    return { aNum: a, b, maxAbsA: maxAbs(a) };
  }
  return null;
}

export interface AttackOutcome {
  /** True when the referee accepted a lifted candidate as a key multiple. */
  readonly ok: boolean;
  /** Why it failed: 'no integral multiple' when the referee rejected everything. */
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
  /** On success: the accepted row index, the proven key relation, and the pair. */
  readonly idx: number | null;
  readonly relation: KeyRelation | null;
  readonly x: Poly | null;
  readonly y: Poly | null;
  /** How many of the 2m reduced rows the referee examined. */
  readonly candidatesChecked: number;
  readonly lllMs: number;
}

/**
 * ABD §3.3, equation 20: lift a subfield candidate (x′, y′) back to the full
 * ring, x = L(x′) and y = L(y′)·h·L(h′)^{-1} (mod q), where L(h′)^{-1} is the
 * inverse of the embedded normed public key, computed once per attack and
 * passed in. If the candidate is a multiple of the normed key, the lifted
 * pair is a multiple of the true key.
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
  // 3. Lift each reduced row back to R_n and let the referee judge it.
  await yieldToUI('Lifting candidates and running the referee…', engine.swaps);
  const step = n / m;
  const hpLiftInv = invertModQ(embed(hp, step), q); // L(h')^{-1} mod q; exists because g is
  if (!hpLiftInv) throw new Error('runSubfieldAttack: L(h\u2032) is not invertible mod q');
  // The referee's Galois product ∏σ(f) does not depend on the candidate, so it
  // is computed once for the whole run rather than once per lifted row.
  const conj = conjugateProduct(key.f);
  let idx: number | null = null;
  let relation: KeyRelation | null = null;
  let x: Poly | null = null;
  let y: Poly | null = null;
  let candidatesChecked = 0;
  for (let i = 0; i < rows.length && idx === null; i++) {
    const xp = rows[i]!.slice(0, m);
    const yp = rows[i]!.slice(m);
    const { x: xi, y: yi } = liftCandidate(hpLiftInv, key.h, q, step, xp, yp);
    candidatesChecked++;
    const rel = keyMultiple(xi, key.f, key.g, yi, q, conj);
    if (rel) {
      idx = i;
      relation = rel;
      x = xi;
      y = yi;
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
    relation,
    x,
    y,
    candidatesChecked,
    lllMs,
  };
}
