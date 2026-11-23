/**
 * Contracts for 014 persona-generator drafts, proposals, and workshop votes.
 * Copied into lib/ at implementation (see tasks.md). Not imported by app code
 * from this folder.
 */

export type WorkshopRole = "builder" | "spark" | "ground" | "continuity";

export type PersonaProposalStatus = "proposed" | "approved" | "declined";

export type WorkshopVoteDecision = "accept" | "request_changes";

/** Structured fields a draft may set. Limits match docs/persona-format.md. */
export type PersonaDraftFields = {
  name: string;
  identity?: string;
  backstory?: string;
  values?: string[];
  voiceGuide?: string;
  warmth?: number;
  directness?: number;
  boundaries?: string[];
  accent?: string;
  avatarPreset?: number;
};

export type PersonaDraftKnowledgeFile = {
  filename: string;
  content: string;
  mime: "text/markdown" | "text/plain";
};

export type PersonaDraft = {
  format: "persona-studio.persona";
  formatVersion: 1;
  persona: PersonaDraftFields;
  knowledgeFiles?: PersonaDraftKnowledgeFile[];
};

export type UnsupportedField = { field: string; reason: string };

export type PersonaDraftValidation = {
  ok: boolean;
  unsupported: UnsupportedField[];
  /** True only when the parse succeeded and unsupported is empty. */
  valid: boolean;
};

export type WorkshopDisagreement = {
  personaId: string;
  decision: WorkshopVoteDecision;
  reason: string;
};

export type PersonaProposalDTO = {
  id: string;
  status: PersonaProposalStatus;
  isValid: boolean;
  unsupported: UnsupportedField[];
  disagreements: WorkshopDisagreement[];
  draft: PersonaDraft;
  createdPersonaId?: string;
};

export type WorkshopVoteDTO = {
  personaId: string;
  role?: WorkshopRole;
  decision: WorkshopVoteDecision;
  reason: string;
  draftSha256?: string;
};
