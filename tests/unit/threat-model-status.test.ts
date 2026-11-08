import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import { evaluateThreatModel } from "@/scripts/threat-model-status";

/** 009 T010 / spec US1 AS3: the release-blocking check names every open row. */
const sample = `
# Threat Model

## Rows

### Area

| ID  | Risk | Attacker | Control | Test | Status |
| --- | ---- | -------- | ------- | ---- | ------ |
| O1  | a    | A1       | c       | t    | closed |
| O2  | b    | A3       | c       | new  | open |
| S2  | c    | A1       | c       | t    | open (has test) |
| P1  | d    | A1       | c       | t    | closed |
| P7  | e    | A1       | c       | R11  | deferred to R11 |
| I4  | f    | A4       | c       | n/a  | accepted once P1 and S2 are closed |
| D4  | g    | —        | c       | t    | accepted |

## Accepted risks

| Row | Residual risk | Reason | Reopens if | Accepted by / date |
| --- | ------------- | ------ | ---------- | ------------------ |
| I4  | x             | y      | z          | Owner, 2026-11-07  |
`;

describe("threat-model status (US1)", () => {
  test("lists open rows and blocks 009 while any row is open", () => {
    const r = evaluateThreatModel(sample);
    expect(r.rows).toHaveLength(7);
    expect(r.open.map((x) => x.id)).toEqual(["O2", "S2"]);
    expect(r.blocking.map((x) => x.id)).toEqual(["O2", "S2", "I4"]);
    expect(r.exitCode).toBe(1);
  });

  test("a conditional acceptance counts only once its conditions are closed", () => {
    const r = evaluateThreatModel(sample);
    const i4 = r.rows.find((x) => x.id === "I4")!;
    expect(i4.state).toBe("accepted-pending");
    expect(i4.waitingOn).toEqual(["S2"]);
  });

  test("deferred rows don't block 009 but block the release", () => {
    const done = sample
      .replace("| new  | open |", "| new  | closed |")
      .replace("| open (has test) |", "| closed |");
    expect(evaluateThreatModel(done).exitCode).toBe(0);
    const release = evaluateThreatModel(done, { release: true });
    expect(release.blocking.map((x) => x.id)).toEqual(["P7"]);
    expect(release.exitCode).toBe(1);
  });

  test("ignores the Accepted risks table and reads the real threat model", async () => {
    const md = await readFile(
      "specs/009-security-hardening/threat-model.md",
      "utf8",
    );
    const r = evaluateThreatModel(md);
    // 50 rows from 009, plus T1–T11 from 010 (OAuth sign-in).
    expect(r.rows.length).toBe(61);
    expect(new Set(r.rows.map((x) => x.id)).size).toBe(61);
    expect(r.rows.every((x) => x.state !== "unknown")).toBe(true);
  });
});
