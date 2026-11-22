# GitHub issue-draft tool contract (013 US4)

All calls go through `openSourceClient()` and `callToolWithTimeout()` (`maxRetries: 0`).

## Recognition (Q12)

A `tool_sources` row is a GitHub issue writer when its discovered tools include a create-issue tool (name match on a documented allow-list such as `create_issue`, `open_issue`, or the GitHub MCP equivalent current at implementation time — **not** by server URL). Read-only GitHub sources are listed as unable to create, with a reason.

The source must belong to `(ownerId, personaId)`, be `enabled`, not `drifted`, and have the write tool at `permission !== "off"` (`Needs approval` only).

## At-most-once create

1. `prepareSkillIssue` writes exact title + sanitized body + SHA-256 (`prepared`).
2. `confirmSkillIssue` claims `prepared → creating` once, re-hashes the body, and calls the create-issue tool once.
3. Extract and store a validated `https://` issue URL.
4. Never retry automatically; never place a GitHub token in the sandbox.

`tests/fake-mcp/server.ts` gains `FAKE_MCP_GITHUB_ISSUES=1` exposing a create-issue tool and recording calls.
