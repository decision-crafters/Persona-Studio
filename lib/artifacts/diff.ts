import type { DiffHunkLine } from "./types";

/** Caps from specs/011-artifacts/research.md (R7) and tasks.md T002. */
const MAX_DIFF_BYTES = 500 * 1024;
const MAX_DIFF_LINES = 10_000;

export type LineDiffResult = {
  tooLargeToDiff: boolean;
  lines: DiffHunkLine[];
};

type Edit = { kind: "context" | "add" | "remove"; text: string };

function splitLines(text: string): string[] {
  if (text.length === 0) return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function utf8Size(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/**
 * Line diff for artifact versions. Unchanged lines are context. A text over
 * 500 KB or 10,000 lines is refused instead of diffed.
 */
export function computeLineDiff(before: string, after: string): LineDiffResult {
  if (utf8Size(before) > MAX_DIFF_BYTES || utf8Size(after) > MAX_DIFF_BYTES) {
    return { tooLargeToDiff: true, lines: [] };
  }
  const left = splitLines(before);
  const right = splitLines(after);
  if (left.length > MAX_DIFF_LINES || right.length > MAX_DIFF_LINES) {
    return { tooLargeToDiff: true, lines: [] };
  }
  return { tooLargeToDiff: false, lines: numberLines(diffLines(left, right)) };
}

function numberLines(edits: Edit[]): DiffHunkLine[] {
  let left = 1;
  let right = 1;
  return edits.map((edit) => {
    if (edit.kind === "context") {
      return {
        kind: "context" as const,
        text: edit.text,
        leftLine: left++,
        rightLine: right++,
      };
    }
    if (edit.kind === "remove") {
      return { kind: "remove" as const, text: edit.text, leftLine: left++ };
    }
    return { kind: "add" as const, text: edit.text, rightLine: right++ };
  });
}

function diffLines(a: string[], b: string[]): Edit[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let aEnd = a.length - 1;
  let bEnd = b.length - 1;
  while (aEnd >= start && bEnd >= start && a[aEnd] === b[bEnd]) {
    aEnd--;
    bEnd--;
  }
  const prefix = a
    .slice(0, start)
    .map((text) => ({ kind: "context" as const, text }));
  const suffix = a
    .slice(aEnd + 1)
    .map((text) => ({ kind: "context" as const, text }));
  return [
    ...prefix,
    ...myers(a.slice(start, aEnd + 1), b.slice(start, bEnd + 1)),
    ...suffix,
  ];
}

/** Myers shortest edit script on a middle slice that has no common ends. */
function myers(a: string[], b: string[]): Edit[] {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((text) => ({ kind: "add", text }));
  if (m === 0) return a.map((text) => ({ kind: "remove", text }));

  const max = n + m;
  const offset = max;
  const v = new Int32Array(2 * max + 1);
  const trace: Int32Array[] = [];
  v[offset + 1] = 0;

  let dFound = 0;
  outer: for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      const index = offset + k;
      let x: number;
      if (k === -d || (k !== d && v[index - 1] < v[index + 1])) {
        x = v[index + 1];
      } else {
        x = v[index - 1] + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[index] = x;
      if (x >= n && y >= m) {
        dFound = d;
        break outer;
      }
    }
  }

  const edits: Edit[] = [];
  let x = n;
  let y = m;
  for (let d = dFound; d > 0; d--) {
    const prev = trace[d];
    const k = x - y;
    const index = offset + k;
    const down = k === -d || (k !== d && prev[index - 1] < prev[index + 1]);
    const prevK = down ? k + 1 : k - 1;
    const prevX = prev[offset + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
      edits.push({ kind: "context", text: a[x] });
    }
    if (down) {
      y--;
      edits.push({ kind: "add", text: b[y] });
    } else {
      x--;
      edits.push({ kind: "remove", text: a[x] });
    }
  }
  while (x > 0 && y > 0) {
    x--;
    y--;
    edits.push({ kind: "context", text: a[x] });
  }
  while (x > 0) {
    x--;
    edits.push({ kind: "remove", text: a[x] });
  }
  while (y > 0) {
    y--;
    edits.push({ kind: "add", text: b[y] });
  }
  edits.reverse();
  return edits;
}
