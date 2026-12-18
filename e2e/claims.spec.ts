import { expect, test, type Page } from '@playwright/test';

/**
 * The claims suite: does the page tell the truth?
 *
 * The rule that makes these worth anything is that they compare two values the
 * page itself printed, or re-derive a claim from the page's own inputs by a
 * DIFFERENT route than src/ takes — never by recomputing the same expression
 * the source uses, which would agree with a bug.
 *
 * Concretely:
 *  - the independent-number count is re-derived by counting distinct VALUES
 *    among the marked siblings, from the rendered grid;
 *  - the rotation check is re-derived by reading both printed vectors and
 *    comparing them, and by confirming every rotation's printed length agrees
 *    with the printed original;
 *  - the fatigue ratio is re-derived from the two printed numbers;
 *  - the norm ladder's halving is re-derived from the rendered table;
 *  - §4.1d's negative claim has a reachable fixture where every verdict is
 *    green and the limitation is on screen at the same time.
 */

const num = (s: string | null): number => Number((s ?? '').replace(/[^0-9.\-]/g, ''));

async function buildGrids(page: Page): Promise<void> {
  await page.locator('#grids-run').click();
  await expect(page.locator('[data-verdict="ring-is-multiplication"]')).toBeVisible();
}

test.describe('Exhibit 1 — the grids', () => {
  test('the independent count times the reuse of one cell accounts for all 256 cells', async ({ page }) => {
    await page.goto('.');
    await buildGrids(page);
    for (const [family, expected] of [
      ['lwe', 256],
      ['ring', 16],
      ['module', 32],
      ['ntru', 16],
    ] as const) {
      await page.locator('#gr-family').selectOption(family);
      const printed = num(await page.locator('[data-field="independent"]').textContent());
      expect(printed, `${family}: the page's own independent count`).toBe(expected);
      // Cross-check against the other surface that knows the structure: click a
      // cell and count what the grid marks as carrying the same number. The
      // orbit size times the independent count must account for every cell.
      await page.locator('#grids-grid .cell-btn[data-row="0"][data-col="0"]').click();
      const orbit = await page.locator('#grids-grid .cell-same').count();
      expect(await page.locator('#grids-grid .cell-btn').count()).toBe(256);
      expect(orbit * printed, `${family}: ${orbit} cells per number x ${printed} numbers`).toBe(256);
    }
  });

  test('the structured grids really are negacyclic, derived from the rendered numbers alone', async ({ page }) => {
    await page.goto('.');
    await buildGrids(page);
    // This re-derivation touches nothing the builder recorded: it reads the 256
    // printed values and checks that column j is the negacyclic shift of column
    // j-1, which is what "multiplication by a ring element" means. A grid that
    // merely reused numbers in some other pattern would fail it.
    const q = 3329;
    for (const family of ['ring', 'ntru'] as const) {
      await page.locator('#gr-family').selectOption(family);
      const values = await page.locator('#grids-grid .cell-btn').evaluateAll((els) =>
        els.map((e) => Number(e.textContent!.replace(/[^0-9]/g, ''))),
      );
      const at = (row: number, col: number): number => values[row * 16 + col]!;
      for (let j = 1; j < 16; j++) {
        for (let i = 0; i < 16; i++) {
          // Shifting down by one row within a column, with the top entry
          // wrapping to the bottom negated.
          const expectedValue = i === 0 ? (q - at(15, j - 1)) % q : at(i - 1, j - 1);
          expect(at(i, j), `${family}: cell (${i}, ${j})`).toBe(expectedValue);
        }
      }
    }
    // And the module grid is negacyclic only WITHIN its blocks: the cell that
    // would continue the pattern across the block boundary does not.
    await page.locator('#gr-family').selectOption('module');
    const mod = await page.locator('#grids-grid .cell-btn').evaluateAll((els) =>
      els.map((e) => Number(e.textContent!.replace(/[^0-9]/g, ''))),
    );
    const modAt = (row: number, col: number): number => mod[row * 16 + col]!;
    for (let j = 1; j < 8; j++) {
      for (let i = 1; i < 8; i++) expect(modAt(i, j)).toBe(modAt(i - 1, j - 1));
    }
    // Column 8 starts a new block, so it is not column 7's shift.
    const continues = Array.from({ length: 7 }, (_, i) => modAt(i + 1, 8) === modAt(i, 7)).every(Boolean);
    expect(continues, 'the block boundary must break the pattern').toBe(false);
  });

  test('the compression figure is the quotient of the two numbers beside it', async ({ page }) => {
    await page.goto('.');
    await buildGrids(page);
    for (const family of ['lwe', 'ring', 'module', 'ntru'] as const) {
      await page.locator('#gr-family').selectOption(family);
      const cells = num(await page.locator('[data-field="cell-count"]').textContent());
      const independent = num(await page.locator('[data-field="independent"]').textContent());
      const compression = await page.locator('[data-field="compression"]').textContent();
      expect(compression).toContain(`= ${cells / independent}×`);
    }
  });

  test('a selected cell marks exactly the cells carrying its number, and says how many', async ({ page }) => {
    await page.goto('.');
    await buildGrids(page);
    await page.locator('#gr-family').selectOption('ring');
    await page.locator('#grids-grid .cell-btn[data-row="4"][data-col="9"]').click();
    const marked = await page.locator('#grids-grid .cell-same').count();
    const sentence = await page.locator('[data-field="selection"]').textContent();
    // The prose count and the painted count must agree.
    const claimed = Number(/([0-9]+) cell\(s\)/.exec(sentence ?? '')?.[1]);
    expect(claimed).toBe(marked);
    // In a ring grid every number appears once per column: 16 cells.
    expect(marked).toBe(16);
    // And each marked cell is in a different column.
    const columns = await page.locator('#grids-grid .cell-same .cell-btn, #grids-grid .cell-btn').evaluateAll((els) =>
      els.filter((e) => e.closest('.cell-same')).map((e) => e.getAttribute('data-col')),
    );
    expect(new Set(columns).size).toBe(columns.length);
  });

  test('plain LWE marks only the cell that was clicked', async ({ page }) => {
    await page.goto('.');
    await buildGrids(page);
    await page.locator('#gr-family').selectOption('lwe');
    await page.locator('#grids-grid .cell-btn[data-row="1"][data-col="1"]').click();
    expect(await page.locator('#grids-grid .cell-same').count()).toBe(1);
  });

  test('a fresh seed changes the matrices', async ({ page }) => {
    await page.goto('.');
    await buildGrids(page);
    const first = await page.locator('[data-field="seed"]').textContent();
    const firstCells = await page.locator('#grids-grid .cell-btn').evaluateAll((e) => e.map((x) => x.textContent));
    await buildGrids(page);
    expect(await page.locator('[data-field="seed"]').textContent()).not.toBe(first);
    expect(await page.locator('#grids-grid .cell-btn').evaluateAll((e) => e.map((x) => x.textContent))).not.toEqual(firstCells);
  });
});

test.describe('Exhibit 2 — rotations', () => {
  test('the two printed vectors agree, and they were computed by different routes', async ({ page }) => {
    await page.goto('.');
    await page.locator('#rotations-run').click();
    await expect(page.locator('[data-verdict="rotation-relation"]')).toBeVisible();
    const lhs = await page.locator('[data-field="lhs"]').textContent();
    const rhs = await page.locator('[data-field="rhs"]').textContent();
    expect(lhs).toBe(rhs);
    // The left side came from h; the right from rotating g. Neither is empty,
    // and both have the ring's degree worth of coefficients.
    expect(lhs!.split(',')).toHaveLength(16);
  });

  test('every rotation has the length the page prints for the original', async ({ page }) => {
    await page.goto('.');
    await page.locator('#rotations-run').click();
    await expect(page.locator('[data-verdict="rotation-relation"]')).toBeVisible();
    const original = num(await page.locator('[data-field="key-length"]').textContent());
    const thisOne = num(await page.locator('[data-field="rot-length"]').textContent());
    expect(thisOne).toBeCloseTo(original, 4);
    await page.locator('#rotations-all').click();
    await expect(page.locator('[data-verdict="all-rotations-hold"]')).toBeVisible();
    expect(num(await page.locator('[data-field="rot-count"]').textContent())).toBe(32);
    expect(num(await page.locator('[data-field="rot-distinct"]').textContent())).toBe(32);
    expect(num(await page.locator('[data-field="rot-lengths"]').textContent())).toBe(1);
    expect(num(await page.locator('[data-field="rot-common-length"]').textContent())).toBeCloseTo(original, 4);
  });

  test('the key is below the Gaussian heuristic the page prints beside it', async ({ page }) => {
    await page.goto('.');
    await page.locator('#rotations-run').click();
    await expect(page.locator('[data-verdict="rotation-relation"]')).toBeVisible();
    const key = num(await page.locator('[data-field="key-length"]').textContent());
    const heuristic = num(await page.locator('[data-field="heuristic"]').textContent());
    expect(heuristic).toBeGreaterThan(key);
    // And the prose figure is the difference of those two printed numbers.
    const prose = await page.locator('#rotations-result p').last().textContent();
    const claimed = Number(/([0-9.]+) bits below/.exec(prose ?? '')?.[1]);
    expect(claimed).toBeCloseTo(heuristic - key, 0);
  });

  test('changing the rotation retires the result and names it; reselecting the same value does not', async ({ page }) => {
    await page.goto('.');
    await page.locator('#rotations-run').click();
    await expect(page.locator('[data-verdict="rotation-relation"]')).toBeVisible();
    await page.locator('#rt-i').selectOption('3'); // the default: a no-op
    await expect(page.locator('#rotations-result .retired')).toHaveCount(0);
    await expect(page.locator('[data-verdict="rotation-relation"]')).toBeVisible();
    await page.locator('#rt-i').selectOption('9');
    await expect(page.locator('#rotations-result .retired')).toBeVisible();
    await expect(page.locator('#rotations-result')).toContainText('The rotation changed');
    await expect(page.locator('[data-verdict="rotation-relation"]')).toHaveCount(0);
  });
});

test.describe('Exhibit 3 — the norm ladder', () => {
  test('each row halves the degree and lengthens the key', async ({ page }) => {
    await page.goto('.');
    await page.locator('#norming-run').click();
    await expect(page.locator('[data-verdict="dimension-halves"]')).toBeVisible();
    const rows = await page.locator('#norming-result tbody tr').evaluateAll((trs) =>
      trs.map((tr) => Array.from(tr.querySelectorAll('th,td')).map((c) => c.textContent!.trim())),
    );
    expect(rows).toHaveLength(5); // r = 0..4 at the default 4 steps
    for (let i = 1; i < rows.length; i++) {
      expect(Number(rows[i]![1]), 'degree halves').toBe(Number(rows[i - 1]![1]) / 2);
      expect(Number(rows[i]![2]), 'dimension halves').toBe(Number(rows[i - 1]![2]) / 2);
      expect(Number(rows[i]![3]), 'key grows').toBeGreaterThan(Number(rows[i - 1]![3]));
    }
    // The summary's growth figure is the difference of the first and last rows.
    const growth = num(await page.locator('[data-field="norm-growth"]').textContent());
    expect(growth).toBeCloseTo(Number(rows[rows.length - 1]![3]) - Number(rows[0]![3]), 1);
  });

  test('the "unusually short" column follows the two numbers beside it', async ({ page }) => {
    await page.goto('.');
    await page.locator('#norming-run').click();
    await expect(page.locator('[data-verdict="dimension-halves"]')).toBeVisible();
    const rows = await page.locator('#norming-result tbody tr').evaluateAll((trs) =>
      trs.map((tr) => Array.from(tr.querySelectorAll('th,td')).map((c) => c.textContent!.trim())),
    );
    for (const row of rows) {
      const key = Number(row[3]);
      const heuristic = Number(row[4]);
      expect(row[5], `key ${key} vs heuristic ${heuristic}`).toBe(key < heuristic ? '✓ yes' : '✕ no');
    }
  });

  test('too many steps for the degree is refused, and names the cause', async ({ page }) => {
    await page.goto('.');
    await page.locator('#nm-degree').selectOption('16');
    await page.locator('#nm-steps').selectOption('4');
    await page.locator('#norming-run').click();
    await expect(page.locator('#norming-result .input-error')).toBeVisible();
    await expect(page.locator('#norming-result')).toContainText('below 2');
    await expect(page.locator('[data-verdict="dimension-halves"]')).toHaveCount(0);
  });
});

test.describe('Exhibit 4 — the fatigue point', () => {
  test('the margin is the quotient of the two numbers printed above it', async ({ page }) => {
    await page.goto('.');
    for (const scheme of ['Falcon-512', 'Falcon-1024']) {
      await page.locator('#fg-scheme').selectOption(scheme);
      await page.locator('#fatigue-run').click();
      await expect(page.locator('[data-verdict="below-fatigue"]')).toBeVisible();
      const q = num(await page.locator('[data-field="scheme-q"]').textContent());
      const point = num(await page.locator('[data-field="fatigue-point"]').textContent());
      const ratio = num(await page.locator('[data-field="fatigue-ratio"]').textContent());
      expect(q).toBe(12289);
      expect(ratio).toBeCloseTo(point / q, 1);
      await expect(page.locator('[data-verdict="below-fatigue"]')).toHaveAttribute('data-tone', 'ok');
      await expect(page.locator('[data-field="fatigue-ratio"]')).toContainText('below the threshold');
      await expect(page.locator('[data-field="fatigue-ratio"]')).toHaveText(/^[0-9.]+× below the threshold$/);
    }
  });

  test('the overstretched instance takes the other branch, and says so', async ({ page }) => {
    // Without this the exhibit could only ever report "below the threshold",
    // and a verdict hardcoded to "below" would pass every other test here.
    await page.goto('.');
    await page.locator('#fg-scheme').selectOption('ABD 2016, largest broken instance');
    await page.locator('#fatigue-run').click();
    await expect(page.locator('[data-verdict="below-fatigue"]')).toBeVisible();
    await expect(page.locator('[data-verdict="below-fatigue"]')).toHaveAttribute('data-tone', 'alarm');
    await expect(page.locator('[data-verdict="below-fatigue"]')).toContainText('overstretched');
    await expect(page.locator('[data-field="scheme-q"]')).toHaveText('≈ 2^190');
    await expect(page.locator('[data-field="fatigue-ratio"]')).toContainText('above the threshold');
    // A margin this large must read as a power of ten, not as a 50-digit float.
    await expect(page.locator('[data-field="fatigue-ratio"]')).toHaveText(/^4\.2 × 10\^50 above the threshold$/);
    await expect(page.locator('[data-field="fatigue-reading"]')).toContainText('10^50');
    await expect(page.locator('[data-field="fatigue-reading"]')).toContainText('the key really was recovered');
    // And the deployed sets must still read the other way in the same session.
    await page.locator('#fg-scheme').selectOption('Falcon-512');
    await page.locator('#fatigue-run').click();
    await expect(page.locator('[data-verdict="below-fatigue"]')).toHaveAttribute('data-tone', 'ok');
  });

  test('the curve rises with the degree and is evaluated, not tabulated', async ({ page }) => {
    await page.goto('.');
    await page.locator('#fatigue-run').click();
    await expect(page.locator('[data-verdict="below-fatigue"]')).toBeVisible();
    const points = await page.locator('#fatigue-result tbody tr').evaluateAll((trs) =>
      trs.map((tr) => Array.from(tr.querySelectorAll('th,td')).map((c) => Number(c.textContent!.replace(/[^0-9.]/g, '')))),
    );
    for (let i = 1; i < points.length; i++) expect(points[i]![1]!).toBeGreaterThan(points[i - 1]![1]!);
    // Re-derive one row by a different route: doubling n multiplies the point
    // by 2^2.484, from the exponent the page states in its own caption.
    const caption = await page.locator('#fatigue-result caption').first().textContent();
    expect(caption).toContain('2.484');
    const ratio = points[2]![1]! / points[1]![1]!;
    expect(ratio).toBeCloseTo(Math.pow(2, 2.484), 0);
  });
});

test.describe('Exhibit 5 — the quantum results', () => {
  test('states what each result does NOT establish, for every family', async ({ page }) => {
    await page.goto('.');
    const cells = await page.locator('#ex-quantum [data-field="not-established"]').allTextContents();
    expect(cells).toHaveLength(4);
    for (const cell of cells) expect(cell.length).toBeGreaterThan(40);
    const all = cells.join(' ');
    // The three corrections this lab exists to make.
    expect(all).toContain('Not an attack on Ring-LWE');
    expect(all).toContain('Conditional on q');
    expect(all).toContain('not practical for the parameter sets of ML-KEM and ML-DSA');
  });

  test('the key-size ratio is the quotient of the two byte counts it prints', async ({ page }) => {
    await page.goto('.');
    await page.locator('#quantum-run').click();
    await expect(page.locator('[data-verdict="degree-fixed-rank-varies"]')).toBeVisible();
    const sentence = await page.locator('[data-field="size-ratio"]').textContent();
    const [a, b] = [...sentence!.matchAll(/([0-9,]+) bytes/g)].map((m) => Number(m[1]!.replace(/,/g, '')));
    const ratio = Number(/\(([0-9.]+)×\)/.exec(sentence ?? '')?.[1]);
    expect(ratio).toBeCloseTo(b! / a!, 1);
    // And those two figures match the quoted specification table on the page.
    const rows = await page.locator('#ex-quantum .static-tables table').last().locator('tbody tr').allTextContents();
    expect(rows.join(' ')).toContain('1,184');
    expect(rows.join(' ')).toContain('15,632');
  });

  test('ML-KEM is shown holding the degree fixed while the rank rises', async ({ page }) => {
    await page.goto('.');
    await page.locator('#quantum-run').click();
    await expect(page.locator('[data-verdict="degree-fixed-rank-varies"]')).toBeVisible();
    expect(num(await page.locator('[data-field="mlkem-degree"]').textContent())).toBe(256);
    expect((await page.locator('[data-field="mlkem-ranks"]').textContent())!.trim()).toBe('2, 3, 4');
    await expect(page.locator('[data-verdict="degree-fixed-rank-varies"]')).toHaveAttribute('data-tone', 'ok');
  });
});

test.describe('Exhibit 7 — the negative claim (template section 4.1d)', () => {
  /**
   * The negative claim: this lab measures structure and performs exactly one
   * piece of cryptanalysis — on a toy key it generated itself, and on nothing
   * else.
   *
   * The fixture: every other exhibit driven to a reporting state, INCLUDING
   * the attack recovering a toy key multiple, so every verdict the page
   * renders reports success, WHILE the limitation is visible on the same
   * screen. That is the shape §4.1d asks for — a verdict that reads as
   * success and as a limit at once.
   */
  test('every verdict is reporting and the limitation is on screen in that state', async ({ page }) => {
    await page.goto('.');

    // 1. Reach the fixture: drive every exhibit to a result.
    await buildGrids(page);
    await page.locator('#rotations-run').click();
    await expect(page.locator('[data-verdict="rotation-relation"]')).toBeVisible();
    await page.locator('#norming-run').click();
    await expect(page.locator('[data-verdict="dimension-halves"]')).toBeVisible();
    await page.locator('#fatigue-run').click();
    await expect(page.locator('[data-verdict="below-fatigue"]')).toBeVisible();
    await page.locator('#quantum-run').click();
    await expect(page.locator('[data-verdict="degree-fixed-rank-varies"]')).toBeVisible();
    await page.locator('#attack-run').click();
    await expect(page.locator('[data-verdict="attack-outcome"]')).toBeVisible();
    await page.locator('#honesty-run').click();
    await expect(page.locator('[data-verdict="measured-not-broken"]')).toBeVisible();

    // 2. Everything is green: no verdict anywhere on the page reports failure.
    // Asserted against the RENDERED verdicts, not a flag the test sets.
    const tones = await page.locator('[data-verdict]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tone')));
    expect(tones.length).toBeGreaterThan(8);
    expect(tones.filter((t) => t === 'fail')).toEqual([]);
    expect(await page.locator('.input-error').count()).toBe(0);
    expect(num(await page.locator('[data-field="exhibits-run"]').textContent())).toBe(6);

    // 3. The limitation is visible in exactly that state — not in the README,
    // not behind a disclosure.
    const claim = page.locator('[data-field="negative-claim"]');
    await expect(claim).toBeVisible();
    await expect(claim).toContainText('measures structure, and it performs exactly one piece of cryptanalysis');
    await expect(claim).toContainText('toy key the page generated itself');
    await expect(claim).toContainText('a multiple of that toy key and of nothing else');
    // And the one piece of cryptanalysis is counted, not hidden.
    expect(num(await page.locator('[data-field="keys-recovered"]').textContent())).toBe(1);
    expect(num(await page.locator('[data-field="reductions-run"]').textContent())).toBe(1);
    // The verdict itself carries both halves.
    await expect(page.locator('[data-verdict="measured-not-broken"]')).toContainText('MEASURED — AND NOT BROKEN');
    await expect(page.locator('[data-verdict="measured-not-broken"]')).toContainText('0 deployed schemes touched');
  });

  test('the count of reporting verdicts comes from the page, not from a constant', async ({ page }) => {
    await page.goto('.');
    await page.locator('#honesty-run').click();
    await expect(page.locator('[data-verdict="measured-not-broken"]')).toBeVisible();
    // With nothing else run, it reports zero exhibits and says so.
    expect(num(await page.locator('[data-field="exhibits-run"]').textContent())).toBe(0);
    await expect(page.locator('[data-field="honesty-note"]')).toContainText('Run an exhibit above');
    // After one exhibit, it reports one.
    await buildGrids(page);
    await page.locator('#honesty-run').click();
    await expect(page.locator('[data-verdict="measured-not-broken"]')).toBeVisible();
    expect(num(await page.locator('[data-field="exhibits-run"]').textContent())).toBe(1);
  });
});

test.describe('Exhibit 6 — the subfield attack', () => {
  /**
   * The attack's own claims, tested the way the rest of the lab is: against
   * two values the page printed, or re-derived by a route the attack itself
   * does not take. The referee's proof happens inside src/; what these tests
   * pin is that the page's verdict, its numbers and its failure mode all
   * agree with each other.
   */
  test('recovers a key multiple at the overstretched modulus, and its numbers agree', async ({ page }) => {
    await page.goto('.');
    await page.locator('#attack-run').click();
    await expect(page.locator('[data-verdict="attack-outcome"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-verdict="attack-outcome"]')).toHaveAttribute('data-tone', 'alarm');
    await expect(page.locator('[data-verdict="attack-outcome"]')).toContainText('KEY MULTIPLE RECOVERED');
    // The gap is the difference of the two printed lengths, re-derived here.
    const key = num(await page.locator('[data-field="at-key-length"]').textContent());
    const heuristic = num(await page.locator('[data-field="at-heuristic"]').textContent());
    const gap = num(await page.locator('[data-field="at-gap"]').textContent());
    // Each of the three is printed to one decimal, so the printed gap can differ
    // from the difference of the two printed lengths by up to three half-ulps.
    expect(Math.abs(gap - (heuristic - key))).toBeLessThanOrEqual(0.15 + 1e-9);
    // The overstretched regime is exactly this sign: the normed key is the
    // unusually short thing in its own lattice.
    expect(gap).toBeGreaterThan(0);
    // And reduction found something at least as short as the heuristic
    // promised — the planted key multiple, not a typical vector.
    const found = num(await page.locator('[data-field="at-found"]').textContent());
    expect(found).toBeLessThan(heuristic);
    // The referee examined between 1 and all 16 rows before accepting.
    const candidates = num(await page.locator('[data-field="at-candidates"]').textContent());
    expect(candidates).toBeGreaterThanOrEqual(1);
    expect(candidates).toBeLessThanOrEqual(16);
    // The accepted row exists, and the multiplier's denominator is small.
    expect(num(await page.locator('[data-field="at-idx"]').textContent())).toBeGreaterThanOrEqual(0);
    await expect(page.locator('[data-field="at-b"]')).toHaveText(/^[1-9][0-9]{0,4}$/);
    expect(num(await page.locator('[data-field="at-b"]').textContent())).toBeLessThanOrEqual(65536);
    await expect(page.locator('[data-field="at-d"]')).toHaveText(/^[1-9][0-9]*$/);
    await expect(page.locator('[data-field="attack-reading"]')).toContainText('a·f = b·X and a·g = b·Y exactly');
    // The payoff is shown, not asserted: the message the page encrypted came
    // back whole from the attacker's X.
    await expect(page.locator('[data-field="at-decrypt"]')).toHaveText('128 of 128 bits');
    await expect(page.locator('[data-field="attack-reading"]')).toContainText('128 of 128');
  });

  test('fails at a modulus too small for its depth, judges every candidate, and says why', async ({ page }) => {
    await page.goto('.');
    await page.locator('#at-q').selectOption('small');
    await page.locator('#attack-run').click();
    await expect(page.locator('[data-verdict="attack-outcome"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-verdict="attack-outcome"]')).toHaveAttribute('data-tone', 'ok');
    await expect(page.locator('[data-verdict="attack-outcome"]')).toContainText('NO KEY MULTIPLE FOUND');
    // At this q the normed key is LONGER than its lattice's typical vector:
    // the sign flip is the whole story, and the page prints both numbers.
    const key = num(await page.locator('[data-field="at-key-length"]').textContent());
    const heuristic = num(await page.locator('[data-field="at-heuristic"]').textContent());
    expect(key).toBeGreaterThan(heuristic);
    // The referee judged all 16 lifted candidates before rejecting.
    expect(num(await page.locator('[data-field="at-candidates"]').textContent())).toBe(16);
    await expect(page.locator('[data-field="attack-reading"]')).toContainText('rejected');
    // And it does not call this q safe: 2^20 is above Exhibit 4's own fatigue
    // point at n = 128, and the reading says what failed instead.
    await expect(page.locator('[data-field="attack-reading"]')).toContainText('That is not because this q is safe');
    await expect(page.locator('[data-field="attack-reading"]')).toContainText('fatigue point at n = 128 (about 686)');
    await expect(page.locator('[data-field="at-decrypt"]')).toHaveText('—');
  });

  test('changing a parameter retires the result and names it; the verdict is withdrawn', async ({ page }) => {
    await page.goto('.');
    await page.locator('#attack-run').click();
    await expect(page.locator('[data-verdict="attack-outcome"]')).toBeVisible({ timeout: 30_000 });
    await page.locator('#at-subfield').selectOption('16');
    await expect(page.locator('#attack-result .retired')).toBeVisible();
    await expect(page.locator('#attack-result')).toContainText('A parameter changed');
    await expect(page.locator('[data-verdict="attack-outcome"]')).toHaveCount(0);
  });
});

test('Level 2 reveals signed columns and isolates one changed entry', async ({ page }) => {
  await page.goto('./#level-2');
  for (const n of [4, 8]) {
    await page.selectOption('#rebuild-size', String(n));
    const top = page.locator('#rebuild-grid tbody tr').first().locator('td');
    await expect(top.nth(1)).toHaveText('?');
    for (let j = 1; j < n; j++) {
      await page.click('#reveal-col');
      await expect(top.nth(j)).toHaveText(String(j - 1 - n));
    }
    await expect(page.locator('#rebuild-note')).toContainText(`All ${n * n} entries`);
    await page.click('#edit-cell');
    await expect(top.nth(1)).toHaveText(`${1 - n}*`);
    await expect(page.locator('#rebuild-note')).toContainText(`${n * n - 1} of ${n * n}`);
    await page.click('#edit-cell');
    await expect(top.nth(1)).toHaveText(String(-n));
    await page.click('#restart-cols');
    await expect(page.locator('#edit-cell')).toBeDisabled();
  }
});
