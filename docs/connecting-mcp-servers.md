# Connecting MCP servers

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

## Adding any server

1. In the persona editor, open **Tools** and choose **Add server**.
2. Enter a **name** and the server's **URL**, and pick the **transport**: Streamable HTTP
   (most servers) or server-sent events (older servers).
3. If the server takes a token in a header, enter the **header name** (usually
   `Authorization`) and its **value** (usually `Bearer <token>`). The value is stored
   encrypted on your deployment and never shown again. Leave both empty for servers
   that need no token or use an OAuth sign-in.
4. Choose **Add and test**. The app connects, lists the server's tools, and shows
   whether a sign-in is needed (see [OAuth sign-in](#oauth-sign-in)).
5. Turn on only the tools you want, at **Needs approval**. Every call then shows you an
   approval card with the exact request, and runs once, only if you approve.

How tools are labelled:

- **Read**: the server marks the tool read-only and not destructive.
- **Write**: everything else, including tools with no marking. A Write tool can only be
  set to Needs approval or Off.

The labels come from what the server declares, so a server that doesn't mark its tools
shows them all as Write. If a server later changes a tool's description, input or marking, the persona stops
using it, and the Tools tab asks you to review the change before you can turn it on again.

What the app refuses:

- Private and internal addresses (for example `10.x`, `192.168.x`, cloud metadata
  addresses), and redirects. Tool sources must be public `https` URLs.
- On your own machine during development, `http://localhost` sources are accepted
  (`pnpm dev`, or `ALLOW_LOOPBACK_TOOL_SOURCES=1` with `next start`). They're never
  accepted on Vercel production.

## Local (stdio) servers

Many MCP servers run as a local process that talks over standard input and output. The
app can't start processes, so put an HTTP bridge in front of the server. For example,
with [supergateway](https://github.com/supercorp-ai/supergateway):

```bash
npx -y supergateway \
  --stdio "npx -y @modelcontextprotocol/server-filesystem ./my-folder" \
  --outputTransport streamableHttp \
  --port 8000 \
  --apiKey "$BRIDGE_KEY"
```

This serves the server at `http://localhost:8000/mcp` and requires the key on every
request. Then:

- **During development:** add `http://localhost:8000/mcp` with the header
  `Authorization` = `Bearer <your bridge key>`.
- **On a deployment:** the bridge must be reachable at a public `https` address, for
  example through a tunnel you control. Keep `--apiKey` set: anyone who finds the
  address could otherwise use the server. Prefer read-only servers, and stop the bridge
  when you're done.

## Walkthroughs for popular servers

Each walkthrough starts read-only. They were checked against the vendor's documentation
on 2026-11-10; vendors change their setups, so follow their current page if it differs.
Notion and Google Drive have been tested end to end with Persona Studio so far. Tavily and
Firecrawl connect and list their tools (2026-11-19); their use in research runs is still
being checked.

| Server       | URL                                          | Signs in with                          | Tested with Persona Studio |
| ------------ | -------------------------------------------- | -------------------------------------- | -------------------------- |
| GitHub       | `https://api.githubcopilot.com/mcp/readonly` | A header token (personal access token) | Not yet                    |
| Notion       | `https://mcp.notion.com/mcp`                 | OAuth sign-in (automatic)              | Yes, 2026-11-08            |
| Google Drive | `https://drivemcp.googleapis.com/mcp/v1`     | OAuth sign-in (registered app)         | Yes, 2026-11-19            |
| Tavily       | `https://mcp.tavily.com/mcp/`                | A header token (API key)               | Connected, 2026-11-19      |
| Firecrawl    | `https://mcp.firecrawl.dev/v2/mcp`           | A header token (API key)               | Connected, 2026-11-19      |

### GitHub

GitHub's remote server accepts a personal access token. Its `/readonly` address exposes
only read tools.

1. On GitHub, create a **fine-grained personal access token** limited to the
   repositories the persona should see, with read-only permissions (for example
   Contents: read, Issues: read, Pull requests: read).
2. Add a server with the URL `https://api.githubcopilot.com/mcp/readonly`, the header
   `Authorization` and the value `Bearer <your token>`.
3. To narrow it further, use one toolset in the path, for example
   `https://api.githubcopilot.com/mcp/x/issues/readonly`.

Docs: [Set up the GitHub MCP server](https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp/set-up-the-github-mcp-server),
[remote server options](https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md).

### Notion

Notion's hosted server uses an OAuth sign-in with automatic registration, so there's
nothing to set up in Notion first.

1. Add a server with the URL `https://mcp.notion.com/mcp` and no header.
2. Choose **Sign in with mcp.notion.com**, then pick the workspace and pages to share on
   Notion's page. Share as little as the persona needs.
3. Turn on read tools such as `notion-search` and `notion-fetch` at Needs approval. Leave
   the write tools (create, update, move, delete) Off.

On signing out, the app asks Notion to revoke access and deletes its tokens. Notion may
still list the connection afterwards; remove it under **Settings → Connections** in
Notion if you want it gone there too.

### Google Drive

Google's Drive server is in Google's Workspace Developer Preview and needs an OAuth app
you register yourself. These steps were walked through in the Google Cloud console in
November 2026. Persona Studio stores the client ID and secret encrypted with the tool
source. They never go in `.env` or in the repo.

1. **Project.** Create a Google Cloud project for this, kept apart from your other
   projects (for example one for testing and one for real use).
2. **APIs.** In that project, enable the **Google Drive API** and the **Google Drive MCP
   API** (APIs & Services → Library). If the Drive MCP API isn't offered, join the
   Google Workspace Developer Preview Program first.
3. **Consent screen** (Google Auth Platform → Get started):
   - App name: anything your users will recognize. Support and contact email: your own.
   - **Audience: Internal** if your account is in a Google Workspace organization. Only
     people in your organization can sign in, and Google doesn't need to verify the app,
     even for the restricted Drive scope below. Personal Google accounts must choose
     External, keep the app in Testing, and add themselves as a test user.
4. **Data access** (Google Auth Platform → Data Access → Add or remove scopes → Manually
   add scopes):
   - `https://www.googleapis.com/auth/drive.file`: create files (needed for creating
     Drive documents later);
   - `https://www.googleapis.com/auth/drive.readonly`: read any file you can see.
     Google lists it as **restricted**. That's fine for your own Internal or Testing app;
     a public app would need Google's verification.

   Save the changes.

5. **OAuth client** (Google Auth Platform → Clients → Create client):
   - type **Web application**;
   - authorized redirect URI: the callback address the Tools tab shows. That's your app's
     address followed by `/api/tools/oauth/callback`, for example
     `http://localhost:3000/api/tools/oauth/callback` when running `pnpm dev`. Add one
     URI per deployment you'll sign in from;
   - tick **Use this client for an AI-powered agent**.

   Press Create, then copy the client ID and secret yourself (or download the JSON). Google
   says new settings can take from 5 minutes to a few hours to work.

6. **In Persona Studio,** add a server with the URL `https://drivemcp.googleapis.com/mcp/v1`.
   When the Tools tab asks for a client, enter the client ID and secret, then **Save and
   sign in** with the Google account (see
   [Providers that need a registered app](#providers-that-need-a-registered-app)). Or set
   the client once for the whole deployment, so no persona ever asks for it (see
   [A deployment-wide app](#a-deployment-wide-app)).
7. Turn on the read tools Drive knowledge uses: `search_files`, `get_file_metadata`,
   `read_file_content` and `list_recent_files`, at Needs approval. Leave `copy_file` Off,
   and `create_file` Off unless you want to save documents to Drive (below).

**Drive files as knowledge** (spec 006). With the read tools on, the persona's
**Knowledge** tab offers **Add from Google Drive**:

- Pick files, or a folder. A folder shows a preview first (files to add, files skipped and
  why) and is refused over 200 supported files. Nothing is added until you confirm.
- Google Docs, PDFs, `.txt` and `.md` files are supported; Sheets and other types show as
  "Not supported yet". Saving a reply as a spreadsheet isn't offered yet either.
- Answers cite Drive files like any source, with **Open in Google Drive**.
- **Check now**, or the daily check (in the existing tick, no extra setup), picks up edits
  as new versions and removes a file that's deleted, moved to the trash or no longer
  shared, with a reason. An
  expired sign-in pauses checks and removes nothing; sign in again from the Tools tab.
- New files that appear later in a selected folder wait under **pending additions** until
  you confirm or decline them.

Indexing only reads; it never writes to Drive.

**Saving documents to Drive.** To let the owner create new Drive documents, set
`create_file` to Needs approval. Then:

- **Save to Drive** on a reply, or **New Drive document** in the Knowledge tab, shows the
  name, folder and full content, Sources section included, before anything is created. One
  confirm creates one new file; nothing existing is changed.
- A persona can **propose** a document as a card in chat (`propose_drive_document`).
  Nothing is saved unless you approve the card and confirm in the save dialog, where you
  choose the name and folder.

The persona could also call the raw `create_file` tool, with an approval card for each
call. Prefer the proposal and Save to Drive, which show the whole document and add its
Sources; keeping `create_file` at Needs approval is what turns them on.

Use only test files in a test Drive until you've checked the setup.

Docs: [Configure the Drive MCP server](https://developers.google.com/workspace/drive/api/guides/configure-mcp-server).

### Tavily

Tavily's remote server provides web search and page extraction with an API key. It is the
default search service for research runs.

1. Create an API key in your Tavily account.
2. Add a server with the URL `https://mcp.tavily.com/mcp/`, the header `Authorization`
   and the value `Bearer <your API key>`. Don't put the key in the URL: a URL can end up
   in logs, while the header value is stored encrypted.
3. The server lists `tavily_search`, `tavily_extract`, `tavily_crawl`, `tavily_map` and
   `tavily_research`, all marked read-only (Read). Turn on `tavily_search` (and
   `tavily_extract` if you want it in chat) at Needs approval.

Docs: [tavily-mcp](https://github.com/tavily-ai/tavily-mcp).

### Firecrawl

Firecrawl's remote server provides web search and page scraping with an API key. Research
runs can use it instead of Tavily.

1. Create an API key in your Firecrawl account.
2. Add a server with the URL `https://mcp.firecrawl.dev/v2/mcp`, the header
   `Authorization` and the value `Bearer <your API key>`. As with Tavily, keep the key out
   of the URL.
3. The server lists `firecrawl_search`, `firecrawl_scrape` and `firecrawl_parse`, all
   marked read-only (Read). Turn on `firecrawl_search` (and `firecrawl_scrape` if you want
   it in chat) at Needs approval.

Docs: [firecrawl-mcp-server](https://github.com/firecrawl/firecrawl-mcp-server).

### Using a search service for research

A persona's Research page offers its web search tools first (`tavily_search`,
`firecrawl_search`) and picks one by default; other search tools such as Drive's
`search_files` come after, and tools that can't search aren't offered. The search tool must
be turned on. When you start a run you allow it a set number of searches for that run
only; the tool's saved setting doesn't change. The run reads pages itself, so you don't
need to turn on `tavily_extract` or `firecrawl_scrape` for research.

## OAuth sign-in

1. In the persona editor, open **Tools** and choose **Add server**. Enter a name and the
   server's URL, then **Add and test**.
2. If the server needs a sign-in, the Tools tab says so. Choose **Sign in with
   {provider}**.
   - If the server offers more than one kind of access (scope), the Tools tab lists them
     first. The narrowest are ticked: a broad scope is left unticked when a narrower
     variant of it is offered (Google Drive: `drive.readonly` and `drive.file` are
     ticked, full `drive` is not). Choose only what the persona needs, then **Continue
     to sign in**.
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

### A deployment-wide app

Instead of entering the client in the Tools tab, the person who deploys can set it once in
the deployment's environment. "Sign in with …" then goes straight to the provider's
consent page, for every persona, with no client form:

| Variable                   | Value                                                                 |
| -------------------------- | --------------------------------------------------------------------- |
| `TOOL_OAUTH_CLIENT_ISSUER` | The sign-in server's issuer, for Google `https://accounts.google.com` |
| `TOOL_OAUTH_CLIENT_ID`     | The client ID registered with this deployment's callback address      |
| `TOOL_OAUTH_CLIENT_SECRET` | Its secret (leave unset if the provider gave none)                    |

How it works:

- It applies to one sign-in server only: the one named by `TOOL_OAUTH_CLIENT_ISSUER`, and
  only when an MCP server you added lists that issuer as its sign-in server. Every other
  server still registers itself or asks for a client.
- On the next sign-in, the deployment's client replaces any client stored for that issuer
  (one entered by hand, or an older value of the variables). Existing sign-ins keep working
  until they need to sign in again.
- The secret is copied into the database encrypted, like one entered in the Tools tab, and
  is never shown or logged. The values live only in your deployment's settings, never in
  the repository; on Vercel, add them under Settings → Environment Variables (Production),
  then redeploy.
- Register the client with your stable production callback address. Preview deployments
  have different addresses, so they fall back to asking for a client.

Each owner still signs in with their own account and consents on the provider's page;
the deployment's app only identifies Persona Studio to the provider.

### Troubleshooting

| You see                                               | What to do                                                            |
| ----------------------------------------------------- | --------------------------------------------------------------------- |
| "That sign-in expired or was already used"            | Start the sign-in again; each one is valid for 10 minutes, once       |
| "The sign-in was cancelled at the provider"           | Nothing was saved; try again and approve access                       |
| "That sign-in server isn't listed by the tool source" | The server's metadata names a different sign-in server; check the URL |
| "You've hit the limit for sign-ins"                   | Sign-in starts are limited to 10 per hour                             |
