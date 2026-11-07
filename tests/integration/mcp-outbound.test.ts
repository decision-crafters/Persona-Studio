import { afterEach, describe, expect, it, vi } from "vitest";
import {
  callToolWithTimeout,
  loopbackOptInActive,
  openMcpClient,
  resetLoopbackWarningForTests,
  validateToolSourceUrl,
} from "@/lib/server/mcp/client";
import { startFakeMcpServer } from "../fake-mcp/server";

/** 009 T035–T037: announced endpoints (O5), loopback opt-in (O6), call limits (O7, P2). */
const source = (url: string, transport: "http" | "sse" = "http") => ({
  url,
  transport,
  authHeaderName: null,
  authHeaderCiphertext: null,
});

describe("MCP outbound hardening", () => {
  afterEach(() => vi.restoreAllMocks());

  it("refuses an SSE endpoint the server announces on another, private address (O5)", async () => {
    const fake = await startFakeMcpServer({
      sseEndpoint: "https://10.0.0.5/messages",
    });
    // The source is a "public" host that we route to the fake; every URL the client
    // tries to reach is recorded before it would leave the machine.
    const attempted: string[] = [];
    const port = new URL(fake.url).port;
    const fetchImpl = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      attempted.push(url.href);
      if (url.hostname !== "mcp.example")
        throw new Error(`unexpected host ${url.hostname}`);
      return fetch(
        `http://127.0.0.1:${port}${url.pathname}${url.search}`,
        init,
      );
    }) as typeof fetch;
    try {
      await expect(
        openMcpClient(source("https://mcp.example/sse", "sse"), {
          env: { NODE_ENV: "production", VERCEL_ENV: "production" },
          resolve: async (host) =>
            host === "mcp.example" ? ["93.184.215.14"] : ["10.0.0.5"],
          fetchImpl,
          timeoutMs: 3000,
        }),
      ).rejects.toThrow();
      expect(attempted).toEqual(["https://mcp.example/sse"]);
      expect(fake.requests).toEqual(["GET /sse"]);
    } finally {
      await fake.close();
    }
  });

  it("warns once when the loopback opt-in is active in a production build (O6)", async () => {
    resetLoopbackWarningForTests();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const env = { NODE_ENV: "production", ALLOW_LOOPBACK_TOOL_SOURCES: "1" };
    expect(loopbackOptInActive(env)).toBe(true);
    await validateToolSourceUrl("http://127.0.0.1:4010/mcp", { env });
    await validateToolSourceUrl("http://127.0.0.1:4010/mcp", { env });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toMatch(
      /ALLOW_LOOPBACK_TOOL_SOURCES=1 .*tests only/,
    );
  });

  it("never treats the opt-in as active in development or on Vercel production (O6)", async () => {
    resetLoopbackWarningForTests();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(loopbackOptInActive({})).toBe(false);
    expect(
      loopbackOptInActive({
        NODE_ENV: "production",
        ALLOW_LOOPBACK_TOOL_SOURCES: "1",
        VERCEL_ENV: "production",
      }),
    ).toBe(false);
    await validateToolSourceUrl("http://127.0.0.1:4010/mcp", { env: {} });
    expect(warn).not.toHaveBeenCalled();
  });

  it("sends a failing tool call to the server only once, never retrying it (P2)", async () => {
    const fake = await startFakeMcpServer({ callHttpStatus: 503 });
    const client = await openMcpClient(source(fake.url));
    try {
      await expect(
        callToolWithTimeout(client, "lookup_note", { title: "x" }),
      ).rejects.toThrow();
      expect(fake.calls).toHaveLength(1);
    } finally {
      await client.close();
      await fake.close();
    }
  });

  it("gives up on a tool call that takes longer than its time limit (O7)", async () => {
    const fake = await startFakeMcpServer({ callDelayMs: 1500 });
    const client = await openMcpClient(source(fake.url));
    try {
      const started = Date.now();
      await expect(
        callToolWithTimeout(client, "lookup_note", { title: "x" }, 200),
      ).rejects.toThrow();
      expect(Date.now() - started).toBeLessThan(1200);
    } finally {
      await client.close();
      await fake.close();
    }
  });
});
