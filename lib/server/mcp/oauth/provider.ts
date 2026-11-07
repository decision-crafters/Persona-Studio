import "server-only";
import { randomBytes } from "node:crypto";
import type {
  OAuthAuthorizationServerInformation,
  OAuthClientInformation,
  OAuthClientMetadata,
  OAuthClientProvider,
  OAuthTokens,
} from "@ai-sdk/mcp";
import type { OAuthServerInfo } from "../../db/schema";

/**
 * The `OAuthClientProvider` the MCP library calls during `auth()` (010 research R1, T020).
 *
 * It holds plain values only for the length of one request and never persists anything
 * itself: the library's `save*` callbacks are buffered here, and `sign-in.ts` (or the
 * connection hooks) write them to the database once the step has succeeded. So a failed
 * code exchange stores nothing (spec edge case). Secrets live in this object's memory for
 * one request and are never logged or returned to the browser.
 */
export type StoredClient = {
  clientId: string;
  clientSecret?: string;
  serverInfo: OAuthServerInfo;
};

export type StoredTokens = {
  accessToken: string;
  refreshToken?: string;
  tokenType?: string;
  expiresAt?: Date;
  scope?: string;
};

type Hooks = {
  /** Called when the library obtains new tokens (refresh, during use). */
  onTokens?: (tokens: OAuthTokens) => Promise<void>;
  /** Called when the library decides stored credentials are no longer valid. */
  onInvalidate?: (
    scope: "all" | "client" | "tokens" | "verifier",
  ) => Promise<void>;
  /** Called when the library wants the browser sent to the provider (during use). */
  onRedirect?: (url: URL) => Promise<void>;
  /** 009 guard on the authorization server URL (outbound.ts). */
  validateAuthorizationServerURL?: OAuthClientProvider["validateAuthorizationServerURL"];
};

/** Picks how this app authenticates at the token endpoint, from the server's list. */
export function tokenAuthMethod(
  info?: Pick<OAuthServerInfo, "tokenAuthMethods">,
) {
  const supported = info?.tokenAuthMethods ?? ["client_secret_basic"];
  if (supported.includes("client_secret_basic")) return "client_secret_basic";
  if (supported.includes("client_secret_post")) return "client_secret_post";
  return "none";
}

export class PersonaOAuthProvider implements OAuthClientProvider {
  authorizationUrl?: URL;
  savedClient?: OAuthClientInformation;
  savedVerifier?: string;
  savedTokens?: OAuthTokens;
  savedServer?: OAuthAuthorizationServerInformation;
  readonly stateValue: string;

  constructor(
    private readonly opts: {
      redirectUri: string;
      client?: StoredClient;
      /** For registration, when no client exists yet. */
      serverInfo?: OAuthServerInfo;
      verifier?: string;
      tokens?: StoredTokens;
      state?: string;
      hooks?: Hooks;
    },
  ) {
    this.stateValue = opts.state ?? randomBytes(32).toString("base64url");
    if (opts.hooks?.validateAuthorizationServerURL)
      this.validateAuthorizationServerURL =
        opts.hooks.validateAuthorizationServerURL;
  }

  validateAuthorizationServerURL?: OAuthClientProvider["validateAuthorizationServerURL"];

  get redirectUrl() {
    return this.opts.redirectUri;
  }

  get clientMetadata(): OAuthClientMetadata {
    const info = this.opts.client?.serverInfo ?? this.opts.serverInfo;
    return {
      client_name: "Persona Studio",
      redirect_uris: [this.opts.redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: tokenAuthMethod(info),
    } as OAuthClientMetadata;
  }

  private serverFields(info: OAuthServerInfo) {
    return {
      issuer: info.issuer,
      authorization_server: info.authorizationServerUrl,
      token_endpoint: info.tokenEndpoint,
    };
  }

  clientInformation(): OAuthClientInformation | undefined {
    if (this.savedClient) return this.savedClient;
    const c = this.opts.client;
    if (!c) return undefined;
    return {
      client_id: c.clientId,
      ...(c.clientSecret ? { client_secret: c.clientSecret } : {}),
      ...this.serverFields(c.serverInfo),
    } as OAuthClientInformation;
  }

  saveClientInformation(info: OAuthClientInformation) {
    this.savedClient = info;
  }

  authorizationServerInformation():
    OAuthAuthorizationServerInformation | undefined {
    if (this.savedServer) return this.savedServer;
    const info = this.opts.client?.serverInfo;
    return info
      ? ({
          issuer: info.issuer,
          authorizationServerUrl: info.authorizationServerUrl,
          tokenEndpoint: info.tokenEndpoint,
        } as OAuthAuthorizationServerInformation)
      : undefined;
  }

  saveAuthorizationServerInformation(
    info: OAuthAuthorizationServerInformation,
  ) {
    this.savedServer = info;
  }

  tokens(): OAuthTokens | undefined {
    if (this.savedTokens) return this.savedTokens;
    const t = this.opts.tokens;
    const info = this.opts.client?.serverInfo;
    if (!t) return undefined;
    return {
      access_token: t.accessToken,
      token_type: t.tokenType ?? "Bearer",
      ...(t.refreshToken ? { refresh_token: t.refreshToken } : {}),
      ...(t.expiresAt
        ? {
            expires_in: Math.max(
              0,
              Math.floor((t.expiresAt.getTime() - Date.now()) / 1000),
            ),
          }
        : {}),
      ...(t.scope ? { scope: t.scope } : {}),
      ...(info ? this.serverFields(info) : {}),
    } as OAuthTokens;
  }

  async saveTokens(tokens: OAuthTokens) {
    this.savedTokens = tokens;
    await this.opts.hooks?.onTokens?.(tokens);
  }

  async redirectToAuthorization(url: URL) {
    this.authorizationUrl = url;
    await this.opts.hooks?.onRedirect?.(url);
  }

  saveCodeVerifier(verifier: string) {
    this.savedVerifier = verifier;
  }

  codeVerifier(): string {
    const v = this.savedVerifier ?? this.opts.verifier;
    if (!v) throw new Error("No code verifier for this sign-in");
    return v;
  }

  state() {
    return this.stateValue;
  }

  saveState() {
    // The state is fixed per sign-in; sign-in.ts stores only its hash.
  }

  async invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier") {
    await this.opts.hooks?.onInvalidate?.(scope);
  }
}
