import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  ARTIFACT_UPLOAD_PATH,
  isAllowedUpload,
  maxUploadBytes,
  memoryBlobStore,
  setBlobStoreForTests,
} from "@/lib/server/blob";
import { checkUploadContent } from "@/lib/server/ingestion/content-check";
import { IngestError } from "@/lib/server/ingestion/types";
import { createOwnerMarkdown } from "@/lib/server/artifacts/service";
import { createPersona } from "@/lib/server/repos/personas";
import { seedUser } from "./helpers";

vi.mock("@/lib/server/require-owner", () => ({
  ownerOr401: async (request: Request) => {
    const ownerId = request.headers.get("x-test-owner");
    return ownerId
      ? { ownerId, name: "Owner", email: "owner@example.test" }
      : Response.json({ error: { code: "unauthorized" } }, { status: 401 });
  },
}));

import { POST as upload } from "@/app/api/artifacts/upload/route";
import { POST as uploadPath } from "@/app/api/artifacts/upload/path/route";

/** 011 T020: upload routes, content sniffing, size, rate limit, and the cap (AR8). */
describe("artifact upload limits", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;

  beforeAll(async () => {
    setBlobStoreForTests(memoryBlobStore());
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Ada" })).id;
  });
  afterEach(() => vi.unstubAllEnvs());

  function postFile(name: string, type: string, bytes: Uint8Array | string) {
    const form = new FormData();
    form.set("personaId", personaId);
    form.set("file", new File([bytes], name, { type }));
    return upload(
      new Request("http://test/api/artifacts/upload", {
        method: "POST",
        headers: { "x-test-owner": ownerId },
        body: form,
      }),
    );
  }

  it("requires the owner", async () => {
    const res = await upload(
      new Request("http://test/api/artifacts/upload", { method: "POST" }),
    );
    expect(res.status).toBe(401);
  });

  it("uses the shared upload type rule", () => {
    expect(isAllowedUpload("notes.md", "text/markdown")).toBe(true);
    expect(isAllowedUpload("page.pdf", "application/pdf")).toBe(true);
    expect(isAllowedUpload("tool.exe", "application/pdf")).toBe(false);
  });

  it("refuses a disallowed extension (415) and a fake PDF (400)", async () => {
    const exe = await postFile("tool.exe", "application/pdf", "%PDF-1.4");
    expect(exe.status).toBe(415);
    const fake = await postFile("page.pdf", "application/pdf", "not a pdf");
    expect(fake.status).toBe(400);
    expect(() =>
      checkUploadContent("pdf", new TextEncoder().encode("not a pdf")),
    ).toThrow(IngestError);
  });

  it("refuses a file over maxUploadBytes (413)", async () => {
    const big = new Uint8Array(maxUploadBytes() + 1);
    big.set(new TextEncoder().encode("%PDF-"), 0);
    const res = await postFile("big.pdf", "application/pdf", big);
    expect(res.status).toBe(413);
  });

  it("mints an owner-scoped pathname", async () => {
    const res = await uploadPath(
      new Request("http://test/api/artifacts/upload/path", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-test-owner": ownerId,
        },
        body: JSON.stringify({ personaId, name: "notes.md" }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { pathname: string };
    expect(ARTIFACT_UPLOAD_PATH.test(body.pathname)).toBe(true);
    expect(body.pathname.startsWith(`artifacts/${ownerId}/${personaId}/`)).toBe(
      true,
    );
  });

  it("rate-limits artifact uploads", async () => {
    vi.stubEnv("RATE_LIMIT_ARTIFACT_UPLOADS_PER_HOUR", "1");
    const first = await postFile("one.txt", "text/plain", "hello");
    expect(first.status).toBe(200);
    const second = await postFile("two.txt", "text/plain", "hello again");
    expect(second.status).toBe(429);
    const body = (await second.json()) as { error: { code: string } };
    expect(body.error.code).toBe("rate_limited");
  });

  it("refuses another file once the persona is at ARTIFACT_MAX_PER_PERSONA", async () => {
    vi.stubEnv("ARTIFACT_MAX_PER_PERSONA", "1");
    const persona = (await createPersona(db, ownerId, { name: "Full" })).id;
    const made = await createOwnerMarkdown(db, ownerId, {
      personaId: persona,
      title: "Already kept",
      content: "one",
    });
    expect(made.ok).toBe(true);
    const form = new FormData();
    form.set("personaId", persona);
    form.set("file", new File(["hello"], "extra.txt", { type: "text/plain" }));
    const res = await upload(
      new Request("http://test/api/artifacts/upload", {
        method: "POST",
        headers: { "x-test-owner": ownerId },
        body: form,
      }),
    );
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "limit_exceeded",
    );
  });

  it("stores a plain-text upload", async () => {
    const res = await postFile("notes.txt", "text/plain", "A synthetic note.");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { pathname: string; size: number };
    expect(body.pathname.startsWith(`artifacts/${ownerId}/`)).toBe(true);
    expect(body.size).toBeGreaterThan(0);
    expect(randomUUID()).toHaveLength(36);
  });
});
