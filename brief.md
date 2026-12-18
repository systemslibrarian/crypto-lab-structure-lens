# NEW DEMO BRIEF — Structure Lens

Committed with the lab so the spec the build was made against travels with it.

```
NEW DEMO BRIEF
- Repo name:         crypto-lab-structure-lens
- Short name (H1):   Structure Lens
- Subtitle:          Structured lattice assumptions · plain LWE, Ring-LWE, Module-LWE, NTRU
- One-liner:         Builds the public matrix of all four lattice families from one seed and
                     measures the structural facts cryptanalysis has used — the 2n rotations of an
                     NTRU key, the relative norm that halves a problem's dimension — then runs the
                     Albrecht–Bai–Ducas subfield attack live on a toy overstretched key, with a
                     referee that proves what was recovered over the integers.
- Concept to teach:  Algebraic structure is what makes a post-quantum key small, and it is the only
                     thing published cryptanalysis in this area has found extra purchase on — and
                     every such result is conditional, on q or on an asymptotic parameter the
                     standards hold fixed.
- Primitives/spec:   Z[x]/(x^n + 1) negacyclic arithmetic; the relative norm N(a) = a(x)·a(−x) of a
                     power-of-two cyclotomic extension; toy NTRU keygen h = g/f mod q;
                     the Gaussian heuristic. Figures quoted from FIPS 203, the Falcon specification
                     v1.2 and the FrodoKEM specification (2021).
- Accent (--accent): #f59e0b (PROVISIONAL — assigned centrally from the rendered grid)
- Favicon emoji:     🔍 (PROVISIONAL)
- In scope:          The four families' matrix shapes and their independent-number counts; the 2n
                     rotations of an NTRU key, checked by two routes; the norm ladder (degree down,
                     key length up); the concrete fatigue point with both sides of the threshold;
                     a scoped statement of what the principal-ideal and November 2026 quantum
                     results do and do not establish; the ABD subfield attack executed live on a
                     self-generated toy overstretched key, with an exact-integer referee.
- Non-goals:         Cost estimates. Deployed-parameter sizes (toy degrees only). Any claim that a
                     standardized scheme is weak. Any key but the page's own self-generated toy key.
```

## The seven sections (template §1)

**SCOPE.** In: the four public-matrix shapes at one size; rotation structure; the norm map; the
fatigue point; a scoped reading of the quantum literature; and the one piece of cryptanalysis this
lab performs — the subfield attack on its own toy key, referee-proven. Out, each with a one-line
note in the UI: attack cost, realistic parameters, and any claim beyond the toy regime.

**SECURITY / CORRECTNESS INVARIANTS.** In priority order, and the architecture embodies them:

1. The ring operations are exact over BigInt; nothing is reduced mod q unless the function name says
   so, because the key relation holds mod q while the structural checks are equalities over Z.
2. A grid's claimed structure is checked against ring multiplication computed by a different module.
3. A rotation's two sides are computed by different routes — the left from the public key, the right
   by rotating the secret — and compared.
4. No figure on the page is quoted from memory: either it is computed in this run, or it is labelled
   with the specification it came from.
5. The page performs exactly one piece of cryptanalysis — the subfield attack of Exhibit 7 — and
   only on a key it generated itself. The referee proves the recovered relation over the integers
   before the page claims a recovery, and Exhibit 6 asserts the scope of that claim while every
   other verdict reports success.

Where an invariant conflicts with a feature, the invariant wins: this is why the attack runs only
on a self-generated toy key at deliberately overstretched parameters, and why its verdict must come
from the integer referee rather than from a heuristic.

**ARCHITECTURE.** `src/ring/` holds the ring and the prime test, `src/structure/` the four matrix
builders and the quoted comparison data, `src/ntru/` the toy key and its measurements, `src/lattice/`
the exact integer LLL, `src/attack/` the subfield attack and its referee, `src/ui/` the rendering
helpers. The inspectable arithmetic is isolated from the page wiring in `src/main.ts`.

**UI.** Seven exhibits; the central interaction is clicking a grid cell to light every cell carrying
the same number, which is what makes reuse visible rather than described. Stacks below 640px.

**VISUAL SEMANTICS.** Colour tracks what the structure means, not the return value: a *successful*
check that reveals exposure (every rotation the same length, a normed-down key still unusually short)
reads as ALARM, not as green success. No state is conveyed by colour alone — every verdict carries an
icon, a word and a colour, and the "same number" marking carries a border, a fill and a text glyph.

**EDGE CASES.** Norm-down steps that would take the ring degree below 2 are refused with the reason
named; a family change repaints the grid without retiring the build; re-selecting the same value is a
no-op; every other input change retires the result and says so.

**EXTENSION SEAMS.** `// [extension] point` is not used; the two obvious extensions are a Challenge
panel (this lab ships none) and more families in `src/structure/families.ts`, whose builder takes a
`Family` union and a seed.

## Deviations from the brief, and why

- **No Challenge panel.** Template §2.1 scopes Tier A to Challenges whose win condition is an attack
  succeeding, and this lab deliberately performs no attack. A prediction-style Tier B Challenge would
  fit and is left as the obvious extension.
- **No known-answer tests.** The lab implements no standard primitive with published vectors. What
  stands in for them is a second-route re-derivation of every ring property, plus parameter figures
  checked against each specification. Stated in the README rather than papered over.
- **The attack is described, not executed.** An earlier plan for this lab ran the Albrecht–Bai–Ducas
  subfield attack live on toy overstretched parameters. It was cut: the exhibits measure the two
  structural facts the attack rests on and quote what the attack cost in the paper, which teaches the
  same mechanism without this lab performing key recovery.
  **Completed 18 December 2026:** the attack now runs live as Exhibit 7, on a key the page generates
  itself at deliberately overstretched toy parameters, with an exact-integer referee proving the
  recovered multiple over Z before the page claims it. Every scoping note above still holds: it
  attacks no deployed scheme and no key but its own.
