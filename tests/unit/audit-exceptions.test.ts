import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auditExceptions, expiredExceptions } from "@/scripts/audit-exceptions";

/**
 * 009 L6-A1: an audit exception has an end date, and CI fails after it. A comment alone
 * let the picomatch exception outlive its withdrawn advisory.
 */
const file = (block: string) => `overrides:\n  "a@<1": 1.0.0\n\n${block}`;
const ONE = file(
  "# Owner, 2026-12-01: why. Until 2026-12-13: then\n# do this.\nauditConfig:\n  ignoreGhsas:\n    - GHSA-ghv9-86vm-4v8m\n",
);
const at = (d: string) => new Date(`${d}Z`);

describe("auditExceptions", () => {
  it("reads each ignored advisory and its end date", () => {
    expect(auditExceptions(ONE)).toEqual([
      { id: "GHSA-ghv9-86vm-4v8m", until: "2026-12-13" },
    ]);
  });
  it("reads none when nothing is ignored", () => {
    expect(auditExceptions(file(""))).toEqual([]);
    expect(
      auditExceptions(file("# Until 2026-12-13.\n# - GHSA-ghv9-86vm-4v8m\n")),
    ).toEqual([]);
  });
  it("takes each entry's own date, from the comment above it", () => {
    const two = file(
      "# Until 2026-12-13.\nauditConfig:\n  ignoreGhsas:\n    - GHSA-aaaa-aaaa-aaaa\n    # Until 2027-01-05.\n    - GHSA-bbbb-bbbb-bbbb\n",
    );
    expect(auditExceptions(two)).toEqual([
      { id: "GHSA-aaaa-aaaa-aaaa", until: "2026-12-13" },
      { id: "GHSA-bbbb-bbbb-bbbb", until: "2027-01-05" },
    ]);
  });
  it("a second entry can't borrow the first one's date", () => {
    const two = file(
      "# Until 2026-12-13.\nauditConfig:\n  ignoreGhsas:\n    - GHSA-aaaa-aaaa-aaaa\n    - GHSA-bbbb-bbbb-bbbb\n",
    );
    expect(auditExceptions(two)[1].until).toBeNull();
  });
  it.each([
    "CVE-2026-137199",
    '"GHSA-ghv9-86vm-4v8m"',
    "'GHSA-ghv9-86vm-4v8m'",
  ])("sees an entry however it's written: %s", (entry) => {
    const text = file(`auditConfig:\n  ignoreCves:\n    - ${entry}\n`);
    expect(auditExceptions(text)).toHaveLength(1);
  });
  it("ignores an advisory named outside the audit block", () => {
    const text = `${ONE}\nother:\n  - GHSA-cccc-cccc-cccc\n`;
    expect(auditExceptions(text).map((e) => e.id)).toEqual([
      "GHSA-ghv9-86vm-4v8m",
    ]);
  });
  it("sees an inline list", () => {
    const text = file(
      "# Until 2026-12-13.\nauditConfig:\n  ignoreGhsas: [GHSA-ghv9-86vm-4v8m]\n",
    );
    expect(auditExceptions(text)).toEqual([
      { id: "GHSA-ghv9-86vm-4v8m", until: "2026-12-13" },
    ]);
  });
});

describe("expiredExceptions", () => {
  it("lasts through its last day, in UTC, and no longer", () => {
    expect(expiredExceptions(ONE, at("2026-12-13T23:59:59"))).toEqual([]);
    expect(expiredExceptions(ONE, at("2026-12-14T00:00:00"))).toHaveLength(1);
  });
  it.each([
    "",
    "# Until soon.\n",
    "# Until 2026-13-45.\n",
    "# From 2026-12-13.\n",
  ])("no real end date is expired: %j", (comment) => {
    const text = file(
      `${comment}auditConfig:\n  ignoreGhsas:\n    - GHSA-ghv9-86vm-4v8m\n`,
    );
    expect(expiredExceptions(text, at("2026-12-02T00:00:00"))).toHaveLength(1);
  });
  it("a date more than 90 days off is refused: it isn't an exception any more", () => {
    const text = ONE.replace("2026-12-13", "2027-12-13");
    expect(expiredExceptions(text, at("2026-12-02T00:00:00"))).toHaveLength(1);
  });
});

it("no audit exception in pnpm-workspace.yaml has ended", () => {
  // Red after its date on purpose: take the fixed release (an override, once it is two
  // weeks old) and remove the exception, or have the owner decide on a new date.
  expect(
    expiredExceptions(readFileSync("pnpm-workspace.yaml", "utf8"), new Date()),
  ).toEqual([]);
});

it("every exception in pnpm-workspace.yaml is an accepted risk", () => {
  const model = readFileSync(
    "specs/009-security-hardening/threat-model.md",
    "utf8",
  );
  const accepted = model.slice(
    model.indexOf("## Accepted risks"),
    model.indexOf("## Deferred"),
  );
  for (const { id, until } of auditExceptions(
    readFileSync("pnpm-workspace.yaml", "utf8"),
  )) {
    const row = accepted.split("\n").find((l) => l.includes(id));
    expect(row, `${id} has no accepted-risk row`).toBeDefined();
    expect(row).toContain(`Until ${until},`);
  }
});
