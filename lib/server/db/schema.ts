/**
 * Drizzle schema for phase 1 (specs/001-grounded-persona-chat/data-model.md).
 * Every owned table carries owner_id → user.id ON DELETE CASCADE (FR-029a), and
 * persona children cascade from personas so deletePersona is a hard delete (FR-002).
 */
import type { Move, UptakeNote } from "../../chat/uptake-header";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow();

// --- Better Auth tables (Drizzle adapter field names) ---
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);
export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);
export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * Better Auth rate-limit counters (009 FR-012, threat-model S3). Stored in the database
 * so limits hold across serverless instances.
 */
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// --- Enums ---
export const personaVersionOrigin = pgEnum("persona_version_origin", [
  "create",
  "user_edit",
  "import",
]);
export const knowledgeSourceKind = pgEnum("knowledge_source_kind", [
  "pdf",
  "text",
  "markdown",
  "url",
  // 006: a Google Drive file, indexed from its text (blob_path holds the latest text).
  "drive",
]);
export const knowledgeSourceStatus = pgEnum("knowledge_source_status", [
  "queued",
  "processing",
  "ready",
  "failed",
  "deleted",
]);
export const knowledgeCategory = pgEnum("knowledge_category", [
  "fact",
  "event",
  "preference",
  "discovery",
  "voice",
]);
export const toolTransport = pgEnum("tool_transport", ["http", "sse"]);
export const toolSourceStatus = pgEnum("tool_source_status", [
  "untested",
  "connected",
  "error",
  "drifted",
  /** 010: the server needs an OAuth sign-in (research R12). */
  "needs_sign_in",
]);
/** 010 FR-001a: each tool source uses exactly one way to authenticate. */
export const toolAuthMethod = pgEnum("tool_auth_method", [
  "none",
  "header",
  "oauth",
]);
export const oauthRegistration = pgEnum("oauth_registration", [
  "dynamic",
  "manual",
]);
export const oauthStatus = pgEnum("oauth_status", [
  "not_connected",
  "connected",
  "reconnect_needed",
]);
export const toolKind = pgEnum("tool_kind", ["read", "write", "unknown"]);
export const toolPermission = pgEnum("tool_permission", [
  "auto",
  "approval",
  "off",
]);
export const conversationKind = pgEnum("conversation_kind", ["direct", "room"]);
export const messageRole = pgEnum("message_role", [
  "user",
  "assistant",
  "system",
]);
export const citationKind = pgEnum("citation_kind", ["passage", "tool_result"]);
export const toolCallStatus = pgEnum("tool_call_status", [
  "pending",
  "approved",
  "declined",
  "auto",
  "running",
  "completed",
  "failed",
]);
export const memoryScope = pgEnum("memory_scope", ["private"]);
export const memoryStatus = pgEnum("memory_status", [
  "proposed",
  "accepted",
  "rejected",
  "deleted",
]);
// --- 012 scheduled runs ---
export const scheduleTargetKind = pgEnum("schedule_target_kind", [
  "persona",
  "room",
]);
export const scheduleMode = pgEnum("schedule_mode", ["recurring", "goal"]);
export const schedulePausedReason = pgEnum("schedule_paused_reason", [
  "failures",
  /** 003: a room schedule whose room was deleted. */
  "target_missing",
  /** 003: a room schedule came due while Rooms was off. */
  "rooms_off",
]);
export const scheduleGoalOutcome = pgEnum("schedule_goal_outcome", [
  "met",
  "max_runs",
  "ended",
]);
export const scheduleDeliveryContent = pgEnum("schedule_delivery_content", [
  "link",
  "summary",
]);
export const scheduledRunStatus = pgEnum("scheduled_run_status", [
  "queued",
  "running",
  "awaiting_approval",
  "completed",
  "failed",
  "skipped",
  "expired",
  "cancelled",
]);
export const scheduledRunReason = pgEnum("scheduled_run_reason", [
  "missed",
  "previous_active",
  "daily_limit",
  "rate_limited",
  "did_not_finish",
  "needs_sign_in",
  "provider_not_configured",
  "model_error",
  "deadline_passed",
  "schedule_deleted",
  /** 003: the target room already had an active run or round. */
  "room_busy",
  /** 003: a scheduled room run that the owner stopped, Rooms turned off, or too few members. */
  "stopped",
  "rooms_off",
  "too_few_members",
]);
export const scheduledRunDelivery = pgEnum("scheduled_run_delivery", [
  "none",
  "pending",
  "sent",
  "failed",
]);
export const toolCallDecidedBy = pgEnum("tool_call_decided_by", [
  "owner",
  "schedule",
  /** 022: a room's confirmed read tool, in a covered round (FR-009). */
  "room",
  /** 027: a session read grant the owner made on a card (FR-013). */
  "session",
]);
/** 027: why a session ended (data-model.md). */
export const grantSessionEnd = pgEnum("grant_session_end", [
  "idle",
  "owner",
  "run_ended",
]);
/** 027: why a grant stopped before its session ended. */
export const sessionGrantStop = pgEnum("session_grant_stop", ["owner", "left"]);
export const scheduleProposalAction = pgEnum("schedule_proposal_action", [
  "create",
  "update",
]);
export const scheduleProposalStatus = pgEnum("schedule_proposal_status", [
  "proposed",
  "accepted",
  "rejected",
]);

const ownerId = () =>
  text("owner_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const personaId = () =>
  text("persona_id")
    .notNull()
    .references(() => personas.id, { onDelete: "cascade" });

// --- Deployment & settings ---
export const deployment = pgTable(
  "deployment",
  {
    id: text("id").primaryKey().default("singleton"),
    ownerId: text("owner_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [check("deployment_singleton", sql`${t.id} = 'singleton'`)],
);
export const workspaceSettings = pgTable("workspace_settings", {
  ownerId: text("owner_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /**
   * The owner's chosen default chat model ("provider:model"), or null to use the
   * deployment's default (OLLAMA_MODEL). R6 T105.
   */
  defaultChatModel: text("default_chat_model"),
  features: jsonb("features")
    // 016: `demo` (the public Try it sandbox) is absent until first set, which means off.
    .$type<{ rooms: boolean; evolution: boolean; demo?: boolean }>()
    .notNull()
    .default({ rooms: false, evolution: false }),
  updatedAt: updatedAt(),
});

// --- Personas ---
export type AvatarJson =
  { kind: "preset"; index: number } | { kind: "image"; blobPath: string };
export const personas = pgTable(
  "personas",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    identity: text("identity").notNull().default(""),
    backstory: text("backstory").notNull().default(""),
    values: text("values")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    voiceGuide: text("voice_guide").notNull().default(""),
    warmth: smallint("warmth").notNull().default(75),
    directness: smallint("directness").notNull().default(60),
    avatar: jsonb("avatar").$type<AvatarJson>().notNull(),
    accent: text("accent").notNull(),
    boundaries: text("boundaries")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    chatModel: text("chat_model"),
    currentVersion: integer("current_version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("personas_owner_slug_uq").on(t.ownerId, t.slug),
    check(
      "personas_name_len",
      sql`char_length(btrim(${t.name})) between 1 and 80`,
    ),
    check("personas_identity_len", sql`char_length(${t.identity}) <= 140`),
    check("personas_backstory_len", sql`char_length(${t.backstory}) <= 4000`),
    check("personas_voice_len", sql`char_length(${t.voiceGuide}) <= 2000`),
    check(
      "personas_values_len",
      sql`coalesce(array_length(${t.values}, 1), 0) <= 12`,
    ),
    check("personas_warmth_range", sql`${t.warmth} between 0 and 100`),
    check("personas_directness_range", sql`${t.directness} between 0 and 100`),
    check("personas_accent_hex", sql`${t.accent} ~ '^#[0-9a-fA-F]{6}$'`),
    check("personas_version_min", sql`${t.currentVersion} >= 1`),
  ],
);
export type PersonaIdentitySnapshot = {
  name: string;
  identity: string;
  backstory: string;
  values: string[];
  voiceGuide: string;
  warmth: number;
  directness: number;
  boundaries: string[];
};
export const personaVersions = pgTable(
  "persona_versions",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    version: integer("version").notNull(),
    snapshot: jsonb("snapshot").$type<PersonaIdentitySnapshot>().notNull(),
    origin: personaVersionOrigin("origin").notNull(),
    parentVersionId: text("parent_version_id"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("persona_versions_uq").on(t.personaId, t.version),
    index("persona_versions_owner_idx").on(t.ownerId, t.personaId),
  ],
);

// --- Knowledge ---
export const knowledgeSources = pgTable(
  "knowledge_sources",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    kind: knowledgeSourceKind("kind").notNull(),
    title: text("title").notNull(),
    blobPath: text("blob_path"),
    url: text("url"),
    byteSize: integer("byte_size"),
    status: knowledgeSourceStatus("status").notNull().default("queued"),
    error: text("error"),
    version: integer("version").notNull().default(1),
    passageCount: integer("passage_count").notNull().default(0),
    lastFetchedAt: ts("last_fetched_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("knowledge_sources_owner_idx").on(t.ownerId, t.personaId),
    check(
      "knowledge_sources_origin",
      sql`(${t.kind} = 'url' and ${t.url} is not null and ${t.blobPath} is null) or (${t.kind} <> 'url' and ${t.blobPath} is not null and ${t.url} is null)`,
    ),
  ],
);
export const knowledgeSourceVersions = pgTable(
  "knowledge_source_versions",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    sourceId: text("source_id")
      .notNull()
      .references(() => knowledgeSources.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    originalBlobPath: text("original_blob_path"),
    snapshotBlobPath: text("snapshot_blob_path").notNull(),
    snapshotBytes: integer("snapshot_bytes").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("knowledge_source_versions_uq").on(t.sourceId, t.version),
    index("knowledge_source_versions_owner_idx").on(t.ownerId, t.personaId),
  ],
);
export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    sourceId: text("source_id")
      .notNull()
      .references(() => knowledgeSources.id, { onDelete: "cascade" }),
    sourceVersion: integer("source_version").notNull(),
    ordinal: integer("ordinal").notNull(),
    text: text("text").notNull(),
    location: text("location").notNull(),
    page: integer("page"),
    headingPath: text("heading_path").array(),
    charStart: integer("char_start").notNull(),
    charEnd: integer("char_end").notNull(),
    category: knowledgeCategory("category"),
    evidenceLevel: smallint("evidence_level"),
    tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('english', "text")`),
    embedding: vector("embedding", { dimensions: 1536 }),
    embeddingModel: text("embedding_model"),
    createdAt: createdAt(),
  },
  (t) => [
    index("knowledge_chunks_owner_idx").on(t.ownerId, t.personaId),
    index("knowledge_chunks_source_idx").on(t.sourceId, t.sourceVersion),
    index("knowledge_chunks_tsv_idx").using("gin", t.tsv),
    index("knowledge_chunks_embedding_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
    check(
      "knowledge_chunks_evidence",
      sql`${t.evidenceLevel} is null or ${t.evidenceLevel} between 1 and 4`,
    ),
  ],
);

// --- Tools ---
export const toolSources = pgTable(
  "tool_sources",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    name: text("name").notNull(),
    url: text("url").notNull(),
    transport: toolTransport("transport").notNull().default("http"),
    authHeaderName: text("auth_header_name"),
    /** AES-256-GCM ciphertext. Never select into client payloads (FR-025). */
    authHeaderCiphertext: bytea("auth_header_ciphertext"),
    /** 010 FR-001a: header token or OAuth sign-in, never both. */
    authMethod: toolAuthMethod("auth_method").notNull().default("none"),
    /** 010 FR-018: the shared sign-in this source uses (auth_method = 'oauth'). */
    oauthConnectionId: text("oauth_connection_id").references(
      () => oauthConnections.id,
      { onDelete: "set null" },
    ),
    status: toolSourceStatus("status").notNull().default("untested"),
    lastError: text("last_error"),
    lastCheckedAt: ts("last_checked_at"),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("tool_sources_owner_idx").on(t.ownerId, t.personaId),
    index("tool_sources_oauth_idx").on(t.ownerId, t.oauthConnectionId),
    check(
      "tool_sources_one_auth_method",
      sql`(${t.authMethod} = 'header' and ${t.oauthConnectionId} is null)
        or (${t.authMethod} = 'oauth' and ${t.authHeaderCiphertext} is null and ${t.authHeaderName} is null)
        or (${t.authMethod} = 'none' and ${t.authHeaderCiphertext} is null and ${t.oauthConnectionId} is null)`,
    ),
  ],
);
export const tools = pgTable(
  "tools",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    toolSourceId: text("tool_source_id")
      .notNull()
      .references(() => toolSources.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    annotations: jsonb("annotations")
      .$type<{ readOnlyHint?: boolean; destructiveHint?: boolean }>()
      .notNull()
      .default({}),
    kind: toolKind("kind").notNull().default("unknown"),
    permission: toolPermission("permission").notNull().default("off"),
    fingerprint: text("fingerprint"),
    drifted: boolean("drifted").notNull().default(false),
  },
  (t) => [
    uniqueIndex("tools_source_name_uq").on(t.toolSourceId, t.name),
    index("tools_owner_idx").on(t.ownerId, t.toolSourceId),
    check(
      "tools_auto_read_only",
      sql`${t.permission} <> 'auto' or ${t.kind} = 'read'`,
    ),
  ],
);

// --- Conversations ---
export const conversations = pgTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    /** The persona of a direct conversation; null for a room (002 data-model.md). */
    personaId: text("persona_id").references(() => personas.id, {
      onDelete: "cascade",
    }),
    kind: conversationKind("kind").notNull().default("direct"),
    /** The room of a room conversation (one per room). */
    roomId: text("room_id").references(() => rooms.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("New conversation"),
    lastMessageAt: ts("last_message_at").notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    index("conversations_owner_idx").on(
      t.ownerId,
      t.personaId,
      t.lastMessageAt,
    ),
    check(
      "conversations_direct_has_persona",
      sql`(${t.kind} = 'direct') = (${t.personaId} IS NOT NULL)`,
    ),
    // `::text`: a new enum value can't be used in the transaction that adds it.
    check(
      "conversations_room_has_room",
      sql`(${t.kind}::text = 'room') = (${t.roomId} IS NOT NULL)`,
    ),
    uniqueIndex("conversations_room_uq")
      .on(t.roomId)
      .where(sql`${t.roomId} IS NOT NULL`),
  ],
);

// --- Rooms (002 data-model.md) ---
export const roomRoundStyle = pgEnum("room_round_style", [
  "independent",
  "in_turn",
]);
export const roomRoundKind = pgEnum("room_round_kind", ["message", "discuss"]);
export const roomRoundStatus = pgEnum("room_round_status", [
  "running",
  "complete",
  "stopped",
]);
export const roomOutcomeStatus = pgEnum("room_outcome_status", [
  "draft",
  "accepted",
  "discarded",
]);
export const roomAgreement = pgEnum("room_agreement", [
  "agree",
  "disagree",
  "unclear",
]);

export const rooms = pgTable(
  "rooms",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    name: text("name").notNull(),
    roundStyle: roomRoundStyle("round_style").notNull().default("independent"),
    facilitatorPersonaId: text("facilitator_persona_id").references(
      () => personas.id,
      { onDelete: "set null" },
    ),
    /** 021: replies take up what was said. Each round copies it when it starts. */
    uptake: boolean("uptake").notNull().default(false),
    /** The running round, if any: one at a time (FR-008), set and cleared conditionally. */
    activeRoundId: text("active_round_id"),
    /** 003: the room's active run, if any; set and cleared conditionally (FR-003). */
    activeRunId: text("active_run_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    lastActivityAt: ts("last_activity_at").notNull().defaultNow(),
  },
  (t) => [
    index("rooms_owner_activity_idx").on(t.ownerId, t.lastActivityAt),
    check("rooms_name_len", sql`char_length(${t.name}) BETWEEN 1 AND 80`),
  ],
);

export const roomMembers = pgTable(
  "room_members",
  {
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    personaId: personaId(),
    ownerId: ownerId(),
    /** Member order, 0-based. */
    position: integer("position").notNull(),
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.roomId, t.personaId] }),
    uniqueIndex("room_members_position_uq").on(t.roomId, t.position),
    index("room_members_owner_idx").on(t.ownerId, t.personaId),
  ],
);

export const roomRounds = pgTable(
  "room_rounds",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    kind: roomRoundKind("kind").notNull(),
    style: roomRoundStyle("style").notNull(),
    ownerMessageId: text("owner_message_id"),
    /** The round's speakers in order, fixed at start (`rooms/speakers.ts`). */
    speakers: jsonb("speakers")
      .$type<{ personaId: string; turn: "open" | "reply" | "close" }[]>()
      .notNull(),
    /** Speaker slots already claimed ("<index>"): each turn runs once (RM5). */
    claimed: jsonb("claimed")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** The persona ids the owner named (empty: everyone). */
    addressed: jsonb("addressed")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** 021: the room's setting when the round started; turns read only this (D8). */
    uptake: boolean("uptake").notNull().default(false),
    status: roomRoundStatus("status").notNull().default("running"),
    /** 003: the run this round belongs to (null for an owner's round), and its position. */
    runId: text("run_id").references(() => runs.id, { onDelete: "set null" }),
    runPosition: integer("run_position"),
    createdAt: createdAt(),
    /** #77: when its latest turn started (or resumed); the round, until one does. */
    turnAt: ts("turn_at").notNull().defaultNow(),
    finishedAt: ts("finished_at"),
  },
  (t) => [
    index("room_rounds_room_idx").on(t.roomId, t.createdAt),
    index("room_rounds_run_idx").on(t.runId),
  ],
);

export type RoomPosition = {
  personaId: string;
  name: string;
  position: string;
};

export const roomOutcomes = pgTable(
  "room_outcomes",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    status: roomOutcomeStatus("status").notNull().default("draft"),
    revision: integer("revision"),
    draftedByPersonaId: text("drafted_by_persona_id").references(
      () => personas.id,
      { onDelete: "set null" },
    ),
    summary: text("summary").notNull(),
    positions: jsonb("positions").$type<RoomPosition[]>().notNull(),
    agreement: roomAgreement("agreement").notNull(),
    holdReason: text("hold_reason"),
    judgedFrom: jsonb("judged_from").$type<string[]>().notNull(),
    citedMessageIds: jsonb("cited_message_ids").$type<string[]>().notNull(),
    resolutionNote: text("resolution_note"),
    edited: boolean("edited").notNull().default(false),
    createdAt: createdAt(),
    acceptedAt: ts("accepted_at"),
  },
  (t) => [
    uniqueIndex("room_outcomes_revision_uq").on(t.roomId, t.revision),
    check(
      "room_outcomes_summary_len",
      sql`char_length(${t.summary}) BETWEEN 1 AND 4000`,
    ),
    check(
      "room_outcomes_accepted_has_revision",
      sql`(${t.status} = 'accepted') = (${t.revision} IS NOT NULL)`,
    ),
  ],
);

/**
 * 022: a room's switch for read tools without a card (FR-001, FR-012). No row is off. Only
 * the owner's own action writes it. Turning it off keeps the list.
 */
export const roomReadPreapprovals = pgTable("room_read_preapprovals", {
  roomId: text("room_id")
    .primaryKey()
    .references(() => rooms.id, { onDelete: "cascade" }),
  ownerId: ownerId(),
  enabled: boolean("enabled").notNull().default(false),
  /** When the owner last confirmed the list; null if never. */
  confirmedAt: ts("confirmed_at"),
});

/**
 * 022: the list the owner confirmed, one tool of one member per row, so it is still a
 * per-persona allow-list (constitution IV). Fixed when confirmed: the tool's fingerprint and
 * its server's address then, compared at every call (FR-004). Goes with the member, tool,
 * persona or room (FR-014).
 */
export const roomReadPreapprovalTools = pgTable(
  "room_read_preapproval_tools",
  {
    roomId: text("room_id").notNull(),
    personaId: text("persona_id").notNull(),
    toolId: text("tool_id")
      .notNull()
      .references(() => tools.id, { onDelete: "cascade" }),
    ownerId: ownerId(),
    fingerprint: text("fingerprint").notNull(),
    serverUrl: text("server_url").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.roomId, t.personaId, t.toolId] }),
    foreignKey({
      name: "room_read_preapproval_tools_member_fk",
      columns: [t.roomId, t.personaId],
      foreignColumns: [roomMembers.roomId, roomMembers.personaId],
    }).onDelete("cascade"),
    check(
      "room_read_preapproval_tools_fingerprint",
      sql`${t.fingerprint} <> ''`,
    ),
  ],
);
export type MessageMetadataJson = {
  grounded: boolean;
  invalidMarkers: string[];
  model: string;
  status: "complete" | "stopped" | "failed";
  createdAt: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  trigger?: "schedule";
  /** 002: the room round a message belongs to, and a reply's turn in it. */
  roomRoundId?: string;
  roomTurn?: "open" | "reply" | "close";
  /** #77: the round ended without this speaker's reply; the message is empty. */
  notAnswered?: boolean;
  /** #83: see `PersonaMessageMetadata`. */
  stopReason?: "time_limit" | "disconnected";
  /** 021: see `PersonaMessageMetadata`. */
  uptakeRaw?: string;
  uptakeNotes?: UptakeNote[];
  uptake?: {
    turn: string;
    messageId: string;
    quote: string;
    move: Move;
    restatement: string;
    supported: boolean;
  };
  restatementsShown?: string[];
  corrections?: { messageId: string; text: string }[];
  correctionsUnread?: string[] | "all";
};
export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: messageRole("role").notNull(),
    authorPersonaId: text("author_persona_id"),
    parts: jsonb("parts").$type<unknown[]>().notNull(),
    metadata: jsonb("metadata").$type<MessageMetadataJson>(),
    createdAt: createdAt(),
  },
  (t) => [
    index("messages_conversation_idx").on(t.conversationId, t.createdAt),
    index("messages_owner_idx").on(t.ownerId, t.conversationId),
  ],
);
/**
 * 027: a session that read grants live in (spec, Terms; data-model.md): a chat's or a room's
 * own session, or a room run's (`room_run_id`). Created by the first grant in it; closed
 * lazily by the rules in `lib/server/grants/rules.ts`, never by a timer. `started_at` is the
 * span's actual start, which the copied-passage check reads from.
 */
export const grantSessions = pgTable(
  "grant_sessions",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    roomRunId: text("room_run_id").references(
      (): AnyPgColumn => roomRuns.runId,
      { onDelete: "cascade" },
    ),
    startedAt: ts("started_at").notNull(),
    lastActivityAt: ts("last_activity_at").notNull(),
    endedAt: ts("ended_at"),
    endReason: grantSessionEnd("end_reason"),
  },
  (t) => [
    uniqueIndex("grant_sessions_open_own_uq")
      .on(t.ownerId, t.conversationId)
      .where(sql`${t.endedAt} is null and ${t.roomRunId} is null`),
    // Owner, 2026-12-06: one session per run, ever. End session during a run ends grants for
    // the rest of the run, so its 100-call cap can't start over.
    uniqueIndex("grant_sessions_run_uq")
      .on(t.ownerId, t.roomRunId)
      .where(sql`${t.roomRunId} is not null`),
    check(
      "grant_sessions_end_reason",
      sql`(${t.endedAt} is null) = (${t.endReason} is null)`,
    ),
  ],
);

/**
 * 027: the owner's grant of one tool, for one persona, in one session (FR-003). The
 * allowance is cumulative (25, 75, 100) and counts each grant's card call; the database
 * holds its limits (FR-008). The tool's fingerprint and its server's address when last
 * granted are compared at every call (FR-006).
 */
export const sessionReadGrants = pgTable(
  "session_read_grants",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    sessionId: text("session_id")
      .notNull()
      .references(() => grantSessions.id, { onDelete: "cascade" }),
    personaId: personaId(),
    toolId: text("tool_id")
      .notNull()
      .references(() => tools.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    serverUrl: text("server_url").notNull(),
    grantsMade: smallint("grants_made").notNull(),
    allowance: smallint("allowance").notNull(),
    callsUsed: smallint("calls_used").notNull(),
    stoppedAt: ts("stopped_at"),
    stopReason: sessionGrantStop("stop_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("session_read_grants_uq").on(
      t.ownerId,
      t.sessionId,
      t.personaId,
      t.toolId,
    ),
    check(
      "session_read_grants_steps",
      sql`(${t.grantsMade}, ${t.allowance}) in ((1, 25), (2, 75), (3, 100))`,
    ),
    check(
      "session_read_grants_used",
      sql`${t.callsUsed} between 0 and ${t.allowance}`,
    ),
    check("session_read_grants_fingerprint", sql`${t.fingerprint} <> ''`),
    check(
      "session_read_grants_stop_reason",
      sql`(${t.stoppedAt} is null) = (${t.stopReason} is null)`,
    ),
  ],
);

export const toolCalls = pgTable(
  "tool_calls",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: text("message_id").notNull(),
    personaId: personaId(),
    toolId: text("tool_id").notNull(),
    approvalId: text("approval_id").unique(),
    args: jsonb("args").$type<Record<string, unknown>>().notNull().default({}),
    argsHash: text("args_hash").notNull(),
    status: toolCallStatus("status").notNull(),
    result: jsonb("result"),
    error: text("error"),
    decidedAt: ts("decided_at"),
    startedAt: ts("started_at"),
    finishedAt: ts("finished_at"),
    /** 012 FR-021: who decided the call (the owner, or a schedule's pre-approval). */
    decidedBy: toolCallDecidedBy("decided_by"),
    scheduleId: text("schedule_id").references(
      (): AnyPgColumn => personaSchedules.id,
      { onDelete: "set null" },
    ),
    /** 022: the round a room's automatic call counts in (FR-006, FR-011). */
    roomRoundId: text("room_round_id").references(
      (): AnyPgColumn => roomRounds.id,
      { onDelete: "set null" },
    ),
    /** 027: the session grant a call ran under, or whose card made or raised it (FR-013). */
    sessionGrantId: text("session_grant_id").references(
      (): AnyPgColumn => sessionReadGrants.id,
      { onDelete: "set null" },
    ),
  },
  (t) => [
    index("tool_calls_owner_idx").on(t.ownerId, t.conversationId),
    index("tool_calls_room_round_idx")
      .on(t.roomRoundId)
      .where(sql`${t.roomRoundId} is not null`),
    index("tool_calls_session_grant_idx")
      .on(t.sessionGrantId)
      .where(sql`${t.sessionGrantId} is not null`),
  ],
);
export const citations = pgTable(
  "citations",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    messageId: text("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    n: text("n").notNull(),
    kind: citationKind("kind").notNull(),
    chunkId: text("chunk_id").references(() => knowledgeChunks.id, {
      onDelete: "set null",
    }),
    sourceId: text("source_id").references(() => knowledgeSources.id, {
      onDelete: "set null",
    }),
    sourceVersion: integer("source_version"),
    toolCallId: text("tool_call_id").references(() => toolCalls.id, {
      onDelete: "set null",
    }),
    sourceTitle: text("source_title").notNull(),
    sourceKind: text("source_kind").notNull(),
    location: text("location").notNull(),
    passage: text("passage").notNull(),
    contextBefore: text("context_before"),
    contextAfter: text("context_after"),
  },
  (t) => [
    uniqueIndex("citations_message_n_uq").on(t.messageId, t.n),
    index("citations_owner_idx").on(t.ownerId, t.messageId),
    check(
      "citations_context_len",
      sql`coalesce(char_length(${t.contextBefore}), 0) <= 600 and coalesce(char_length(${t.contextAfter}), 0) <= 600`,
    ),
  ],
);

// --- Memory ---
export const memoryItems = pgTable(
  "memory_items",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    scope: memoryScope("scope").notNull().default("private"),
    roomId: text("room_id"),
    proposedText: text("proposed_text").notNull(),
    text: text("text"),
    status: memoryStatus("status").notNull().default("proposed"),
    originMessageId: text("origin_message_id").references(() => messages.id, {
      onDelete: "set null",
    }),
    decidedAt: ts("decided_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("memory_items_owner_idx").on(t.ownerId, t.personaId, t.status),
    check(
      "memory_items_proposed_len",
      sql`char_length(${t.proposedText}) <= 500`,
    ),
    check(
      "memory_items_decided",
      sql`${t.status} not in ('accepted', 'rejected') or ${t.decidedAt} is not null`,
    ),
    check(
      "memory_items_text_when_accepted",
      sql`${t.status} <> 'accepted' or ${t.text} is not null`,
    ),
  ],
);

// --- 009 security hardening ---

/**
 * Per-owner fixed-window counters for costly actions (009 FR-021, threat-model U4).
 * Shared by every server instance, so limits hold on serverless.
 */
export const rateLimitCounters = pgTable(
  "rate_limit_counters",
  {
    ownerId: ownerId(),
    action: text("action").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.action, t.windowStart] }),
    check(
      "rate_limit_counters_action",
      sql`${t.action} in ('chat_reply', 'tool_execution', 'source_ingest', 'oauth_sign_in', 'scheduled_run', 'schedule_proposal', 'webhook_test', 'drive_check', 'research_run', 'artifact_upload', 'benchmark_run')`,
    ),
    check("rate_limit_counters_count", sql`${t.count} >= 0`),
  ],
);

/**
 * The public demo sandbox's rate-limit counters (016 FR-012, research R7, data-model).
 *
 * No `owner_id`: these belong to the deployment, not to any owner's data, so they are
 * outside the owner-scoped tables and the persona export (analyze U3). `key` is a
 * daily-salted visitor hash (never an IP), `untrusted`, or `all` for the sandbox totals.
 */
export const demoRateCounters = pgTable(
  "demo_rate_counters",
  {
    key: text("key").notNull(),
    action: text("action").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.key, t.action, t.windowStart] }),
    check(
      "demo_rate_counters_key",
      sql`${t.key} ~ '^([0-9a-f]{64}|untrusted|all)$'`,
    ),
    check(
      "demo_rate_counters_action",
      sql`${t.action} in ('demo_message', 'demo_lookup')`,
    ),
    check("demo_rate_counters_count", sql`${t.count} >= 0`),
  ],
);

/**
 * The one usable password reset link (019 FR-004, data-model). A single row, so issuing a
 * link replaces the last. Holds hashes only: of the token, and of the password hash when
 * the link was issued, so any later password change makes the link useless.
 */
export const passwordReset = pgTable(
  "password_reset",
  {
    id: text("id").primaryKey().default("singleton"),
    ownerId: ownerId(),
    tokenHash: text("token_hash").notNull().unique(),
    passwordFingerprint: text("password_fingerprint").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("password_reset_singleton", sql`${t.id} = 'singleton'`),
    check("password_reset_token_hash", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * What the account recovery limits count (019 FR-009, data-model). No message content and
 * no addresses: `client_key` is a hash or `untrusted`. Rows are deleted after 24 hours.
 * No `owner_id`: requests come from visitors, before anyone is signed in.
 */
export const accountEvents = pgTable(
  "account_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    clientKey: text("client_key"),
    createdAt: createdAt(),
  },
  (t) => [
    index("account_events_kind_created_idx").on(t.kind, t.createdAt),
    check(
      "account_events_kind",
      sql`${t.kind} in ('reset_request', 'reset_failure', 'reset_email', 'test_email', 'change_attempt')`,
    ),
    check(
      "account_events_client_key",
      sql`${t.clientKey} ~ '^([0-9a-f]{64}|untrusted)$'`,
    ),
  ],
);

/**
 * Files to delete from storage after a persona hard delete commits (009 FR-013,
 * threat-model D3). Written in the same transaction as the delete, drained afterwards,
 * and retried later if storage fails, so no file is left behind for good.
 */
export const pendingFileDeletions = pgTable(
  "pending_file_deletions",
  {
    path: text("path").primaryKey(),
    ownerId: ownerId(),
    attempts: integer("attempts").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("pending_file_deletions_owner_idx").on(t.ownerId)],
);

// --- 010 OAuth sign-in for tool sources (specs/010-oauth-tool-sources/data-model.md) ---
// Ciphertext columns use the 009 envelope (encryptSecret) and are never selected into
// DTOs, exports or logs (010 FR-013, FR-014). `client_id` always means the provider's
// OAuth client ID string; a reference to an oauth_clients row is `oauth_client_id`.

/** Authorization-server endpoints from its metadata (RFC 8414); no secrets. */
export type OAuthServerInfo = {
  issuer: string;
  authorizationServerUrl: string;
  tokenEndpoint: string;
  authorizationEndpoint: string;
  registrationEndpoint?: string;
  revocationEndpoint?: string;
  tokenAuthMethods?: string[];
  revocationAuthMethods?: string[];
  /** RFC 9207: the server sends `iss` on authorization responses. */
  issParameterSupported?: boolean;
};

/** A client registration, one per (owner, authorization server, redirect URI). */
export const oauthClients = pgTable(
  "oauth_clients",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    issuer: text("issuer").notNull(),
    redirectUri: text("redirect_uri").notNull(),
    clientId: text("client_id").notNull(),
    clientSecretCiphertext: bytea("client_secret_ciphertext"),
    clientSecretExpiresAt: ts("client_secret_expires_at"),
    registration: oauthRegistration("registration").notNull(),
    /** The authorization server's endpoints, pinned when the client was registered. */
    serverInfo: jsonb("server_info").$type<OAuthServerInfo>().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("oauth_clients_owner_issuer_redirect_uq").on(
      t.ownerId,
      t.issuer,
      t.redirectUri,
    ),
  ],
);

/** The shared sign-in, one per (owner, MCP server resource) (010 FR-018). */
export const oauthConnections = pgTable(
  "oauth_connections",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    resourceUrl: text("resource_url").notNull(),
    issuer: text("issuer").notNull(),
    oauthClientId: text("oauth_client_id").references(() => oauthClients.id, {
      onDelete: "set null",
    }),
    providerName: text("provider_name").notNull(),
    scopes: text("scopes").notNull().default(""),
    accessTokenCiphertext: bytea("access_token_ciphertext"),
    refreshTokenCiphertext: bytea("refresh_token_ciphertext"),
    tokenType: text("token_type"),
    expiresAt: ts("expires_at"),
    status: oauthStatus("status").notNull().default("not_connected"),
    version: integer("version").notNull().default(0),
    refreshLeaseUntil: ts("refresh_lease_until"),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("oauth_connections_owner_resource_uq").on(
      t.ownerId,
      t.resourceUrl,
    ),
    check(
      "oauth_connections_tokens_when_connected",
      sql`${t.status} <> 'connected' or ${t.accessTokenCiphertext} is not null`,
    ),
    check(
      "oauth_connections_no_tokens_when_not_connected",
      sql`${t.status} = 'connected' or (${t.accessTokenCiphertext} is null and ${t.refreshTokenCiphertext} is null)`,
    ),
  ],
);

/** A short-lived, single-use sign-in in progress (010 FR-004, FR-005; research R5). */
export const oauthPendingSignIns = pgTable(
  "oauth_pending_sign_ins",
  {
    /** SHA-256 (hex) of the random state; the plain state is never stored. */
    stateHash: text("state_hash").primaryKey(),
    ownerId: ownerId(),
    /** SHA-256 (hex) of the Better Auth session id that started the sign-in. */
    sessionHash: text("session_hash").notNull(),
    resourceUrl: text("resource_url").notNull(),
    toolSourceId: text("tool_source_id")
      .notNull()
      .references(() => toolSources.id, { onDelete: "cascade" }),
    oauthClientId: text("oauth_client_id")
      .notNull()
      .references(() => oauthClients.id, { onDelete: "cascade" }),
    codeVerifierCiphertext: bytea("code_verifier_ciphertext").notNull(),
    issuer: text("issuer").notNull(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("oauth_pending_owner_resource_idx").on(t.ownerId, t.resourceUrl),
    check(
      "oauth_pending_ttl",
      sql`${t.expiresAt} <= ${t.createdAt} + interval '10 minutes'`,
    ),
  ],
);

// --- 012 scheduled runs (specs/012-scheduled-runs/data-model.md) ---

/** Cadence presets, interpreted in the schedule's IANA time zone (012 FR-003). */
export type ScheduleCadence =
  | { kind: "every_hours"; hours: number }
  | { kind: "daily"; at: string }
  | { kind: "weekdays"; at: string }
  | { kind: "weekly"; days: number[]; at: string }
  | { kind: "once"; at: string };

/** A persona (later a room) put on a schedule by the owner. */
export const personaSchedules = pgTable(
  "persona_schedules",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    targetKind: scheduleTargetKind("target_kind").notNull().default("persona"),
    personaId: text("persona_id").references(() => personas.id, {
      onDelete: "cascade",
    }),
    /** A room target (003); a schedule left without its room pauses (`target_missing`). */
    roomId: text("room_id").references(() => rooms.id, {
      onDelete: "set null",
    }),
    /** 003: a room target's run limits (null: the room-run defaults). */
    roomRunLimits: jsonb("room_run_limits").$type<{
      rounds: number;
      minutes: number;
      tokens: number;
    }>(),
    name: text("name").notNull(),
    instructions: text("instructions").notNull(),
    cadence: jsonb("cadence").$type<ScheduleCadence>().notNull(),
    timeZone: text("time_zone").notNull(),
    approvalDeadlineHours: integer("approval_deadline_hours")
      .notNull()
      .default(24),
    maxRunsPerDay: integer("max_runs_per_day"),
    enabled: boolean("enabled").notNull().default(true),
    pausedReason: schedulePausedReason("paused_reason"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    nextRunAt: ts("next_run_at"),
    mode: scheduleMode("mode").notNull().default("recurring"),
    goalText: text("goal_text"),
    maxRuns: integer("max_runs"),
    endsAt: ts("ends_at"),
    runsCount: integer("runs_count").notNull().default(0),
    goalOutcome: scheduleGoalOutcome("goal_outcome"),
    deliveryUrlCiphertext: bytea("delivery_url_ciphertext"),
    deliverySecretCiphertext: bytea("delivery_secret_ciphertext"),
    deliveryEvents: text("delivery_events").array().notNull().default([]),
    deliveryContent: scheduleDeliveryContent("delivery_content")
      .notNull()
      .default("link"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("persona_schedules_name_uq").on(
      t.personaId,
      sql`lower(${t.name})`,
    ),
    // 003: a room's schedule names are unique too (persona_id is null for room targets).
    uniqueIndex("persona_schedules_room_name_uq")
      .on(t.roomId, sql`lower(${t.name})`)
      .where(sql`${t.targetKind} = 'room'`),
    index("persona_schedules_due_idx").on(t.ownerId, t.enabled, t.nextRunAt),
    check(
      "persona_schedules_target",
      // 003: a room target's room may be deleted (room_id set null); the schedule then
      // pauses with `target_missing` instead of blocking the room's deletion.
      sql`(${t.targetKind} = 'persona' and ${t.personaId} is not null and ${t.roomId} is null)
        or (${t.targetKind} = 'room' and ${t.personaId} is null)`,
    ),
    check(
      "persona_schedules_text_len",
      sql`char_length(${t.name}) between 1 and 80 and char_length(${t.instructions}) between 1 and 4000`,
    ),
    check(
      "persona_schedules_limits",
      sql`${t.approvalDeadlineHours} between 1 and 168
        and (${t.maxRunsPerDay} is null or ${t.maxRunsPerDay} between 1 and 24)
        and ${t.consecutiveFailures} >= 0 and ${t.runsCount} >= 0`,
    ),
    check(
      "persona_schedules_goal",
      sql`${t.mode} = 'recurring'
        or (${t.goalText} is not null and char_length(${t.goalText}) between 1 and 2000
            and ${t.maxRuns} between 1 and 20)`,
    ),
    check(
      "persona_schedules_delivery_events",
      sql`${t.deliveryEvents} <@ array['completed', 'needs_you', 'failed']::text[]`,
    ),
  ],
);

/** Read tools the owner lets one schedule use without a card (012 FR-021, R12). */
export const scheduleToolPreapprovals = pgTable(
  "schedule_tool_preapprovals",
  {
    ownerId: ownerId(),
    scheduleId: text("schedule_id")
      .notNull()
      .references(() => personaSchedules.id, { onDelete: "cascade" }),
    toolId: text("tool_id")
      .notNull()
      .references(() => tools.id, { onDelete: "cascade" }),
    /** The tool's fingerprint when the pre-approval was granted. */
    fingerprint: text("fingerprint").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.scheduleId, t.toolId] })],
);

/** One scheduled time (or a Run now) of a schedule (012 FR-010, data-model state machine). */
export const scheduledRuns = pgTable(
  "scheduled_runs",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    scheduleId: text("schedule_id").references(() => personaSchedules.id, {
      onDelete: "set null",
    }),
    /** Copied when claimed, so history still reads well after the schedule is deleted. */
    scheduleName: text("schedule_name").notNull(),
    /** The persona target; null for a room target (003). */
    personaId: text("persona_id").references(() => personas.id, {
      onDelete: "cascade",
    }),
    /** 003: the room target; set null so history survives a deleted room. */
    roomId: text("room_id").references(() => rooms.id, {
      onDelete: "set null",
    }),
    /** The scheduled UTC instant (ISO), or `manual:{id}` for Run now. */
    occurrence: text("occurrence").notNull(),
    runNumber: integer("run_number").notNull(),
    status: scheduledRunStatus("status").notNull(),
    reason: scheduledRunReason("reason"),
    reasonDetail: text("reason_detail"),
    /** Set null, not cascade: deleting a run's chat keeps the run's history. */
    conversationId: text("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    scheduledFor: ts("scheduled_for").notNull(),
    startedAt: ts("started_at"),
    finishedAt: ts("finished_at"),
    leaseUntil: ts("lease_until"),
    approvalDeadline: ts("approval_deadline"),
    summary: text("summary"),
    nextNote: text("next_note"),
    deliveryStatus: scheduledRunDelivery("delivery_status")
      .notNull()
      .default("none"),
    deliveryAttempts: integer("delivery_attempts").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("scheduled_runs_occurrence_uq").on(t.scheduleId, t.occurrence),
    uniqueIndex("scheduled_runs_conversation_uq").on(t.conversationId),
    index("scheduled_runs_owner_status_idx").on(t.ownerId, t.status),
    index("scheduled_runs_schedule_idx").on(t.scheduleId, t.scheduledFor),
    // 003: at most one target (a deleted room leaves neither, and the history stays).
    check(
      "scheduled_runs_one_target",
      sql`not (${t.personaId} is not null and ${t.roomId} is not null)`,
    ),
    check(
      "scheduled_runs_reason",
      sql`${t.status} not in ('skipped', 'expired', 'cancelled') or ${t.reason} is not null`,
    ),
    check(
      "scheduled_runs_notes_len",
      sql`coalesce(char_length(${t.summary}), 0) <= 1000 and coalesce(char_length(${t.nextNote}), 0) <= 1000`,
    ),
    check(
      "scheduled_runs_delivery_attempts",
      sql`${t.deliveryAttempts} between 0 and 3`,
    ),
  ],
);

/** A schedule a persona proposed; nothing changes until the owner accepts (012 FR-039). */
export const scheduleProposals = pgTable(
  "schedule_proposals",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: text("message_id").notNull(),
    action: scheduleProposalAction("action").notNull(),
    scheduleId: text("schedule_id").references(() => personaSchedules.id, {
      onDelete: "cascade",
    }),
    proposed: jsonb("proposed").$type<Record<string, unknown>>().notNull(),
    status: scheduleProposalStatus("status").notNull().default("proposed"),
    createdAt: createdAt(),
    decidedAt: ts("decided_at"),
  },
  (t) => [
    index("schedule_proposals_owner_idx").on(t.ownerId, t.status),
    check(
      "schedule_proposals_update_target",
      sql`${t.action} = 'create' or ${t.scheduleId} is not null`,
    ),
  ],
);

// --- 006 Workspace knowledge sources (Google Drive first) ---
// specs/006-workspace-knowledge-sources/data-model.md. Drive text goes through 001's
// knowledge pipeline unchanged; these tables hold only the Drive-specific state.
export const driveSelectionKind = pgEnum("drive_selection_kind", [
  "file",
  "folder",
]);
export const drivePendingStatus = pgEnum("drive_pending_status", [
  "pending",
  "confirmed",
  "declined",
]);
export const driveCheckTrigger = pgEnum("drive_check_trigger", [
  "scheduled",
  "manual",
]);
export const driveCheckOutcome = pgEnum("drive_check_outcome", [
  "running",
  "complete",
  "partial",
  "paused",
  "failed",
]);
export const driveDocumentOrigin = pgEnum("drive_document_origin", [
  "reply",
  "brief",
  "owner_text",
  "persona_proposal",
]);
export const driveDocumentType = pgEnum("drive_document_type", [
  "doc",
  "sheet",
  "text_file",
]);
export const driveDocumentStatus = pgEnum("drive_document_status", [
  "proposed",
  "prepared",
  "creating",
  "created",
  "failed",
  "declined",
]);

/** One per Drive knowledge source (1:1): the file's Drive identity and state. */
export const driveFiles = pgTable(
  "drive_files",
  {
    sourceId: text("source_id")
      .primaryKey()
      .references(() => knowledgeSources.id, { onDelete: "cascade" }),
    ownerId: ownerId(),
    personaId: personaId(),
    /** NULL pauses checks (FR-011). */
    toolSourceId: text("tool_source_id").references(() => toolSources.id, {
      onDelete: "set null",
    }),
    driveFileId: text("drive_file_id").notNull(),
    title: text("title").notNull(),
    mimeType: text("mime_type").notNull(),
    viewUrl: text("view_url").notNull(),
    /** Drive's modifiedTime for the indexed version (research R3). */
    modifiedTime: ts("modified_time").notNull(),
    lastCheckedAt: ts("last_checked_at"),
    removedReason: text("removed_reason"),
    removedDismissed: boolean("removed_dismissed").notNull().default(false),
  },
  (t) => [
    uniqueIndex("drive_files_persona_file_uq").on(t.personaId, t.driveFileId),
    index("drive_files_owner_idx").on(t.ownerId, t.personaId),
    check("drive_files_view_url_https", sql`${t.viewUrl} like 'https://%'`),
  ],
);

/** What the owner confirmed for a persona (FR-002): one file or one folder. */
export const driveSelections = pgTable(
  "drive_selections",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    toolSourceId: text("tool_source_id").references(() => toolSources.id, {
      onDelete: "set null",
    }),
    kind: driveSelectionKind("kind").notNull(),
    driveId: text("drive_id").notNull(),
    title: text("title").notNull(),
    /** The owner's confirmation (SC-002). */
    confirmedAt: ts("confirmed_at").notNull(),
    /** Folder paging state for a check that ran out of time (research R4). */
    cursor: jsonb("cursor").$type<{ pageToken?: string } | null>(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("drive_selections_persona_kind_id_uq").on(
      t.personaId,
      t.kind,
      t.driveId,
    ),
    index("drive_selections_owner_idx").on(t.ownerId, t.personaId),
  ],
);

/** Which selections include which Drive source (FR-013). */
export const driveSelectionFiles = pgTable(
  "drive_selection_files",
  {
    selectionId: text("selection_id")
      .notNull()
      .references(() => driveSelections.id, { onDelete: "cascade" }),
    sourceId: text("source_id")
      .notNull()
      .references(() => driveFiles.sourceId, { onDelete: "cascade" }),
    ownerId: ownerId(),
  },
  (t) => [
    primaryKey({ columns: [t.selectionId, t.sourceId] }),
    index("drive_selection_files_source_idx").on(t.ownerId, t.sourceId),
  ],
);

/** New files found in a selected folder, waiting for the owner (FR-010). */
export const drivePendingAdditions = pgTable(
  "drive_pending_additions",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    selectionId: text("selection_id")
      .notNull()
      .references(() => driveSelections.id, { onDelete: "cascade" }),
    driveFileId: text("drive_file_id").notNull(),
    title: text("title").notNull(),
    mimeType: text("mime_type").notNull(),
    /** When found or last changed; a declined file comes back only if this changes. */
    modifiedTime: ts("modified_time").notNull(),
    status: drivePendingStatus("status").notNull().default("pending"),
    decidedAt: ts("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("drive_pending_selection_file_uq").on(
      t.selectionId,
      t.driveFileId,
    ),
    index("drive_pending_owner_idx").on(t.ownerId, t.personaId, t.status),
  ],
);

/** One row per persona with Drive sources: automatic checking and its lease. */
export const driveCheckSettings = pgTable(
  "drive_check_settings",
  {
    personaId: text("persona_id")
      .primaryKey()
      .references(() => personas.id, { onDelete: "cascade" }),
    ownerId: ownerId(),
    autoCheck: boolean("auto_check").notNull().default(true),
    /** NULL when automatic checking is off (FR-007). */
    nextCheckAt: ts("next_check_at"),
    /** Set by the claim; an expired lease can be reclaimed (contracts/check-engine.md). */
    leaseUntil: ts("lease_until"),
  },
  (t) => [index("drive_check_settings_due_idx").on(t.nextCheckAt)],
);

/** One run of change detection (spec "Drive Check"). */
export const driveChecks = pgTable(
  "drive_checks",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    trigger: driveCheckTrigger("trigger").notNull(),
    outcome: driveCheckOutcome("outcome").notNull().default("running"),
    startedAt: ts("started_at").notNull().defaultNow(),
    finishedAt: ts("finished_at"),
    changed: integer("changed").notNull().default(0),
    removed: integer("removed").notNull().default(0),
    addedPending: integer("added_pending").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    reason: text("reason"),
  },
  (t) => [
    index("drive_checks_owner_idx").on(t.ownerId, t.personaId, t.startedAt),
  ],
);

/** One approved creation of a new Drive document (US5, research R8). */
export const driveDocumentCreations = pgTable(
  "drive_document_creations",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    toolSourceId: text("tool_source_id").references(() => toolSources.id, {
      onDelete: "set null",
    }),
    origin: driveDocumentOrigin("origin").notNull(),
    /** Message id, research run id, or NULL for owner text. */
    originRef: text("origin_ref"),
    /** The title shown and confirmed (1–200 characters). */
    title: text("title").notNull(),
    /** The folder shown and confirmed; NULL = My Drive. */
    parentId: text("parent_id"),
    docType: driveDocumentType("doc_type").notNull(),
    /** The exact content shown, Sources section included. */
    contentBlobPath: text("content_blob_path").notNull(),
    /** sha256 of that content (FR-020). */
    contentHash: text("content_hash").notNull(),
    status: driveDocumentStatus("status").notNull(),
    /** The owner's approval (SC-008). */
    approvedAt: ts("approved_at"),
    createdFileId: text("created_file_id"),
    createdViewUrl: text("created_view_url"),
    createdMimeType: text("created_mime_type"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    index("drive_document_creations_owner_idx").on(t.ownerId, t.personaId),
    check(
      "drive_document_creations_title",
      sql`char_length(${t.title}) between 1 and 200`,
    ),
  ],
);

// --- Runs (007 research runs; 003 adds kinds) ---
export const runKind = pgEnum("run_kind", ["research", "room", "benchmark"]);
export const runStatus = pgEnum("run_status", [
  "queued",
  "running",
  /** 003: a room run paused for a tool approval (research R4). */
  "awaiting_approval",
  "complete",
  "stopped",
  "failed",
]);
export const runSearchGrant = pgEnum("run_search_grant", ["auto", "run_grant"]);
export const researchStepKind = pgEnum("research_step_kind", [
  "search",
  "read",
  "note",
  "skip",
  "limit",
  "stop",
  "error",
  "finder",
]);
export const researchPageSource = pgEnum("research_page_source", [
  "built_in",
  "reader_tool",
]);
export const sourceProposalStatus = pgEnum("source_proposal_status", [
  "proposed",
  "approved",
  "rejected",
  "already_in_knowledge",
]);

/**
 * A durable run (007 data-model.md). Generic: research-only columns live on
 * `research_runs`, so 003's room runs can share this table with a new kind.
 */
export const runs = pgTable(
  "runs",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    /** Required for research runs; a room run (003) has none. */
    personaId: text("persona_id").references(() => personas.id, {
      onDelete: "cascade",
    }),
    kind: runKind("kind").notNull(),
    status: runStatus("status").notNull().default("queued"),
    /** The engine's run id: used to stream and cancel; never sent to the client. */
    workflowRunId: text("workflow_run_id").unique(),
    stopRequested: boolean("stop_requested").notNull().default(false),
    /** When Stop was first pressed; 60 s later an unstopped run is cancelled (R9). */
    stopRequestedAt: ts("stop_requested_at"),
    error: text("error"),
    createdAt: createdAt(),
    startedAt: ts("started_at"),
    finishedAt: ts("finished_at"),
  },
  (t) => [
    index("runs_owner_persona_created_idx").on(
      t.ownerId,
      t.personaId,
      t.createdAt.desc(),
    ),
    check(
      "runs_research_has_persona",
      sql`${t.kind} <> 'research' or ${t.personaId} is not null`,
    ),
  ],
);

// --- 017 model benchmarks ---
export const benchmarkCheckStatus = pgEnum("benchmark_check_status", [
  "pass",
  "fail",
  "error",
]);

/** What a benchmark run benchmarks (017 data-model.md); its run is a `runs` row. */
export const benchmarkRuns = pgTable(
  "benchmark_runs",
  {
    runId: text("run_id")
      .primaryKey()
      .references(() => runs.id, { onDelete: "cascade" }),
    ownerId: ownerId(),
    /** A "provider:model" id (max 200 characters). */
    modelId: text("model_id").notNull(),
    suiteVersion: integer("suite_version").notNull(),
    /** At most 15 (CALL_CAP), enforced by the steps. */
    callsUsed: integer("calls_used").notNull().default(0),
    /** 017 R6: true while queued or running; one active benchmark per owner. */
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("benchmark_runs_one_active_uq")
      .on(t.ownerId)
      .where(sql`${t.active}`),
    index("benchmark_runs_owner_model_created_idx").on(
      t.ownerId,
      t.modelId,
      t.createdAt.desc(),
    ),
    check("benchmark_runs_model_len", sql`char_length(${t.modelId}) <= 200`),
  ],
);

/** One check's result in a benchmark run; written once per (run, check). */
export const benchmarkResults = pgTable(
  "benchmark_results",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => benchmarkRuns.runId, { onDelete: "cascade" }),
    ownerId: ownerId(),
    checkId: text("check_id").notNull(),
    status: benchmarkCheckStatus("status").notNull(),
    ms: integer("ms").notNull(),
    /** At most 300 characters, redacted. */
    reason: text("reason").notNull().default(""),
    /** At most 300 characters, redacted (MB3). */
    excerpt: text("excerpt").notNull().default(""),
    calls: integer("calls").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("benchmark_results_run_check_uq").on(t.runId, t.checkId),
    check(
      "benchmark_results_text_len",
      sql`char_length(${t.reason}) <= 300 AND char_length(${t.excerpt}) <= 300`,
    ),
  ],
);

// --- 003 room runs ---
export const roomRunStartKind = pgEnum("room_run_start_kind", [
  "manual",
  "schedule",
]);
export const roomRunEndReason = pgEnum("room_run_end_reason", [
  "goal_met",
  "round_limit",
  "time_limit",
  "token_limit",
  "stopped",
  "expired",
  "failed",
  "too_few_members",
  "rooms_off",
]);

/**
 * One per room run (003 data-model.md): a room working on a goal without the owner.
 * The status, workflow id and stop flag are on the shared `runs` row (kind 'room'); this
 * child row holds the goal, limits, usage, pauses and why it ended. `ended_at` IS NULL
 * marks the room's one active run (partial unique index, FR-003).
 */
export const roomRuns = pgTable(
  "room_runs",
  {
    runId: text("run_id")
      .primaryKey()
      .references(() => runs.id, { onDelete: "cascade" }),
    ownerId: ownerId(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    goal: text("goal").notNull(),
    startKind: roomRunStartKind("start_kind").notNull().default("manual"),
    scheduledRunId: text("scheduled_run_id").references(
      () => scheduledRuns.id,
      { onDelete: "set null" },
    ),
    limits: jsonb("limits")
      .$type<{ rounds: number; minutes: number; tokens: number }>()
      .notNull(),
    roundsDone: integer("rounds_done").notNull().default(0),
    tokensUsed: integer("tokens_used").notNull().default(0),
    /** Time the run was active; pauses for an approval or typing don't count (R7). */
    activeMs: bigint("active_ms", { mode: "number" }).notNull().default(0),
    /** Turns wait while the owner is typing in the room (R5). */
    typingUntil: ts("typing_until"),
    approvalDeadline: ts("approval_deadline"),
    pendingToolCallId: text("pending_tool_call_id"),
    outcomeId: text("outcome_id").references(() => roomOutcomes.id, {
      onDelete: "set null",
    }),
    endReason: roomRunEndReason("end_reason"),
    /** #204: the run ended with a draft due, and drafting failed. */
    outcomeDraftFailed: boolean("outcome_draft_failed")
      .notNull()
      .default(false),
    endedAt: ts("ended_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("room_runs_owner_room_created_idx").on(
      t.ownerId,
      t.roomId,
      t.createdAt.desc(),
    ),
    uniqueIndex("room_runs_one_active_uq")
      .on(t.roomId)
      .where(sql`${t.endedAt} IS NULL`),
    check("room_runs_goal_len", sql`char_length(${t.goal}) BETWEEN 1 AND 1000`),
    check(
      "room_runs_end_reason",
      sql`(${t.endReason} IS NULL) = (${t.endedAt} IS NULL)`,
    ),
  ],
);

/** One per research run: the question, its tools and its budgets (research R4, R6). */
export const researchRuns = pgTable(
  "research_runs",
  {
    runId: text("run_id")
      .primaryKey()
      .references(() => runs.id, { onDelete: "cascade" }),
    ownerId: ownerId(),
    question: text("question").notNull(),
    scopeNote: text("scope_note"),
    /** Set null when the tool is removed, so past runs survive. */
    searchToolId: text("search_tool_id").references(() => tools.id, {
      onDelete: "set null",
    }),
    searchGrant: runSearchGrant("search_grant").notNull(),
    grantedAt: ts("granted_at"),
    /** The search tool's definition when the owner granted it; a changed tool loses it. */
    searchToolFingerprint: text("search_tool_fingerprint"),
    /** The fallback reader's definition when granted; a changed reader loses the grant. */
    readerToolFingerprint: text("reader_tool_fingerprint"),
    /** The source finder's (and its status tool's) definitions when granted (US5). */
    finderToolFingerprint: text("finder_tool_fingerprint"),
    finderStatusToolFingerprint: text("finder_status_tool_fingerprint"),
    finderToolId: text("finder_tool_id").references(() => tools.id, {
      onDelete: "set null",
    }),
    finderStatusToolId: text("finder_status_tool_id").references(
      () => tools.id,
      { onDelete: "set null" },
    ),
    readerToolId: text("reader_tool_id").references(() => tools.id, {
      onDelete: "set null",
    }),
    finderUsed: boolean("finder_used").notNull().default(false),
    maxSearches: integer("max_searches").notNull().default(5),
    maxPages: integer("max_pages").notNull().default(10),
    searchesUsed: integer("searches_used").notNull().default(0),
    pagesUsed: integer("pages_used").notNull().default(0),
    limitReached: boolean("limit_reached").notNull().default(false),
  },
  (t) => [
    check(
      "research_runs_question_len",
      sql`char_length(${t.question}) between 3 and 500`,
    ),
    check(
      "research_runs_scope_len",
      sql`${t.scopeNote} is null or char_length(${t.scopeNote}) <= 1000`,
    ),
    check(
      "research_runs_grant",
      sql`${t.searchGrant} = 'auto' or ${t.grantedAt} is not null`,
    ),
    check(
      "research_runs_finder_status",
      sql`${t.finderStatusToolId} is null or ${t.finderToolId} is not null`,
    ),
    check(
      "research_runs_max_bounds",
      sql`${t.maxSearches} between 1 and 20 and ${t.maxPages} between 1 and 40`,
    ),
    check(
      "research_runs_used_bounds",
      sql`${t.searchesUsed} between 0 and ${t.maxSearches} and ${t.pagesUsed} between 0 and ${t.maxPages}`,
    ),
  ],
);

/** The visible step log (FR-003); ids are deterministic so a retried step upserts. */
export const researchSteps = pgTable(
  "research_steps",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    kind: researchStepKind("kind").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("research_steps_run_seq_uq").on(t.runId, t.seq)],
);

/** Captured pages (FR-005); the text lives in private Blob. */
export const researchPages = pgTable(
  "research_pages",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    title: text("title").notNull(),
    snapshotBlobPath: text("snapshot_blob_path").notNull(),
    snapshotBytes: integer("snapshot_bytes").notNull(),
    fetchedVia: researchPageSource("fetched_via").notNull().default("built_in"),
    fetchedAt: ts("fetched_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("research_pages_run_url_uq").on(t.runId, t.url)],
);

/** Evidence recorded with take_note (research R7). */
export const researchNotes = pgTable(
  "research_notes",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    pageId: text("page_id")
      .notNull()
      .references(() => researchPages.id, { onDelete: "cascade" }),
    quote: text("quote").notNull(),
    quoteOffset: integer("quote_offset").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "research_notes_quote_len",
      sql`char_length(${t.quote}) between 1 and 1200`,
    ),
    check(
      "research_notes_note_len",
      sql`${t.note} is null or char_length(${t.note}) <= 500`,
    ),
  ],
);

export const researchBriefs = pgTable("research_briefs", {
  runId: text("run_id")
    .primaryKey()
    .references(() => runs.id, { onDelete: "cascade" }),
  ownerId: ownerId(),
  text: text("text").notNull(),
  grounded: boolean("grounded").notNull().default(false),
  incomplete: boolean("incomplete").notNull().default(false),
  invalidMarkers: jsonb("invalid_markers")
    .$type<string[]>()
    .notNull()
    .default([]),
  model: text("model").notNull().default(""),
  createdAt: createdAt(),
});

/** Same snapshot columns as 001 citations, keyed to a brief. */
export const researchCitations = pgTable(
  "research_citations",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    n: text("n").notNull(),
    noteId: text("note_id").references(() => researchNotes.id, {
      onDelete: "set null",
    }),
    pageId: text("page_id").references(() => researchPages.id, {
      onDelete: "set null",
    }),
    sourceTitle: text("source_title").notNull(),
    url: text("url").notNull(),
    location: text("location").notNull().default(""),
    passage: text("passage").notNull(),
    contextBefore: text("context_before").notNull().default(""),
    contextAfter: text("context_after").notNull().default(""),
  },
  (t) => [
    uniqueIndex("research_citations_run_n_uq").on(t.runId, t.n),
    check(
      "research_citations_context_len",
      sql`char_length(${t.contextBefore}) <= 600 and char_length(${t.contextAfter}) <= 600`,
    ),
  ],
);

/** One proposal per cited page (FR-008, research R12). */
export const sourceProposals = pgTable(
  "source_proposals",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    runId: text("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    personaId: personaId(),
    pageId: text("page_id")
      .notNull()
      .references(() => researchPages.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    title: text("title").notNull(),
    status: sourceProposalStatus("status").notNull().default("proposed"),
    knowledgeSourceId: text("knowledge_source_id").references(
      () => knowledgeSources.id,
      { onDelete: "set null" },
    ),
    decidedAt: ts("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("source_proposals_run_page_uq").on(t.runId, t.pageId)],
);

// --- 011 Artifacts (specs/011-artifacts/data-model.md) ---
// `skill_run` and the skill_* columns are reserved for 013 (roadmap Q19). There is
// no foreign key, and 011 insert paths leave them NULL.

/** Citation list stored on an artifact proposal until the owner approves it. */
export type ArtifactCitationSnapshot = {
  n: string;
  kind: "passage" | "tool_result";
  sourceId?: string | null;
  sourceVersion?: number | null;
  toolCallId?: string | null;
  sourceTitle: string;
  sourceKind: string;
  sourceLink?: string | null;
  location?: string;
  passage: string;
  contextBefore?: string;
  contextAfter?: string;
};

export const artifactType = pgEnum("artifact_type", [
  "markdown",
  "pdf",
  "write_tool_file",
  "research_brief",
  "book_chapter",
]);
export const artifactOrigin = pgEnum("artifact_origin", [
  "chat",
  "research_run",
  "book_chapter",
  "upload",
  "owner_edit",
  "skill_run",
]);
export const artifactVersionOrigin = pgEnum("artifact_version_origin", [
  "persona_proposal",
  "owner_save",
  "owner_upload",
  "owner_edit",
  "research_brief",
  "book_chapter",
  "write_tool",
  "restore",
]);
export const artifactProposalAction = pgEnum("artifact_proposal_action", [
  "create",
  "revise",
]);
export const artifactProposalStatus = pgEnum("artifact_proposal_status", [
  "proposed",
  "approved",
  "declined",
]);
export const artifactNotionOrigin = pgEnum("artifact_notion_origin", [
  "owner",
  "persona_proposal",
]);
export const artifactNotionStatus = pgEnum("artifact_notion_status", [
  "proposed",
  "prepared",
  "creating",
  "created",
  "failed",
  "declined",
]);

export const artifacts = pgTable(
  "artifacts",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    type: artifactType("type").notNull(),
    origin: artifactOrigin("origin").notNull(),
    title: text("title").notNull(),
    currentVersion: integer("current_version").notNull().default(1),
    runId: text("run_id").references(() => runs.id, { onDelete: "set null" }),
    originRef: text("origin_ref"),
    /** Reserved for 013. No FK. NULL unless origin is skill_run. */
    skillRunId: text("skill_run_id"),
    skillName: text("skill_name"),
    skillVersion: text("skill_version"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("artifacts_owner_updated_idx").on(t.ownerId, t.updatedAt.desc()),
    index("artifacts_owner_persona_type_idx").on(
      t.ownerId,
      t.personaId,
      t.type,
      t.updatedAt.desc(),
    ),
    uniqueIndex("artifacts_run_uq")
      .on(t.ownerId, t.runId)
      .where(sql`${t.runId} is not null`),
    check(
      "artifacts_title",
      sql`char_length(btrim(${t.title})) between 1 and 200`,
    ),
    check("artifacts_current_version", sql`${t.currentVersion} >= 1`),
    check(
      "artifacts_skill_name_len",
      sql`${t.skillName} is null or char_length(btrim(${t.skillName})) between 1 and 200`,
    ),
    check(
      "artifacts_skill_version_len",
      sql`${t.skillVersion} is null or char_length(btrim(${t.skillVersion})) between 1 and 64`,
    ),
    check(
      "artifacts_skill_origin",
      sql`${t.origin} = 'skill_run' or (${t.skillRunId} is null and ${t.skillName} is null and ${t.skillVersion} is null)`,
    ),
  ],
);

export const artifactVersions = pgTable(
  "artifact_versions",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    artifactId: text("artifact_id")
      .notNull()
      .references(() => artifacts.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    origin: artifactVersionOrigin("origin").notNull(),
    summary: text("summary"),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    blobPath: text("blob_path").notNull(),
    byteSize: integer("byte_size").notNull(),
    sha256: text("sha256").notNull(),
    model: text("model"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("artifact_versions_artifact_version_uq").on(
      t.artifactId,
      t.version,
    ),
    index("artifact_versions_owner_idx").on(t.ownerId, t.artifactId),
    check("artifact_versions_version", sql`${t.version} >= 1`),
    check(
      "artifact_versions_filename",
      sql`char_length(${t.filename}) between 1 and 200`,
    ),
    check("artifact_versions_byte_size", sql`${t.byteSize} >= 0`),
    check("artifact_versions_sha256", sql`${t.sha256} ~ '^[0-9a-fA-F]{64}$'`),
    check(
      "artifact_versions_summary",
      sql`${t.summary} is null or char_length(${t.summary}) <= 500`,
    ),
  ],
);

export const artifactCitations = pgTable(
  "artifact_citations",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    artifactVersionId: text("artifact_version_id")
      .notNull()
      .references(() => artifactVersions.id, { onDelete: "cascade" }),
    n: text("n").notNull(),
    kind: citationKind("kind").notNull(),
    sourceId: text("source_id").references(() => knowledgeSources.id, {
      onDelete: "set null",
    }),
    sourceVersion: integer("source_version"),
    toolCallId: text("tool_call_id").references(() => toolCalls.id, {
      onDelete: "set null",
    }),
    sourceTitle: text("source_title").notNull(),
    sourceKind: text("source_kind").notNull(),
    sourceLink: text("source_link"),
    location: text("location").notNull().default(""),
    passage: text("passage").notNull(),
    contextBefore: text("context_before").notNull().default(""),
    contextAfter: text("context_after").notNull().default(""),
  },
  (t) => [
    uniqueIndex("artifact_citations_version_n_uq").on(t.artifactVersionId, t.n),
    index("artifact_citations_owner_idx").on(t.ownerId, t.artifactVersionId),
    check(
      "artifact_citations_context_len",
      sql`char_length(${t.contextBefore}) <= 600 and char_length(${t.contextAfter}) <= 600`,
    ),
  ],
);

export const artifactProposals = pgTable(
  "artifact_proposals",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: text("message_id").notNull(),
    action: artifactProposalAction("action").notNull(),
    targetArtifactId: text("target_artifact_id").references(
      () => artifacts.id,
      {
        onDelete: "cascade",
      },
    ),
    baseVersion: integer("base_version"),
    type: artifactType("type").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    mimeType: text("mime_type").notNull(),
    contentBlobPath: text("content_blob_path").notNull(),
    contentHash: text("content_hash").notNull(),
    byteSize: integer("byte_size").notNull(),
    citationsSnapshot: jsonb("citations_snapshot")
      .$type<ArtifactCitationSnapshot[]>()
      .notNull()
      .default([]),
    status: artifactProposalStatus("status").notNull().default("proposed"),
    createdArtifactId: text("created_artifact_id").references(
      () => artifacts.id,
      { onDelete: "set null" },
    ),
    createdVersion: integer("created_version"),
    decidedAt: ts("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("artifact_proposals_owner_idx").on(t.ownerId, t.personaId, t.status),
    check(
      "artifact_proposals_title",
      sql`char_length(btrim(${t.title})) between 1 and 200`,
    ),
    check(
      "artifact_proposals_summary",
      sql`${t.summary} is null or char_length(${t.summary}) <= 500`,
    ),
    check(
      "artifact_proposals_action_target",
      sql`(${t.action} = 'create' and ${t.targetArtifactId} is null and ${t.baseVersion} is null)
        or (${t.action} = 'revise' and ${t.targetArtifactId} is not null and ${t.baseVersion} is not null)`,
    ),
    check(
      "artifact_proposals_decided",
      sql`${t.status} = 'proposed' or ${t.decidedAt} is not null`,
    ),
  ],
);

export const artifactNotionExports = pgTable(
  "artifact_notion_exports",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    personaId: personaId(),
    artifactId: text("artifact_id").references(() => artifacts.id, {
      onDelete: "set null",
    }),
    artifactVersion: integer("artifact_version"),
    toolSourceId: text("tool_source_id").references(() => toolSources.id, {
      onDelete: "set null",
    }),
    origin: artifactNotionOrigin("origin").notNull(),
    originRef: text("origin_ref"),
    title: text("title").notNull(),
    parentId: text("parent_id"),
    parentTitle: text("parent_title"),
    contentBlobPath: text("content_blob_path").notNull(),
    contentHash: text("content_hash").notNull(),
    status: artifactNotionStatus("status").notNull(),
    approvedAt: ts("approved_at"),
    createdPageId: text("created_page_id"),
    createdPageUrl: text("created_page_url"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    index("artifact_notion_exports_owner_idx").on(t.ownerId, t.personaId),
    check(
      "artifact_notion_exports_title",
      sql`char_length(btrim(${t.title})) between 1 and 200`,
    ),
    check(
      "artifact_notion_exports_page_url",
      sql`${t.createdPageUrl} is null or ${t.createdPageUrl} like 'https://%'`,
    ),
    check(
      "artifact_notion_exports_created",
      sql`${t.status} <> 'created' or (${t.createdPageId} is not null and ${t.createdPageUrl} is not null)`,
    ),
  ],
);
