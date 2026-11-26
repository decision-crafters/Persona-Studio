import { describe, expect, it } from "vitest";
import { auditDesign, renderAudit, scanCss, scanTsx } from "@/lib/design/audit";
import { loadDesign } from "@/lib/design/tokens";
import { designMd } from "./fixtures/design-fixture";

/** 015 T021 (research R6; data-model.md "Audit finding"). */
const CSS = `/* see #191 */
.card {
  background: #1b1d1c;
  color: #979b90;
  border: 1px solid #ff0000;
  border-radius: 7px;
  transition: color 0.18s, transform 0.25s;
}
.overlay { box-shadow: 0 8px 24px #0009; }
.tag { color: var(--foreground); border-radius: 13px; }
`;

describe("scanCss", () => {
  it("finds colours by role, radii and durations, skipping comments and var()", () => {
    const occ = scanCss(CSS, "app/globals.css");
    expect(occ.map((o) => [o.line, o.kind, o.value, o.selector])).toEqual([
      [3, "bg", "#1b1d1c", ".card"],
      [4, "text", "#979b90", ".card"],
      [5, "border", "#ff0000", ".card"],
      [6, "radius", "7px", ".card"],
      [7, "duration", "180ms", ".card"],
      [7, "duration", "250ms", ".card"],
      [9, "shadow", "#0009", ".overlay"],
      [10, "radius", "13px", ".tag"],
    ]);
  });
});

describe("scanTsx", () => {
  it("finds hex colours in string literals, not issue references in comments", () => {
    const occ = scanTsx(
      '// see #191\nconst a = "text-[#c6db9d]";\nconst b = { color: "#123456" }; /* #205 */\n',
      "components/x.tsx",
    );
    expect(occ.map((o) => [o.line, o.value])).toEqual([
      [2, "#c6db9d"],
      [3, "#123456"],
    ]);
  });
});

describe("auditDesign", () => {
  const design = loadDesign(
    designMd({
      colorsBody: "### Exceptions\n\n- `#0009` — the citation preview shadow",
    }),
  );
  const findings = auditDesign(scanCss(CSS, "app/globals.css"), design);
  const by = (v: string) => findings.find((f) => f.value === v)!;

  it("classifies by distance to the nearest token of the same role", () => {
    expect(by("#1b1d1c")).toMatchObject({
      nearest: "colors.surface.card",
      class: "equal",
      fix: "tokenise",
    });
    expect(by("#979b90")).toMatchObject({
      nearest: "colors.text.muted",
      class: "close",
      fix: "tokenise",
    });
    expect(by("#ff0000").class).toBe("far");
    // A text colour is never matched to an identity colour.
    expect(by("#979b90").nearest?.startsWith("colors.identity")).toBe(false);
  });

  it("doesn't merge a tinted colour into a neutral token, however close", () => {
    // #181d15 is 0.015 from the card grey (#1b1d1c) but olive-tinted.
    const f = auditDesign(
      scanCss(".tint { background: #181d15; }", "app/globals.css"),
      design,
    )[0];
    expect(f.class).toBe("far");
  });

  it("marks documented exceptions", () => {
    expect(by("#0009")).toMatchObject({ class: "exception", fix: "exception" });
  });

  it("matches radii and durations to rounded and motion tokens", () => {
    expect(by("7px")).toMatchObject({ nearest: "rounded.md", class: "equal" });
    expect(by("13px").class).toBe("far");
    expect(by("180ms")).toMatchObject({
      nearest: "motion.fast",
      class: "equal",
    });
    expect(by("250ms").class).toBe("far");
  });

  it("numbers findings A001… in file order", () => {
    expect(findings.map((f) => f.id).slice(0, 3)).toEqual([
      "A001",
      "A002",
      "A003",
    ]);
  });
});

describe("renderAudit", () => {
  const design = loadDesign(designMd());
  const findings = auditDesign(scanCss(CSS, "app/globals.css"), design);

  it("writes the table between markers and keeps the rest of the file", () => {
    const previous =
      "# Audit\n\nIntro.\n\n<!-- design:audit start -->\nold\n<!-- design:audit end -->\n\n## Review items\n\n- kept\n";
    const out = renderAudit(findings, previous);
    expect(out).toContain("Intro.");
    expect(out).toContain("## Review items\n\n- kept");
    expect(out).not.toContain("\nold\n");
    expect(out).toMatch(
      /\| A001 \| app\/globals\.css:3 \| `#1b1d1c` \| bg \| `\.card` \| colors\.surface\.card \| 0\.000 \| equal \| tokenise \| open \|/,
    );
  });

  it("reuses an earlier id for the same value and selector, and numbers new ones after the highest", () => {
    const previous =
      "<!-- design:audit start -->\n| A120 | app/globals.css:3 | `#1b1d1c` | bg | `.card` | colors.surface.card | 0.000 | equal | tokenise | open |\n| A300 | app/globals.css:99 | `#abcdef` | text | `.gone` | colors.text.muted | 0.010 | close | tokenise | fixed (#244) |\n<!-- design:audit end -->\n";
    const out = renderAudit(findings, previous);
    expect(out).toMatch(/\| A120 \| app\/globals\.css:3 \| `#1b1d1c`/);
    expect(out).toMatch(/\| A301 \| app\/globals\.css:4 \| `#979b90`/);
    expect(out.match(/\| A300 \|/g)).toHaveLength(1);
  });

  it("marks documented exceptions as kept", () => {
    const d = loadDesign(
      designMd({
        colorsBody: "### Exceptions\n\n- `#0009` — the citation preview shadow",
      }),
    );
    const out = renderAudit(auditDesign(scanCss(CSS, "app/globals.css"), d));
    expect(out).toMatch(
      /`#0009` \| shadow .* \| exception \| exception \| documented in DESIGN\.md \|/,
    );
  });

  it("keeps rows marked fixed that are no longer found", () => {
    const previous =
      "<!-- design:audit start -->\n| A900 | app/globals.css:99 | `#abcdef` | text | `.gone` | colors.text.muted | 0.010 | close | tokenise | fixed (#244) |\n<!-- design:audit end -->\n";
    const out = renderAudit(findings, previous);
    expect(out).toContain("`#abcdef` | text | `.gone`");
    expect(out).toContain("fixed (#244)");
  });
});
