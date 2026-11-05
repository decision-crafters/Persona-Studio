import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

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

export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const n = ipv4ToInt(ip);
    return V4_BLOCKS.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (ipv4ToInt(base) & mask);
    });
  }
  if (isIP(ip) === 6) {
    const a = ip.toLowerCase();
    const mapped = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    // WHATWG URL serializes IPv4-mapped addresses in hex ("::ffff:a9fe:a9fe").
    const hex = a.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) {
      const hi = parseInt(hex[1], 16);
      const lo = parseInt(hex[2], 16);
      return isPrivateAddress([hi >> 8, hi & 255, lo >> 8, lo & 255].join("."));
    }
    return (
      a === "::" ||
      a === "::1" ||
      /^f[cd]/.test(a) || // unique local fc00::/7
      /^fe[89ab]/.test(a) || // link-local fe80::/10
      /^ff/.test(a) || // multicast
      a.startsWith("64:ff9b:") ||
      a.startsWith("2001:db8:")
    );
  }
  return true;
}

export type Resolver = (host: string) => Promise<string[]>;
const dnsResolver: Resolver = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((r) => r.address);

/** Throws UrlRefusedError unless the URL is https and every address is public. */
export async function assertPublicHttpsUrl(
  raw: string,
  resolve: Resolver = dnsResolver,
): Promise<URL> {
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
  await assertPublicHost(url, resolve);
  return url;
}

/**
 * Throws UrlRefusedError unless the URL's host is public: not localhost or `.internal`,
 * and every address it is (or resolves to) outside the private and reserved blocks.
 * Shared by knowledge URLs and tool sources.
 */
export async function assertPublicHost(
  url: URL,
  resolve: Resolver = dnsResolver,
): Promise<void> {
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
}

/**
 * fetch() that re-checks every redirect hop through the guard (max 5 hops).
 */
export async function guardedFetch(
  raw: string,
  init: RequestInit & { resolve?: Resolver; fetchImpl?: typeof fetch } = {},
): Promise<{ response: Response; url: URL }> {
  const { resolve, fetchImpl = fetch, ...rest } = init;
  let current = raw;
  for (let hop = 0; hop <= 5; hop++) {
    const url = await assertPublicHttpsUrl(current, resolve);
    const response = await fetchImpl(url, { ...rest, redirect: "manual" });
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
