import { renderReadingSection, type ReadingData } from 'crypto-lab-hidden-bit/experiments';

/**
 * Further reading. Each paper was read from the copy in the owner's Master
 * Catalog (the Paper ID in `library`), and the DOI metadata — title, ordered
 * authors, venue, pages, year — was checked against the Crossref Works API on
 * 18 December 2026. Three sources have no DOI and carry their stable official
 * URL instead: the November 2026 lattice paper, and the Falcon and FrodoKEM
 * specifications, whose figures were read from the documents themselves.
 */
export const READING_DATA = {
  papers: {
    abd16: {
      doi: '10.1007/978-3-662-53018-4_6',
      cite: 'Martin Albrecht, Shi Bai and Léo Ducas, “A Subfield Lattice Attack on Overstretched NTRU Assumptions: Cryptanalysis of Some FHE and Graded Encoding Schemes,” Lecture Notes in Computer Science (Advances in Cryptology – CRYPTO 2016), 2016, pp. 153–178',
      short: 'Albrecht, Bai and Ducas (2016)',
      library: 'EP2016-0127',
      checkedUtc: '2026-12-18',
    },
    kf17: {
      doi: '10.1007/978-3-319-56620-7_1',
      cite: 'Paul Kirchner and Pierre-Alain Fouque, “Revisiting Lattice Attacks on Overstretched NTRU Parameters,” Lecture Notes in Computer Science (Advances in Cryptology – EUROCRYPT 2017), 2017, pp. 3–26',
      short: 'Kirchner and Fouque (2017)',
      library: 'CL14871',
      checkedUtc: '2026-12-18',
    },
    dvw21: {
      doi: '10.1007/978-3-030-92068-5_1',
      cite: 'Léo Ducas and Wessel van Woerden, “NTRU Fatigue: How Stretched is Overstretched?,” Lecture Notes in Computer Science (Advances in Cryptology – ASIACRYPT 2021), 2021, pp. 3–32',
      short: 'Ducas and van Woerden (2021)',
      library: 'EP2021-0999',
      checkedUtc: '2026-12-18',
    },
    cdpr16: {
      doi: '10.1007/978-3-662-49896-5_20',
      cite: 'Ronald Cramer, Léo Ducas, Chris Peikert and Oded Regev, “Recovering Short Generators of Principal Ideals in Cyclotomic Rings,” Lecture Notes in Computer Science (Advances in Cryptology – EUROCRYPT 2016), 2016, pp. 559–585',
      short: 'Cramer, Ducas, Peikert and Regev (2016)',
      library: 'EP2015-0313',
      checkedUtc: '2026-12-18',
    },
    lpr13: {
      doi: '10.1145/2535925',
      cite: 'Vadim Lyubashevsky, Chris Peikert and Oded Regev, “On Ideal Lattices and Learning with Errors over Rings,” Journal of the ACM, vol. 60, no. 6, 2013, pp. 1–35',
      short: 'Lyubashevsky, Peikert and Regev (2013)',
      library: 'EP2012-0230',
      checkedUtc: '2026-12-18',
    },
    galactic: {
      url: 'https://github.com/anthropics/formal-math/blob/487d55985d80f85f6b749248c513ec43eae38336/lattices/papers/01-quasi-polynomial-quantum-algorithms.pdf',
      cite: 'Anthropic, “Galactic quasi-polynomial quantum algorithms for integral and module lattices,” November 2026 (no DOI; cited from the commit-pinned PDF)',
      short: 'Anthropic (2026)',
      library: 'CL24863',
      checkedUtc: '2026-12-18',
    },
    fips203: {
      doi: '10.6028/NIST.FIPS.203',
      cite: 'National Institute of Standards and Technology, “Module-Lattice-Based Key-Encapsulation Mechanism Standard,” FIPS 203, 13 August 2024',
      short: 'FIPS 203 (2024)',
      library: 'CL11489',
      checkedUtc: '2026-12-18',
    },
    falcon: {
      url: 'https://falcon-sign.info/falcon.pdf',
      cite: 'Pierre-Alain Fouque, Jeffrey Hoffstein, Paul Kirchner, Vadim Lyubashevsky, Thomas Pornin, Thomas Prest, Thomas Ricosset, Gregor Seiler, William Whyte and Zhenfei Zhang, “Falcon: Fast-Fourier Lattice-based Compact Signatures over NTRU,” specification v1.2, 1 October 2020 (no DOI; official specification)',
      short: 'Falcon specification v1.2',
      library: 'CL28450',
      checkedUtc: '2026-12-18',
    },
    frodo: {
      url: 'https://frodokem.org/files/FrodoKEM-specification-20210604.pdf',
      cite: 'Erdem Alkim, Joppe W. Bos, Léo Ducas, Patrick Longa, Ilya Mironov, Michael Naehrig, Valeria Nikolaenko, Chris Peikert, Ananth Raghunathan, Douglas Stebila, “FrodoKEM Learning With Errors Key Encapsulation: Algorithm Specifications And Supporting Documentation,” 4 June 2021 (no DOI; official specification)',
      short: 'FrodoKEM specification (2021)',
      library: 'not in the Master Catalog; read from frodokem.org',
      checkedUtc: '2026-12-18',
    },
  },
  exhibits: {
    grids: [
      {
        paper: 'lpr13',
        why: 'Section 1 and the definition of the ring-LWE distribution: the public element is one ring element, and a ring element acts on the ring as multiplication, which is the matrix the first grid draws.',
      },
      {
        paper: 'fips203',
        why: 'Section 8 gives ML-KEM\u2019s parameters: n = 256 and q = 3329 at every security level, with the module rank k rising 2, 3, 4. Algorithm 7 samples A in the NTT domain, which is not the coefficient-matrix shape this grid draws.',
      },
      {
        paper: 'frodo',
        why: 'Table 1 and Table 5: the plain-LWE shape and what it costs, 9,616 to 21,520 bytes of public key against ML-KEM\u2019s 800 to 1,568.',
      },
    ],
    rotations: [
      {
        paper: 'kf17',
        why: 'Section 3 on the Pataki–Tural lemma, and the observation that in an NTRU lattice all the shifts of the key form a sublattice of small volume — the structural fact this exhibit shows one rotation at a time.',
      },
    ],
    norming: [
      {
        paper: 'abd16',
        why: 'Section 3.1 defines norming down, N(a) = a(x)·a(−x) in a power-of-two cyclotomic ring; Section 3.3 gives the lift back. Section 5.3 and the conclusion report what it cost in practice: the largest instance broken was n = 2^12 with q ≈ 2^190, LLL in dimension 512, about 120 hours single-threaded.',
      },
      {
        paper: 'kf17',
        why: 'The abstract and Section 3: a subring variant that works in any ring for large q, so choosing a ring without subfields is not by itself a defence; and their statement that these attacks do not endanger NTRUEncrypt.',
      },
    ],
    fatigue: [
      {
        paper: 'dvw21',
        why: 'The abstract and Section 1 settle the fatigue point at q ≈ 0.004·n^2.484 for ternary secrets with n > 100, narrowed from Kirchner–Fouque\u2019s n^2.783 bound; Section 6 reports the regression 0.0038·n^2.484 with log-standard-deviation 0.006. Their Impact paragraph says the work does not contradict the NTRU candidate\u2019s concrete security.',
      },
      {
        paper: 'falcon',
        why: 'Equation 2.10 fixes q = 12289 for both parameter sets and Table 3.3 gives the public-key sizes, which is what places this scheme below the fatigue point at n = 512 and far below it at n = 1024.',
      },
    ],
    quantum: [
      {
        paper: 'cdpr16',
        why: 'The introduction, page 4: the authors state that these algorithms do not appear to affect ring-LWE\u2019s foundation, because one relies on an unusually short generator existing, the other is limited to large approximation factors, and both apply only to principal ideals. Read this before repeating "principal-ideal attacks break Ring-LWE".',
      },
      {
        paper: 'galactic',
        why: 'The abstract and the Limitations at the end of the Overview: quasi-polynomial in the rank over Z, module rank at most polylogarithmic in n, and the explicit statement that the algorithms are not practical for the parameter sets of ML-KEM and ML-DSA — with ML-KEM-512 needing sampling instances of rank above 2^10400 (Section 12.5).',
      },
    ],
    attack: [
      {
        paper: 'abd16',
        why: 'Section 3.1 defines norming down and the subfield lattice; Section 3.2, Theorem 2, proves that when the ideals \u27e8f\u2032\u27e9 and \u27e8g\u2032\u27e9 are coprime, every vector of that lattice shorter than q/\u2016(f\u2032, g\u2032)\u2016 is a multiple of the normed key. That hypothesis fails for a few percent of this exhibit\u2019s keys, which is why the attacker rescales the lifted pair. Section 3.3, equation 20, is the lift this exhibit runs. The conclusion reports the largest instance broken: n = 2^12, q ≈ 2^190, LLL in dimension 512.',
      },
      {
        paper: 'kf17',
        why: 'Section 3 projects the attack onto a subring rather than a subfield and shows it works for large q in any ring, so the trade this exhibit makes is not special to subfields; Section 2\u2019s Lattice Analysis paragraph is where the key\u2019s shifts are noted to span a sublattice of small volume.',
      },
    ],
    honesty: [
      {
        paper: 'galactic',
        why: 'The Limitations list again, for what the paper does NOT cover: decoding and sampling in general lattices, LWE, SIS, and the lattice isomorphism problem for general lattices; the bounds give no sub-exponential bound for LWE and SIS.',
      },
    ],
  },
  labels: {
    grids: 'Four families, four public matrices',
    rotations: 'One key, 2n keys',
    norming: 'Norming down',
    fatigue: 'Where the threshold lies',
    quantum: 'What the quantum results say',
    attack: 'The subfield attack, run live',
    honesty: 'What this lab does not show',
  },
} as const satisfies ReadingData;

export const READING_ORDER = ['grids', 'rotations', 'norming', 'fatigue', 'quantum', 'attack', 'honesty'] as const;

export function readingSectionMarkup(): string {
  return renderReadingSection(READING_DATA, { exhibitOrder: [...READING_ORDER] });
}
