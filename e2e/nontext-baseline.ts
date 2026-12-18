/**
 * Known WCAG 1.4.11 / generated-content findings in this lab, captured through
 * the gate's own path so the baseline and the check cannot disagree.
 *
 * THIS FILE IS A TO-DO LIST, NOT A SET OF EXEMPTIONS. The gate ratchets on it:
 *   - a finding NOT listed here fails the run, so a regression cannot land;
 *   - a listed finding whose ratio gets WORSE fails, so the list cannot rot;
 *   - a listed finding that no longer appears ALSO fails, so a fixed entry must
 *     be deleted and the file can only shrink toward empty.
 * The last rule is what stops an allowlist becoming a permanent exemption.
 *
 * `unverified: true` marks an absolutely-positioned pseudo-element. It can paint
 * outside its host and the oracle measures it against the host's backdrop, so
 * that ratio is NOT trustworthy — hand-measure before acting on it.
 *
 * It is empty, and that is the terminal state of the ratchet rather than an
 * unrun check: this lab inherited Circuit Gate's two-token border split
 * (`--border` decorative at about 1.7:1, `--control-border` for every control
 * edge at 4.09:1 against its worst surface), and its own accent was measured
 * before use — #f59e0b is 8.68:1 against `--bg`, so the filled controls clear
 * the 3:1 non-text floor on fill alone. The 256 grid-cell buttons were the one
 * new risk here, and they draw their edges from `--control-border` and their
 * "same number" marking from a border, a fill AND a text glyph, so no cell
 * depends on colour alone.
 */
export interface NonTextBaselineEntry {
  readonly ratio: number;
  readonly required: number;
  readonly unverified?: boolean;
}

export const NONTEXT_BASELINE: Readonly<Record<string, NonTextBaselineEntry>> = {};
