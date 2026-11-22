CREATE TYPE "public"."artifact_notion_origin" AS ENUM('owner', 'persona_proposal');--> statement-breakpoint
CREATE TYPE "public"."artifact_notion_status" AS ENUM('proposed', 'prepared', 'creating', 'created', 'failed', 'declined');--> statement-breakpoint
CREATE TYPE "public"."artifact_origin" AS ENUM('chat', 'research_run', 'book_chapter', 'upload', 'owner_edit', 'skill_run');--> statement-breakpoint
CREATE TYPE "public"."artifact_proposal_action" AS ENUM('create', 'revise');--> statement-breakpoint
CREATE TYPE "public"."artifact_proposal_status" AS ENUM('proposed', 'approved', 'declined');--> statement-breakpoint
CREATE TYPE "public"."artifact_type" AS ENUM('markdown', 'pdf', 'write_tool_file', 'research_brief', 'book_chapter');--> statement-breakpoint
CREATE TYPE "public"."artifact_version_origin" AS ENUM('persona_proposal', 'owner_save', 'owner_upload', 'owner_edit', 'research_brief', 'book_chapter', 'write_tool', 'restore');--> statement-breakpoint
CREATE TABLE "artifact_citations" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"artifact_version_id" text NOT NULL,
	"n" text NOT NULL,
	"kind" "citation_kind" NOT NULL,
	"source_id" text,
	"source_version" integer,
	"tool_call_id" text,
	"source_title" text NOT NULL,
	"source_kind" text NOT NULL,
	"source_link" text,
	"location" text DEFAULT '' NOT NULL,
	"passage" text NOT NULL,
	"context_before" text DEFAULT '' NOT NULL,
	"context_after" text DEFAULT '' NOT NULL,
	CONSTRAINT "artifact_citations_context_len" CHECK (char_length("artifact_citations"."context_before") <= 600 and char_length("artifact_citations"."context_after") <= 600)
);
--> statement-breakpoint
CREATE TABLE "artifact_notion_exports" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"artifact_id" text,
	"artifact_version" integer,
	"tool_source_id" text,
	"origin" "artifact_notion_origin" NOT NULL,
	"origin_ref" text,
	"title" text NOT NULL,
	"parent_id" text,
	"parent_title" text,
	"content_blob_path" text NOT NULL,
	"content_hash" text NOT NULL,
	"status" "artifact_notion_status" NOT NULL,
	"approved_at" timestamp with time zone,
	"created_page_id" text,
	"created_page_url" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artifact_notion_exports_title" CHECK (char_length(btrim("artifact_notion_exports"."title")) between 1 and 200),
	CONSTRAINT "artifact_notion_exports_page_url" CHECK ("artifact_notion_exports"."created_page_url" is null or "artifact_notion_exports"."created_page_url" like 'https://%'),
	CONSTRAINT "artifact_notion_exports_created" CHECK ("artifact_notion_exports"."status" <> 'created' or ("artifact_notion_exports"."created_page_id" is not null and "artifact_notion_exports"."created_page_url" is not null))
);
--> statement-breakpoint
CREATE TABLE "artifact_proposals" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"message_id" text NOT NULL,
	"action" "artifact_proposal_action" NOT NULL,
	"target_artifact_id" text,
	"base_version" integer,
	"type" "artifact_type" NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"mime_type" text NOT NULL,
	"content_blob_path" text NOT NULL,
	"content_hash" text NOT NULL,
	"byte_size" integer NOT NULL,
	"citations_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "artifact_proposal_status" DEFAULT 'proposed' NOT NULL,
	"created_artifact_id" text,
	"created_version" integer,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artifact_proposals_title" CHECK (char_length(btrim("artifact_proposals"."title")) between 1 and 200),
	CONSTRAINT "artifact_proposals_summary" CHECK ("artifact_proposals"."summary" is null or char_length("artifact_proposals"."summary") <= 500),
	CONSTRAINT "artifact_proposals_action_target" CHECK (("artifact_proposals"."action" = 'create' and "artifact_proposals"."target_artifact_id" is null and "artifact_proposals"."base_version" is null)
        or ("artifact_proposals"."action" = 'revise' and "artifact_proposals"."target_artifact_id" is not null and "artifact_proposals"."base_version" is not null)),
	CONSTRAINT "artifact_proposals_decided" CHECK ("artifact_proposals"."status" = 'proposed' or "artifact_proposals"."decided_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "artifact_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"artifact_id" text NOT NULL,
	"version" integer NOT NULL,
	"origin" "artifact_version_origin" NOT NULL,
	"summary" text,
	"filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"blob_path" text NOT NULL,
	"byte_size" integer NOT NULL,
	"sha256" text NOT NULL,
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artifact_versions_version" CHECK ("artifact_versions"."version" >= 1),
	CONSTRAINT "artifact_versions_filename" CHECK (char_length("artifact_versions"."filename") between 1 and 200),
	CONSTRAINT "artifact_versions_byte_size" CHECK ("artifact_versions"."byte_size" >= 0),
	CONSTRAINT "artifact_versions_sha256" CHECK ("artifact_versions"."sha256" ~ '^[0-9a-fA-F]{64}$'),
	CONSTRAINT "artifact_versions_summary" CHECK ("artifact_versions"."summary" is null or char_length("artifact_versions"."summary") <= 500)
);
--> statement-breakpoint
CREATE TABLE "artifacts" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"type" "artifact_type" NOT NULL,
	"origin" "artifact_origin" NOT NULL,
	"title" text NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"run_id" text,
	"origin_ref" text,
	"skill_run_id" text,
	"skill_name" text,
	"skill_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artifacts_title" CHECK (char_length(btrim("artifacts"."title")) between 1 and 200),
	CONSTRAINT "artifacts_current_version" CHECK ("artifacts"."current_version" >= 1),
	CONSTRAINT "artifacts_skill_name_len" CHECK ("artifacts"."skill_name" is null or char_length(btrim("artifacts"."skill_name")) between 1 and 200),
	CONSTRAINT "artifacts_skill_version_len" CHECK ("artifacts"."skill_version" is null or char_length(btrim("artifacts"."skill_version")) between 1 and 64),
	CONSTRAINT "artifacts_skill_origin" CHECK ("artifacts"."origin" = 'skill_run' or ("artifacts"."skill_run_id" is null and "artifacts"."skill_name" is null and "artifacts"."skill_version" is null))
);
--> statement-breakpoint
ALTER TABLE "rate_limit_counters" DROP CONSTRAINT "rate_limit_counters_action";--> statement-breakpoint
ALTER TABLE "artifact_citations" ADD CONSTRAINT "artifact_citations_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_citations" ADD CONSTRAINT "artifact_citations_artifact_version_id_artifact_versions_id_fk" FOREIGN KEY ("artifact_version_id") REFERENCES "public"."artifact_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_citations" ADD CONSTRAINT "artifact_citations_source_id_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_citations" ADD CONSTRAINT "artifact_citations_tool_call_id_tool_calls_id_fk" FOREIGN KEY ("tool_call_id") REFERENCES "public"."tool_calls"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_notion_exports" ADD CONSTRAINT "artifact_notion_exports_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_notion_exports" ADD CONSTRAINT "artifact_notion_exports_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_notion_exports" ADD CONSTRAINT "artifact_notion_exports_artifact_id_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."artifacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_notion_exports" ADD CONSTRAINT "artifact_notion_exports_tool_source_id_tool_sources_id_fk" FOREIGN KEY ("tool_source_id") REFERENCES "public"."tool_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_proposals" ADD CONSTRAINT "artifact_proposals_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_proposals" ADD CONSTRAINT "artifact_proposals_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_proposals" ADD CONSTRAINT "artifact_proposals_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_proposals" ADD CONSTRAINT "artifact_proposals_target_artifact_id_artifacts_id_fk" FOREIGN KEY ("target_artifact_id") REFERENCES "public"."artifacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_proposals" ADD CONSTRAINT "artifact_proposals_created_artifact_id_artifacts_id_fk" FOREIGN KEY ("created_artifact_id") REFERENCES "public"."artifacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_versions" ADD CONSTRAINT "artifact_versions_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_versions" ADD CONSTRAINT "artifact_versions_artifact_id_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."artifacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "artifact_citations_version_n_uq" ON "artifact_citations" USING btree ("artifact_version_id","n");--> statement-breakpoint
CREATE INDEX "artifact_citations_owner_idx" ON "artifact_citations" USING btree ("owner_id","artifact_version_id");--> statement-breakpoint
CREATE INDEX "artifact_notion_exports_owner_idx" ON "artifact_notion_exports" USING btree ("owner_id","persona_id");--> statement-breakpoint
CREATE INDEX "artifact_proposals_owner_idx" ON "artifact_proposals" USING btree ("owner_id","persona_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "artifact_versions_artifact_version_uq" ON "artifact_versions" USING btree ("artifact_id","version");--> statement-breakpoint
CREATE INDEX "artifact_versions_owner_idx" ON "artifact_versions" USING btree ("owner_id","artifact_id");--> statement-breakpoint
CREATE INDEX "artifacts_owner_updated_idx" ON "artifacts" USING btree ("owner_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "artifacts_owner_persona_type_idx" ON "artifacts" USING btree ("owner_id","persona_id","type","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "artifacts_run_uq" ON "artifacts" USING btree ("owner_id","run_id") WHERE "artifacts"."run_id" is not null;--> statement-breakpoint
ALTER TABLE "rate_limit_counters" ADD CONSTRAINT "rate_limit_counters_action" CHECK ("rate_limit_counters"."action" in ('chat_reply', 'tool_execution', 'source_ingest', 'oauth_sign_in', 'scheduled_run', 'schedule_proposal', 'webhook_test', 'drive_check', 'research_run', 'artifact_upload'));