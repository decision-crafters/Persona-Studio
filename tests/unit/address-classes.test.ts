import { describe, expect, it } from "vitest";
import { assertPublicHttpsUrl, isPrivateAddress } from "@/lib/server/ssrf";

/** 009 T034 / threat-model O4 (FR-009): every encoding of a non-public address is refused. */
const publicOnly = async () => ["93.184.215.14"];

describe("address classes (O4)", () => {
  it.each([
    ["6to4 wrapping 127.0.0.1", "2002:7f00:1::"],
    ["6to4 wrapping 10.0.0.1", "2002:a00:1::1"],
    ["Teredo", "2001::1"],
    ["Teredo, expanded", "2001:0000:4136:e378:8000:63bf:3fff:fdd2"],
    ["IPv4-compatible loopback", "::127.0.0.1"],
    ["IPv4-compatible, hex", "::7f00:1"],
    ["expanded loopback", "0:0:0:0:0:0:0:1"],
    ["expanded unspecified", "0:0:0:0:0:0:0:0"],
    ["expanded IPv4-mapped metadata", "0:0:0:0:0:ffff:a9fe:a9fe"],
    ["upper-case unique local", "FD00::1"],
    ["site-local (deprecated)", "fec0::1"],
    ["documentation", "2001:db8::1"],
    ["NAT64", "64:ff9b::a00:1"],
    ["multicast v6", "ff02::1"],
    ["multicast v4", "224.0.0.1"],
    ["reserved 240/4", "240.0.0.1"],
    ["broadcast", "255.255.255.255"],
  ])("refuses %s (%s)", (_label, ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each([
    ["public IPv4", "93.184.215.14"],
    ["public IPv6", "2606:4700:4700::1111"],
    ["6to4 wrapping a public address", "2002:5db8:d70e::1"],
  ])("allows %s (%s)", (_label, ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });

  it.each([
    "https://2130706433/", // decimal 127.0.0.1
    "https://0x7f.1/", // hex
    "https://0177.0.0.1/", // octal
    "https://127.1/", // short form
    "https://0x7f000001/",
    "https://[::127.0.0.1]/",
    "https://[0:0:0:0:0:0:0:1]/",
    "https://[2002:7f00:1::]/",
  ])("refuses the numeric URL form %s", async (url) => {
    await expect(assertPublicHttpsUrl(url, publicOnly)).rejects.toThrow(
      /not public/,
    );
  });
});
