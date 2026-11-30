import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { pinnedFetch, type PinnedFetch } from "./net/pinned-fetch";

/**
 * SSRF guard for URL knowledge sources (research R6): https only, public addresses only,
 * every redirect re-checked. Workspace hosts are refused with a hint to use a tool source.
 */
export class UrlRefusedError extends Error {
  constructor(
    message: string,
    readonly hint?: "use_tool_source",
  ) {
    super(message);
  }
}

const WORKSPACE_HOSTS = [
  "notion.so",
  "notion.site",
  "docs.google.com",
  "drive.google.com",
  "sheets.google.com",
  "slack.com",
  "atlassian.net",
  "sharepoint.com",
  "onedrive.live.com",
  "dropbox.com",
  "airtable.com",
  "linear.app",
];

export function isWorkspaceHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return WORKSPACE_HOSTS.some((w) => h === w || h.endsWith(`.${w}`));
}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((n, o) => (n << 8) + Number(o), 0) >>> 0;
}
const V4_BLOCKS: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

/**
 * The 8 hextets of an IPv6 address, or null if it isn't one. Handles "::", an embedded
 * dotted IPv4 tail and any letter case, so every spelling of an address compares equal.
 */
function ipv6Hextets(ip: string): number[] | null {
  if (isIP(ip) !== 6) return null;
  let a = ip.toLowerCase().replace(/%.*$/, "");
  const v4 = a.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    a = `${a.slice(0, -v4[1].length)}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, tail] = a.includes("::") ? a.split("::") : [a, undefined];
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  const parts = [...left, ...Array(fill).fill("0"), ...right];
  if (parts.length !== 8) return null;
  return parts.map((p) => parseInt(p, 16));
}

function v4FromHextets(hi: number, lo: number): string {
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
}

/**
 * True for any address that isn't plainly public (009 FR-009, threat-model O4):
 * private, loopback, link-local, unique-local, site-local, multicast, reserved,
 * documentation and unspecified ranges, plus IPv6 forms that carry or tunnel an IPv4
 * address (IPv4-mapped, IPv4-compatible, 6to4 with a non-public IPv4, Teredo, NAT64).
 * Anything that isn't an IP address at all counts as not public.
 */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const n = ipv4ToInt(ip);
    return V4_BLOCKS.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (ipv4ToInt(base) & mask);
    });
  }
  const h = ipv6Hextets(ip);
  if (!h) return true;
  const zeros = (from: number, to: number) =>
    h.slice(from, to).every((x) => x === 0);
  if (zeros(0, 8)) return true; // :: unspecified
  if (zeros(0, 7) && h[7] === 1) return true; // ::1 loopback
  if (zeros(0, 5) && h[5] === 0xffff)
    return isPrivateAddress(v4FromHextets(h[6], h[7])); // IPv4-mapped
  if (zeros(0, 6)) return true; // IPv4-compatible ::a.b.c.d (deprecated)
  if (h[0] === 0x2002) return isPrivateAddress(v4FromHextets(h[1], h[2])); // 6to4
  if (h[0] === 0x2001 && h[1] === 0) return true; // Teredo 2001::/32
  if (h[0] === 0x2001 && h[1] === 0xdb8) return true; // documentation
  if (h[0] === 0x64 && h[1] === 0xff9b) return true; // NAT64
  if ((h[0] & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((h[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((h[0] & 0xffc0) === 0xfec0) return true; // site-local fec0::/10
  if ((h[0] & 0xff00) === 0xff00) return true; // multicast
  return false;
}

export type Resolver = (host: string) => Promise<string[]>;
const dnsResolver: Resolver = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((r) => r.address);

/** Throws UrlRefusedError unless the URL is https and every address is public. */
export async function assertPublicHttpsUrl(
  raw: string,
  resolve: Resolver = dnsResolver,
): Promise<URL> {
  return (await checkPublicHttpsUrl(raw, resolve)).url;
}

/** Like assertPublicHttpsUrl, and also returns the checked addresses to connect to. */
export async function checkPublicHttpsUrl(
  raw: string,
  resolve: Resolver = dnsResolver,
): Promise<{ url: URL; addresses: string[] }> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UrlRefusedError("Enter a valid https URL.");
  }
  if (url.protocol !== "https:")
    throw new UrlRefusedError("Only https URLs are supported.");
  if (url.username || url.password)
    throw new UrlRefusedError("URLs with credentials are not supported.");
  if (isWorkspaceHost(url.hostname.replace(/^\[|\]$/g, "")))
    throw new UrlRefusedError(
      "This looks like a workspace link that needs sign-in. Connect it as a tool source instead.",
      "use_tool_source",
    );
  const addresses = await assertPublicHost(url, resolve);
  return { url, addresses };
}

/**
 * Throws UrlRefusedError unless the URL's host is public: not localhost or `.internal`,
 * and every address it is (or resolves to) outside the private and reserved blocks.
 * Shared by knowledge URLs and tool sources.
 */
export async function assertPublicHost(
  url: URL,
  resolve: Resolver = dnsResolver,
): Promise<string[]> {
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal")
  )
    throw new UrlRefusedError("That address is not public.");
  const addresses = isIP(host) ? [host] : await resolve(host).catch(() => []);
  if (!addresses.length)
    throw new UrlRefusedError("That host could not be resolved.");
  if (addresses.some(isPrivateAddress))
    throw new UrlRefusedError("That address is not public.");
  return addresses;
}

/**
 * fetch() for knowledge URLs: every hop (max 5 redirects) is checked, and the connection
 * is pinned to the addresses that passed the check (009 O2). `fetchImpl` is a test seam
 * that bypasses pinning; `pinnedFetchImpl` replaces the pinned fetch in tests.
 * Every hop gets the same headers, so a request that carries a credential must pass
 * `maxRedirects: 0` (019 research R6).
 */
export async function guardedFetch(
  raw: string,
  init: RequestInit & {
    resolve?: Resolver;
    fetchImpl?: typeof fetch;
    pinnedFetchImpl?: PinnedFetch;
    maxRedirects?: number;
  } = {},
): Promise<{ response: Response; url: URL }> {
  const {
    resolve,
    fetchImpl,
    pinnedFetchImpl = pinnedFetch,
    maxRedirects = 5,
    ...rest
  } = init;
  let current = raw;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const { url, addresses } = await checkPublicHttpsUrl(current, resolve);
    const hopInit: RequestInit = { ...rest, redirect: "manual" };
    const response = fetchImpl
      ? await fetchImpl(url, hopInit)
      : await pinnedFetchImpl(url, hopInit, addresses);
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { response, url };
      current = new URL(location, url).toString();
      continue;
    }
    return { response, url };
  }
  throw new UrlRefusedError("Too many redirects.");
}
