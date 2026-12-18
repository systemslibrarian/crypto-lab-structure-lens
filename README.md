# crypto-lab-structure-lens

## What It Is

A browser lab about the one thing every lattice scheme trades: **algebraic structure**. It builds the
public matrix of all four lattice families from a single seed — plain LWE, Ring-LWE, Module-LWE and
NTRU — at the same size, and counts how many of the 256 visible entries are actually independent.
Then it measures the two structural facts that cryptanalysis has used: an NTRU key brings 2n rotations
of exactly the same length, and the relative norm `N(a) = a(x)·a(−x)` halves a problem's dimension
while lengthening the key.

Real arithmetic throughout: the negacyclic ring `Z[x]/(x^n + 1)`, the norm map, a Miller–Rabin prime
test, and toy NTRU keys with `h·f = g (mod q)` checked over the integers. Primitives named:
Ring-LWE and Module-LWE matrix shapes, NTRU key generation, the relative norm of a power-of-two
cyclotomic extension, and the Gaussian heuristic. Parameter figures for ML-KEM, Falcon and FrodoKEM
are quoted from the specifications and labelled as such.

**Security model: none.** This is not a cryptanalysis tool and not production crypto. The one piece of
cryptanalysis it performs — Exhibit 7's subfield attack — runs exact integer LLL on a toy
overstretched NTRU key the page generates itself, and what its referee recovers is a multiple of that
toy key and of nothing else. Its toy degrees (16 to 128) are far below the deployed 256 to 1024, and
nothing it computes bears on any real scheme's security. Exhibit 6 states that limitation on the page
and the claims suite asserts it is visible while every other verdict reports success.

### What it does NOT prove

- **It does not show that structured lattices are broken.** Every exposure it names is quoted from a
  published paper and scoped to what that paper claims.
- **It does not establish hardness either.** Absence of ring structure is not a proof; plain LWE
  rests on lattice problems too.
- **It is not a cost model.** "Unusually short" compares a key against the Gaussian heuristic of its
  own lattice, which is a necessary condition for reduction to find it — not an estimate of what
  finding it would cost.

## Exhibits

1. **Four families, four public matrices** — all four built from one seed at 16 × 16 mod 3329. Click
   a cell to light every cell carrying the same number. Plain LWE: 256 independent numbers, no reuse.
   Ring-LWE and NTRU: 16, each used 16 times. Module-LWE: 32, each used 8 times. The page checks the
   Ring-LWE grid against ring multiplication computed separately.
2. **One key, 2n keys** — generate a toy NTRU key and pick a rotation. The page computes `h·(x^i f)`
   from the public key and compares it against `x^i g` reached by rotating g, then checks all 32
   rotations: 32 distinct vectors, one length. It also prints how far below the Gaussian heuristic
   the key sits.
3. **Norming down** — the norm ladder on a generated key: the ring degree halves at each step, the
   key lengthens, and the "unusually short?" column follows the two numbers beside it. This is the
   trade the subfield attack makes, measured rather than asserted.
4. **Where the threshold lies** — Ducas and van Woerden's fatigue point `q ≈ 0.004·n^2.484`,
   evaluated rather than tabulated, against three NTRU instances: both Falcon parameter sets, which
   sit below it, and the largest instance Albrecht, Bai and Ducas actually broke, which sits about
   10^50 times above it.
5. **What the quantum results say** — the exposure of each family beside what its source does *not*
   establish, and the deployed parameters quoted from each specification.
6. **What this lab does not show** — the negative claim, demonstrated: every verdict above reporting
   success while the limitation is on screen at the same time.
7. **The subfield attack, run live** — the Albrecht–Bai–Ducas attack itself, not a description of it:
   the page generates a toy NTRU key at degree 128, norms the public key into a subfield, runs exact
   integer LLL on the subfield lattice, lifts each reduced row back, and hands every candidate to a
   referee that either proves a·f = b·x exactly over Z or rejects it. At the overstretched modulus
   the referee recovers a multiple of the key; at the moderate modulus the same attack fails for the
   reason Exhibit 3 measured, and the page says so.

## When to Use It

- Use it to see **why** a post-quantum key is 1,184 bytes instead of 15,632, because the reuse is
  visible rather than described.
- Use it to settle an argument about what the principal-ideal and November 2026 quantum results
  actually say, because Exhibit 5 puts the scope beside the claim.
- Use it to teach the overstretched condition, because Exhibit 4 shows both sides of the threshold.
- **Do NOT use it** to assess any scheme's security, to estimate attack cost, or as evidence that
  structured lattices are weak — it is a teaching demo with toy parameters and performs no
  cryptanalysis.

## Live Demo

<https://systemslibrarian.github.io/crypto-lab-structure-lens/>

Build four matrices from a fresh seed and click through the families; generate a key and walk its
rotations; run the norm ladder at three degrees; compare both Falcon sets and the broken instance
against the threshold; then press Exhibit 6 to see every green check beside what it does not prove.

## What Can Go Wrong

- **Reading an Ideal-SVP result as a Ring-LWE break.** The principal-ideal work recovers a short
  generator of a *principal ideal*; its own authors write that it does not appear to affect
  Ring-LWE's foundation. Exhibit 5 states this.
- **Dropping the condition on q.** The overstretched results hold above a threshold in q. Below it
  they say nothing, and the deployed NTRU signature sits below it at both degrees.
- **Reading an asymptotic result as a practical one.** The November 2026 algorithms are
  quasi-polynomial in the rank over Z and grow with the ring degree; the paper states they are not
  practical at ML-KEM and ML-DSA parameters, where some sampling instances have rank over Z above
  2^10400.
- **Mistaking a toy measurement for a result.** Degree 16 is not degree 512.

## Real-World Usage

ML-KEM (FIPS 203) is Module-LWE at n = 256 with the rank rising 2, 3, 4 — the degree is held fixed
and the rank carries the security level. FN-DSA (Falcon), to be FIPS 206, is an NTRU lattice at
q = 12289. FrodoKEM is plain LWE, standardized in an ISO/IEC 18033-2 amendment rather than by NIST,
and its public keys are 9,616 to 21,520 bytes against ML-KEM's 800 to 1,568.

## How to Run Locally

```
npm install
npm run dev          # http://localhost:5173/crypto-lab-structure-lens/
npm test             # unit and property tests
npm run build        # tsc --noEmit && vite build
npm run test:a11y    # the axe WCAG 2.1 AA gate against the production build
npm run test:claims  # does the page tell the truth
npm run test:mutations   # every verdict-owning condition, mutated and killed
```

## Related Demos

- [crypto-lab-frodo-vault](https://systemslibrarian.github.io/crypto-lab-frodo-vault/) — FrodoKEM
  itself, the plain-LWE KEM whose shape is the fourth grid here.
- [crypto-lab-scloud-vault](https://systemslibrarian.github.io/crypto-lab-scloud-vault/) — Scloud+,
  another unstructured-LWE KEM, with its own structured-versus-unstructured panel.
- [crypto-lab-ntru-classic](https://systemslibrarian.github.io/crypto-lab-ntru-classic/) — the
  original Hoffstein–Pipher–Silverman equations, where the NTRU key relation comes from.
- [crypto-lab-lattice-builder](https://systemslibrarian.github.io/crypto-lab-lattice-builder/) — a
  beginner route into lattices, short bases and ML-KEM.
- [crypto-lab-pq-families](https://systemslibrarian.github.io/crypto-lab-pq-families/) — the five
  post-quantum families side by side, one level up from this lab's four lattice families.

## Build & Verify

- **60 unit tests** (Vitest) across the ring, the structure grids, the NTRU measurements, the exact
  integer LLL and the subfield attack. The ring
  tests re-derive each property by a second route: the negacyclic product against evaluation at a
  2n-th root of unity mod 17, the norm against the automorphism that defines it, inversion against a
  brute-force search over every element of a tiny ring, and the prime test against a sieve. The LLL
  tests check the planted shortest vector and the exact Gram-determinant invariants; the attack tests
  check every lattice row against the subfield relation, the referee's acceptances and rejections,
  and the end-to-end recovery and failure.
- **26 browser tests** (Playwright): the claims suite compares two values the page printed, or
  re-derives a claim from the rendered numbers by a different route — the structured grids are
  confirmed negacyclic from the 256 printed values alone, with the module grid's block boundary shown
  to break the pattern, and the attack's verdict, gap and failure mode are cross-checked against its
  own printed numbers.
- **2 accessibility tests**: zero axe WCAG 2.1 A/AA violations across every state the page teaches,
  at desktop width and at 380px, with arithmetic contrast, control names, non-text contrast, scroller
  reachability, focus-target and reflow oracles beyond axe's own rules.
- **25 mutants, 25 killed.** Each inverts one condition that owns a
  verdict, must change the production build, and must be killed by its named owning test — including
  the negative claim in both directions: deleting the limitation fails assertion 3, and breaking a
  check inside its fixture fails assertion 2. Five of the mutants own the attack: the dropped Lovász
  condition (δ = 0, so LLL never swaps), the LLL swap update, the negated subfield-lattice rows,
  the inverted lift, and the referee's y-half check. `mutation-evidence.json` records the full
  25-mutant run — 17 unit-owned and 8 page-owned — made on the owner's machine on 18 December 2026
  against commit `39c153c`, every mutant killed and the sources and build restored. CI re-checks the
  17 unit-owned mutants on every push with `node scripts/mutations.mjs --unit`; the 8 page-owned
  mutants each rebuild and re-run the claims suite against a browser, which is why that pass is the
  owner's to run.

Known-answer tests: none, and that absence is the honest statement. This lab implements no standard
primitive with published vectors; it builds illustrative matrices and toy keys. What stands in for
KATs is the second-route re-derivation above, plus the parameter figures checked against each
specification.

### Sources

Every DOI below was checked against the Crossref Works API on 18 December 2026; the three sources
without a DOI carry their stable official URL and their figures were read from the documents
themselves. Full notes, and what to look for in each, are in the lab's Further reading section.

- Albrecht, Bai and Ducas, "A Subfield Lattice Attack on Overstretched NTRU Assumptions," CRYPTO 2016
  — [doi:10.1007/978-3-662-53018-4_6](https://doi.org/10.1007/978-3-662-53018-4_6)
- Kirchner and Fouque, "Revisiting Lattice Attacks on Overstretched NTRU Parameters," EUROCRYPT 2017
  — [doi:10.1007/978-3-319-56620-7_1](https://doi.org/10.1007/978-3-319-56620-7_1)
- Ducas and van Woerden, "NTRU Fatigue: How Stretched is Overstretched?," ASIACRYPT 2021
  — [doi:10.1007/978-3-030-92068-5_1](https://doi.org/10.1007/978-3-030-92068-5_1)
- Cramer, Ducas, Peikert and Regev, "Recovering Short Generators of Principal Ideals in Cyclotomic
  Rings," EUROCRYPT 2016 — [doi:10.1007/978-3-662-49896-5_20](https://doi.org/10.1007/978-3-662-49896-5_20)
- Lyubashevsky, Peikert and Regev, "On Ideal Lattices and Learning with Errors over Rings," J. ACM
  60(6) — [doi:10.1145/2535925](https://doi.org/10.1145/2535925)
- NIST, "Module-Lattice-Based Key-Encapsulation Mechanism Standard," FIPS 203
  — [doi:10.6028/NIST.FIPS.203](https://doi.org/10.6028/NIST.FIPS.203)
- Anthropic, "Galactic quasi-polynomial quantum algorithms for integral and module lattices,"
  November 2026 — no DOI;
  [commit-pinned PDF](https://github.com/anthropics/formal-math/blob/487d55985d80f85f6b749248c513ec43eae38336/lattices/papers/01-quasi-polynomial-quantum-algorithms.pdf)
- Fouque et al., "Falcon: Fast-Fourier Lattice-based Compact Signatures over NTRU," specification
  v1.2 — no DOI; [official specification](https://falcon-sign.info/falcon.pdf)
- Alkim et al., "FrodoKEM Learning With Errors Key Encapsulation," 4 June 2021 — no DOI;
  [official specification](https://frodokem.org/files/FrodoKEM-specification-20210604.pdf)

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
