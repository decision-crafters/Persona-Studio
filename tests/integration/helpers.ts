import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/server/db/client";
import { user } from "@/lib/server/db/schema";

/** Inserts a synthetic user row and returns its id. */
export async function seedUser(name = "Test Owner"): Promise<string> {
  const db = await getDb();
  const id = randomUUID();
  await db.insert(user).values({ id, name, email: `${id}@example.test` });
  return id;
}
