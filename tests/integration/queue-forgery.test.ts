import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 009 T044 / threat-model S5: a forged POST to the queue consumer can't start an
 * ingestion. The consumer only acts on a message it fetches from the queue service with
 * the deployment's own credentials; a body the caller sends is never trusted.
 */
const ingestSource = vi.fn(async () => "ready");
vi.mock("@/lib/server/ingestion/ingest", () => ({ ingestSource }));

describe("queue consumer forgery (S5)", () => {
  beforeEach(() => ingestSource.mockClear());

  it.each([
    ["a JSON body that looks like an ingest message", {}],
    [
      "queue-looking CloudEvent headers",
      {
        "ce-type": "com.vercel.queue.v1beta",
        "ce-vqsqueuename": "knowledge-ingest",
        "ce-vqsconsumergroup": "default",
        "ce-vqsmessageid": "forged-message",
        "ce-vqsreceipthandle": "forged-receipt",
      },
    ],
  ])("ignores %s and ingests nothing", async (_label, headers) => {
    const { POST } = await import("@/app/api/queues/knowledge-ingest/route");
    const res = await POST(
      new Request("http://localhost/api/queues/knowledge-ingest", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({
          v: 1,
          ownerId: "victim-owner",
          personaId: "p",
          sourceId: "s",
          sourceVersion: 1,
          reason: "upload",
        }),
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(ingestSource).not.toHaveBeenCalled();
  });
});
