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

  test("reads two-letter row ids such as 012's SR rows", () => {
    const md = sample.replace(
      "| D4  | g    | —        | c       | t    | accepted |",
      [
        "| D4  | g    | —        | c       | t    | accepted |",
        "| SR3 | h    | A1       | c       | t    | closed |",
        "| SR5 | i    | A2       | c       | t    | open: waits on the owner's review |",
        "| SR8 | j    | A1       | c       | t    | closed |",
        "| SR9 | k    | A4       | c       | n/a  | accepted once SR3 and SR8 are closed |",
      ].join("\n"),
    );
    const r = evaluateThreatModel(md);
    expect(r.rows.map((x) => x.id)).toContain("SR3");
    expect(r.rows).toHaveLength(11);
    expect(r.open.map((x) => x.id)).toEqual(["O2", "S2", "SR5"]);
    const sr9 = r.rows.find((x) => x.id === "SR9")!;
    expect(sr9.state).toBe("accepted");
    expect(sr9.waitingOn).toEqual([]);
  });

  test("a row id it can't read blocks instead of being skipped", () => {
    const md = sample.replace(
      "| D4  | g    | —        | c       | t    | accepted |",
      [
        "| D4  | g    | —        | c       | t    | accepted |",
        "| ABC1 | h   | A1       | c       | t    | closed |",
      ].join("\n"),
    );
    const r = evaluateThreatModel(md);
    const bad = r.rows.find((x) => x.id === "ABC1")!;
    expect(bad.state).toBe("unknown");
    expect(r.blocking.map((x) => x.id)).toContain("ABC1");
  });

  test("conditions name only rows of the table, not PRs or questions", () => {
    const md = sample.replace(
      "| accepted once P1 and S2 are closed |",
      "| accepted once P1 and S2 are closed (PR5 review, Q14) |",
    );
    const i4 = evaluateThreatModel(md).rows.find((x) => x.id === "I4")!;
    expect(i4.waitingOn).toEqual(["S2"]);
    // A typo in a known prefix still waits, so it can't resolve by accident.
    const typo = sample.replace(
      "| accepted once P1 and S2 are closed |",
      "| accepted once P1 and P99 are closed |",
    );
    const t = evaluateThreatModel(typo).rows.find((x) => x.id === "I4")!;
    expect(t.waitingOn).toEqual(["P99"]);
  });

  test("ignores the Accepted risks table and reads the real threat model", async () => {
    const md = await readFile(
      "specs/009-security-hardening/threat-model.md",
      "utf8",
    );
    const r = evaluateThreatModel(md);
    // 53 rows from 009 (I6–I8 added in #54, I9 for the memory proposal limit),
    // T1–T11 from 010 (OAuth sign-in), SR1–SR14 from 012 (scheduled runs), DR1–DR10
    // from 006 (Drive), RM1–RM8 from 002 (Rooms), RR1–RR12 from 007 (research runs),
    // RN1–RN8 from 003 (room runs), MB1–MB5 from 017 (model benchmarks), DM1–DM8
    // from 016 (the public demo sandbox), AC1–AC10 from 019 (account recovery),
    // UP1–UP6 from 021 (mandatory uptake in rooms), RP1–RP8 from 022 (room read
    // pre-approval) and SG1–SG8 from 027 (session read grants).
    expect(r.rows.length).toBe(161);
    expect(new Set(r.rows.map((x) => x.id)).size).toBe(161);
    expect(r.rows.filter((x) => x.id.startsWith("RM"))).toHaveLength(8);
    expect(r.rows.filter((x) => /^SG\d+$/.test(x.id))).toHaveLength(8);
    expect(r.rows.filter((x) => /^RR\d+$/.test(x.id))).toHaveLength(12);
    expect(r.rows.filter((x) => x.id.startsWith("SR"))).toHaveLength(14);
    expect(r.rows.filter((x) => x.id.startsWith("DR"))).toHaveLength(10);
    expect(r.rows.filter((x) => /^MB\d+$/.test(x.id))).toHaveLength(5);
    expect(r.rows.filter((x) => /^DM\d+$/.test(x.id))).toHaveLength(8);
    expect(r.rows.filter((x) => /^AC\d+$/.test(x.id))).toHaveLength(10);
    expect(r.rows.filter((x) => /^UP\d+$/.test(x.id))).toHaveLength(6);
    expect(r.rows.filter((x) => /^RP\d+$/.test(x.id))).toHaveLength(8);
    expect(r.rows.every((x) => x.state !== "unknown")).toBe(true);
  });
});
