CREATE TYPE "public"."citation_kind" AS ENUM('passage', 'tool_result');--> statement-breakpoint
CREATE TYPE "public"."conversation_kind" AS ENUM('direct');--> statement-breakpoint
CREATE TYPE "public"."knowledge_category" AS ENUM('fact', 'event', 'preference', 'discovery', 'voice');--> statement-breakpoint
CREATE TYPE "public"."knowledge_source_kind" AS ENUM('pdf', 'text', 'markdown', 'url');--> statement-breakpoint
CREATE TYPE "public"."knowledge_source_status" AS ENUM('queued', 'processing', 'ready', 'failed', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."memory_scope" AS ENUM('private');--> statement-breakpoint
CREATE TYPE "public"."memory_status" AS ENUM('proposed', 'accepted', 'rejected', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."message_role" AS ENUM('user', 'assistant', 'system');--> statement-breakpoint
CREATE TYPE "public"."persona_version_origin" AS ENUM('create', 'user_edit', 'import');--> statement-breakpoint
CREATE TYPE "public"."tool_call_status" AS ENUM('pending', 'approved', 'declined', 'auto', 'running', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."tool_kind" AS ENUM('read', 'write', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."tool_permission" AS ENUM('auto', 'approval', 'off');--> statement-breakpoint
CREATE TYPE "public"."tool_source_status" AS ENUM('untested', 'connected', 'error', 'drifted');--> statement-breakpoint
CREATE TYPE "public"."tool_transport" AS ENUM('http', 'sse');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "citations" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"message_id" text NOT NULL,
	"n" text NOT NULL,
	"kind" "citation_kind" NOT NULL,
	"chunk_id" text,
	"source_id" text,
	"source_version" integer,
	"tool_call_id" text,
	"source_title" text NOT NULL,
	"source_kind" text NOT NULL,
	"location" text NOT NULL,
	"passage" text NOT NULL,
	"context_before" text,
	"context_after" text,
	CONSTRAINT "citations_context_len" CHECK (coalesce(char_length("citations"."context_before"), 0) <= 600 and coalesce(char_length("citations"."context_after"), 0) <= 600)
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"kind" "conversation_kind" DEFAULT 'direct' NOT NULL,
	"room_id" text,
	"title" text DEFAULT 'New conversation' NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deployment" (
	"id" text PRIMARY KEY DEFAULT 'singleton' NOT NULL,
	"owner_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deployment_singleton" CHECK ("deployment"."id" = 'singleton')
);
--> statement-breakpoint
CREATE TABLE "knowledge_chunks" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"source_id" text NOT NULL,
	"source_version" integer NOT NULL,
	"ordinal" integer NOT NULL,
	"text" text NOT NULL,
	"location" text NOT NULL,
	"page" integer,
	"heading_path" text[],
	"char_start" integer NOT NULL,
	"char_end" integer NOT NULL,
	"category" "knowledge_category",
	"evidence_level" smallint,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', "text")) STORED,
	"embedding" vector(1536),
	"embedding_model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_chunks_evidence" CHECK ("knowledge_chunks"."evidence_level" is null or "knowledge_chunks"."evidence_level" between 1 and 4)
);
--> statement-breakpoint
CREATE TABLE "knowledge_source_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"source_id" text NOT NULL,
	"version" integer NOT NULL,
	"original_blob_path" text,
	"snapshot_blob_path" text NOT NULL,
	"snapshot_bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "knowledge_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"kind" "knowledge_source_kind" NOT NULL,
	"title" text NOT NULL,
	"blob_path" text,
	"url" text,
	"byte_size" integer,
	"status" "knowledge_source_status" DEFAULT 'queued' NOT NULL,
	"error" text,
	"version" integer DEFAULT 1 NOT NULL,
	"passage_count" integer DEFAULT 0 NOT NULL,
	"last_fetched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_sources_origin" CHECK (("knowledge_sources"."kind" = 'url' and "knowledge_sources"."url" is not null and "knowledge_sources"."blob_path" is null) or ("knowledge_sources"."kind" <> 'url' and "knowledge_sources"."blob_path" is not null and "knowledge_sources"."url" is null))
);
--> statement-breakpoint
CREATE TABLE "memory_items" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"scope" "memory_scope" DEFAULT 'private' NOT NULL,
	"room_id" text,
	"proposed_text" text NOT NULL,
	"text" text,
	"status" "memory_status" DEFAULT 'proposed' NOT NULL,
	"origin_message_id" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memory_items_proposed_len" CHECK (char_length("memory_items"."proposed_text") <= 500),
	CONSTRAINT "memory_items_decided" CHECK ("memory_items"."status" not in ('accepted', 'rejected') or "memory_items"."decided_at" is not null),
	CONSTRAINT "memory_items_text_when_accepted" CHECK ("memory_items"."status" <> 'accepted' or "memory_items"."text" is not null)
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"role" "message_role" NOT NULL,
	"author_persona_id" text,
	"parts" jsonb NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "persona_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"origin" "persona_version_origin" NOT NULL,
	"parent_version_id" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "personas" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"identity" text DEFAULT '' NOT NULL,
	"backstory" text DEFAULT '' NOT NULL,
	"values" text[] DEFAULT '{}'::text[] NOT NULL,
	"voice_guide" text DEFAULT '' NOT NULL,
	"warmth" smallint DEFAULT 75 NOT NULL,
	"directness" smallint DEFAULT 60 NOT NULL,
	"avatar" jsonb NOT NULL,
	"accent" text NOT NULL,
	"boundaries" text[] DEFAULT '{}'::text[] NOT NULL,
	"chat_model" text,
	"current_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personas_name_len" CHECK (char_length(btrim("personas"."name")) between 1 and 80),
	CONSTRAINT "personas_identity_len" CHECK (char_length("personas"."identity") <= 140),
	CONSTRAINT "personas_backstory_len" CHECK (char_length("personas"."backstory") <= 4000),
	CONSTRAINT "personas_voice_len" CHECK (char_length("personas"."voice_guide") <= 2000),
	CONSTRAINT "personas_values_len" CHECK (coalesce(array_length("personas"."values", 1), 0) <= 12),
	CONSTRAINT "personas_warmth_range" CHECK ("personas"."warmth" between 0 and 100),
	CONSTRAINT "personas_directness_range" CHECK ("personas"."directness" between 0 and 100),
	CONSTRAINT "personas_accent_hex" CHECK ("personas"."accent" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "personas_version_min" CHECK ("personas"."current_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "tool_calls" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"message_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"tool_id" text NOT NULL,
	"approval_id" text,
	"args" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"args_hash" text NOT NULL,
	"status" "tool_call_status" NOT NULL,
	"result" jsonb,
	"error" text,
	"decided_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "tool_calls_approval_id_unique" UNIQUE("approval_id")
);
--> statement-breakpoint
CREATE TABLE "tool_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"transport" "tool_transport" DEFAULT 'http' NOT NULL,
	"auth_header_name" text,
	"auth_header_ciphertext" "bytea",
	"status" "tool_source_status" DEFAULT 'untested' NOT NULL,
	"last_error" text,
	"last_checked_at" timestamp with time zone,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tools" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"tool_source_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"annotations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"kind" "tool_kind" DEFAULT 'unknown' NOT NULL,
	"permission" "tool_permission" DEFAULT 'off' NOT NULL,
	"fingerprint" text,
	"drifted" boolean DEFAULT false NOT NULL,
	CONSTRAINT "tools_auto_read_only" CHECK ("tools"."permission" <> 'auto' or "tools"."kind" = 'read')
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_settings" (
	"owner_id" text PRIMARY KEY NOT NULL,
	"default_chat_model" text DEFAULT 'ollama:gpt-oss:120b' NOT NULL,
	"features" jsonb DEFAULT '{"rooms":false,"evolution":false}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citations" ADD CONSTRAINT "citations_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citations" ADD CONSTRAINT "citations_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citations" ADD CONSTRAINT "citations_chunk_id_knowledge_chunks_id_fk" FOREIGN KEY ("chunk_id") REFERENCES "public"."knowledge_chunks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citations" ADD CONSTRAINT "citations_source_id_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citations" ADD CONSTRAINT "citations_tool_call_id_tool_calls_id_fk" FOREIGN KEY ("tool_call_id") REFERENCES "public"."tool_calls"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deployment" ADD CONSTRAINT "deployment_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_source_id_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_source_versions" ADD CONSTRAINT "knowledge_source_versions_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_source_versions" ADD CONSTRAINT "knowledge_source_versions_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_source_versions" ADD CONSTRAINT "knowledge_source_versions_source_id_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memory_items" ADD CONSTRAINT "memory_items_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memory_items" ADD CONSTRAINT "memory_items_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memory_items" ADD CONSTRAINT "memory_items_origin_message_id_messages_id_fk" FOREIGN KEY ("origin_message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persona_versions" ADD CONSTRAINT "persona_versions_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persona_versions" ADD CONSTRAINT "persona_versions_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personas" ADD CONSTRAINT "personas_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_sources" ADD CONSTRAINT "tool_sources_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_sources" ADD CONSTRAINT "tool_sources_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tools" ADD CONSTRAINT "tools_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tools" ADD CONSTRAINT "tools_tool_source_id_tool_sources_id_fk" FOREIGN KEY ("tool_source_id") REFERENCES "public"."tool_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_settings" ADD CONSTRAINT "workspace_settings_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "citations_message_n_uq" ON "citations" USING btree ("message_id","n");--> statement-breakpoint
CREATE INDEX "citations_owner_idx" ON "citations" USING btree ("owner_id","message_id");--> statement-breakpoint
CREATE INDEX "conversations_owner_idx" ON "conversations" USING btree ("owner_id","persona_id","last_message_at");--> statement-breakpoint
CREATE INDEX "knowledge_chunks_owner_idx" ON "knowledge_chunks" USING btree ("owner_id","persona_id");--> statement-breakpoint
CREATE INDEX "knowledge_chunks_source_idx" ON "knowledge_chunks" USING btree ("source_id","source_version");--> statement-breakpoint
CREATE INDEX "knowledge_chunks_tsv_idx" ON "knowledge_chunks" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "knowledge_chunks_embedding_idx" ON "knowledge_chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_source_versions_uq" ON "knowledge_source_versions" USING btree ("source_id","version");--> statement-breakpoint
CREATE INDEX "knowledge_source_versions_owner_idx" ON "knowledge_source_versions" USING btree ("owner_id","persona_id");--> statement-breakpoint
CREATE INDEX "knowledge_sources_owner_idx" ON "knowledge_sources" USING btree ("owner_id","persona_id");--> statement-breakpoint
CREATE INDEX "memory_items_owner_idx" ON "memory_items" USING btree ("owner_id","persona_id","status");--> statement-breakpoint
CREATE INDEX "messages_conversation_idx" ON "messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "messages_owner_idx" ON "messages" USING btree ("owner_id","conversation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "persona_versions_uq" ON "persona_versions" USING btree ("persona_id","version");--> statement-breakpoint
CREATE INDEX "persona_versions_owner_idx" ON "persona_versions" USING btree ("owner_id","persona_id");--> statement-breakpoint
CREATE UNIQUE INDEX "personas_owner_slug_uq" ON "personas" USING btree ("owner_id","slug");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "tool_calls_owner_idx" ON "tool_calls" USING btree ("owner_id","conversation_id");--> statement-breakpoint
CREATE INDEX "tool_sources_owner_idx" ON "tool_sources" USING btree ("owner_id","persona_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tools_source_name_uq" ON "tools" USING btree ("tool_source_id","name");--> statement-breakpoint
CREATE INDEX "tools_owner_idx" ON "tools" USING btree ("owner_id","tool_source_id");