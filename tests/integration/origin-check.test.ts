import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/require-owner", () => ({
  ownerOr401: async () => ({
    ownerId: "owner-1",
    name: "Owner",
    email: "owner@example.test",
  }),
}));

import { POST as chatPOST } from "@/app/api/chat/route";
import { POST as uploadPOST } from "@/app/api/knowledge/upload/route";
import { POST as uploadPathPOST } from "@/app/api/knowledge/upload/path/route";
import { POST as artifactUploadPOST } from "@/app/api/artifacts/upload/route";
import { POST as artifactUploadPathPOST } from "@/app/api/artifacts/upload/path/route";
// The base config: the default export is wrapped by withWorkflow (007).
import { nextConfig } from "@/next.config.mjs";

/**
 * 009 T046 / threat-model S4 (FR-012): a request a browser sends from another site is
 * refused before it can act as the owner, and pages forbid framing. (Server actions get
 * the framework's own origin check; tests/e2e/security.spec.ts proves it.)
 */
const routes = {
  "/api/chat": chatPOST,
  "/api/knowledge/upload": uploadPOST,
  "/api/knowledge/upload/path": uploadPathPOST,
  "/api/artifacts/upload": artifactUploadPOST,
  "/api/artifacts/upload/path": artifactUploadPathPOST,
} as Record<string, (r: Request) => Promise<Response>>;

function post(path: string, headers: Record<string, string>) {
  return new Request(`https://studio.example${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "studio.example",
      ...headers,
    },
    body: "{}",
  });
}

describe("cross-site requests (S4)", () => {
  it.each(Object.keys(routes))(
    "refuses %s from another site's Origin with 403 forbidden_origin",
    async (path) => {
      const res = await routes[path](
        post(path, { origin: "https://evil.example" }),
      );
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({
        error: {
          code: "forbidden_origin",
          message: "This request came from another site and was blocked.",
        },
      });
    },
  );

  it.each(Object.keys(routes))(
    "refuses %s marked Sec-Fetch-Site: cross-site, or with an opaque origin",
    async (path) => {
      expect(
        (await routes[path](post(path, { "sec-fetch-site": "cross-site" })))
          .status,
      ).toBe(403);
      expect((await routes[path](post(path, { origin: "null" }))).status).toBe(
        403,
      );
    },
  );

  it.each(Object.keys(routes))(
    "lets %s through from the same origin, or with no Origin (non-browser clients)",
    async (path) => {
      for (const headers of <Record<string, string>[]>[
        { origin: "https://studio.example", "sec-fetch-site": "same-origin" },
        {},
      ]) {
        const res = await routes[path](post(path, headers));
        expect(res.status, JSON.stringify(headers)).not.toBe(403);
      }
    },
  );

  it("sends security headers on every response", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*");
    expect(all).toBeDefined();
    const h = Object.fromEntries(all!.headers.map((x) => [x.key, x.value]));
    expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("sends no referrer from the reset page, and doesn't let it be stored (019)", async () => {
    const rules = await nextConfig.headers!();
    const at = rules.findIndex((r) => r.source === "/sign-in/reset");
    expect(at).toBeGreaterThan(rules.findIndex((r) => r.source === "/:path*"));
    const h = Object.fromEntries(
      rules[at].headers.map((x) => [x.key, x.value]),
    );
    expect(h["Referrer-Policy"]).toBe("no-referrer");
    expect(h["Cache-Control"]).toBe("no-store");
  });
});
