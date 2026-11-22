import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { ARTIFACT_PROPOSALS_REVIEWED } from "@/lib/server/mcp/policy";
import { createArtifactProposalTools } from "@/lib/server/artifacts/propose-tool";
import { decideArtifactProposal } from "@/lib/server/artifacts/service";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/** The real literal stays off in CI. Gate-on cases live in artifact-proposals.test.ts. */
describe("artifact proposals while the review gate is off", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
  });

  it("offers no proposal tools and refuses a decision", async () => {
    expect(ARTIFACT_PROPOSALS_REVIEWED).toBe(false);
    const offered = await createArtifactProposalTools(db, ownerId, {
      personaId,
      conversationId: "unused",
      messageId: "unused",
      passages: [],
      toolResults: () => [],
    });
    expect(offered.tools).toEqual({});
    const decided = await decideArtifactProposal(db, ownerId, {
      proposalId: "00000000-0000-4000-8000-000000000000",
      decision: "approve",
    });
    expect(decided.ok).toBe(false);
    if (!decided.ok) expect(decided.error.code).toBe("forbidden");
  });
});
