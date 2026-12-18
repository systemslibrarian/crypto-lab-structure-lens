/**
 * Mutation check (template §4.1c).
 *
 * Every mutant changes one condition that OWNS a verdict, must change the
 * production build, and must be killed by its NAMED owning test. A mutant that
 * survives means a verdict on the page could be wrong with every test green.
 *
 * Runs in an isolated copy of the repository so the working tree is never
 * touched. Unit-level owners run under Vitest; page-level owners run the claims
 * suite against a fresh production build (CI=1 so Playwright never reuses a
 * server that is already listening).
 *
 * A kill requires all four of §4.1c's rules, and this script enforces them:
 * the owning test PASSED unmutated in the same run; the patch actually CHANGED
 * the file (the anchor must occur exactly once); the run served the MUTATED
 * code (the built bundle's hash moved); and a patch that does not compile is
 * DOES NOT BUILD and is never a kill.
 *
 *   node scripts/mutations.mjs            all mutants
 *   node scripts/mutations.mjs --unit     Vitest-owned mutants only
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const unitOnly = process.argv.includes('--unit');

/**
 * Each mutant: [name, edits, runner, test file, owner test name], where edits
 * is a list of [file, before, after] applied together.
 */
const MUTANTS = [
  // ── The ring: the two operations every exhibit rests on ─────────────────
  ['normDown squares instead of applying x -> -x', [['src/ring/poly.ts',
    'const p = mul(a, negateX(a));', 'const p = mul(a, a);']],
    'unit', 'src/ring/poly.test.ts', 'kills every odd coefficient'],
  ['normDown keeps the odd coefficients instead of the even ones', [['src/ring/poly.ts',
    'return p.filter((_, i) => i % 2 === 0);', 'return p.filter((_, i) => i % 2 === 1);']],
    'unit', 'src/ring/poly.test.ts', 'kills every odd coefficient'],
  ['rotate drops the sign on wrap, so x^n = +1', [['src/ring/poly.ts',
    '      sign = -sign;', '      sign = sign;']],
    'unit', 'src/ring/poly.test.ts', 'equals multiplication by x'],
  ['mul wraps without negating, making the ring cyclic', [['src/ring/poly.ts',
    'else r[k - n]! -= ai * bj;', 'else r[k - n]! += ai * bj;']],
    'unit', 'src/ring/poly.test.ts', 'agrees with evaluation at a 2n-th root of unity'],

  // ── The structure grids ────────────────────────────────────────────────
  ['the grid does not negate the wrapped half', [['src/structure/families.ts',
    'const value = wrap ? (q - raw) % q : raw;', 'const value = raw % q;']],
    'unit', 'src/structure/families.test.ts', 'the wrapped half is negated'],
  ['the module grid uses one block for the whole matrix', [['src/structure/families.ts',
    'negacyclicCells(nums.slice(offset, offset + n), Q, offset, u * n, v * n, cells);',
    'negacyclicCells(nums.slice(0, n), Q, offset * 0, u * n, v * n, cells);']],
    'unit', 'src/structure/families.test.ts', 'place the module grid as'],
  ['the ring grid transposes, so rows reuse numbers instead of columns', [['src/structure/families.ts',
    'into[rowBase + i]![colBase + j] = { value, source: offset + idx, sign: wrap ? -1 : 1 };',
    'into[rowBase + j]![colBase + i] = { value, source: offset + idx, sign: wrap ? -1 : 1 };']],
    'unit', 'src/structure/families.test.ts', 'the ring grid IS the matrix'],

  // ── The NTRU measurements ──────────────────────────────────────────────
  ['the rotation check compares against g instead of x^i·g', [['src/ntru/toy.ts',
    '    relation: equal(lhs, gi),', '    relation: equal(lhs, key.g),']],
    'unit', 'src/ntru/toy.test.ts', 'every rotation satisfies the relation'],
  ['the norm ladder reports the degree without halving it', [['src/ntru/toy.ts',
    '      f = normDown(f);\n      g = normDown(g);', '      f = normDown(f).concat(normDown(f));\n      g = normDown(g).concat(normDown(g));']],
    'unit', 'src/ntru/toy.test.ts', 'halves the degree at each step'],
  ['the Gaussian heuristic scales with q instead of √q', [['src/ntru/toy.ts',
    'return 0.5 * Math.log2((2 * m) / (2 * Math.PI * Math.E)) + 0.5 * log2q(q);',
    'return 0.5 * Math.log2((2 * m) / (2 * Math.PI * Math.E)) + log2q(q);']],
    'unit', 'src/ntru/toy.test.ts', 'doubling log q adds half a bit'],

  // ── The fatigue point ──────────────────────────────────────────────────
  ['the fatigue exponent is 2 instead of 2.484', [['src/structure/comparison.ts',
    'export const FATIGUE_EXPONENT = 2.484;', 'export const FATIGUE_EXPONENT = 2;']],
    'unit', 'src/structure/families.test.ts', 'evaluated rather than tabulated'],
  ['the fatigue ratio is inverted, so a safe q reads as overstretched', [['src/structure/comparison.ts',
    'return fatiguePoint(n) / q;', 'return q / fatiguePoint(n);']],
    'unit', 'src/structure/families.test.ts', 'sits far above Falcon'],

  // ── The attack: reduction, lattice, lift, referee ─────────────────────
  // Anchored in step(), not in the lllReduce wrapper: the page drives the
  // engine directly (runFor, for the progress line), so a mutation to the
  // wrapper never reaches the production bundle — which is what the
  // build-must-change rule below catches.
  ['LLL never swaps: the Lovasz condition is dropped (delta = 0)', [['src/lattice/lll.ts',
    'if (this.deltaDen * lhs >= this.deltaNum * rhs) {',
    'if (this.deltaDen * lhs >= 0n * this.deltaNum * rhs) {']],
    'unit', 'src/lattice/lll.test.ts', 'finds the planted shortest vector'],
  ['the LLL swap update flips the sign of t²', [['src/lattice/lll.ts',
    'this.D[k - 1] = (dm2 * dk + t * t) / dm1;',
    'this.D[k - 1] = (dm2 * dk - t * t) / dm1;']],
    'unit', 'src/lattice/lll.test.ts', 'keeps the Gram determinants'],
  ['the subfield lattice negates h′ in its rows', [['src/attack/subfield.ts',
    'rows.push([...u, ...modq(rotate(hp, i), q)]);',
    'rows.push([...u, ...modq(rotate(hp, i), q).map((c) => (q - c) % q)]);']],
    'unit', 'src/attack/subfield.test.ts', 'every basis row satisfies the subfield relation'],
  ['the lift multiplies by L(h′) instead of its inverse', [['src/attack/subfield.ts',
    'const hpLiftInv = invertModQ(embed(hp, step), q);',
    'const hpLiftInv = embed(hp, step);']],
    'unit', 'src/attack/subfield.test.ts', 'recovers a key multiple at an overstretched q'],
  ['the referee ignores the y half of the key relation', [['src/attack/subfield.ts',
    '  if (!equal(mul(a, g), scale(Y, b))) return null;',
    '  if (false && !equal(mul(a, g), scale(Y, b))) return null;']],
    'unit', 'src/attack/subfield.test.ts', 'rejects a pair that is no multiple of the key'],
  // The public rescale is what recovers keys outside ABD Theorem 2's
  // coprimality hypothesis; without it those keys are reported as failures.
  ['the attacker never rescales the lifted pair (d stays 1)', [['src/attack/subfield.ts',
    '    d = (d / gcd(d, r.t)) * r.t;',
    '    d = 1n;']],
    'unit', 'src/attack/subfield.test.ts', 'recovers seed run8-77'],
  ['decryption skips dividing by X mod 3', [['src/attack/decrypt.ts',
    '  return modq(mul(modq(t, P), xInv), P);',
    '  return modq(modq(t, P), P);']],
    'unit', 'src/attack/decrypt.test.ts', 'recovers the message with the recovered multiple'],

  // ── Page verdicts, owned by the claims suite ───────────────────────────
  ['page: the independent count is reported as the cell count', [['src/structure/families.ts',
    'return new Set(m.cells.flat().map((c) => c.source)).size;', 'return m.cells.flat().length;']],
    'e2e', 'e2e/claims.spec.ts', 'accounts for all 256 cells'],
  ['page: the selection sentence counts the whole grid instead of the siblings', [['src/main.ts',
    '<strong>${siblings(m, selectedCell.row, selectedCell.col).length}</strong> cell(s) in this matrix carry that same ',
    '<strong>${D * D}</strong> cell(s) in this matrix carry that same ']],
    'e2e', 'e2e/claims.spec.ts', 'marks exactly the cells carrying its number'],
  ['page: the fatigue verdict ignores the inequality it reports', [['src/main.ts',
    '  const below = row.q < point;', '  const below = true;']],
    'e2e', 'e2e/claims.spec.ts', 'takes the other branch'],
  ['page: ML-KEM is shown with a varying ring degree', [['src/structure/comparison.ts',
    "    name: 'ML-KEM-768',\n    family: 'Module-LWE',\n    degree: 256,", "    name: 'ML-KEM-768',\n    family: 'Module-LWE',\n    degree: 512,"]],
    'e2e', 'e2e/claims.spec.ts', 'holding the degree fixed'],
  // §4.1d both ways: delete the limitation, and break a check inside the fixture.
  ['page: the negative claim is deleted from the page', [['src/main.ts',
    '<strong>This lab measures structure, and it performs exactly one piece of cryptanalysis.</strong> The subfield ',
    '']],
    'e2e', 'e2e/claims.spec.ts', 'the limitation is on screen'],
  ['page: a check inside the negative-claim fixture reports failure', [['src/main.ts',
    "        check.relation ? 'ok' : 'fail',", "        check.relation ? 'fail' : 'ok',"]],
    'e2e', 'e2e/claims.spec.ts', 'the limitation is on screen'],
  ['page: the exhibits-run count is a constant', [['src/main.ts',
    "  const shown = ['grids', 'rotations', 'norming', 'fatigue', 'quantum', 'attack'].filter((id) => state(id).shown);",
    "  const shown = ['grids', 'rotations', 'norming', 'fatigue', 'quantum', 'attack'];"]],
    'e2e', 'e2e/claims.spec.ts', 'comes from the page, not from a constant'],
  ['page: Further reading invents a DOI for a source that has none', [['src/reading.ts',
    "      url: 'https://falcon-sign.info/falcon.pdf',", "      doi: '10.0000/falcon.spec',"]],
    'e2e', 'e2e/reading.spec.ts', 'Further reading is visible outside main'],
];

const skipped = new Set(['.git', 'node_modules', 'dist', 'coverage', 'test-results', 'playwright-report', '__pycache__']);
const temporary = mkdtempSync(join(tmpdir(), 'structure-lens-mutations-'));

function run(command, args, env = {}) {
  return spawnSync(command, args, {
    cwd: temporary,
    encoding: 'utf8',
    timeout: 900_000,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, ...env },
  });
}

function artifactHash() {
  const dist = join(temporary, 'dist');
  const files = [];
  const walk = (d) => {
    for (const e of readdirSync(d).sort()) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (!p.endsWith('.map')) files.push(p);
    }
  };
  walk(dist);
  const h = createHash('sha256');
  for (const f of files) {
    h.update(relative(dist, f));
    h.update(readFileSync(f));
  }
  return h.digest('hex');
}

function build() {
  const r = run('npm', ['run', 'build']);
  if (r.status !== 0) throw new Error(`build failed\n${r.stdout}\n${r.stderr}`);
  return artifactHash();
}

/**
 * Vite's preview server writes a command lock into node_modules/.vite/lock, and
 * the temporary copy SYMLINKS node_modules to this repo's — so every preview
 * this script starts registers a lock there, and Vite does not remove it when
 * Playwright stops the server. Left alone, the FIRST e2e mutant's lock refuses
 * the second one's preview and the suite dies on a process that has already
 * exited.
 *
 * The lock itself is worth keeping: it is what stops two previews sharing a
 * port, which is the hazard template section 4.1 is about. So this clears only
 * locks that cannot belong to a running preview — the recorded root directory
 * is gone, or the recorded process is no longer alive. Never --bypass-lock,
 * which disables the check instead of tidying up after it.
 */
/** Remove CSI sequences, which is all vitest and Playwright emit. */
function stripAnsi(text) {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*m/g, '');
}

function lockDir() {
  return join(temporary, '.vite-cache', 'lock');
}

function clearStaleLocks() {
  const dir = lockDir();
  if (!existsSync(dir)) return 0;
  let live = 0;
  for (const entry of readdirSync(dir)) {
    const file = join(dir, entry);
    try {
      const lock = JSON.parse(readFileSync(file, 'utf8'));
      const rootGone = typeof lock.root === 'string' && !existsSync(lock.root);
      let processGone = false;
      if (typeof lock.pid === 'number') {
        try {
          process.kill(lock.pid, 0); // signal 0 only tests for existence
        } catch {
          processGone = true;
        }
      }
      if (rootGone || processGone) {
        rmSync(file, { force: true });
      } else {
        live++;
      }
    } catch {
      // An unparseable lock is not ours to judge; leave it alone.
      live++;
    }
  }
  return live;
}

/**
 * Playwright stops its webServer asynchronously, so the previous mutant's
 * preview can still be alive when the next one starts. Wait for its lock to go
 * rather than bypassing the check: a run that proceeded anyway could test the
 * PREVIOUS mutant's bundle, which is the one thing a mutation check must never
 * do — it would report a kill or a survival about code that was not served.
 */
function waitForLockRelease(seconds = 60) {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const live = clearStaleLocks();
    if (live === 0) return;
    if (Date.now() > deadline) throw new Error(`a Vite preview lock in ${lockDir()} is still held after ${seconds}s`);
    spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 500)']);
  }
}

function owner(runner, file, name) {
  if (runner === 'e2e') waitForLockRelease();
  return runner === 'unit'
    ? run('npx', ['vitest', 'run', file, '-t', name])
    : run('npx', ['playwright', 'test', '--project=claims', '--retries=0', '--reporter=line', file, '-g', name], { CI: '1' });
}

/**
 * A test step that runs ZERO tests exits 0 (template section 4.1e), so a name
 * filter that matches nothing reads exactly like a passing baseline — and then
 * every mutant "survives" against a suite that never ran. Read the runner's own
 * count line and require at least one test to have run.
 */
function testsRan(runner, result) {
  // STRIP ANSI FIRST. GitHub Actions sets FORCE_COLOR, so on a runner vitest
  // writes `Tests \x1b[22m \x1b[1m\x1b[32m1 passed`, and a regex expecting
  // `Tests  1 passed` reads zero — a checker judging a mangled copy of the very
  // line it exists to read. Locally, with no TTY, the colour is absent and the
  // same regex matches, so this only ever fails in CI. Proven both ways:
  // `FORCE_COLOR=3 node scripts/mutations.mjs --unit` must pass too.
  const out = stripAnsi(result.stdout + result.stderr);
  if (runner === 'unit') {
    const m = /Tests\s+(\d+) passed/.exec(out);
    return m ? Number(m[1]) : 0;
  }
  const m = /(\d+) passed/.exec(out);
  return m ? Number(m[1]) : 0;
}

const evidence = { recordedAt: new Date().toISOString(), baselineArtifactSha256: '', mutants: [], restored: false, allKilled: false };

try {
  cpSync(root, temporary, {
    recursive: true,
    filter: (p) => !relative(root, p).split(/[\\/]/).some((part) => skipped.has(part)),
  });
  symlinkSync(join(root, 'node_modules'), join(temporary, 'node_modules'), 'dir');

  const selected = MUTANTS.filter((m) => !unitOnly || m[2] === 'unit');
  evidence.baselineArtifactSha256 = build();
  for (const [name, , runner, file, test] of selected) {
    const r = owner(runner, file, test);
    if (r.status !== 0) throw new Error(`baseline owner failed for "${name}" (${test})\n${r.stdout}\n${r.stderr}`);
    const ran = testsRan(runner, r);
    if (ran < 1) {
      throw new Error(
        `baseline for "${name}" ran ${ran} tests: the filter ${JSON.stringify(test)} matched nothing in ${file}, ` +
          'so this mutant would be checked against a suite that never ran.\n' +
          `cwd: ${temporary}\nfile present: ${existsSync(join(temporary, file))}\n` +
          `exit status: ${r.status}\n--- output ---\n${(r.stdout + r.stderr).slice(0, 4000)}`,
      );
    }
  }
  console.log(`Baseline: ${selected.length} owners pass, each having actually run.`);

  for (const [name, edits, runner, testFile, test] of selected) {
    const originals = new Map();
    for (const [file] of edits) if (!originals.has(file)) originals.set(file, readFileSync(join(temporary, file), 'utf8'));
    try {
      const current = new Map(originals);
      for (const [file, before, after] of edits) {
        const text = current.get(file);
        if (text.split(before).length !== 2) throw new Error(`${name}: anchor must occur exactly once in ${file}: ${before}`);
        current.set(file, text.replace(before, after));
      }
      for (const [file, text] of current) writeFileSync(join(temporary, file), text);
      // The build must change for EVERY mutant, not only the page-level ones:
      // a unit mutant that leaves the bundle identical is a mutant the source
      // never saw, and that is the failure this rule exists to catch.
      if (build() === evidence.baselineArtifactSha256) throw new Error(`${name}: production build did not change`);
      const r = owner(runner, testFile, test);
      const out = stripAnsi(r.stdout + r.stderr);
      const killed = r.status !== 0 && out.includes(test.slice(0, 30));
      if (!killed) throw new Error(`SURVIVED: ${name} — owner "${test}" stayed green\n${out.slice(-4000)}`);
      evidence.mutants.push({ name, files: [...originals.keys()], owner: test, killed: true });
      console.log(`KILLED: ${name}  (${test})`);
    } finally {
      for (const [file, text] of originals) writeFileSync(join(temporary, file), text);
    }
  }

  evidence.restored = build() === evidence.baselineArtifactSha256;
  if (!evidence.restored) throw new Error('restoring the sources did not restore the build');
  evidence.allKilled = evidence.mutants.length === selected.length;
  if (!unitOnly) writeFileSync(join(root, 'mutation-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`All ${selected.length} mutants killed; sources and build restored.`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
