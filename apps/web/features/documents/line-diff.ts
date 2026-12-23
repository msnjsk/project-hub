export type DiffLine = { type: "same" | "added" | "removed"; text: string };

/**
 * Line diff by longest common subsequence. Documents larger than the limit
 * fall back to a whole-file replace so the browser never stalls.
 */
export function lineDiff(before: string, after: string, maxCells = 4_000_000): DiffLine[] {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);

  // Trim the common head and tail first; most edits touch a small part.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const head = a.slice(0, start).map((text) => ({ type: "same" as const, text }));
  const tail = a.slice(endA).map((text) => ({ type: "same" as const, text }));
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);

  if (midA.length * midB.length > maxCells) {
    return [...head, ...midA.map((text) => ({ type: "removed" as const, text })), ...midB.map((text) => ({ type: "added" as const, text })), ...tail];
  }

  const rows = midA.length + 1;
  const cols = midB.length + 1;
  const table = new Uint32Array(rows * cols);
  for (let i = midA.length - 1; i >= 0; i--) {
    for (let j = midB.length - 1; j >= 0; j--) {
      table[i * cols + j] = midA[i] === midB[j] ? table[(i + 1) * cols + j + 1]! + 1 : Math.max(table[(i + 1) * cols + j]!, table[i * cols + j + 1]!);
    }
  }
  const middle: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < midA.length && j < midB.length) {
    if (midA[i] === midB[j]) {
      middle.push({ type: "same", text: midA[i]! });
      i++;
      j++;
    } else if (table[(i + 1) * cols + j]! >= table[i * cols + j + 1]!) {
      middle.push({ type: "removed", text: midA[i++]! });
    } else {
      middle.push({ type: "added", text: midB[j++]! });
    }
  }
  while (i < midA.length) middle.push({ type: "removed", text: midA[i++]! });
  while (j < midB.length) middle.push({ type: "added", text: midB[j++]! });
  return [...head, ...middle, ...tail];
}
