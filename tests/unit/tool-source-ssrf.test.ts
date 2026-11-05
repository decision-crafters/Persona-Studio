import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  guardedToolFetch,
  ToolSourceUrlError,
  validateToolSourceUrl,
} from "@/lib/server/mcp/client";

const PUBLIC = "93.184.215.14";
const resolveTo =
  (...ips: string[]) =>
  async () =>
    ips;
const prod = { VERCEL_ENV: "production", NODE_ENV: "production" };

describe("tool source URLs: private-address protection", () => {
  it.each([
    "https://10.0.0.5/mcp",
    "https://172.16.3.4/mcp",
    "https://192.168.1.10/mcp",
    "https://127.0.0.1/mcp",
    "https://100.64.0.1/mcp",
    "https://0.0.0.0/mcp",
  ])("refuses private IPv4 %s", async (url) => {
    await expect(
      validateToolSourceUrl(url, { env: prod, resolve: resolveTo(PUBLIC) }),
    ).rejects.toThrow(/public address/);
  });

  it.each([
    "https://[::1]/mcp",
    "https://[fd00::1]/mcp",
    "https://[fe80::1]/mcp",
    "https://[::ffff:10.0.0.1]/mcp",
    "https://[::ffff:169.254.169.254]/mcp",
  ])("refuses private IPv6 %s", async (url) => {
    await expect(
      validateToolSourceUrl(url, { env: prod, resolve: resolveTo(PUBLIC) }),
    ).rejects.toThrow(ToolSourceUrlError);
  });

  it("refuses the cloud metadata address 169.254.169.254", async () => {
    for (const url of [
      "https://169.254.169.254/latest/meta-data",
      "http://169.254.169.254/latest/meta-data",
    ])
      await expect(
        validateToolSourceUrl(url, { env: {}, resolve: resolveTo(PUBLIC) }),
      ).rejects.toThrow(ToolSourceUrlError);
  });

  it("refuses localhost in production, over https or http", async () => {
    for (const url of [
      "https://localhost/mcp",
      "http://localhost:4010/mcp",
      "http://127.0.0.1:4010/mcp",
      "https://mcp.localhost/mcp",
      "https://metadata.google.internal/mcp",
    ])
      await expect(
        validateToolSourceUrl(url, { env: prod, resolve: resolveTo(PUBLIC) }),
      ).rejects.toThrow(ToolSourceUrlError);
  });

  it("refuses a hostname that resolves to a private address", async () => {
    await expect(
      validateToolSourceUrl("https://evil.example.com/mcp", {
        env: prod,
        resolve: resolveTo("10.1.2.3"),
      }),
    ).rejects.toThrow(/public address/);
    // One private address among public ones is enough to refuse.
    await expect(
      validateToolSourceUrl("https://mixed.example.com/mcp", {
        env: prod,
        resolve: resolveTo(PUBLIC, "fd12::7"),
      }),
    ).rejects.toThrow(/public address/);
  });

  it("refuses a hostname that does not resolve", async () => {
    await expect(
      validateToolSourceUrl("https://nowhere.example/mcp", {
        env: prod,
        resolve: resolveTo(),
      }),
    ).rejects.toThrow(/could not be resolved/);
  });

  it("allows a public address", async () => {
    const url = await validateToolSourceUrl("https://mcp.example.com/mcp", {
      env: prod,
      resolve: resolveTo(PUBLIC),
    });
    expect(url.hostname).toBe("mcp.example.com");
    expect(
      (await validateToolSourceUrl(`https://${PUBLIC}/mcp`, { env: prod }))
        .hostname,
    ).toBe(PUBLIC);
  });
});

describe("guardedToolFetch (request-time checks)", () => {
  it("re-resolves at request time and blocks a host that now points inside", async () => {
    let answer = PUBLIC;
    const fetchImpl = vi.fn(async () => new Response("ok"));
    const f = guardedToolFetch({
      env: prod,
      resolve: async () => [answer],
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await f("https://mcp.example.com/mcp", { method: "POST" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]).toMatchObject([
      "https://mcp.example.com/mcp",
      { method: "POST", redirect: "error" },
    ]);
    answer = "169.254.169.254"; // DNS rebinding
    await expect(f("https://mcp.example.com/mcp")).rejects.toThrow(
      ToolSourceUrlError,
    );
    await expect(f(new URL("https://10.0.0.1/messages"))).rejects.toThrow(
      ToolSourceUrlError,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("isPrivateAddress: hex IPv4-mapped IPv6", () => {
  it("classifies the URL-normalized form", async () => {
    const { isPrivateAddress } = await import("@/lib/server/ssrf");
    expect(isPrivateAddress("::ffff:a9fe:a9fe")).toBe(true); // 169.254.169.254
    expect(isPrivateAddress("::ffff:a00:1")).toBe(true); // 10.0.0.1
    expect(isPrivateAddress("::ffff:5db8:d70e")).toBe(false); // 93.184.215.14
  });
});
