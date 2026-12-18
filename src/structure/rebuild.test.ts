import { expect, it } from 'vitest';
import { rebuild } from './rebuild';

it('negates the wrapped coefficient and isolates a single exception', () => {
  for (const n of [4, 8]) {
    const a = Array.from({ length: n }, (_, i) => i + 1);
    const original = rebuild(a, false);
    expect(original.matches).toBe(n * n);
    expect(original.cells[1].map(c => c.expected)).toEqual([-n, ...a.slice(0, -1)]);
    const edited = rebuild(a, true);
    expect(edited.matches).toBe(n * n - 1);
    expect(edited.cells[1][0]).toEqual({ expected: -n, observed: 1 - n });
    expect(rebuild(a, false)).toEqual(original);
  }
});
