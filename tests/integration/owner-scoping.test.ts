import { beforeAll, describe, expect, test } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  createPersona,
  deletePersonaRow,
  getPersona,
  listPersonas,
  listPersonaVersionRows,
  updatePersona,
} from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

let owner: string;
let intruder: string;

beforeAll(async () => {
  owner = await seedUser("Owner");
  intruder = await seedUser("Intruder");
});

describe("owner scoping (T011, SC-013, FR-029a)", () => {
  test("reads with the wrong ownerId return nothing", async () => {
    const db = await getDb();
    const p = await createPersona(db, owner, { name: "Wren" });
    expect((await listPersonas(db, owner)).map((r) => r.id)).toContain(p.id);
    expect(await listPersonas(db, intruder)).toEqual([]);
    expect(await getPersona(db, intruder, p.id)).toBeNull();
    expect(await listPersonaVersionRows(db, intruder, p.id)).toEqual([]);
  });

  test("writes with the wrong ownerId are refused and change nothing", async () => {
    const db = await getDb();
    const p = await createPersona(db, owner, { name: "Ash" });
    expect(
      await updatePersona(db, intruder, p.id, { name: "Hijacked" }),
    ).toBeNull();
    expect(await deletePersonaRow(db, intruder, p.id)).toBe(false);
    const still = await getPersona(db, owner, p.id);
    expect(still?.name).toBe("Ash");
  });

  test("name-only create applies defaults, a distinct look and version 1; identity edits add versions", async () => {
    const db = await getDb();
    const a = await createPersona(db, owner, { name: "Juniper" });
    const b = await createPersona(db, owner, { name: "Juniper" });
    expect(a.boundaries.length).toBe(4);
    expect(a.slug).not.toBe(b.slug);
    expect(a.accent).not.toBe(b.accent);
    expect(a.avatar).not.toEqual(b.avatar);
    await updatePersona(db, owner, a.id, { accent: "#123456" });
    expect((await listPersonaVersionRows(db, owner, a.id)).length).toBe(1);
    const edited = await updatePersona(db, owner, a.id, {
      voiceGuide: "Wry and brief.",
    });
    expect(edited?.currentVersion).toBe(2);
    const versions = await listPersonaVersionRows(db, owner, a.id);
    expect(versions.map((v) => [v.version, v.origin])).toEqual([
      [1, "create"],
      [2, "user_edit"],
    ]);
    expect(versions[1].parentVersionId).toBe(versions[0].id);
  });
});
