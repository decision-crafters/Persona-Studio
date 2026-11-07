import { randomBytes } from "node:crypto";
import type {
  OAuthAuthorizationServerInformation,
  OAuthClientInformation,
  OAuthClientMetadata,
  OAuthClientProvider,
  OAuthTokens,
} from "@ai-sdk/mcp";

/**
 * A minimal in-memory OAuthClientProvider for driving the library's `auth()` in tests
 * before the database-backed provider exists (010 US1, T020). Not used by app code.
 */
export function memoryProvider(opts: {
  redirectUrl: string;
  validateAuthorizationServerURL?: OAuthClientProvider["validateAuthorizationServerURL"];
}) {
  const store: {
    tokens?: OAuthTokens;
    client?: OAuthClientInformation;
    verifier?: string;
    state?: string;
    as?: OAuthAuthorizationServerInformation;
    authorizationUrl?: URL;
  } = {};
  const provider: OAuthClientProvider = {
    tokens: () => store.tokens,
    saveTokens: (t) => {
      store.tokens = t;
    },
    redirectToAuthorization: (url) => {
      store.authorizationUrl = url;
    },
    saveCodeVerifier: (v) => {
      store.verifier = v;
    },
    codeVerifier: () => store.verifier ?? "",
    get redirectUrl() {
      return opts.redirectUrl;
    },
    get clientMetadata(): OAuthClientMetadata {
      return {
        client_name: "Persona Studio (test)",
        redirect_uris: [opts.redirectUrl],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "client_secret_basic",
      } as OAuthClientMetadata;
    },
    clientInformation: () => store.client,
    saveClientInformation: (c) => {
      store.client = c;
    },
    authorizationServerInformation: () => store.as,
    saveAuthorizationServerInformation: (i) => {
      store.as = i;
    },
    state: () => (store.state ??= randomBytes(16).toString("base64url")),
    saveState: (s) => {
      store.state = s;
    },
    storedState: () => store.state,
    ...(opts.validateAuthorizationServerURL
      ? { validateAuthorizationServerURL: opts.validateAuthorizationServerURL }
      : {}),
  };
  return { provider, store };
}
