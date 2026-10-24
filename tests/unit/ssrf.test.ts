import { describe, expect, it } from "vitest";
import {
  assertPublicHttpsUrl,
  guardedFetch,
  isPrivateAddress,
  UrlRefusedError,
} from "@/lib/server/ssrf";

const publicDns = async () => ["93.184.216.34"];

describe("SSRF guard", () => {
  it("accepts public https URLs", async () => {
    const url = await assertPublicHttpsUrl("https://example.com/a", publicDns);
    expect(url.hostname).toBe("example.com");
  });

  it("refuses http, credentials and private ranges", async () => {
    await expect(
      assertPublicHttpsUrl("http://example.com", publicDns),
    ).rejects.toThrow(/https/);
    await expect(
      assertPublicHttpsUrl("https://u:p@example.com", publicDns),
    ).rejects.toThrow();
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
    ])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1"])
      expect(isPrivateAddress(ip), ip).toBe(true);
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
    await expect(
      assertPublicHttpsUrl("https://169.254.169.254/latest"),
    ).rejects.toThrow(/not public/);
    await expect(
      assertPublicHttpsUrl("https://evil.example", async () => ["10.0.0.5"]),
    ).rejects.toThrow(/not public/);
    await expect(
      assertPublicHttpsUrl("https://localhost:3000"),
    ).rejects.toThrow();
  });

  it("refuses workspace hosts with the use_tool_source hint", async () => {
    const err = await assertPublicHttpsUrl(
      "https://www.notion.so/page",
      publicDns,
    ).catch((e) => e);
    expect(err).toBeInstanceOf(UrlRefusedError);
    expect(err.hint).toBe("use_tool_source");
    const g = await assertPublicHttpsUrl(
      "https://docs.google.com/document/d/x",
      publicDns,
    ).catch((e) => e);
    expect(g.hint).toBe("use_tool_source");
  });

  it("re-checks redirects", async () => {
    const fetchImpl = (async (url: URL) =>
      url.hostname === "example.com"
        ? new Response(null, {
            status: 302,
            headers: { location: "https://internal.example/x" },
          })
        : new Response("secret")) as unknown as typeof fetch;
    const resolve = async (host: string) =>
      host === "example.com" ? ["93.184.216.34"] : ["10.0.0.1"];
    await expect(
      guardedFetch("https://example.com", { fetchImpl, resolve }),
    ).rejects.toThrow(/not public/);
    const ok = await guardedFetch("https://example.com", {
      fetchImpl,
      resolve: async () => ["93.184.216.34"],
    });
    expect(await ok.response.text()).toBe("secret");
  });
});
