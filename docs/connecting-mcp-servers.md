# Connecting MCP servers

> R12 completes this guide (generic steps, a compatibility table and walkthroughs for
> popular servers). This first part covers servers that use an OAuth sign-in (spec 010).

Persona Studio connects to **remote** MCP servers over Streamable HTTP or server-sent
events. A tool source signs in in exactly one of these ways:

| Server offers                   | Choose in the Tools tab ("Signs in with")  |
| ------------------------------- | ------------------------------------------ |
| No authentication               | Nothing                                    |
| A token you paste into a header | A header token                             |
| A sign-in page (OAuth)          | OAuth sign-in                              |
| Only a local (stdio) process    | Not supported directly; run an HTTP bridge |

Whatever the sign-in, tools start **Off**, every call shows you an approval card, and
write tools can only be set to "Needs approval".

## OAuth sign-in

1. In the persona editor, open **Tools** and choose **Add server**. Enter a name and the
   server's URL, then **Add and test**.
2. If the server needs a sign-in, the Tools tab says so. Choose **Sign in with
   {provider}**.
3. Approve access on the provider's page. You come back to the Tools tab with the source
   **Connected**, the access you granted, and every tool Off.
4. Enable the tools you want, at "Needs approval".

What happens behind the scenes:

- The app follows the MCP authorization flow: it reads the server's own metadata, uses
  only the sign-in server that metadata lists, and requests tokens for that one server.
- The tokens are stored encrypted on your deployment with `APP_ENCRYPTION_KEY` and are
  never sent to the browser, written to logs, or given to the model. `pnpm secrets:rotate`
  re-encrypts them with a new key.
- Access is renewed in the background. If the provider revokes it, the source shows
  **Reconnect needed** and replies say "{source} needs you to sign in again"; choose
  **Sign in again**.

### One sign-in, several personas

Adding the same server to another persona reuses your sign-in, with no second consent
page. Each persona still has its own tool settings, starting Off. The Tools tab shows
who shares a sign-in ("Shared with").

### Signing out

**Sign out** lists the personas that will be disconnected. Your tokens are deleted on
your deployment, and the provider is asked to revoke them. If the provider doesn't offer
revocation, or doesn't answer, the Tools tab tells you; revoke access in the provider's
settings if you want it removed there too. Removing the last source that uses a sign-in,
or deleting its persona, does the same.

### Providers that need a registered app

Some providers don't let apps register themselves. The Tools tab then asks for a
**client ID** (and secret, if the provider gives one) and shows the exact **callback
address** to register, ending in `/api/tools/oauth/callback`:

1. In the provider's developer settings, register an app named "Persona Studio" with that
   callback address.
2. Enter the client ID and secret it gives you, then **Save and sign in**.

The secret is stored encrypted and never shown again. Preview deployments have a
different address, so a registered app works reliably only on your stable production URL
(set `BETTER_AUTH_URL` to it).

### Troubleshooting

| You see                                               | What to do                                                            |
| ----------------------------------------------------- | --------------------------------------------------------------------- |
| "That sign-in expired or was already used"            | Start the sign-in again; each one is valid for 10 minutes, once       |
| "The sign-in was cancelled at the provider"           | Nothing was saved; try again and approve access                       |
| "That sign-in server isn't listed by the tool source" | The server's metadata names a different sign-in server; check the URL |
| "You've hit the limit for sign-ins"                   | Sign-in starts are limited to 10 per hour                             |
