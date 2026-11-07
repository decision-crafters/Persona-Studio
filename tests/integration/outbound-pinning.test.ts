import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { pinnedFetch, type PinnedFetch } from "@/lib/server/net/pinned-fetch";
import { guardedFetch } from "@/lib/server/ssrf";
import { guardedToolFetch } from "@/lib/server/mcp/client";

/**
 * 009 T033 / threat-model O2 (FR-007): an outbound connection goes only to the address
 * that passed the public-address check. A later DNS answer can't redirect it.
 *
 * `rebind.test` doesn't resolve through the operating system, so a request can only reach
 * the local server if the connection used the address we handed over. The Host header
 * keeps the original name (TLS uses it for SNI the same way).
 */
type Seen = { host?: string; method?: string; body: string };

describe("outbound connections are pinned to the checked address (O2)", () => {
  let server: Server;
  let port = 0;
  const seen: Seen[] = [];

  beforeAll(async () => {
    server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      seen.push({
        host: req.headers.host,
        method: req.method,
        body: Buffer.concat(chunks).toString(),
      });
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("pinned ok");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("connects to the given address even though the hostname doesn't resolve, keeping Host", async () => {
    seen.length = 0;
    const res = await pinnedFetch(
      `http://rebind.test:${port}/hello`,
      { method: "POST", body: "payload" },
      ["127.0.0.1"],
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("pinned ok");
    expect(seen).toEqual([
      { host: `rebind.test:${port}`, method: "POST", body: "payload" },
    ]);
  });

  it("an ordinary request with headers, a body and a streamed response still works", async () => {
    seen.length = 0;
    const res = await pinnedFetch(
      `http://rebind.test:${port}/json`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-test": "1" },
        body: JSON.stringify({ a: 1 }),
        signal: AbortSignal.timeout(5000),
      },
      ["127.0.0.1"],
    );
    const reader = res.body!.getReader();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += new TextDecoder().decode(value);
    }
    expect(text).toBe("pinned ok");
    expect(seen[0].body).toBe('{"a":1}');
  });

  it("refuses to run without a checked address", async () => {
    await expect(
      pinnedFetch(`http://rebind.test:${port}/`, {}, []),
    ).rejects.toThrow(/checked address/);
  });

  it("the web guard resolves once per hop and connects to exactly that answer", async () => {
    const answers = ["93.184.215.14", "169.254.169.254"]; // public, then rebound
    const resolve = vi.fn(async () => [answers.shift()!]);
    const pinned = vi.fn<PinnedFetch>(async () => new Response("ok"));
    await guardedFetch("https://rebind.example/page", {
      resolve,
      pinnedFetchImpl: pinned,
    });
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(pinned).toHaveBeenCalledTimes(1);
    expect(pinned.mock.calls[0][2]).toEqual(["93.184.215.14"]);
  });

  it("the tool-source guard resolves once per request and connects to exactly that answer", async () => {
    const answers = ["93.184.215.14", "10.0.0.7"];
    const resolve = vi.fn(async () => [answers.shift()!]);
    const pinned = vi.fn<PinnedFetch>(async () => new Response("ok"));
    const f = guardedToolFetch({
      env: { NODE_ENV: "production", VERCEL_ENV: "production" },
      resolve,
      pinnedFetchImpl: pinned,
    });
    await f("https://mcp.rebind.example/mcp", { method: "POST" });
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(pinned.mock.calls[0][2]).toEqual(["93.184.215.14"]);
    expect(pinned.mock.calls[0][1]).toMatchObject({ redirect: "error" });
    // The next request re-resolves, sees the private answer, and never connects.
    await expect(f("https://mcp.rebind.example/mcp")).rejects.toThrow();
    expect(pinned).toHaveBeenCalledTimes(1);
  });
});
