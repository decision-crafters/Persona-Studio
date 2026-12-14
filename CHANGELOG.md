# Changelog

All notable changes to Persona Studio are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims to follow
[Semantic Versioning](https://semver.org/). No version has been released yet.

## [Unreleased]

Planned as v0.1.0, the first release (roadmap stages R0–R6, R11 and R12). Draft notes:
[docs/release-notes/v0.1.0-draft.md](docs/release-notes/v0.1.0-draft.md).

### Added

- Account recovery (019): `pnpm owner:reset-password` sets a new owner password from a
  terminal and signs out every session. In Settings → Account the owner can change the
  password; the other sessions are signed out and this one stays. On an https site with
  Resend set up (on Vercel, the production deployment only), the owner can also reset it
  by email from the sign-in page: the link works once, for 30 minutes; the reset signs out
  every session and sends a notice (one attempt, so it may not arrive). Email is off
  without a key, on http, and on Vercel previews (#27, #29, #30, #35, #36, #38, #40,
  #145–#149).
- Rooms: replies can take up what was said, with the author's correction, per room, on
  for new rooms; the room suggests Discuss after separate answers (021; #25).
- Foundation: owner sign-in (Better Auth, single owner), owner-scoped data, schema and
  studio UI (R0; #1–#4).
- Personas with knowledge from uploads and URLs, and answers that cite their passages (R1).
- Conversations you can return to by address; citations survive source changes (R2; #4).
- Token usage shown under each reply (#6).
- Live MCP read tools with an approval card for every call and at-most-once execution
  (R3; #8–#11).
- Private memory: personas propose, you accept, edit or delete (R4; #13–#15, #18, #19).
- Spec 009 security hardening: redacting logger, outbound requests pinned to checked
  addresses, upload checks and limits, per-owner rate limits, owner-only access sweep,
  real deletion, encryption key rotation, planted-instruction defences, secrets scan,
  licence check, dependency audit, release inventory and `SECURITY.md` (#20–#25, #27–#30).
- Write tools behind approval cards; write and unknown tools are flagged (R11; #31).
- OAuth sign-in for MCP tool sources (spec 010): PKCE, single-flight token renewal,
  sign-out with revocation, owner-entered OAuth clients (#34–#41).
- Quick create, persona import/export, Versions tab and typed-name delete (R5; #42).
- Settings and model choice: Ollama, AI Gateway and OpenAI-compatible chat endpoints
  (R6 part 1; #43).
- Specs for research runs (007) and book writing (008) (#5).
- Docs: deploy guide, connecting MCP servers, persona file format.

### Changed

- CI moved back to GitHub-hosted runners (`ubuntu-latest`).
- CI moved to a self-hosted runner (#12), then to Blacksmith runners (#16); Neon preview branches are deleted when a PR
  closes (#26).
- An approved tool call on a source that can't connect is marked failed (#37).

### Security

- Password reset by email (019): the token is in the link's fragment, which browsers don't
  send to a server; the reset page takes it out of the address bar and the history entry as
  soon as it loads, and sends it only in the request body, never in a request address, a
  `Referer` or analytics; the form answers the same
  for every address; per-visitor and studio-wide limits, kept off the database lock by a
  check before it and a 2-second lock timeout (threat rows AC1–AC10).
- See `SECURITY.md` for the private reporting route.
