import { afterAll, beforeAll, vi } from "vitest";

// "server-only" throws outside a React Server environment; tests are server code.
vi.mock("server-only", () => ({}));

beforeAll(async () => {
  const { openPglite } = await import("@/lib/server/db/pglite");
  const { setDbForTests } = await import("@/lib/server/db/client");
  setDbForTests(await openPglite());
});

afterAll(async () => {
  const { setDbForTests } = await import("@/lib/server/db/client");
  setDbForTests(null);
});
