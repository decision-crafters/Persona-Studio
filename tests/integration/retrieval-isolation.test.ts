import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { retrieve } from "@/lib/server/ai/retrieval";
import { createPersona } from "@/lib/server/repos/personas";
import { ingestText, seedUser } from "./helpers";

/**
 * 001 T099 (V8, SC-005, FR-003): retrieval for persona A never returns persona B's
 * passages, even when the question matches only B's document word for word.
 */
describe("retrieval isolation between personas (SC-005)", () => {
  it("each persona retrieves only its own knowledge", async () => {
    const db = await getDb();
    const ownerId = await seedUser();
    const wren = (await createPersona(db, ownerId, { name: "Wren" })).id;
    const ash = (await createPersona(db, ownerId, { name: "Ash" })).id;
    await ingestText(
      db,
      ownerId,
      wren,
      "harbor",
      "The harbor ferry leaves at 07:40 on weekdays from the north pier.",
    );
    await ingestText(
      db,
      ownerId,
      ash,
      "orchard",
      "The orchard harvest begins when the pears turn amber in late September.",
    );

    const ashAsksAboutFerry = await retrieve(
      db,
      ownerId,
      ash,
      "When does the harbor ferry leave from the north pier?",
    );
    expect(
      ashAsksAboutFerry.passages.every((p) => !/ferry/i.test(p.text)),
    ).toBe(true);

    const wrenAsksAboutPears = await retrieve(
      db,
      ownerId,
      wren,
      "When does the orchard harvest begin for the pears?",
    );
    expect(
      wrenAsksAboutPears.passages.every((p) => !/orchard|pears/i.test(p.text)),
    ).toBe(true);

    // Each still finds its own document.
    const wrenOwn = await retrieve(db, ownerId, wren, "harbor ferry pier");
    expect(wrenOwn.passages.some((p) => /ferry/i.test(p.text))).toBe(true);
    const ashOwn = await retrieve(db, ownerId, ash, "orchard harvest pears");
    expect(ashOwn.passages.some((p) => /pears/i.test(p.text))).toBe(true);
  });
});
