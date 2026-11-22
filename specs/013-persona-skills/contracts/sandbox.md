# Sandbox driver contract (013 US3)

Interface `SkillSandboxDriver` in `lib/server/skills/sandbox/driver.ts`:

```ts
export type SkillSandboxCreateInput = {
  timeoutMs: number;
  networkMode: "deny_all" | "allow_list";
  allowedHosts: string[];
  /** Pinned skill archive bytes or Blob path already validated. */
  skillArchive: { blobPath: string; sha256: string };
  /** Optional owner-approved input files (already size-checked). */
  inputs?: { filename: string; blobPath: string }[];
};

export type SkillSandboxRunResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
  files: {
    filename: string;
    bytes: Uint8Array;
    mimeType: string;
    sha256: string;
  }[];
  image?: string;
  arch?: string;
  sandboxId?: string;
};

export interface SkillSandboxDriver {
  runCommand(
    input: SkillSandboxCreateInput & { command: string; args: string[] },
  ): Promise<SkillSandboxRunResult>;
}
```

## Vercel driver (Q18 recommended default)

`HostedSkillSandboxDriver` uses `@vercel/sandbox`:

- `Sandbox.create({ timeout: timeoutMs, networkPolicy: networkMode === "deny_all" ? "deny-all" : { allow: allowedHosts }, persistent: false, /* image / vcpus as planned */ })`
- Upload the skill archive and inputs; `runCommand`; download produced files from a declared output directory; `stop()` in `finally`.
- Deployment credentials stay in the host process. `env` passed to the sandbox is empty or a fixed non-secret allow-list (`LANG`, `HOME` path inside the VM).
- New npm dependency: `@vercel/sandbox` — **owner install approval required** before adding it to `package.json`.

## Fake driver (tests)

`FAKE_SKILL_SANDBOX=1` (or the test provider) records commands, returns fixture stdout/files, and never opens a network socket. Used by unit, PGlite integration, and Playwright e2e.

## Invariants (enforced in tests)

1. `stop()` is called once even when `runCommand` throws or times out.
2. Host environment keys (`APP_ENCRYPTION_KEY`, model keys, OAuth tokens) are not present in the sandbox `env`.
3. With `deny_all`, the fake (and live L-checks) prove no egress.
4. Only one command per `run_skill_command` invocation; no shell that the product cannot show on the approval card.
