import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A Stop must reach a streamed reply even after the Request object is otherwise unused
 * (lib/server/request-signal.ts). Runs in a child Node with `--expose-gc` so garbage
 * collection can be forced: without the helper the abort is lost; with it, it arrives.
 */
const helper = readFileSync("lib/server/request-signal.ts", "utf8")
  .replace(
    /^const holders = new WeakMap<AbortSignal, Request>\(\);$/m,
    "const holders = new WeakMap();",
  )
  .replace(
    "export function requestSignal(request: Request): AbortSignal {",
    "function requestSignal(request) {",
  );

const script = (useHelper: boolean) => `
${helper}
const c = new AbortController();
let req = new Request("http://t/x", { method: "POST", body: "{}", signal: c.signal });
const signal = ${useHelper ? "requestSignal(req)" : "req.signal"};
req = null;
for (let i = 0; i < 5; i++) { globalThis.gc(); await new Promise((r) => setTimeout(r, 10)); }
c.abort();
await new Promise((r) => setTimeout(r, 10));
process.stdout.write(String(signal.aborted));
`;

const run = (useHelper: boolean) =>
  spawnSync(
    process.execPath,
    ["--expose-gc", "--input-type=module", "-e", script(useHelper)],
    { encoding: "utf8" },
  );

describe("requestSignal", () => {
  it("keeps a Stop connected after garbage collection", () => {
    const r = run(true);
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe("true");
  });

  it("(the problem it solves) a plain request.signal loses the Stop", () => {
    const r = run(false);
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe("false");
  });
});
