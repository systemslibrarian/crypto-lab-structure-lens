/**
 * The four families side by side, and the published results that bear on each.
 *
 * Every figure here was read from the primary source named in `source`, and
 * every claim is scoped to what that source actually says. The three rules
 * this file exists to keep:
 *
 *  1. An attack on Ideal-SVP is NOT an attack on Ring-LWE. The principal-ideal
 *     work (Cramer–Ducas–Peikert–Regev 2016) recovers a short generator of a
 *     principal ideal; its authors write that these algorithms do not appear
 *     to affect Ring-LWE's foundation, because one relies on an unusually
 *     short generator existing, the other is limited to large approximation
 *     factors, and both apply only to principal ideals.
 *  2. The overstretched NTRU results are conditioned on q. They say nothing
 *     about a scheme whose q sits below the fatigue point.
 *  3. The November 2026 quantum algorithms are asymptotic in the ring degree,
 *     and their own paper states they are not practical at ML-KEM and ML-DSA
 *     parameters.
 */

export interface Exposure {
  readonly family: string;
  /** What the public key is made of. */
  readonly structure: string;
  /** The exposure, stated at the scope the source supports. */
  readonly exposure: string;
  /** What that exposure does NOT establish. */
  readonly notEstablished: string;
  readonly source: string;
}

/** Deployed parameters, each read from the scheme's own specification. */
export interface Deployed {
  readonly name: string;
  readonly family: string;
  /** Ring degree n, or the matrix dimension for plain LWE. */
  readonly degree: number;
  /** Module rank k, where the family has one. */
  readonly rank: number | null;
  readonly q: number;
  readonly publicKeyBytes: number;
  readonly status: string;
  readonly source: string;
}

export const DEPLOYED: readonly Deployed[] = [
  {
    name: 'ML-KEM-512',
    family: 'Module-LWE',
    degree: 256,
    rank: 2,
    q: 3329,
    publicKeyBytes: 800,
    status: 'FIPS 203, published 13 August 2024',
    source: 'fips203',
  },
  {
    name: 'ML-KEM-768',
    family: 'Module-LWE',
    degree: 256,
    rank: 3,
    q: 3329,
    publicKeyBytes: 1184,
    status: 'FIPS 203, published 13 August 2024',
    source: 'fips203',
  },
  {
    name: 'ML-KEM-1024',
    family: 'Module-LWE',
    degree: 256,
    rank: 4,
    q: 3329,
    publicKeyBytes: 1568,
    status: 'FIPS 203, published 13 August 2024',
    source: 'fips203',
  },
  {
    name: 'Falcon-512',
    family: 'NTRU',
    degree: 512,
    rank: null,
    q: 12289,
    publicKeyBytes: 897,
    status: 'to be FN-DSA in FIPS 206; not published, not even as a draft',
    source: 'falcon',
  },
  {
    name: 'Falcon-1024',
    family: 'NTRU',
    degree: 1024,
    rank: null,
    q: 12289,
    publicKeyBytes: 1793,
    status: 'to be FN-DSA in FIPS 206; not published, not even as a draft',
    source: 'falcon',
  },
  {
    name: 'FrodoKEM-640',
    family: 'Plain LWE',
    degree: 640,
    rank: null,
    q: 32768,
    publicKeyBytes: 9616,
    status: 'ISO/IEC 18033-2 amendment; not a NIST standard',
    source: 'frodo',
  },
  {
    name: 'FrodoKEM-976',
    family: 'Plain LWE',
    degree: 976,
    rank: null,
    q: 65536,
    publicKeyBytes: 15632,
    status: 'ISO/IEC 18033-2 amendment; not a NIST standard',
    source: 'frodo',
  },
  {
    name: 'FrodoKEM-1344',
    family: 'Plain LWE',
    degree: 1344,
    rank: null,
    q: 65536,
    publicKeyBytes: 21520,
    status: 'ISO/IEC 18033-2 amendment; not a NIST standard',
    source: 'frodo',
  },
];

export const EXPOSURES: readonly Exposure[] = [
  {
    family: 'Ideal / Ring-LWE',
    structure: 'one polynomial ring, k = 1',
    exposure:
      'The ring brings automorphisms and subfields, and Ideal-SVP in a cyclotomic ring is quantum-easier than SVP on a general lattice: ' +
      'a quantum polynomial-time algorithm approximates SVP on PRINCIPAL ideal lattices within 2^Õ(√n).',
    notEstablished:
      'Not an attack on Ring-LWE. Its authors write that these algorithms do not appear to affect Ring-LWE\u2019s foundation: one relies on ' +
      'an unusually short generator existing, the other is limited to large approximation factors, and both apply only to principal ideals.',
    source: 'cdpr16',
  },
  {
    family: 'NTRU lattices',
    structure: 'a ratio h = g / f of two short ring elements',
    exposure:
      'Above a threshold in q the NTRU lattice contains a dense sublattice that lattice reduction finds instead of the key, and the key ' +
      'becomes recoverable far below the cost the dimension suggests. Two routes: norm the key down to a subfield, or work in a subring; ' +
      'the second works in any ring, so avoiding subfields is not a defence.',
    notEstablished:
      'Conditional on q. For ternary secrets the threshold ("fatigue point") is about q = 0.004·n^2.484, far above the q of the deployed ' +
      'NTRU signature. Kirchner and Fouque state their attacks do not endanger NTRUEncrypt\u2019s security.',
    source: 'abd16',
  },
  {
    family: 'Module-LWE',
    structure: 'a k × k matrix over a fixed ring',
    exposure:
      'November 2026: quantum algorithms, quasi-polynomial in the rank over Z, solve random search Module-LWE over Z[x]/(x^n + 1) for ' +
      'module rank k at most polylogarithmic in n, and find the densest rank-one submodule of a rank-two NTRU lattice when the key is ' +
      'shorter than √q.',
    notEstablished:
      'Asymptotic in the ring degree n, which the standards hold fixed at 256. The paper states the algorithms are galactic and not ' +
      'practical for the parameter sets of ML-KEM and ML-DSA: for ML-KEM-512 some sampling instances have rank over Z above 2^10400.',
    source: 'galactic',
  },
  {
    family: 'Plain LWE',
    structure: 'a matrix of independent entries, no ring',
    exposure:
      'No ring, so no automorphisms, no subfields, no dense ring-structured sublattice. The price is size: the public key is a whole ' +
      'matrix rather than one polynomial.',
    notEstablished:
      'Absence of ring structure is not a proof of hardness; plain LWE and SIS rest on the same lattice problems, just without the ' +
      'algebraic layer. The November 2026 paper does not treat LWE or SIS, and says its bounds give no sub-exponential bound for them.',
    source: 'galactic',
  },
];

/**
 * The NTRU instances the fatigue exhibit compares against the threshold.
 *
 * Two deployed parameter sets, which sit BELOW their fatigue point, and one
 * research instance that sits far above it: the largest instance Albrecht, Bai
 * and Ducas actually broke. Without that third row the exhibit could only ever
 * report "below the threshold", which would make the overstretched regime a
 * claim in prose rather than something a reader can see.
 */
export interface NtruInstance {
  readonly name: string;
  readonly degree: number;
  readonly q: number;
  /** How to print q, where the decimal expansion would be unreadable. */
  readonly qLabel: string;
  readonly note: string;
  readonly source: string;
}

export const NTRU_INSTANCES: readonly NtruInstance[] = [
  {
    name: 'Falcon-512',
    degree: 512,
    q: 12289,
    qLabel: '12,289',
    note: 'Deployed parameter set, to be FN-DSA in FIPS 206 (not published, not even as a draft).',
    source: 'falcon',
  },
  {
    name: 'Falcon-1024',
    degree: 1024,
    q: 12289,
    qLabel: '12,289',
    note: 'Deployed parameter set at the higher security level; the same q over twice the ring degree.',
    source: 'falcon',
  },
  {
    name: 'ABD 2016, largest broken instance',
    degree: 4096,
    q: Math.pow(2, 190),
    qLabel: '≈ 2^190',
    note:
      'Not a deployed scheme: the research instance Albrecht, Bai and Ducas broke, at n = 2^12 with q ≈ 2^190. ' +
      'With a relative degree of 16 the attack reduced in dimension 512 and took about 120 hours, single-threaded. ' +
      'This is what the far side of the threshold looks like.',
    source: 'abd16',
  },
];

/**
 * Ducas and van Woerden's concrete fatigue point for ternary NTRU,
 * q ≈ 0.004·n^2.484 for n > 100 (ASIACRYPT 2021, §1). Evaluated here, not
 * copied from a table, so the curve on the page and the numbers beside it
 * come from the same formula.
 */
export const FATIGUE_COEFFICIENT = 0.004;
export const FATIGUE_EXPONENT = 2.484;
/** The regression the paper reports when the exponent is fixed at 2.484. */
export const FATIGUE_REGRESSION = { coefficient: 0.0038, logStandardDeviation: 0.006 };
/** Valid only above this degree, per the paper's own wording. */
export const FATIGUE_MIN_N = 100;

export function fatiguePoint(n: number): number {
  return FATIGUE_COEFFICIENT * Math.pow(n, FATIGUE_EXPONENT);
}

/** How far a scheme's q sits below its fatigue point, as a ratio. */
export function fatigueRatio(n: number, q: number): number {
  return fatiguePoint(n) / q;
}
