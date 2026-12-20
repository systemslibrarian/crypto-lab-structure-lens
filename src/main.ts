/**
 * Structure Lens — page wiring.
 *
 * Rules the claims suite tests:
 *  1. EVERY NUMBER IS FROM THIS RUN. Matrix entries, independent-number counts,
 *     rotation lengths, norm-ladder sizes and fatigue ratios are computed by
 *     the modules under src/, from a seed this page drew. The only figures not
 *     computed here are the deployed parameters, which are quoted from the
 *     specifications and labelled with their source.
 *  2. A RESULT RETIRES WHEN ITS INPUTS CHANGE, and says so. Re-selecting the
 *     same value is a no-op.
 *  3. THE TWO SIDES ARE COMPUTED SEPARATELY. A grid's pattern is drawn from the
 *     builder and checked against ring multiplication; a rotation's left side
 *     comes from h and its right side from rotating g.
 */
import './styles.css';
import { rebuild } from './structure/rebuild';
import { equal, log2Norm, mul } from './ring/poly';
import { nextPrime } from './ring/primes';
import { secureRandom } from './ring/rand';
import {
  D,
  FAMILIES,
  FAMILY_LABEL,
  Q,
  buildFamily,
  independentCount,
  siblings,
  type Family,
  type FamilyMatrix,
} from './structure/families';
import {
  DEPLOYED,
  EXPOSURES,
  NTRU_INSTANCES,
  FATIGUE_COEFFICIENT,
  FATIGUE_EXPONENT,
  FATIGUE_MIN_N,
  FATIGUE_REGRESSION,
  fatiguePoint,
  fatigueRatio,
} from './structure/comparison';
import { log2GaussianHeuristic, log2q, normLadder, rotationCheck, toyKeygen, type ToyKey } from './ntru/toy';
import { OVERSTRETCHED_Q, attackKeygen, runSubfieldAttack } from './attack/subfield';
import { bitsMatching, decryptWith, toyEncrypt } from './attack/decrypt';
import { byId, errorNote, esc, kv, ms, retiredNote, verdict } from './ui/dom';
import { readingSectionMarkup } from './reading';

/* ------------------------------------------------------------------ */
/* Shared state and helpers (the retirement machinery)                 */
/* ------------------------------------------------------------------ */

interface ExhibitState {
  snapshot: string | null;
  shown: boolean;
}
const states: Record<string, ExhibitState> = {};
const state = (id: string): ExhibitState => (states[id] ??= { snapshot: null, shown: false });

function snapshotOf(section: HTMLElement): string {
  const parts: string[] = [];
  section.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea').forEach((el) => {
    parts.push(el instanceof HTMLInputElement && el.type === 'checkbox' ? `${el.id}=${el.checked}` : `${el.id}=${el.value}`);
  });
  return parts.join('|');
}

const started: Record<string, string> = {};

function begin(id: string): void {
  started[id] = snapshotOf(byId(`ex-${id}`));
}

function showResult(id: string, html: string): void {
  const st = state(id);
  const now = snapshotOf(byId(`ex-${id}`));
  if (started[id] !== undefined && started[id] !== now) {
    delete started[id];
    st.shown = false;
    byId(`${id}-result`).innerHTML = retiredNote('An input', 'the button');
    return;
  }
  delete started[id];
  st.snapshot = now;
  st.shown = true;
  byId(`${id}-result`).innerHTML = html;
}

function retire(id: string, what: string, button: string): void {
  const st = state(id);
  if (!st.shown) return;
  st.shown = false;
  byId(`${id}-result`).innerHTML = retiredNote(what, button);
}

function wireRetirement(id: string, what: string, button: string): void {
  const section = byId(`ex-${id}`);
  const onChange = (): void => {
    if (!state(id).shown) return;
    if (snapshotOf(section) === state(id).snapshot) return; // no-op guard
    retire(id, what, button);
  };
  section.addEventListener('input', onChange);
  section.addEventListener('change', onChange);
}

function working(id: string, text: string): void {
  byId(`${id}-result`).innerHTML = `<p class="working" data-field="working">${esc(text)}</p>`;
}

const frame = (): Promise<void> => new Promise((r) => setTimeout(r, 30));

function section(id: string, kicker: string, title: string, lede: string, controls: string, extra = ''): string {
  return (
    `<section class="exhibit" id="ex-${id}" aria-labelledby="${id}-h">` +
    `<p class="exhibit-kicker">${esc(kicker)}</p>` +
    `<h2 id="${id}-h">${esc(title)}</h2>` +
    `<p class="lede">${lede}</p>` +
    controls +
    `<div class="result" id="${id}-result" role="status" aria-live="polite"></div>` +
    extra +
    `</section>`
  );
}

function selectField(id: string, label: string, options: readonly (readonly [string, string])[], value: string): string {
  return (
    `<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}">` +
    options.map(([v, t]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('') +
    `</select></div>`
  );
}

const fmt = (n: number): string => n.toLocaleString('en-US');
const fixed = (n: number, d = 1): string => n.toFixed(d);

/**
 * A multiplier, readable at any size. The overstretched instance sits about
 * 4e50 times above its threshold, and `toFixed` renders that as a 50-digit
 * decimal that tells a reader nothing.
 */
function times(n: number): string {
  if (!Number.isFinite(n)) return '∞';
  if (n < 1000) return `${fixed(n, 2)}×`;
  const exponent = Math.floor(Math.log10(n));
  const mantissa = n / Math.pow(10, exponent);
  return `${fixed(mantissa, 1)} × 10^${exponent}`;
}

/* ------------------------------------------------------------------ */
/* Exhibit 1 — four families, four public matrices                     */
/* ------------------------------------------------------------------ */

let currentSeed = '';
let currentGrids: Record<Family, FamilyMatrix> | null = null;

function renderLevelTwo(): string {
  return `<div role="group" id="level-2" aria-labelledby="level-title">
    <h3 id="level-title">Level 2 · Can one column tell you the rest?</h3>
    <p>Start with a polynomial’s coefficients, read down column 1. Multiplying by X shifts each
    entry down one place. Since X<sup>n</sup> = −1, the bottom entry returns at the top with its sign reversed.
    Predict the top of column 2 before you reveal it.</p>
    <div class="controls">
      ${selectField('rebuild-size', 'Degree n', [['4', '4'], ['8', '8']], '4')}
      <button type="button" class="btn btn-primary" id="reveal-col">Reveal next column</button>
      <button type="button" class="btn" id="edit-cell" disabled>Change one entry</button>
      <button type="button" class="btn" id="restart-cols">Reset</button>
    </div>
    <div id="rebuild-grid"></div>
    <p role="status" id="rebuild-note"></p>
    <p>These signed integers show the pattern before modular reduction. We count coefficients
    needed to describe a matrix directly. Actual public keys can also use seeds to regenerate
    matrices, so this ratio does not predict key sizes.</p>
    <p>Researchers ask whether the same symmetry can also save computational work.
    This exercise checks a public pattern. It runs no quantum algorithm and gives no security estimate.
    <a href="#ex-quantum">See the limits of the quantum result in Exhibit 5</a>.</p>
  </div>`;
}

function wireLevelTwo(): void {
  const size = byId<HTMLSelectElement>('rebuild-size');
  const next = byId<HTMLButtonElement>('reveal-col');
  const edit = byId<HTMLButtonElement>('edit-cell');
  let shown = 1;
  let changed = false;

  function draw(): void {
    const n = Number(size.value);
    const a = Array.from({ length: n }, (_, i) => i + 1);
    const { cells, matches } = rebuild(a, changed);
    const done = shown === n;
    next.disabled = done;
    edit.disabled = !done;
    edit.textContent = changed ? 'Restore entry' : 'Change one entry';
    byId('rebuild-grid').innerHTML =
      `<table><caption>Multiplication matrix · ${shown} of ${n} columns visible</caption><thead><tr>` +
      a.map(j => `<th scope="col">${j}</th>`).join('') + '</tr></thead><tbody>' +
      a.map((_, i) => '<tr>' + cells.map((col, j) => {
        const { observed, expected } = col[i];
        if (j >= shown) return '<td>?</td>';
        if (observed !== expected) return `<td><strong>${observed}*</strong></td>`;
        return `<td>${observed}</td>`;
      }).join('') + '</tr>').join('') + '</tbody></table>';
    byId('rebuild-note').textContent = !done
      ? `Column ${shown} ends in ${cells[shown - 1][n - 1].observed}. What goes at the top of column ${shown + 1}?`
      : changed
        ? `${matches} of ${n*n} entries match. * Row 1, column 2 should be ${cells[1][0].expected}. To reproduce the edited matrix you must also record the exception.`
        : `All ${matches} entries match independent polynomial multiplication. Only ${n} coefficients describe the full ${n} × ${n} matrix. Now change one entry.`;
  }

  function reset(): void { shown = 1; changed = false; draw(); }
  size.addEventListener('change', reset);
  next.addEventListener('click', () => { shown++; draw(); });
  edit.addEventListener('click', () => { changed = !changed; draw(); });
  byId('restart-cols').addEventListener('click', reset);
  draw();
}

function renderGrids(): string {
  return section(
    'grids',
    'EXHIBIT 1',
    'Four families, four public matrices',
    `Every lattice scheme publishes a matrix over Z_q that multiplies a short secret. Build all four from one seed at ` +
      `the same size, ${D} × ${D} mod ${Q}, and the difference is visible: how many of those ${fmt(D * D)} cells are ` +
      `<em>independent</em>. Click a cell to light every cell that copies the same number. ` +
      `<strong>That reuse is the structure</strong>. It makes a compact description possible and gives researchers ` +
      `a pattern to study. <a href="#level-2">Try Level 2: rebuild a matrix from one column</a>.`,
    `<div class="controls">` +
      selectField('gr-family', 'Family to inspect', FAMILIES.map((f) => [f, FAMILY_LABEL[f]] as const), 'module') +
      `</div><div class="controls"><button class="btn btn-primary" type="button" id="grids-run">Build all four from a fresh seed</button></div>`,
    renderLevelTwo(),
  );
}

function gridMarkup(m: FamilyMatrix, selected: { row: number; col: number } | null): string {
  const marks = new Map<string, 1 | -1>();
  if (selected) for (const s of siblings(m, selected.row, selected.col)) marks.set(`${s.row},${s.col}`, s.sign);
  const rows = m.cells
    .map((row, i) => {
      const cells = row
        .map((cell, j) => {
          const mark = marks.get(`${i},${j}`);
          const cls = mark === undefined ? '' : mark === 1 ? ' cell-same' : ' cell-same cell-negated';
          const label = mark === undefined ? '' : mark === 1 ? ' (same number)' : ' (same number, negated)';
          return (
            `<td class="cell${cls}"><button type="button" class="cell-btn" data-row="${i}" data-col="${j}" ` +
            `aria-label="row ${i + 1} column ${j + 1}, value ${cell.value}${label}">${cell.value}` +
            (mark === undefined ? '' : `<span class="cell-mark" aria-hidden="true">${mark === 1 ? '=' : '−'}</span>`) +
            `</button></td>`
          );
        })
        .join('');
      return `<tr><th scope="row">${i + 1}</th>${cells}</tr>`;
    })
    .join('');
  const header = Array.from({ length: m.size }, (_, j) => `<th scope="col">${j + 1}</th>`).join('');
  return (
    `<div class="table-scroll grid-scroll" tabindex="0" role="region" aria-label="${esc(FAMILY_LABEL[m.family])} public matrix">` +
    `<table class="grid"><caption class="sr-only">${esc(FAMILY_LABEL[m.family])}: ${m.size} by ${m.size} entries mod ${m.q}</caption>` +
    `<thead><tr><td></td>${header}</tr></thead><tbody>${rows}</tbody></table></div>`
  );
}

let selectedCell: { row: number; col: number } | null = null;

function paintGrid(): void {
  if (!currentGrids) return;
  const family = byId<HTMLSelectElement>('gr-family').value as Family;
  const m = currentGrids[family];
  const independent = independentCount(m);
  const reuse = (D * D) / independent;
  const holder = byId('grids-grid');
  holder.innerHTML =
    `<div class="verdict-row">` +
    verdict(
      'independent-count',
      independent === D * D ? 'info' : 'alarm',
      independent === D * D
        ? `${fmt(independent)} independent numbers: no reuse`
        : `${fmt(independent)} independent numbers, each used ${reuse} times`,
    ) +
    `</div>` +
    kv([
      ['family', esc(FAMILY_LABEL[family])],
      ['built from', `<span data-field="source-shape">${esc(m.sourceShape)}</span>`],
      ['cells on screen', `<span data-field="cell-count">${fmt(D * D)}</span>`],
      ['independent numbers', `<span data-field="independent">${fmt(independent)}</span>`],
      ['compression', `<span data-field="compression">${fmt(D * D)} ÷ ${fmt(independent)} = ${reuse}×</span>`],
    ]) +
    gridMarkup(m, selectedCell) +
    (selectedCell
      ? `<p data-field="selection">Row ${selectedCell.row + 1}, column ${selectedCell.col + 1} holds ` +
        `<strong>${m.cells[selectedCell.row]![selectedCell.col]!.value}</strong>, and ` +
        `<strong>${siblings(m, selectedCell.row, selectedCell.col).length}</strong> cell(s) in this matrix carry that same ` +
        `number — marked <span class="legend-chip">=</span> where it appears as itself and ` +
        `<span class="legend-chip legend-neg">−</span> where x<sup>n</sup> = −1 has negated it.</p>`
      : `<p data-field="selection">Click any cell to mark every cell built from the same number.</p>`);
  holder.querySelectorAll<HTMLButtonElement>('.cell-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCell = { row: Number(btn.dataset.row), col: Number(btn.dataset.col) };
      paintGrid();
      // Keep focus where the reader put it, so the keyboard route survives a repaint.
      const again = byId('grids-grid').querySelector<HTMLButtonElement>(
        `.cell-btn[data-row="${selectedCell.row}"][data-col="${selectedCell.col}"]`,
      );
      again?.focus();
    });
  });
}

async function runGrids(): Promise<void> {
  begin('grids');
  working('grids', 'Expanding the seed into four matrices…');
  await frame();
  const bytes = secureRandom.bytes(16);
  currentSeed = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const built = {} as Record<Family, FamilyMatrix>;
  const t = performance.now();
  for (const family of FAMILIES) built[family] = buildFamily(family, currentSeed);
  const buildMs = performance.now() - t;
  currentGrids = built;
  selectedCell = null;
  // An independent check the page shows: the ring grid must equal the matrix
  // of multiplication by its own seed polynomial, computed by src/ring/poly.
  const ring = built.ring;
  const a = ring.seedNumbers.map(BigInt);
  const columnsAgree = Array.from({ length: D }, (_, j) => {
    const xj = Array.from({ length: D }, (_, t2) => (t2 === j ? 1n : 0n));
    const product = mul(a, xj).map((c) => ((c % BigInt(Q)) + BigInt(Q)) % BigInt(Q));
    return equal(ring.cells.map((row) => BigInt(row[j]!.value)), product);
  }).every(Boolean);
  showResult(
    'grids',
    `<div class="verdict-row">` +
      verdict(
        'ring-is-multiplication',
        columnsAgree ? 'ok' : 'fail',
        columnsAgree
          ? 'The Ring-LWE grid is exactly the matrix of "multiply by a"'
          : 'The grid does not match ring multiplication',
      ) +
      `</div>` +
      kv([
        ['seed', `<span class="vector" data-field="seed">${esc(currentSeed)}</span>`],
        ['built in', ms(buildMs)],
        [
          'independent numbers',
          FAMILIES.map((f) => `${esc(FAMILY_LABEL[f])} <strong>${fmt(independentCount(built[f]))}</strong>`).join(' · '),
        ],
      ]) +
      `<div id="grids-grid"></div>`,
  );
  paintGrid();
}

/* ------------------------------------------------------------------ */
/* Exhibit 2 — one key, 2n keys                                        */
/* ------------------------------------------------------------------ */

const ROT_N = 16;
const ROT_Q = nextPrime(1n << 20n);
let rotKey: ToyKey | null = null;

function renderRotations(): string {
  return section(
    'rotations',
    'EXHIBIT 2',
    'One key, 2n keys',
    `An NTRU public key satisfies <code>h·f = g (mod q)</code> for a short secret pair. Multiplication by x commutes, so ` +
      `<code>h·(x<sup>i</sup>f) = x<sup>i</sup>g</code> holds for <em>every</em> i — and in this ring x<sup>n</sup> = −1, so ` +
      `the n rotations and their negatives give <strong>2n</strong> secrets, all exactly the same length. ` +
      `A general lattice has one shortest vector up to sign; this one has 2n. Pick a rotation and the page recomputes the ` +
      `left side from h alone, then compares it against x<sup>i</sup>g computed by rotating g.`,
    `<div class="controls">` +
      selectField(
        'rt-i',
        'Rotation i',
        Array.from({ length: 2 * ROT_N }, (_, i) => [String(i), `i = ${i}${i === 0 ? ' (the original)' : i === ROT_N ? ' (negated)' : ''}`] as const),
        '3',
      ) +
      `</div><div class="controls"><button class="btn btn-primary" type="button" id="rotations-run">Generate a key and check this rotation</button>` +
      `<button class="btn" type="button" id="rotations-all" disabled>Check all ${2 * ROT_N}</button></div>`,
  );
}

async function runRotations(): Promise<void> {
  begin('rotations');
  working('rotations', 'Generating a toy key…');
  await frame();
  rotKey = toyKeygen(ROT_N, ROT_Q, secureRandom);
  const i = Number(byId<HTMLSelectElement>('rt-i').value);
  const check = rotationCheck(rotKey, i);
  const keyLen = log2Norm(rotKey.f, rotKey.g);
  const heuristic = log2GaussianHeuristic(ROT_N, ROT_Q);
  showResult(
    'rotations',
    `<div class="verdict-row">` +
      verdict(
        'rotation-relation',
        check.relation ? 'ok' : 'fail',
        check.relation
          ? `h·(x^${i}f) = x^${i}g: this rotation is a valid secret too`
          : 'The relation fails for this rotation',
      ) +
      verdict(
        'rotation-length',
        Math.abs(check.log2Length - keyLen) < 1e-9 ? 'alarm' : 'info',
        Math.abs(check.log2Length - keyLen) < 1e-9
          ? 'And it is exactly as short as the original'
          : 'Its length differs from the original',
      ) +
      `</div>` +
      kv([
        ['n, q', `${ROT_N}, ${fmt(Number(ROT_Q))} (prime, ≈ 2^${fixed(log2q(ROT_Q), 2)})`],
        ['f (secret)', `<span class="vector">${esc(rotKey.f.join(', '))}</span>`],
        ['x^i·f', `<span class="vector" data-field="rotated-f">${esc(check.fi.join(', '))}</span>`],
        ['h·(x^i f) mod q, centred', `<span class="vector" data-field="lhs">${esc(check.lhs.join(', '))}</span>`],
        ['x^i·g, by rotating g', `<span class="vector" data-field="rhs">${esc(check.gi.join(', '))}</span>`],
        ['log2 length of this pair', `<span data-field="rot-length">${fixed(check.log2Length, 4)}</span>`],
        ['log2 length of the original', `<span data-field="key-length">${fixed(keyLen, 4)}</span>`],
        [
          'Gaussian heuristic for this lattice',
          `<span data-field="heuristic">${fixed(heuristic, 2)}</span> — a "typical" shortest vector in dimension ${2 * ROT_N} ` +
            `with determinant q^${ROT_N}`,
        ],
      ]) +
      `<p>The key sits <strong>${fixed(heuristic - keyLen, 1)} bits below</strong> the heuristic, which is what "unusually short" ` +
      `means here. Kirchner and Fouque's point is the next step: all these shifts together span a sublattice whose volume is ` +
      `small for its rank, and lattice reduction can find <em>that</em> rather than any single vector.</p>`,
  );
  byId<HTMLButtonElement>('rotations-all').disabled = false;
}

async function runAllRotations(): Promise<void> {
  if (!rotKey) return;
  begin('rotations');
  working('rotations', 'Checking every rotation…');
  await frame();
  const key = rotKey;
  const checks = Array.from({ length: 2 * key.n }, (_, i) => rotationCheck(key, i));
  const allHold = checks.every((c) => c.relation);
  const lengths = new Set(checks.map((c) => c.log2Length.toFixed(9)));
  const distinct = new Set(checks.map((c) => c.fi.join(','))).size;
  showResult(
    'rotations',
    `<div class="verdict-row">` +
      verdict('all-rotations-hold', allHold ? 'ok' : 'fail', allHold ? `All ${2 * key.n} rotations satisfy the relation` : 'A rotation failed') +
      verdict(
        'all-same-length',
        lengths.size === 1 ? 'alarm' : 'info',
        lengths.size === 1 ? `All ${2 * key.n} have the same length` : `${lengths.size} different lengths`,
      ) +
      `</div>` +
      kv([
        ['rotations checked', `<span data-field="rot-count">${2 * key.n}</span>`],
        ['distinct vectors', `<span data-field="rot-distinct">${distinct}</span>`],
        ['distinct lengths', `<span data-field="rot-lengths">${lengths.size}</span>`],
        ['that length (log2)', `<span data-field="rot-common-length">${fixed(checks[0]!.log2Length, 4)}</span>`],
      ]) +
      `<p>Each one is a different vector — ${distinct} of them — and every one is a legitimate secret key for the same public ` +
      `key h. Nothing is wrong: this is what it means for the lattice to be a module over the ring rather than just a lattice.</p>`,
  );
}

/* ------------------------------------------------------------------ */
/* Exhibit 3 — norming down                                            */
/* ------------------------------------------------------------------ */

const NORM_Q = nextPrime(1n << 24n);

function renderNorming(): string {
  return section(
    'norming',
    'EXHIBIT 3',
    'Norming down',
    `A power-of-two cyclotomic ring sits on top of a tower of subrings, and the relative norm ` +
      `<code>N(a) = a(x)·a(−x)</code> maps each level onto the one below. Albrecht, Bai and Ducas's subfield attack applies it ` +
      `to the public key: the ring degree halves, so the lattice dimension halves, and lattice reduction gets easier. ` +
      `The catch is in the other column — the key gets longer at every step, roughly squaring. ` +
      `<strong>The attack works only where q is large enough that the normed-down key is still unusually short.</strong> ` +
      `This exhibit measures both columns on a key the page generates.`,
    `<div class="controls">` +
      selectField('nm-degree', 'Starting degree n', [['16', '16'], ['32', '32'], ['64', '64']], '32') +
      selectField('nm-steps', 'Norm-down steps', [['2', '2'], ['3', '3'], ['4', '4']], '4') +
      `</div><div class="controls"><button class="btn btn-primary" type="button" id="norming-run">Generate a key and norm it down</button></div>`,
  );
}

async function runNorming(): Promise<void> {
  begin('norming');
  const n = Number(byId<HTMLSelectElement>('nm-degree').value);
  const steps = Number(byId<HTMLSelectElement>('nm-steps').value);
  // The smallest ring worth showing is degree 2 (a dimension-4 lattice);
  // degree 1 is Z[x]/(x + 1), which carries no rotation structure at all.
  if (n >> steps < 2) {
    showResult(
      'norming',
      errorNote('norming-input', `${steps} steps would take degree ${n} below 2, which is no longer a ring with rotations. Choose fewer steps or a larger degree.`),
    );
    return;
  }
  working('norming', 'Generating a key and norming it down…');
  await frame();
  const key = toyKeygen(n, NORM_Q, secureRandom);
  const ladder = normLadder(key, steps);
  const rows = ladder
    .map((s) => {
      const heuristic = log2GaussianHeuristic(s.m, NORM_Q);
      const standsOut = s.log2Key < heuristic;
      return (
        `<tr><th scope="row">${s.r}</th><td>${s.m}</td><td>${s.dim}</td>` +
        `<td data-field="ladder-key-${s.r}">${fixed(s.log2Key, 2)}</td>` +
        `<td>${fixed(heuristic, 2)}</td>` +
        `<td data-field="ladder-stands-${s.r}">${standsOut ? '✓ yes' : '✕ no'}</td></tr>`
      );
    })
    .join('');
  const last = ladder[ladder.length - 1]!;
  const first = ladder[0]!;
  const stillShort = last.log2Key < log2GaussianHeuristic(last.m, NORM_Q);
  showResult(
    'norming',
    `<div class="verdict-row">` +
      verdict('dimension-halves', 'info', `Dimension ${first.dim} → ${last.dim} after ${steps} steps`) +
      verdict(
        'key-grows',
        stillShort ? 'alarm' : 'ok',
        stillShort
          ? `And at q ≈ 2^${fixed(log2q(NORM_Q), 0)} the normed-down key is STILL unusually short`
          : `At q ≈ 2^${fixed(log2q(NORM_Q), 0)} the normed-down key is no longer unusually short`,
      ) +
      `</div>` +
      kv([
        ['n, q', `${n}, ${fmt(Number(NORM_Q))} (prime, ≈ 2^${fixed(log2q(NORM_Q), 2)})`],
        ['key length at r = 0 (log2)', `<span data-field="norm-start">${fixed(first.log2Key, 2)}</span>`],
        ['key length at r = ' + steps, `<span data-field="norm-end">${fixed(last.log2Key, 2)}</span>`],
        ['growth', `<span data-field="norm-growth">${fixed(last.log2Key - first.log2Key, 2)} bits</span>`],
      ]) +
      `<div class="table-scroll" tabindex="0" role="region" aria-label="The norm ladder"><table>` +
      `<caption>Each step halves the ring degree and lengthens the key. "Unusually short" compares the key against the ` +
      `Gaussian heuristic of its own lattice at this q — a necessary condition for reduction to find it, not a cost estimate.</caption>` +
      `<thead><tr><th scope="col">Steps r</th><th scope="col">Degree</th><th scope="col">Dimension</th>` +
      `<th scope="col">log2 ‖key‖</th><th scope="col">log2 heuristic</th><th scope="col">Unusually short?</th></tr></thead>` +
      `<tbody>${rows}</tbody></table></div>` +
      `<p>This is the whole trade. Norming down buys dimension and pays in key length, and only a large q keeps the ` +
      `exchange favourable. Albrecht, Bai and Ducas's largest broken instance was n = 2<sup>12</sup> with q ≈ 2<sup>190</sup>, ` +
      `reducing in dimension 512: about 120 hours, single-threaded. Kirchner and Fouque then showed a subring variant that ` +
      `works in <em>any</em> ring for large q, so picking a ring without subfields is not by itself a defence. ` +
      `<strong>Exhibit 6 runs this attack live</strong> — on a toy key this page generates itself, at a degree and ` +
      `modulus chosen to be overstretched on purpose, with a referee that proves over the integers what was recovered.</p>`,
  );
}

/* ------------------------------------------------------------------ */
/* Exhibit 4 — where the threshold lies                                */
/* ------------------------------------------------------------------ */

function renderFatigue(): string {
  return section(
    'fatigue',
    'EXHIBIT 4',
    'Where the threshold lies',
    `"Overstretched" is not a vague warning; it is a threshold in q. Ducas and van Woerden settled the concrete ` +
      `<em>fatigue point</em> for ternary NTRU at <code>q ≈ ${FATIGUE_COEFFICIENT}·n<sup>${FATIGUE_EXPONENT}</sup></code> for ` +
      `n &gt; ${FATIGUE_MIN_N}, where a dense sublattice starts to be what reduction finds first. ` +
      `Put a deployed scheme's own n and q beside that curve and you can see how much margin it has — ` +
      `or has not.`,
    `<div class="controls">` +
      selectField('fg-scheme', 'Instance', NTRU_INSTANCES.map((d) => [d.name, d.name] as const), 'Falcon-512') +
      `</div><div class="controls"><button class="btn btn-primary" type="button" id="fatigue-run">Compare it with the threshold</button></div>`,
  );
}

function runFatigue(): void {
  begin('fatigue');
  const name = byId<HTMLSelectElement>('fg-scheme').value;
  const row = NTRU_INSTANCES.find((d) => d.name === name)!;
  const point = fatiguePoint(row.degree);
  const ratio = fatigueRatio(row.degree, row.q);
  const below = row.q < point;
  const curve = [128, 256, 512, 1024, 2048]
    .map((n) => `<tr><th scope="row">${n}</th><td>${fmt(Math.round(fatiguePoint(n)))}</td><td>${n < FATIGUE_MIN_N ? 'below the paper\u2019s stated range' : 'in range'}</td></tr>`)
    .join('');
  showResult(
    'fatigue',
    `<div class="verdict-row">` +
      verdict(
        'below-fatigue',
        below ? 'ok' : 'alarm',
        below
          ? `q = ${row.qLabel} is below the fatigue point at degree ${row.degree}`
          : `q = ${row.qLabel} is ABOVE the fatigue point at degree ${row.degree} — overstretched`,
      ) +
      `</div>` +
      kv([
        ['instance', `${esc(row.name)} — degree ${row.degree}`],
        ['its modulus q', `<span data-field="scheme-q">${esc(row.qLabel)}</span>`],
        ['fatigue point at this degree', `<span data-field="fatigue-point">${fmt(Math.round(point))}</span>`],
        [
          'margin',
          `<span data-field="fatigue-ratio">${
            below ? `${times(ratio)} below the threshold` : `${times(1 / ratio)} above the threshold`
          }</span>`,
        ],
        ['note', esc(row.note)],
      ]) +
      `<div class="table-scroll" tabindex="0" role="region" aria-label="The fatigue point by degree"><table>` +
      `<caption>The curve itself, evaluated from ${FATIGUE_COEFFICIENT}·n<sup>${FATIGUE_EXPONENT}</sup> rather than copied ` +
      `from a table. The paper's own regression, with the exponent fixed, is ${FATIGUE_REGRESSION.coefficient}·n^${FATIGUE_EXPONENT} ` +
      `with a log-standard-deviation of ${FATIGUE_REGRESSION.logStandardDeviation}.</caption>` +
      `<thead><tr><th scope="col">Degree n</th><th scope="col">Fatigue point q</th><th scope="col">Note</th></tr></thead>` +
      `<tbody>${curve}</tbody></table></div>` +
      (below
        ? `<p data-field="fatigue-reading">A margin of ${times(ratio)} is not a proof of anything: the fatigue point is a ` +
          `heuristic boundary fitted to experiments, and it moves with the secret distribution. What it does establish is that ` +
          `the overstretched results are <strong>conditional</strong>, and that these parameters sit on the safe side of that ` +
          `condition. Ducas and van Woerden say so themselves: their work does not contradict the concrete security of the ` +
          `NTRU candidate — it closes a pending question about a potential vulnerability.</p>`
        : `<p data-field="fatigue-reading">This is the overstretched regime: q sits about ${times(1 / ratio)} above the ` +
          `threshold, and at those parameters the key really was recovered. Note what it took even so — reduction in dimension ` +
          `512 after norming down, about 120 hours single-threaded. <strong>The deployed parameter sets above are not in this ` +
          `regime</strong>, which is the comparison this exhibit exists to make.</p>`),
  );
}

/* ------------------------------------------------------------------ */
/* Exhibit 5 — what the quantum results say                            */
/* ------------------------------------------------------------------ */

function renderQuantum(): string {
  const rows = EXPOSURES.map(
    (e) =>
      `<tr><th scope="row">${esc(e.family)}</th><td>${esc(e.structure)}</td>` +
      `<td>${esc(e.exposure)}</td><td data-field="not-established">${esc(e.notEstablished)}</td></tr>`,
  ).join('');
  const deployed = DEPLOYED.map(
    (d) =>
      `<tr><th scope="row">${esc(d.name)}</th><td>${esc(d.family)}</td><td>${d.degree}</td>` +
      `<td>${d.rank === null ? '—' : d.rank}</td><td>${fmt(d.q)}</td><td>${fmt(d.publicKeyBytes)}</td></tr>`,
  ).join('');
  return section(
    'quantum',
    'EXHIBIT 5',
    'What the quantum results say',
    `Quantum computers already exist. Fault tolerance keeps errors in check during a calculation. Q-Day would require enough capacity and speed to break a deployed public-key system in practice. A theorem about an algorithm does not demonstrate that a machine can run it at that scale. The principal-ideal work gives a quantum ` +
      `polynomial-time algorithm for approximate SVP on <em>principal ideal</em> lattices — its own authors write that it does ` +
      `not appear to affect Ring-LWE's foundation. The November 2026 algorithms are quasi-polynomial in the rank over Z and ` +
      `cover module rank at most polylogarithmic in the ring degree; the paper states plainly that they are ` +
      `<strong>not practical for the parameter sets of ML-KEM and ML-DSA</strong>. The right column below is the one to read.`,
    `<div class="controls"><button class="btn btn-primary" type="button" id="quantum-run">Show what each result does and does not establish</button></div>`,
    `<div class="static-tables">` +
      `<div class="table-scroll" tabindex="0" role="region" aria-label="Exposure by family"><table>` +
      `<caption>Each row is scoped to what its source actually claims.</caption>` +
      `<thead><tr><th scope="col">Family</th><th scope="col">Structure</th><th scope="col">The exposure</th>` +
      `<th scope="col">What it does NOT establish</th></tr></thead><tbody>${rows}</tbody></table></div>` +
      `<div class="table-scroll" tabindex="0" role="region" aria-label="Deployed parameters"><table>` +
      `<caption>Deployed parameters, each quoted from the scheme's own specification. Note that ML-KEM holds the ring ` +
      `degree at 256 and raises the module rank instead — which is the parameter the November 2026 bounds grow in.</caption>` +
      `<thead><tr><th scope="col">Scheme</th><th scope="col">Family</th><th scope="col">Degree n</th>` +
      `<th scope="col">Rank k</th><th scope="col">q</th><th scope="col">Public key (bytes)</th></tr></thead>` +
      `<tbody>${deployed}</tbody></table></div></div>`,
  );
}

function runQuantum(): void {
  begin('quantum');
  const mlkem = DEPLOYED.filter((d) => d.name.startsWith('ML-KEM'));
  const degreesFixed = new Set(mlkem.map((d) => d.degree)).size === 1;
  const ranksVary = new Set(mlkem.map((d) => d.rank)).size === mlkem.length;
  const frodo = DEPLOYED.find((d) => d.name === 'FrodoKEM-976')!;
  const kem768 = DEPLOYED.find((d) => d.name === 'ML-KEM-768')!;
  showResult(
    'quantum',
    `<div class="verdict-row">` +
      verdict(
        'degree-fixed-rank-varies',
        degreesFixed && ranksVary ? 'ok' : 'fail',
        degreesFixed && ranksVary
          ? 'ML-KEM fixes n = 256 at every level and raises k instead'
          : 'The parameter table does not show that pattern',
      ) +
      verdict('structure-pays', 'info', `Structure buys ${fixed(frodo.publicKeyBytes / kem768.publicKeyBytes, 1)}× smaller keys`) +
      `</div>` +
      kv([
        ['ML-KEM ring degree', `<span data-field="mlkem-degree">${mlkem[0]!.degree}</span>, at all three levels`],
        ['ML-KEM module rank', `<span data-field="mlkem-ranks">${mlkem.map((d) => d.rank).join(', ')}</span>`],
        [
          'key size, structured vs not',
          `<span data-field="size-ratio">${fmt(kem768.publicKeyBytes)} bytes vs ${fmt(frodo.publicKeyBytes)} bytes ` +
            `(${fixed(frodo.publicKeyBytes / kem768.publicKeyBytes, 1)}×)</span>`,
        ],
      ]) +
      `<p data-field="quantum-reading">The asymmetry worth carrying away: the November 2026 bounds grow with the ring degree, ` +
      `and ML-KEM does not grow the ring degree. Its three parameter sets all sit at n = 256 and differ in k. That is not a ` +
      `coincidence of this table — it is the design, and it is the reason the paper's own authors describe their algorithms as ` +
      `galactic at these parameters, with some ML-KEM-512 sampling instances having rank over Z above 2<sup>10400</sup>.</p>`,
  );
}

/* ------------------------------------------------------------------ */
/* Exhibit 6 — the subfield attack, run live                            */
/* ------------------------------------------------------------------ */

const ATTACK_N = 128;
/**
 * The small option reuses Exhibit 2's modulus, about 2^20. By Exhibit 4's own
 * measure that is still far above the fatigue point at n = 128 (about 686),
 * so the key is overstretched there too. What defeats the attack is its
 * depth: norming down to degree m inflates the key past q itself.
 */
const SMALL_Q = ROT_Q;

let attackRuns = 0;
let attackKeysRecovered = 0;

function renderAttack(): string {
  return section(
    'attack',
    'EXHIBIT 6',
    'The subfield attack, run live',
    `This is the attack itself, not a description of it. The page generates a toy NTRU key at degree ${ATTACK_N}, norms ` +
      `the public key down into a subfield, builds the subfield lattice, and runs <em>exact integer LLL</em> on it — ` +
      `every arithmetic operation in BigInt, nothing hidden. Then it lifts each reduced row back to the full ring, ` +
      `rescales it using public data only, and hands the pair to a referee that either <strong>proves over the ` +
      `integers</strong> that the pair is a multiple of the key, or rejects it. When the referee accepts, the page ` +
      `encrypts a message under the toy key and decrypts it with what the attacker recovered. Choose the parameters ` +
      `and watch which world you are in.`,
    `<div class="controls">` +
      selectField('at-subfield', 'Subfield degree m', [['8', '8 (dimension 16, fast)'], ['16', '16 (dimension 32, patient)']], '8') +
      selectField(
        'at-q',
        'Modulus q',
        [['overstretched', 'overstretched (q = 2^128 − 159)'], ['small', 'too small for this depth (q ≈ 2^20)']],
        'overstretched',
      ) +
      `</div><div class="controls"><button class="btn btn-primary" type="button" id="attack-run">Generate a toy key and attack it</button></div>`,
    `<p class="honesty-note" data-field="attack-honesty"><strong>What this does and does not show.</strong> The key is a ` +
      `toy the page generated itself, at a degree and modulus chosen to be overstretched on purpose — the regime where ` +
      `the published attack works. What the referee recovers is a multiple of that toy key and of nothing else: it ` +
      `proves a·f = b·X and a·g = b·Y exactly over Z, with a small denominator b, before saying anything, and the ` +
      `message it decrypts is one the page itself encrypted. No deployed scheme runs parameters anywhere near this ` +
      `regime — Exhibit 4 puts them below the fatigue point.</p>`,
  );
}

async function runAttack(): Promise<void> {
  begin('attack');
  const m = Number(byId<HTMLSelectElement>('at-subfield').value);
  const small = byId<HTMLSelectElement>('at-q').value === 'small';
  const q = small ? SMALL_Q : OVERSTRETCHED_Q;
  working('attack', 'Generating a toy key…');
  await frame();
  attackRuns++;
  const key = attackKeygen(ATTACK_N, q, secureRandom);
  const out = await runSubfieldAttack(key, m, async (status, swaps) => {
    working('attack', `${status} ${fmt(swaps)} swaps so far.`);
    await frame();
  });
  if (out.ok) attackKeysRecovered++;
  // On success, the payoff: a ciphertext under the toy public key, decrypted
  // with the attacker's X alone (chosen without the secret).
  let decrypted: number | null = null;
  if (out.ok && out.attackerX) {
    const { message, c } = toyEncrypt(key.h, q, secureRandom);
    const got = decryptWith(out.attackerX, c, q);
    decrypted = got ? bitsMatching(got, message) : 0;
  }
  const qBits = log2q(q);
  const qLabel = small ? `${fmt(Number(SMALL_Q))} (prime, ≈ 2^${fixed(qBits, 0)})` : '2^128 − 159 (prime)';
  const point = fatiguePoint(ATTACK_N);
  const b = out.relation ? out.relation.b : null;
  const d = out.d;
  let reading: string;
  if (out.ok) {
    reading =
      `Reduction found a row of <strong>${fixed(out.log2ShortestRow, 1)} bits</strong> ` +
      `in a lattice whose "typical" shortest vector is <strong>${fixed(out.log2Heuristic, 1)} bits</strong> — that gap is ` +
      `the overstretched regime, and it is why the normed key surfaced. The referee then checked the attacker's pair ` +
      `against the secret over the integers: a·f = b·X and a·g = b·Y exactly, with b = ${b}.` +
      (d !== null && d > 1n
        ? ` This key's two normed halves share a prime factor, so LLL returned a <em>fractional</em> multiple of the ` +
          `normed key — the case Albrecht, Bai and Ducas's Theorem 2 excludes by hypothesis. The attacker scaled it by ` +
          `d = ${d}, found from the public y alone by rational reconstruction.`
        : '') +
      (b !== null && b > 1n
        ? ` b = ${b} means the pair is a fractional multiple of the key: f and g, or their norms, share a factor, and ` +
          `the referee reports the denominator rather than hiding it.`
        : '') +
      ` A multiple of the key is enough to break the scheme, and the page shows it rather than says it: it encrypted ` +
      `a random ${ATTACK_N}-bit message under the toy public key (textbook NTRU, c = 3·h·r + m mod q) and decrypted it ` +
      `with the attacker's X alone — X·c mod q, then mod 3, then divided by X — getting ` +
      `<strong>${decrypted ?? 0} of ${ATTACK_N}</strong> bits right.`;
  } else if (out.log2NormedKey > out.log2Heuristic) {
    reading =
      `At this q the normed key is <strong>${fixed(out.log2NormedKey, 1)} bits</strong> ` +
      `long — longer than the <strong>${fixed(out.log2Heuristic, 1)}-bit</strong> "typical" vector of its own lattice, ` +
      `so the key is not unusually short and reduction has nothing to find: every lifted candidate was judged and ` +
      `rejected.` +
      (Number(q) > point
        ? ` That is not because this q is safe. It sits about ${times(Number(q) / point)} above Exhibit 4's fatigue ` +
          `point at n = ${ATTACK_N} (about ${fmt(Math.round(point))}), so by that measure this key is overstretched too. ` +
          `What fails is this attack at this depth: ${out.r} norm-downs inflate the key to ` +
          `${fixed(out.log2NormedKey, 1)} bits${out.log2NormedKey > qBits ? `, past q itself (${fixed(qBits, 1)} bits)` : ''} ` +
          `— the trade Exhibit 3 measured, lost.`
        : ` This is the same attack with q below Exhibit 4's fatigue point at n = ${ATTACK_N}.`);
  } else {
    reading =
      `The normed key is <strong>${fixed(out.log2NormedKey, 1)} bits</strong>, below the ` +
      `<strong>${fixed(out.log2Heuristic, 1)}-bit</strong> "typical" length, so reduction should have exposed it — yet ` +
      `the referee accepted none of the ${out.candidatesChecked} lifted candidates. The page reports that as a failure ` +
      `of this run and does not guess why.`;
  }
  showResult(
    'attack',
    `<div class="verdict-row">` +
      verdict(
        'attack-outcome',
        out.ok ? 'alarm' : 'ok',
        out.ok
          ? `KEY MULTIPLE RECOVERED: the referee accepted row ${out.idx} of ${out.candidatesChecked} lifted candidate(s) as a multiple of the key`
          : `NO KEY MULTIPLE FOUND: the referee rejected all ${out.candidatesChecked} lifted candidate(s)`,
      ) +
      `</div>` +
      kv([
        ['n, m, q', `${ATTACK_N}, ${m}, ${qLabel}`],
        ['norm-down steps r', `${out.r} (ring degree ${ATTACK_N} → ${m})`],
        ['lattice dimension', `${out.dim}`],
        ['normed key length (log2)', `<span data-field="at-key-length">${fixed(out.log2NormedKey, 1)}</span>`],
        ['Gaussian heuristic (log2)', `<span data-field="at-heuristic">${fixed(out.log2Heuristic, 1)}</span>`],
        ['shortest reduced row (log2)', `<span data-field="at-found">${fixed(out.log2ShortestRow, 1)}</span>`],
        [
          'gap, heuristic − key',
          `<span data-field="at-gap">${fixed(out.log2Heuristic - out.log2NormedKey, 1)} bits</span>`,
        ],
        ['LLL swaps', `<span data-field="at-swaps">${fmt(out.swaps)}</span>`],
        ['candidates checked', `<span data-field="at-candidates">${out.candidatesChecked}</span>`],
        ['accepted row', `<span data-field="at-idx">${out.idx ?? '—'}</span>`],
        ['public rescale d', `<span data-field="at-d">${d !== null ? String(d) : '—'}</span>`],
        ['multiplier denominator b', `<span data-field="at-b">${b !== null ? String(b) : '—'}</span>`],
        [
          '‖a‖∞ of the relation',
          `<span data-field="at-max-a">${out.relation ? `≈ 2^${out.relation.maxAbsA.toString(2).length}` : '—'}</span>`,
        ],
        [
          'toy message decrypted with X',
          `<span data-field="at-decrypt">${decrypted !== null ? `${decrypted} of ${ATTACK_N} bits` : '—'}</span>`,
        ],
        ['LLL time', `<span data-field="at-lll-ms">${ms(out.lllMs)}</span>`],
      ]) +
      `<p data-field="attack-reading">${reading}</p>`,
  );
}

/* ------------------------------------------------------------------ */
/* Exhibit 7 — what this lab does not show                             */
/* ------------------------------------------------------------------ */

function renderHonesty(): string {
  return section(
    'honesty',
    'EXHIBIT 7',
    'What this lab does not show',
    `The negative claim, stated and then demonstrated: <strong>nothing on this page establishes that any deployed scheme is ` +
      `weak, and the only key it ever recovers is a toy key the page generated itself.</strong> Press the button and the ` +
      `page will count every check above — including its one piece of cryptanalysis — while that limitation holds at the ` +
      `same time, because a demonstration on self-generated toy parameters is not an attack on anyone's scheme.`,
    `<div class="controls"><button class="btn btn-primary" type="button" id="honesty-run">Show every green check beside what it does not prove</button></div>`,
  );
}

function runHonesty(): void {
  begin('honesty');
  const shown = ['grids', 'rotations', 'norming', 'fatigue', 'quantum', 'attack'].filter((id) => state(id).shown);
  const verdicts = shown.flatMap((id) =>
    Array.from(byId(`${id}-result`).querySelectorAll('[data-verdict]')).map((el) => el.getAttribute('data-verdict')!),
  );
  const greens = shown.flatMap((id) =>
    Array.from(byId(`${id}-result`).querySelectorAll('[data-verdict][data-tone="ok"], [data-verdict][data-tone="alarm"], [data-verdict][data-tone="info"]')),
  );
  showResult(
    'honesty',
    `<div class="verdict-row">` +
      verdict(
        'measured-not-broken',
        'alarm',
        `MEASURED — AND NOT BROKEN: ${greens.length} check(s) reporting, ${attackKeysRecovered} toy key multiple(s) recovered, 0 deployed schemes touched`,
      ) +
      `</div>` +
      kv([
        ['exhibits with a result', `<span data-field="exhibits-run">${shown.length}</span> of 6`],
        ['verdicts rendered', `<span data-field="verdicts-rendered">${verdicts.length}</span>`],
        ['keys recovered by this page', `<span data-field="keys-recovered">${attackKeysRecovered}</span> (toy, self-generated)`],
        ['lattice reductions run', `<span data-field="reductions-run">${attackRuns}</span>`],
      ]) +
      `<p class="negative-claim" data-field="negative-claim">` +
      `<strong>This lab measures structure, and it performs exactly one piece of cryptanalysis.</strong> The subfield ` +
      `attack of Exhibit 6 runs on a toy key the page generated itself, at a degree and modulus chosen to be ` +
      `overstretched on purpose; what it recovers is a multiple of that toy key and of nothing else. It runs no other ` +
      `reduction and attacks no one's key: the deployed schemes in Exhibit 5 have parameters below the fatigue point of ` +
      `Exhibit 4, and its toy parameters (degree ${D}–128 against deployed 256–1024) are far too small to say anything ` +
      `about any real scheme's security. Every exposure named here is quoted from a published paper and scoped to what ` +
      `that paper claims; where a paper says its result is not practical at standardized parameters, this page says so ` +
      `too. A reader who leaves believing that structured lattices are broken has read it wrong — what the literature ` +
      `shows is that structure is the part under the most scrutiny, and that the deployed parameters were chosen with ` +
      `these results in hand.</p>` +
      (shown.length === 0
        ? `<p data-field="honesty-note">Run an exhibit above and press this again to see its verdicts counted beside this limitation.</p>`
        : `<p data-field="honesty-note">Those ${greens.length} check(s) are all reporting success, and the limitation above holds ` +
          `at the same time. Both are true: that is the point of this exhibit.</p>`),
  );
}

/* ------------------------------------------------------------------ */
/* Mount                                                                */
/* ------------------------------------------------------------------ */

function mount(): void {
  byId('exhibits').innerHTML =
    renderGrids() + renderRotations() + renderNorming() + renderFatigue() + renderQuantum() + renderAttack() + renderHonesty();
  byId('lecture-reading').innerHTML = readingSectionMarkup();

  wireLevelTwo();
  byId('grids-run').addEventListener('click', () => void runGrids());
  byId('gr-family').addEventListener('change', () => {
    selectedCell = null;
    if (state('grids').shown) paintGrid();
  });
  byId('rotations-run').addEventListener('click', () => void runRotations());
  byId('rotations-all').addEventListener('click', () => void runAllRotations());
  byId('norming-run').addEventListener('click', () => void runNorming());
  byId('fatigue-run').addEventListener('click', () => runFatigue());
  byId('quantum-run').addEventListener('click', () => runQuantum());
  byId('attack-run').addEventListener('click', () => void runAttack());
  byId('honesty-run').addEventListener('click', () => runHonesty());

  // Exhibit 1 keeps its result across a family change: the family select only
  // repaints the grid, so it is excluded from that exhibit's retirement.
  wireRetirement('rotations', 'The rotation', 'Generate a key and check this rotation');
  wireRetirement('norming', 'A parameter', 'Generate a key and norm it down');
  wireRetirement('fatigue', 'The scheme', 'Compare it with the threshold');
  wireRetirement('attack', 'A parameter', 'Generate a toy key and attack it');
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();
