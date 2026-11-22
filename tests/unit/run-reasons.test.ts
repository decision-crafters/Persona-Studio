import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  goalOutcomeLabel,
  reasonSentence,
  type RunReason,
} from "@/lib/schedules/reasons";
import { scheduledRunReason } from "@/lib/server/db/schema";

/**
 * 012 T038 (US4, contracts/runs-inbox.md "Fixed reason sentences"): every run reason reads
 * as its fixed sentence, and nothing but the source name is ever put into one.
 */
const CONTRACT = "specs/012-scheduled-runs/contracts/runs-inbox.md";

/** The contract's table: reason → sentence, with `{source}` as the one placeholder. */
function contractSentences(): Map<string, string> {
  const md = readFileSync(CONTRACT, "utf8");
  const section = md.split("## Fixed reason sentences")[1]?.split(/^## /m)[0];
  if (!section)
    throw new Error(`no "Fixed reason sentences" table in ${CONTRACT}`);
  const rows = new Map<string, string>();
  for (const line of section.split("\n")) {
    const m = line.match(/^\|\s*`([a-z_]+)`\s*\|\s*"([^"]+)"/);
    if (m) rows.set(m[1], m[2]);
  }
  return rows;
}

describe("run reason sentences (012 T038)", () => {
  const contract = contractSentences();

  test("the contract, the database enum and the code list the same reasons", () => {
    // 10 from 012, plus 4 from 003's room targets: room_busy, stopped, rooms_off and
    // too_few_members.
    expect(contract.size).toBe(14);
    expect([...contract.keys()].sort()).toEqual(
      [...scheduledRunReason.enumValues].sort(),
    );
  });

  test("every reason reads as its fixed sentence", () => {
    for (const [reason, sentence] of contract) {
      expect(reasonSentence(reason as RunReason, "Project notes"), reason).toBe(
        sentence.replace("{source}", "Project notes"),
      );
    }
  });

  test("only needs_sign_in takes a value, and only the source name", () => {
    const marker = "<<injected>>";
    for (const reason of contract.keys()) {
      const text = reasonSentence(reason as RunReason, marker)!;
      if (reason === "needs_sign_in")
        expect(text).toBe(`Failed: ${marker} needs you to sign in again.`);
      else expect(text, reason).not.toContain(marker);
    }
  });

  test("a missing source name still reads as a sentence", () => {
    expect(reasonSentence("needs_sign_in", null)).toBe(
      "Failed: a tool source needs you to sign in again.",
    );
    expect(reasonSentence("needs_sign_in", "")).toBe(
      "Failed: a tool source needs you to sign in again.",
    );
  });

  test("no reason means no sentence", () => {
    expect(reasonSentence(null)).toBeNull();
    expect(reasonSentence("not_a_reason" as RunReason)).toBeNull();
  });
});

/** 012 T080, contracts/awareness-and-delivery.md "Goal outcome". */
describe("goal outcome label (012 T080)", () => {
  test("a met goal names the run it was met on", () => {
    expect(goalOutcomeLabel("met", 2)).toBe("Goal met on run 2");
  });
  test("the other outcomes read as the contract says", () => {
    expect(goalOutcomeLabel("max_runs", 3)).toBe(
      "Stopped: maximum runs reached",
    );
    expect(goalOutcomeLabel("ended", 1)).toBe("Stopped: end date passed");
  });
});
