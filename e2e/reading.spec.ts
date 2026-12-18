import { expect, test } from '@playwright/test';

// Order of first citation down the page (exhibit order: grids, rotations,
// norming, fatigue, quantum, attack, honesty). The attack exhibit cites
// abd16 and kf17 again, so the first-citation list is unchanged.
const EXPECTED = [
  'https://doi.org/10.1145/2535925',
  'https://doi.org/10.6028/NIST.FIPS.203',
  'https://frodokem.org/files/FrodoKEM-specification-20210604.pdf',
  'https://doi.org/10.1007/978-3-319-56620-7_1',
  'https://doi.org/10.1007/978-3-662-53018-4_6',
  'https://doi.org/10.1007/978-3-030-92068-5_1',
  'https://falcon-sign.info/falcon.pdf',
  'https://doi.org/10.1007/978-3-662-49896-5_20',
  'https://github.com/anthropics/formal-math/blob/487d55985d80f85f6b749248c513ec43eae38336/lattices/papers/01-quasi-polynomial-quantum-algorithms.pdf',
] as const;

test('Further reading is visible outside main with pinned sources and matching link text', async ({ page }) => {
  await page.goto('.');
  const section = page.locator('#lecture-reading');
  await expect(section).toBeVisible();
  await expect(page.locator('main #lecture-reading')).toHaveCount(0);
  await expect(section.getByRole('heading', { name: 'Further reading' })).toBeVisible();
  await expect(section.locator('li')).toHaveCount(EXPECTED.length);
  expect(
    await section.locator('li > a').evaluateAll((links) => links.map((l) => (l as HTMLAnchorElement).href)),
  ).toEqual(EXPECTED);
  for (const link of await section.locator('a[href^="https://doi.org/"]').all()) {
    const href = await link.getAttribute('href');
    await expect(link).toHaveText(`doi:${href!.replace('https://doi.org/', '')}`);
  }
  // The three sources genuinely without a DOI say so rather than guessing one.
  await expect(section.locator('a:not([href^="https://doi.org/"])')).toHaveCount(3);
  for (const link of await section.locator('a:not([href^="https://doi.org/"])').all()) {
    await expect(link).toHaveText('Official source (no DOI)');
  }
});

test('every exhibit a reading note names exists on the page, and every exhibit is cited', async ({ page }) => {
  await page.goto('.');
  const refs = await page.locator('#lecture-reading .reading-refs').allTextContents();
  const headings = await page.locator('#exhibits h2').allTextContents();
  expect(headings).toHaveLength(7);
  // Every exhibit heading is named by at least one reading entry.
  const joined = refs.join(' | ');
  for (const heading of headings) expect(joined, `no reading note names "${heading}"`).toContain(heading);
  // And a reference list names NOTHING but those headings: removing each
  // heading and the separators must leave an empty string. A heading can
  // itself contain a comma, so this is the check that works, where splitting
  // the list on commas does not.
  for (const ref of refs) {
    let rest = ref;
    for (const heading of headings) rest = rest.split(heading).join('');
    expect(rest.replace(/[,\s]/g, ''), `"${ref}" names something that is not an exhibit`).toBe('');
  }
});
