/**
 * The public matrix of each lattice family, built from one seed.
 *
 * Every family publishes a matrix A over Z_q that multiplies a short secret.
 * What differs is how many independent numbers A is made of:
 *
 *   plain LWE    D × D independent entries            (FrodoKEM's shape)
 *   Ring-LWE     one polynomial a of degree D          (k = 1)
 *   Module-LWE   k × k polynomials of degree D / k     (ML-KEM's shape)
 *   NTRU         one polynomial h = g / f              (the secret is a ratio)
 *
 * Multiplication by a polynomial in Z_q[x]/(x^n + 1) is the negacyclic matrix
 * M_a: column j holds the coefficients of x^j·a, so entry (i, j) is a_(i−j)
 * when i ≥ j and −a_(n+i−j) when i < j. Every cell of a structured matrix is
 * therefore ± one of the seed's numbers, and this module records which.
 *
 * Expansion is SHAKE128(seed ‖ family label) read as 16-bit words, kept below
 * the largest multiple of q and reduced mod q, so each number is uniform in
 * Z_q. The lab's own construction for display; no standard's byte format is
 * claimed (ML-KEM samples A in the NTT domain, FIPS 203 Algorithm 7).
 */
import { invertModQ, mulMod } from '../ring/poly';
import { seededRandom, ternary, uniformModQ } from '../ring/rand';

export type Family = 'lwe' | 'ring' | 'module' | 'ntru';

export const FAMILIES: readonly Family[] = ['lwe', 'ring', 'module', 'ntru'];

export const FAMILY_LABEL: Record<Family, string> = {
  lwe: 'Plain LWE',
  ring: 'Ring-LWE',
  module: 'Module-LWE',
  ntru: 'NTRU',
};

/** The toy size: every family's matrix is D × D, so the grids compare directly. */
export const D = 16;
/** Module rank for the Module-LWE grid (degree D / K = 8). */
export const K = 2;
/** ML-KEM's modulus (FIPS 203, §8). */
export const Q = 3329;

export interface Cell {
  readonly value: number;
  /** Index of the seed number this cell copies, and the sign it carries. */
  readonly source: number;
  readonly sign: 1 | -1;
}

export interface FamilyMatrix {
  readonly family: Family;
  readonly size: number;
  readonly q: number;
  readonly cells: Cell[][];
  /** The independent numbers the matrix is built from. */
  readonly seedNumbers: number[];
  /** A sentence naming what those numbers are. */
  readonly sourceShape: string;
}

function negacyclicCells(a: readonly number[], q: number, offset: number, rowBase: number, colBase: number, into: Cell[][]): void {
  const n = a.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const wrap = i < j;
      const idx = wrap ? n + i - j : i - j;
      const raw = a[idx]!;
      const value = wrap ? (q - raw) % q : raw;
      into[rowBase + i]![colBase + j] = { value, source: offset + idx, sign: wrap ? -1 : 1 };
    }
  }
}

function blank(size: number): Cell[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => ({ value: 0, source: -1, sign: 1 as const })));
}

/** h = g / f mod q for a toy ternary key drawn from the same seed. */
export function toyNtruPublicKey(seed: string, n: number, q: number): { f: number[]; g: number[]; h: number[] } {
  const rng = seededRandom(`${seed}/ntru`);
  for (let attempt = 0; attempt < 200; attempt++) {
    const f = ternary(n, rng);
    const g = ternary(n, rng);
    const fi = invertModQ(f, BigInt(q));
    if (!fi || g.every((c) => c === 0n)) continue;
    const h = mulMod(g, fi, BigInt(q));
    return { f: f.map(Number), g: g.map(Number), h: h.map(Number) };
  }
  throw new Error('toyNtruPublicKey: no invertible f');
}

export function buildFamily(family: Family, seed: string): FamilyMatrix {
  const cells = blank(D);
  if (family === 'lwe') {
    const nums = uniformModQ(D * D, Q, seededRandom(`${seed}/lwe`));
    for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) cells[i]![j] = { value: nums[i * D + j]!, source: i * D + j, sign: 1 };
    return { family, size: D, q: Q, cells, seedNumbers: nums, sourceShape: `${D * D} independent numbers mod ${Q}` };
  }
  if (family === 'ring') {
    const a = uniformModQ(D, Q, seededRandom(`${seed}/ring`));
    negacyclicCells(a, Q, 0, 0, 0, cells);
    return { family, size: D, q: Q, cells, seedNumbers: a, sourceShape: `one polynomial a of degree ${D}: ${D} numbers mod ${Q}` };
  }
  if (family === 'module') {
    const n = D / K;
    const nums = uniformModQ(K * K * n, Q, seededRandom(`${seed}/module`));
    for (let u = 0; u < K; u++) {
      for (let v = 0; v < K; v++) {
        const offset = (u * K + v) * n;
        negacyclicCells(nums.slice(offset, offset + n), Q, offset, u * n, v * n, cells);
      }
    }
    return { family, size: D, q: Q, cells, seedNumbers: nums, sourceShape: `${K} × ${K} polynomials of degree ${n}: ${K * K * n} numbers mod ${Q}` };
  }
  const { h } = toyNtruPublicKey(seed, D, Q);
  negacyclicCells(h, Q, 0, 0, 0, cells);
  return { family, size: D, q: Q, cells, seedNumbers: h, sourceShape: `one polynomial h = g/f of degree ${D}: ${D} numbers mod ${Q}` };
}

/** How many cells copy the same seed number as cell (row, col). */
export function siblings(m: FamilyMatrix, row: number, col: number): { row: number; col: number; sign: 1 | -1 }[] {
  const src = m.cells[row]![col]!.source;
  const out: { row: number; col: number; sign: 1 | -1 }[] = [];
  m.cells.forEach((r, i) => r.forEach((c, j) => {
    if (c.source === src) out.push({ row: i, col: j, sign: c.sign });
  }));
  return out;
}

/** Distinct seed numbers actually used by the grid. */
export function independentCount(m: FamilyMatrix): number {
  return new Set(m.cells.flat().map((c) => c.source)).size;
}
