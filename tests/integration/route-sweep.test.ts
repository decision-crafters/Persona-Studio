import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * 009 T043 / threat-model S1 (FR-011): every route, server action and studio page is
 * refused without the owner's session — with no cookie, and with a valid session of an
 * account that isn't the owner. Entry points are discovered from the file system, so a
 * new unguarded route or action fails this test.
 */
let requestHeaders = new Headers();
vi.mock("next/headers", () => ({
  headers: async () => requestHeaders,
  cookies: async () => ({
    get: () => undefined,
    getAll: () => [],
    has: () => false,
    set: () => {},
    delete: () => {},
  }),
}));
vi.mock("next/cache", () => ({
  revalidatePath: () => {},
  revalidateTag: () => {},
  updateTag: () => {},
}));

import { getDb } from "@/lib/server/db/client";
import { deployment } from "@/lib/server/db/schema";
import { createAuthForTests } from "@/lib/server/auth";
import { seedUser } from "./helpers";

const env = {
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
  BETTER_AUTH_URL: "http://localhost:3000",
};

/** Public by design; each has its own reason and test. */
const PUBLIC_ROUTES: Record<string, string> = {
  "/app/api/health/route.ts": "uptime check, returns no owned data",
  "/app/api/auth/[...all]/route.ts": "the auth library's own endpoints",
  "/app/api/queues/knowledge-ingest/route.ts":
    "queue consumer; payload fetched from the queue service (queue-forgery.test.ts)",
  "/app/api/account/reset-request/route.ts":
    "019 asks for a reset link before sign-in; off until reviewed, uniform answer (account-reset-routes.test.ts)",
  "/app/api/account/reset/route.ts":
    "019 resets with a single-use link before sign-in; off until reviewed (account-reset.test.ts)",
  "/app/api/schedules/tick/route.ts":
    "machine-to-machine bearer (CRON_SECRET); schedules-tick.test.ts",
  "/app/api/demo/chat/route.ts":
    "016 public demo sandbox: refused unless the owner turns it on, synthetic content only, no owner data (demo-chat.test.ts)",
};

/**
 * Browser navigations (not fetches): without the owner's session they redirect to
 * /sign-in instead of answering 401, and still return no data and do nothing.
 */
const SIGN_IN_REDIRECT_ROUTES: Record<string, string> = {
  "/app/api/tools/oauth/callback/route.ts":
    "010 OAuth callback: the provider sends the browser here (oauth-callback.test.ts)",
};

const actionModules = import.meta.glob("/lib/server/actions/*.ts");
const routeModules = import.meta.glob("/app/**/route.ts");
const pageFiles = Object.keys(import.meta.glob("/app/(studio)/**/page.tsx"));

type Fn = (...args: unknown[]) => Promise<unknown>;

async function sessionCases(): Promise<[string, Headers][]> {
  const db = await getDb();
  const auth = await createAuthForTests(db, env);
  // The first sign-up becomes the owner; then ownership moves to another account, so
  // this cookie is a real, valid session of a user who is not the owner.
  const res = await auth.api.signUpEmail({
    body: {
      email: "former@example.test",
      password: "correct horse battery",
      name: "Former",
    },
    asResponse: true,
  });
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const realOwner = await seedUser("Real Owner");
  await db.update(deployment).set({ ownerId: realOwner });
  return [
    ["no session", new Headers()],
    [
      "a forged cookie",
      new Headers({ cookie: "better-auth.session_token=forged.sig" }),
    ],
    ["a valid session of a non-owner", new Headers({ cookie })],
  ];
}

describe("owner-only access sweep (S1)", () => {
  let cases: [string, Headers][];
  beforeAll(async () => {
    cases = await sessionCases();
  });

  it("discovers the entry points", () => {
    expect(Object.keys(actionModules).length).toBeGreaterThanOrEqual(6);
    expect(Object.keys(routeModules).length).toBeGreaterThanOrEqual(7);
  });

  it("refuses every server action", async () => {
    const swept: string[] = [];
    for (const [file, load] of Object.entries(actionModules)) {
      const mod = (await load()) as Record<string, unknown>;
      const src = await readFile(`.${file}`, "utf8");
      if (!/^["']use server["']/.test(src)) continue; // helpers such as result.ts
      for (const [name, fn] of Object.entries(mod)) {
        if (typeof fn !== "function") continue;
        for (const [label, h] of cases) {
          requestHeaders = h;
          const result = (await (fn as Fn)({}, {}, {})) as {
            ok: boolean;
            error?: { code: string };
          };
          expect(
            result,
            `${file} › ${name} with ${label} must be refused`,
          ).toMatchObject({ ok: false, error: { code: "unauthorized" } });
        }
        swept.push(`${file}#${name}`);
      }
    }
    expect(swept.length).toBeGreaterThanOrEqual(25);
    // 007 T057: every research action is among them (the stream route was not built).
    expect(swept).toEqual(
      expect.arrayContaining(
        [
          "listSearchTools",
          "startResearchRun",
          "stopResearchRun",
          "getResearchRun",
          "decideSourceProposal",
          "listResearchRuns",
          "deleteResearchRun",
        ].map((n) => `/lib/server/actions/research.ts#${n}`),
      ),
    );
    // 003 T006: every room run action too.
    expect(swept).toEqual(
      expect.arrayContaining(
        ["startRoomRun", "stopRoomRun", "listRoomRuns", "getRoomRun"].map(
          (n) => `/lib/server/actions/room-runs.ts#${n}`,
        ),
      ),
    );
  });

  it("refuses every non-public route handler", async () => {
    const swept: string[] = [];
    for (const [file, load] of Object.entries(routeModules)) {
      if (PUBLIC_ROUTES[file]) continue;
      const mod = (await load()) as Record<string, unknown>;
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
        const handler = mod[method];
        if (typeof handler !== "function") continue;
        for (const [label, h] of cases) {
          const res = (await (handler as Fn)(
            new Request("http://localhost/x", {
              method,
              headers: h,
              ...(method === "GET" ? {} : { body: "{}" }),
            }),
            {
              params: Promise.resolve({ sourceId: "s", version: "1" }),
            },
          )) as Response;
          if (SIGN_IN_REDIRECT_ROUTES[file]) {
            expect(res.status, `${method} ${file} with ${label}`).toBe(303);
            expect(new URL(res.headers.get("location")!).pathname).toBe(
              "/sign-in",
            );
            expect(await res.text()).toBe("");
            continue;
          }
          expect(res.status, `${method} ${file} with ${label}`).toBe(401);
          expect(await res.text()).not.toMatch(/"(id|text|title)":/);
        }
        swept.push(`${method} ${file}`);
      }
    }
    expect(swept.length).toBeGreaterThanOrEqual(4);
  });

  it("every public route is listed with a reason, and still exists", () => {
    for (const file of [
      ...Object.keys(PUBLIC_ROUTES),
      ...Object.keys(SIGN_IN_REDIRECT_ROUTES),
    ])
      expect(routeModules[file], file).toBeDefined();
  });

  it("studio pages that load server data check the owner themselves", async () => {
    for (const file of pageFiles) {
      const src = await readFile(`.${file}`, "utf8");
      const loadsData = /from "@\/lib\/server\/(?!require-owner)/.test(src);
      if (loadsData)
        expect(src, `${file} loads server data`).toMatch(
          /\b(getOwner|requireOwner)\(/,
        );
    }
  });

  it("the chat page returns nothing without the owner's session", async () => {
    const { default: Page } =
      await import("@/app/(studio)/personas/[personaId]/chat/[conversationId]/page");
    for (const [, h] of cases) {
      requestHeaders = h;
      const out = (await Page({
        params: Promise.resolve({ personaId: "p", conversationId: "c" }),
      } as never)) as { props?: Record<string, unknown> };
      expect(JSON.stringify(out?.props ?? {})).not.toMatch(/"parts"/);
    }
  });
});

it("the deployment table has one owner row after the sweep", async () => {
  const db = await getDb();
  const rows = await db
    .select()
    .from(deployment)
    .where(eq(deployment.id, "singleton"));
  expect(rows).toHaveLength(1);
});
