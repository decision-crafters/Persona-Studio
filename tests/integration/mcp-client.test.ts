import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encryptSecret } from "@/lib/server/crypto";
import {
  describeSourceError,
  openMcpClient,
  ToolSourceUrlError,
  validateToolSourceUrl,
} from "@/lib/server/mcp/client";
import { startFakeMcpServer } from "../fake-mcp/server";

/** T078: the per-request MCP client against the fake MCP server (T075). */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

describe("MCP client factory", () => {
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  beforeAll(async () => {
    fake = await startFakeMcpServer({ requireAuth: "Bearer test-token" });
  });
  afterAll(() => fake.close());

  const source = (header: string | null) => ({
    url: fake.url,
    transport: "http" as const,
    authHeaderName: header ? "Authorization" : null,
    authHeaderCiphertext: header ? encryptSecret(header) : null,
  });

  it("connects with the decrypted auth header, lists tools with annotations and calls one", async () => {
    const client = await openMcpClient(source("Bearer test-token"));
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toEqual(["lookup_note", "create_note"]);
      expect(tools[0].annotations).toEqual({ readOnlyHint: true });
      expect(tools[1].annotations).toBeUndefined();
      const result = await client.callTool({
        name: "lookup_note",
        arguments: { title: "Harbor schedule" },
      });
      expect(JSON.stringify(result.content)).toContain("07:40");
      expect(fake.calls).toEqual([
        { name: "lookup_note", arguments: { title: "Harbor schedule" } },
      ]);
    } finally {
      await client.close();
    }
  });

  it("fails without the right credential and describes it without echoing it", async () => {
    const error = await openMcpClient(source("Bearer wrong-token")).then(
      async (c) => {
        await c.close();
        return null;
      },
      (e: unknown) => e,
    );
    expect(error).toBeTruthy();
    const reason = describeSourceError(error);
    expect(reason).toMatch(/credentials|error/);
    expect(reason).not.toContain("wrong-token");
  });

  it("does not follow redirects", async () => {
    // The target needs no credential, so only the redirect rule can make this fail.
    const open = await startFakeMcpServer();
    const redirector = createServer((_req, res) => {
      res.writeHead(307, { location: open.url });
      res.end();
    });
    await new Promise<void>((r) => redirector.listen(0, "127.0.0.1", r));
    const port = (redirector.address() as { port: number }).port;
    try {
      const error = await openMcpClient({
        ...source(null),
        url: `http://127.0.0.1:${port}/mcp`,
      }).then(
        async (c) => {
          await c.close();
          return null;
        },
        (e: unknown) => e,
      );
      expect(error).toBeTruthy();
    } finally {
      await new Promise<void>((r) => redirector.close(() => r()));
      await open.close();
    }
  });
});

describe("validateToolSourceUrl", () => {
  it("accepts https, and http only for loopback outside production", () => {
    expect(validateToolSourceUrl("https://mcp.example.com/mcp", {}).host).toBe(
      "mcp.example.com",
    );
    expect(validateToolSourceUrl("http://localhost:4010/mcp", {}).port).toBe(
      "4010",
    );
    expect(() =>
      validateToolSourceUrl("http://localhost:4010/mcp", {
        VERCEL_ENV: "production",
      }),
    ).toThrow(ToolSourceUrlError);
    expect(() =>
      validateToolSourceUrl("http://localhost:4010/mcp", {
        NODE_ENV: "production",
      }),
    ).toThrow(ToolSourceUrlError);
    expect(
      validateToolSourceUrl("http://127.0.0.1:4010/mcp", {
        NODE_ENV: "production",
        ALLOW_LOOPBACK_TOOL_SOURCES: "1",
      }).hostname,
    ).toBe("127.0.0.1");
    expect(() =>
      validateToolSourceUrl("http://127.0.0.1:4010/mcp", {
        VERCEL_ENV: "production",
        ALLOW_LOOPBACK_TOOL_SOURCES: "1",
      }),
    ).toThrow(ToolSourceUrlError);
    expect(() => validateToolSourceUrl("http://example.com/mcp", {})).toThrow(
      ToolSourceUrlError,
    );
    expect(() =>
      validateToolSourceUrl("https://user:pass@example.com/mcp", {}),
    ).toThrow(/auth header/);
    expect(() => validateToolSourceUrl("not a url", {})).toThrow(
      ToolSourceUrlError,
    );
  });
});
