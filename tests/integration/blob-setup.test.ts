import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/require-owner", () => ({
  ownerOr401: async (request: Request) => {
    const ownerId = request.headers.get("x-test-owner");
    return ownerId
      ? { ownerId, name: "Owner", email: "owner@example.test" }
      : Response.json({ error: { code: "unauthorized" } }, { status: 401 });
  },
}));

import { POST as uploadPath } from "@/app/api/knowledge/upload/path/route";
import { POST as upload } from "@/app/api/knowledge/upload/route";
import { blobUploadSetupError } from "@/lib/server/blob";
import { getDb } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

/**
 * R6 release check (2026-11-08): a Blob store connected without a webhook public key
 * (for example one made with `vercel blob create-store`) can't sign presigned uploads.
 * The owner sees a setup message instead of "Failed to retrieve the presigned URL".
 */
const SETUP_MESSAGE =
  "File uploads aren't set up: BLOB_WEBHOOK_PUBLIC_KEY is missing. Connect a private Blob store from the project's Storage tab in Vercel, then redeploy.";

describe("Blob upload setup", () => {
  let ownerId: string;
  let personaId: string;

  beforeAll(async () => {
    const db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
  });
  afterEach(() => vi.unstubAllEnvs());

  function post(
    handler: (r: Request) => Promise<Response>,
    url: string,
    body: unknown,
  ) {
    return handler(
      new Request(url, {
        method: "POST",
        headers: {
          "x-test-owner": ownerId,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );
  }

  it("needs the webhook key only when Blob is used", () => {
    expect(blobUploadSetupError({})).toBeNull();
    expect(blobUploadSetupError({ BLOB_STORE_ID: "store_x" })).toBe(
      SETUP_MESSAGE,
    );
    expect(blobUploadSetupError({ BLOB_READ_WRITE_TOKEN: "t" })).toBe(
      SETUP_MESSAGE,
    );
    expect(
      blobUploadSetupError({
        BLOB_STORE_ID: "store_x",
        BLOB_WEBHOOK_PUBLIC_KEY: "k",
      }),
    ).toBeNull();
  });

  it("refuses a new upload path with the setup message when the key is missing (503)", async () => {
    vi.stubEnv("BLOB_STORE_ID", "store_x");
    vi.stubEnv("BLOB_WEBHOOK_PUBLIC_KEY", "");
    const res = await post(
      uploadPath,
      "http://test/api/knowledge/upload/path",
      {
        personaId,
        name: "lighthouse.txt",
      },
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: { code: "storage_not_configured", message: SETUP_MESSAGE },
    });
  });

  it("refuses the presigned handshake the same way", async () => {
    vi.stubEnv("BLOB_STORE_ID", "store_x");
    vi.stubEnv("BLOB_WEBHOOK_PUBLIC_KEY", "");
    const res = await post(upload, "http://test/api/knowledge/upload", {});
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("storage_not_configured");
  });

  it("issues the path when the key is set", async () => {
    vi.stubEnv("BLOB_STORE_ID", "store_x");
    vi.stubEnv("BLOB_WEBHOOK_PUBLIC_KEY", "k");
    const res = await post(
      uploadPath,
      "http://test/api/knowledge/upload/path",
      {
        personaId,
        name: "lighthouse.txt",
      },
    );
    expect(res.status).toBe(200);
  });
});
