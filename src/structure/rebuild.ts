import { mul } from '../ring/poly';

// Compare two ways of building the same public matrix over the integers.
// Keep signed entries visible so that a wrap is easy to spot.
export function rebuild(a: number[], change: boolean) {
  const columns = [a.slice()];
  let matches = 0;
  const cells = a.map((_, j) => {
    if (j) {
      const prev = columns[j - 1];
      columns.push([-prev[prev.length - 1], ...prev.slice(0, -1)]);
    }
    const basis = a.map((_, i) => i === j ? 1n : 0n);
    const actual = mul(a.map(BigInt), basis);
    return actual.map((value, i) => {
      const observed = Number(value) + (change && j === 1 && i === 0 ? 1 : 0);
      const expected = columns[j][i];
      if (observed === expected) matches++;
      return { expected, observed };
    });
  });
  return { cells, matches };
}
