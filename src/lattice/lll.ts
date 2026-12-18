/**
 * Exact integer LLL (Lenstra–Lenstra–Lovász) over BigInt.
 *
 * The subfield attack reduces a lattice whose entries are as large as q
 * (q ≈ 2^128 in the overstretched regime), where floating-point Gram–Schmidt
 * loses the μ coefficients entirely: at dimension 32 the rounding error in a
 * float μ is already of the order of the quantity being compared. So this
 * implementation is the all-integer variant (Cohen, "A Course in
 * Computational Algebraic Number Theory", Algorithm 2.6.7), in which every
 * stored quantity is an integer:
 *
 *   b[i]        the basis vectors (BigInt entries, never scaled)
 *   lam[i][j]   μ[i][j] · D[j]            (only rows ≤ the current k are valid)
 *   D[j]        the Gram determinant of b[0..j], with D[-1] := 1
 *   B[j]        D[j-1] · b*_j, an integer vector (‖b*_j‖² = D[j]/D[j-1])
 *
 * The formulas, each derived from those definitions and verified against a
 * from-scratch rational Gram–Schmidt in `lll.test.ts`:
 *
 *   advance row i:  lam[i][j] = ⟨b_i, B_j⟩;
 *                   B_i by the recursion
 *                   v ← (v·D[t] − lam[i][t]·B[t]) / D[t-1]   (exact division)
 *                   D[i] = ‖B_i‖² / D[i-1]                    (exact division)
 *   size-reduce (i,j): r = round(lam[i][j]/D[j]); b_i −= r·b_j;
 *                   lam[i][t] −= r·lam[j][t] (t < j); lam[i][j] −= r·D[j]
 *   Lovász at k:   swap iff D[k-2]·D[k] + lam[k][k-1]² < δ·D[k-1]², δ = 99/100
 *   swap at k:     new D[k-1] = (D[k-2]·D[k] + t²) / D[k-1], t = lam[k][k-1]
 *                   new B[k-1] = (D[k-2]·B[k] + t·B[k-1]) / D[k-1]   (exact)
 *                   new B[k]   = (D[k]·B[k-1] − t·B[k]) / D[k-1]     (exact)
 *                   lam[k][k-1] is unchanged; lam[k][j] ↔ lam[k-1][j] (j < k-1)
 *
 * Rows above the current k are dropped after a swap and recomputed fresh on
 * the next advance, so no stale value is ever read.
 *
 * The reduction is interruptible: `runFor(ms)` works the loop for a time
 * budget and returns whether it finished, so the page can repaint a progress
 * line between chunks (the reduction at dimension 32 takes minutes, and the
 * reader watches the swap counter move).
 */

/** Floor division for positive divisors; the rounding in size reduction needs floor semantics. */
function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b === 0n || a >= 0n ? q : q - 1n;
}

function dot(a: readonly bigint[], b: readonly bigint[]): bigint {
  let s = 0n;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

export class IntLLL {
  readonly b: bigint[][];
  swaps = 0;
  private k = 0;
  private readonly d: number;
  private readonly D: bigint[];
  private readonly lam: bigint[][];
  private readonly B: bigint[][];
  private readonly deltaNum: bigint;
  private readonly deltaDen: bigint;

  constructor(basis: readonly (readonly bigint[])[], deltaNum = 99n, deltaDen = 100n) {
    this.b = basis.map((row) => [...row]);
    this.d = basis.length;
    const dim = basis[0]!.length;
    this.D = Array.from({ length: this.d }, () => 0n);
    this.lam = Array.from({ length: this.d }, () => Array.from({ length: this.d }, () => 0n));
    this.B = Array.from({ length: this.d }, () => Array.from({ length: dim }, () => 0n));
    this.deltaNum = deltaNum;
    this.deltaDen = deltaDen;
    this.advance();
  }

  /** D[j] with the convention D[-1] = 1. */
  private dAt(j: number): bigint {
    return j < 0 ? 1n : this.D[j]!;
  }

  /** Compute row `this.k` against every row above it. */
  private advance(): void {
    const i = this.k;
    for (let j = 0; j < i; j++) this.lam[i]![j] = dot(this.b[i]!, this.B[j]!);
    let v = [...this.b[i]!];
    for (let t = 0; t < i; t++) {
      const dt = this.D[t]!;
      const lt = this.lam[i]![t]!;
      const bt = this.B[t]!;
      const prev = this.dAt(t - 1);
      v = v.map((x, idx) => (x * dt - lt * bt[idx]!) / prev);
    }
    this.B[i] = v;
    this.D[i] = dot(v, v) / this.dAt(i - 1);
  }

  /** One main-loop iteration at `this.k`. Returns false when the basis is reduced. */
  step(): boolean {
    if (this.k >= this.d) return false;
    const k = this.k;
    // Size-reduce row k against j = k-1 … 0.
    for (let j = k - 1; j >= 0; j--) {
      const lamKJ = this.lam[k]![j]!;
      const dj = this.D[j]!;
      if (2n * (lamKJ < 0n ? -lamKJ : lamKJ) <= dj) continue;
      // round(lam/D) with ties away from zero, by floor on the doubled value
      let r = floorDiv(2n * lamKJ + dj, 2n * dj);
      if (r === 0n) r = floorDiv(2n * lamKJ - dj, 2n * dj);
      if (r === 0n) continue;
      const bk = this.b[k]!;
      const bj = this.b[j]!;
      for (let x = 0; x < bk.length; x++) bk[x]! -= r * bj[x]!;
      for (let t = 0; t < j; t++) this.lam[k]![t]! -= r * this.lam[j]![t]!;
      this.lam[k]![j]! -= r * dj;
    }
    // Row k's B and D are stale after size reduction: recompute them.
    this.recomputeBD(k);
    if (k === 0) {
      this.k = 1;
      if (this.k < this.d) this.advance();
      return this.k < this.d;
    }
    // Lovász: swap iff D[k-2]·D[k] + lam² < δ·D[k-1]².
    const lhs = this.dAt(k - 2) * this.D[k]! + this.lam[k]![k - 1]! ** 2n;
    const rhs = this.D[k - 1]! ** 2n;
    if (this.deltaDen * lhs >= this.deltaNum * rhs) {
      this.k = k + 1;
      if (this.k < this.d) this.advance();
    } else {
      this.swap(k);
      this.k = Math.max(k - 1, 1);
    }
    return this.k < this.d;
  }

  /** Recompute B[i] and D[i] from b[i] and the (still valid) lam[i][·]. */
  private recomputeBD(i: number): void {
    let v = [...this.b[i]!];
    for (let t = 0; t < i; t++) {
      const dt = this.D[t]!;
      const lt = this.lam[i]![t]!;
      const bt = this.B[t]!;
      v = v.map((x, idx) => (x * dt - lt * bt[idx]!) / this.dAt(t - 1));
    }
    this.B[i] = v;
    this.D[i] = dot(v, v) / this.dAt(i - 1);
  }

  /** Swap rows k-1 and k, updating every derived quantity exactly. */
  private swap(k: number): void {
    const bk = this.b[k]!;
    this.b[k] = this.b[k - 1]!;
    this.b[k - 1] = bk;
    for (let j = 0; j < k - 1; j++) {
      const t = this.lam[k]![j]!;
      this.lam[k]![j] = this.lam[k - 1]![j]!;
      this.lam[k - 1]![j] = t;
    }
    const t = this.lam[k]![k - 1]!;
    const dm2 = this.dAt(k - 2);
    const dm1 = this.D[k - 1]!;
    const dk = this.D[k]!;
    const bKm1 = this.B[k - 1]!;
    const bK = this.B[k]!;
    this.B[k - 1] = bK.map((x, idx) => (dm2 * x + t * bKm1[idx]!) / dm1);
    this.B[k] = bKm1.map((x, idx) => (dk * x - t * bK[idx]!) / dm1);
    this.D[k - 1] = (dm2 * dk + t * t) / dm1;
    this.swaps++;
    // Rows above k are dropped; advance() recomputes them fresh.
  }

  /** Work for at most `budgetMs`; returns true when the basis is reduced. */
  runFor(budgetMs: number): boolean {
    const deadline = Date.now() + budgetMs;
    while (this.step()) {
      if (Date.now() > deadline) return false;
    }
    return true;
  }

  /** Run to completion. */
  run(): void {
    while (this.step()) {
      /* step until false */
    }
  }

  /**
   * The derived state, exposed so a test can verify it against an independent
   * rational Gram–Schmidt: the Gram determinants D, the scaled μ·D values in
   * `lam`, the scaled orthogonal vectors in `B`, and the loop position.
   */
  snapshot(): { b: readonly (readonly bigint[])[]; D: readonly bigint[]; lam: readonly (readonly bigint[])[]; B: readonly (readonly bigint[])[]; k: number } {
    return { b: this.b, D: this.D, lam: this.lam, B: this.B, k: this.k };
  }
}

/** Reduce once and return the basis and the swap count. */
export function lllReduce(basis: readonly (readonly bigint[])[]): { basis: bigint[][]; swaps: number } {
  const engine = new IntLLL(basis);
  engine.run();
  return { basis: engine.b, swaps: engine.swaps };
}
