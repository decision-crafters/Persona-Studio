/**
 * Type-only contract for 013 (client-safe DTOs). Copied into lib/skills/types.ts
 * during implementation. Nothing here carries tokens, credentials, or raw Blob keys.
 */

export type SkillSourceKind = "github" | "zip";
export type SkillNetworkMode = "deny_all" | "allow_list";
export type SkillRunStatus =
  "queued" | "running" | "complete" | "failed" | "stopped";
export type SkillProposalKind = "install" | "code_run" | "issue";
export type SkillProposalStatus = "proposed" | "approved" | "declined";
export type SkillIssueFault = "skill" | "runner" | "unclear";

export type SkillSummaryDTO = {
  id: string;
  name: string;
  description: string;
  sourceKind: SkillSourceKind;
  sourceUrl?: string;
  currentPin: string;
  license?: string;
  hasScripts: boolean;
  enabledPersonaCount: number;
  createdAt: string;
  updatedAt: string;
};

export type SkillVersionDTO = {
  id: string;
  pin: string;
  sha256: string;
  gitSha?: string;
  license?: string;
  hasScripts: boolean;
  declaredHosts: string[];
  fileManifest: { path: string; byteSize: number }[];
  createdAt: string;
};

export type PersonaSkillDTO = {
  skillId: string;
  skillVersionId: string;
  name: string;
  description: string;
  enabled: boolean;
  pin: string;
  hasScripts: boolean;
  firstCodeRunApproved: boolean;
  networkMode: SkillNetworkMode;
  allowedHosts: string[];
};

export type SkillRunDTO = {
  id: string;
  personaId: string;
  skillName: string;
  pin: string;
  status: SkillRunStatus;
  command: string;
  networkMode: SkillNetworkMode;
  timeoutMs: number;
  sandboxImage?: string;
  sandboxArch?: string;
  exitCode?: number;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
  createdAt: string;
};

export type SkillRunOutputDTO = {
  id: string;
  skillRunId: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  artifactId?: string;
  createdAt: string;
};

/** Added to PersonaDataParts in lib/chat/types.ts. Q14 review when wired. */
export type SkillProposalPartData = {
  proposalId: string;
  kind: SkillProposalKind;
  title: string;
  summary?: string;
  skillName?: string;
  pin?: string;
  /** Exact SKILL.md or issue body or command preview. */
  content: string;
  networkMode?: SkillNetworkMode;
  allowedHosts?: string[];
  timeoutMs?: number;
  status: SkillProposalStatus;
};
