import type { DiffHunkLine } from "@/lib/artifacts/types";

const LABEL = {
  add: "Added",
  remove: "Removed",
  context: "Unchanged",
} as const;

/** Line diff that does not rely on color alone (011 FR-006, constitution VIII). */
export function ArtifactDiff({
  lines,
  truncated,
}: {
  lines?: DiffHunkLine[];
  truncated?: boolean;
}) {
  if (truncated)
    return (
      <p role="status">
        This version is too large to diff (over 500 KB or 10,000 lines).
      </p>
    );
  if (!lines?.length) return <p>These versions have the same lines.</p>;
  return (
    <ol className="m-0 list-none space-y-1 p-0 font-mono text-sm">
      {lines.map((line, index) => (
        <li
          key={`${line.kind}-${line.leftLine ?? "x"}-${line.rightLine ?? "y"}-${index}`}
          className="flex gap-2 rounded-md px-2 py-1"
        >
          <span className="w-16 shrink-0 text-xs font-sans font-medium">
            {LABEL[line.kind]}
          </span>
          <span aria-hidden="true" className="w-4 shrink-0">
            {line.kind === "add" ? "+" : line.kind === "remove" ? "−" : " "}
          </span>
          <span className="whitespace-pre-wrap">{line.text || " "}</span>
        </li>
      ))}
    </ol>
  );
}
