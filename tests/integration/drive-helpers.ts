import { getDb } from "@/lib/server/db/client";
import { memoryBlobStore, setBlobStoreForTests } from "@/lib/server/blob";
import { createPersona } from "@/lib/server/repos/personas";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/** The Drive tools 006 reads with; the owner turns them on (not "off"). */
export const DRIVE_READ_TOOLS = [
  "search_files",
  "get_file_metadata",
  "read_file_content",
  "list_recent_files",
];

/**
 * 006: a persona with the fake Google Drive connected as a header-auth tool source and its
 * read tools turned on. Uses an in-memory blob store and no embeddings.
 */
export async function connectFakeDrive(
  opts: { tools?: string[]; personaName?: string } = {},
) {
  process.env.EMBEDDING_MODEL = "none";
  const blob = memoryBlobStore();
  setBlobStoreForTests(blob);
  const db = await getDb();
  const ownerId = await seedUser();
  const personaId = (
    await createPersona(db, ownerId, { name: opts.personaName ?? "Keeper" })
  ).id;
  const fake = await startFakeMcpServer({
    drive: {},
    requireAuth: "Bearer drive-test-token",
  });
  const added = await addToolSource(db, ownerId, {
    personaId,
    name: "Fake Drive",
    url: fake.url,
    transport: "http",
    authHeaderName: "Authorization",
    authHeaderValue: "Bearer drive-test-token",
  });
  if (!added.ok) throw new Error(added.error.message);
  const toolSourceId = added.data.id;
  await testToolSource(db, ownerId, { id: toolSourceId });
  const src = (await listToolSourcesWithTools(db, ownerId, personaId)).find(
    (x) => x.id === toolSourceId,
  );
  if (!src) throw new Error("The fake Drive source wasn't saved");
  // "approval" is the only "on" a tool can have (the policy never offers automatic);
  // 006's model-free reads only need the tool not to be off (research R1).
  for (const name of opts.tools ?? DRIVE_READ_TOOLS) {
    const tool = src.tools.find((t) => t.name === name);
    if (!tool)
      throw new Error(
        `The fake Drive has no tool "${name}" (listed: ${src.tools.map((t) => t.name).join(", ")})`,
      );
    await setToolPermission(db, ownerId, {
      toolId: tool.id,
      permission: "approval",
    });
  }
  return { db, blob, ownerId, personaId, toolSourceId, fake };
}
