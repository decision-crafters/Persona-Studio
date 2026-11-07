import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fetchUrlDocument,
  TransientFetchError,
} from "@/lib/server/ingestion/fetch-url";
import { IngestError } from "@/lib/server/ingestion/types";

/**
 * 009 T037 / threat-model O7: a knowledge URL can't make the server read an unbounded
 * body or wait forever. The 5 MB cap holds even without a content-length header, and
 * reading stops as soon as the cap is passed.
 */
const CHUNK = Buffer.alloc(64 * 1024, "a");
const TOTAL_CHUNKS = 160; // 10 MB

describe("knowledge URL limits (O7)", () => {
  let server: Server;
  let port = 0;
  let sentChunks = 0;
  let finished = false;

  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === "/big") {
        sentChunks = 0;
        finished = false;
        res.writeHead(200, { "content-type": "text/plain" }); // chunked, no length
        const write = () => {
          while (sentChunks < TOTAL_CHUNKS) {
            sentChunks++;
            if (!res.write(CHUNK)) return void res.once("drain", write);
          }
          finished = true;
          res.end();
        };
        res.on("close", () => {});
        write();
        return;
      }
      if (req.url === "/slow") return; // never answers
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => {
    server.closeAllConnections();
    return new Promise<void>((r) => server.close(() => r()));
  });

  const local = (u: string | URL | Request, init?: RequestInit) =>
    fetch(`http://127.0.0.1:${port}${new URL(String(u)).pathname}`, init);
  const publicDns = async () => ["93.184.215.14"];

  it("stops reading a page without content-length once it passes 5 MB", async () => {
    await expect(
      fetchUrlDocument("https://big.example/big", {
        resolve: publicDns,
        fetchImpl: local as typeof fetch,
      }),
    ).rejects.toThrow(IngestError);
    await new Promise((r) => setTimeout(r, 200));
    expect(finished).toBe(false);
    expect(sentChunks).toBeLessThan(TOTAL_CHUNKS);
  });

  it("gives up on a page that doesn't answer in time", async () => {
    const started = Date.now();
    await expect(
      fetchUrlDocument("https://slow.example/slow", {
        resolve: publicDns,
        fetchImpl: local as typeof fetch,
        timeoutMs: 200,
      }),
    ).rejects.toThrow(TransientFetchError);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
