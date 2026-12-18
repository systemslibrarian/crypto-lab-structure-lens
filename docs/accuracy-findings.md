# Accuracy findings

Claims checked against the sources read for this lab, with the section each was settled from.
Recorded per template §2.2's separate accuracy track. Checked 18 December 2026.

## Corrected before the page was written

**1. "Ideal / Ring-LWE is the most exposed to principal-ideal quantum attacks."**
The draft table this lab was built from said that. It overstates the scope. Cramer, Ducas, Peikert
and Regev's introduction (page 4 of the ePrint, EP2015-0313) states that the algorithms do not appear
to affect ring-LWE's foundation: one relies on an unusually short generator existing, the other is
limited to relatively large SVP approximation factors, and **both apply only to principal ideals**.
Fixed: the Ring-LWE row now names Ideal-SVP as the exposure and carries that sentence in its "does
not establish" column, which `e2e/claims.spec.ts` asserts is on the page.

**2. "Module-LWE limits ring-degree asymptotics by raising the rank."**
As written this reads as though the rank were the defence. The November 2026 paper (CL24863) is
quasi-polynomial **in the rank over Z** and covers module rank at most polylogarithmic in n; what the
standards hold fixed is the ring degree. Fixed: the row now states the result's own scope, and
Exhibit 5 shows ML-KEM's three parameter sets holding n = 256 while k rises.

**3. "Small-modulus schemes like FN-DSA (Falcon) stay clear of that regime."**
True, and now quantified rather than asserted: the fatigue point at n = 512 is about 21,400 against
q = 12,289 (a margin of about 1.7×), and at n = 1024 about 120,000 (about 9.8×). Both computed on the
page from Ducas and van Woerden's formula.

**4. FN-DSA's standardization status.**
Draft wording treated FN-DSA as standardized. As of 18 December 2026 FIPS 206 has not been published,
not even as an initial public draft; NIST submitted the draft for approval on 28 August 2025 and said
at the Sixth PQC Standardization Conference that it was "basically written, awaiting approval".
Fixed: every mention reads "to be FN-DSA in FIPS 206; not published, not even as a draft".

## Checked, no change needed

- **q = 12289 for both Falcon parameter sets** — Falcon specification v1.2, equation 2.10.
- **Falcon public keys 897 and 1,793 bytes** — Falcon specification v1.2, Table 3.3.
- **ML-KEM n = 256, q = 3329, k = 2/3/4, public keys 800/1,184/1,568 bytes** — FIPS 203 §8.
- **FrodoKEM n = 640/976/1344, q = 2^15/2^16/2^16, public keys 9,616/15,632/21,520 bytes** —
  FrodoKEM specification (4 June 2021), Tables 1 and 5.
- **Fatigue point q ≈ 0.004·n^2.484 for ternary secrets, n > 100** — Ducas and van Woerden, abstract
  and §1. The regression with the exponent fixed, 0.0038·n^2.484 with log-standard-deviation 0.006,
  is §6. Their Impact paragraph states the work does not contradict the concrete security of the NTRU
  candidate.
- **ABD's largest broken instance: n = 2^12, q ≈ 2^190, relative degree 16, LLL in dimension 512,
  about 120 hours single-threaded** — Albrecht, Bai and Ducas, §6 (Conclusions).
- **Kirchner and Fouque's subring variant works in any ring for large q** — their abstract and §3; the
  same abstract states the attacks do not endanger NTRUEncrypt.
- **"All the shifts form a sublattice with small volume"** — Kirchner and Fouque §3, in the discussion
  of the Pataki–Tural lemma. Paraphrased on the page rather than quoted at length.
- **The November 2026 paper's practicality statement** — its abstract and the Limitations list at the
  end of its Overview: "not practical for the parameter sets of ML-KEM and ML-DSA", with ML-KEM-512
  sampling instances of rank over Z above 2^10400 (§12.5). Its Limitations also state that decoding
  and sampling in general lattices, LWE and SIS are not treated, and that the bounds give no
  sub-exponential bound for LWE and SIS.

## Checked for the live attack exhibit (Exhibit 7), added 18 December 2026

- **The subfield lattice and the norming-down step** — Albrecht, Bai and Ducas §3.1: the relative norm
  N(a) = a(x)·a(−x) maps the public key into the subfield, and the lattice built from the normed
  public key is the one reduced. The page's `subfieldLattice` builds exactly the relation rows
  h′·u ≡ v (mod q) that §3.1 describes, and its unit test asserts every row satisfies that relation.
- **Why the short vectors are key multiples** — ABD §3.2, Theorem 2: in the overstretched regime the
  short vectors of the subfield lattice are (rational multiples of) the normed key. The page does not
  assert the theorem; it runs the reduction and lets the referee decide, which is the honest order.
- **The lift back to the full ring** — ABD §3.3, equation 20. The page's `liftCandidate` implements
  the lift with the inverse of the embedded normed public key; its unit test re-derives the public
  relation h·x ≡ y (mod q) for the lifted pair by a different route.
- **The referee's small denominators b = 1, 2, 4, …** — Kirchner and Fouque §3: the rotation
  sublattice spanned by the key's shifts is not primitive inside the NTRU lattice, and its closure is
  an overlattice, so the lattice can contain the key divided by a small integer. This is why the
  referee searches denominators before accepting a candidate. Empirically, once 2^r ≥ m the accepted
  denominator is b ∈ {1, 2} (a norm parity effect), and the page prints b and names the
  Kirchner–Fouque effect rather than hiding it.
- **The exact integer LLL** — Cohen, "A Course in Computational Algebraic Number Theory", Algorithm
  2.6.7, with δ = 99/100. The Gram determinants D, the coefficients lam = μ·D and the Lovász
  condition are kept in exact BigInt arithmetic, and `src/lattice/lll.test.ts` checks the
  rational Gram–Schmidt invariants against a fraction-based re-derivation.
- **The toy parameters are overstretched on purpose** — at n = 128, m = 8, q = 2^128 − 159 the
  normed key sits about 2^64 while the subfield lattice's Gaussian heuristic is about 2^122, so the
  key sublattice dominates and recovery is deterministic; at the moderate q ≈ 2^20 the normed key is
  longer than its lattice's typical vector and the attack fails for the reason Exhibit 3 measures.
  q = 2^128 − 159 was verified prime offline (13 fixed bases plus 200 random Miller–Rabin bases);
  `src/ring/primes.ts` is only deterministic below 2^81, so the constant is hardcoded in
  `src/attack/subfield.ts` with this note.

## Open, recorded rather than guessed

- **A December 2026 preprint extends the November result to Ring-LWE over subfields of cyclotomic
  fields of smooth degree** (ePrint 2026/3208, in the owner's library as EP2026-3208, by Jaehyung Kim,
  Stanford). It is a preprint and was not yet read in full for this lab, so no claim on the page rests
  on it and it is not in Further reading. Worth a second pass before any Ring-LWE wording here is
  revised — it bears directly on Exhibit 5's first row.
- **The FrodoKEM specification is not in the Master Catalog.** Its figures were read from
  frodokem.org. Worth adding to the library.
- **Falcon's q is not what places it below the fatigue point at n = 1024 by design**, as far as the
  specification says: the specification gives no rationale tying q to the overstretched regime, and
  this lab does not claim one. The margin is observed, not attributed.
