import { isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

/**
 * fetch() whose TCP connection can only go to addresses that already passed the
 * public-address check (009 research R1, threat-model O2, FR-007).
 *
 * The hostname stays in the URL, so the Host header and TLS SNI/certificate checks use
 * the real name, but DNS is never consulted again: the dispatcher's lookup answers with
 * the checked addresses only. A rebinding DNS server therefore can't move the connection
 * to a private address between the check and the connect.
 *
 * Uses undici's own fetch with its own Agent (an exact-pinned dependency), so it never
 * depends on which undici version Node bundles for the global fetch.
 */
export type PinnedFetch = (
  input: string | URL,
  init: RequestInit,
  addresses: string[],
) => Promise<Response>;

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | { address: string; family: number }[],
  family?: number,
) => void;

export const pinnedFetch: PinnedFetch = async (input, init, addresses) => {
  if (!addresses.length)
    throw new Error("pinnedFetch needs at least one checked address");
  const pinned = addresses.map((address) => ({
    address,
    family: isIP(address) === 6 ? 6 : 4,
  }));
  const dispatcher = new Agent({
    keepAliveTimeout: 1_000,
    connect: {
      lookup: (
        _hostname: string,
        options: { all?: boolean },
        callback: LookupCallback,
      ) => {
        if (options?.all) callback(null, pinned);
        else callback(null, pinned[0].address, pinned[0].family);
      },
    },
  });
  const response = await undiciFetch(input, {
    ...(init as Parameters<typeof undiciFetch>[1]),
    dispatcher,
  });
  return response as unknown as Response;
};
