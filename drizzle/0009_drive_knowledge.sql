CREATE TYPE "public"."drive_check_outcome" AS ENUM('running', 'complete', 'partial', 'paused', 'failed');--> statement-breakpoint
CREATE TYPE "public"."drive_check_trigger" AS ENUM('scheduled', 'manual');--> statement-breakpoint
CREATE TYPE "public"."drive_document_origin" AS ENUM('reply', 'brief', 'owner_text', 'persona_proposal');--> statement-breakpoint
CREATE TYPE "public"."drive_document_status" AS ENUM('proposed', 'prepared', 'creating', 'created', 'failed', 'declined');--> statement-breakpoint
CREATE TYPE "public"."drive_document_type" AS ENUM('doc', 'sheet', 'text_file');--> statement-breakpoint
CREATE TYPE "public"."drive_pending_status" AS ENUM('pending', 'confirmed', 'declined');--> statement-breakpoint
CREATE TYPE "public"."drive_selection_kind" AS ENUM('file', 'folder');--> statement-breakpoint
ALTER TYPE "public"."knowledge_source_kind" ADD VALUE 'drive';--> statement-breakpoint
CREATE TABLE "drive_check_settings" (
	"persona_id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"auto_check" boolean DEFAULT true NOT NULL,
	"next_check_at" timestamp with time zone,
	"lease_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "drive_checks" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"trigger" "drive_check_trigger" NOT NULL,
	"outcome" "drive_check_outcome" DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"changed" integer DEFAULT 0 NOT NULL,
	"removed" integer DEFAULT 0 NOT NULL,
	"added_pending" integer DEFAULT 0 NOT NULL,
	"skipped" integer DEFAULT 0 NOT NULL,
	"reason" text
);
--> statement-breakpoint
CREATE TABLE "drive_document_creations" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"tool_source_id" text,
	"origin" "drive_document_origin" NOT NULL,
	"origin_ref" text,
	"title" text NOT NULL,
	"parent_id" text,
	"doc_type" "drive_document_type" NOT NULL,
	"content_blob_path" text NOT NULL,
	"content_hash" text NOT NULL,
	"status" "drive_document_status" NOT NULL,
	"approved_at" timestamp with time zone,
	"created_file_id" text,
	"created_view_url" text,
	"created_mime_type" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drive_document_creations_title" CHECK (char_length("drive_document_creations"."title") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "drive_files" (
	"source_id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"tool_source_id" text,
	"drive_file_id" text NOT NULL,
	"title" text NOT NULL,
	"mime_type" text NOT NULL,
	"view_url" text NOT NULL,
	"modified_time" timestamp with time zone NOT NULL,
	"last_checked_at" timestamp with time zone,
	"removed_reason" text,
	"removed_dismissed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "drive_files_view_url_https" CHECK ("drive_files"."view_url" like 'https://%')
);
--> statement-breakpoint
CREATE TABLE "drive_pending_additions" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"selection_id" text NOT NULL,
	"drive_file_id" text NOT NULL,
	"title" text NOT NULL,
	"mime_type" text NOT NULL,
	"modified_time" timestamp with time zone NOT NULL,
	"status" "drive_pending_status" DEFAULT 'pending' NOT NULL,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drive_selection_files" (
	"selection_id" text NOT NULL,
	"source_id" text NOT NULL,
	"owner_id" text NOT NULL,
	CONSTRAINT "drive_selection_files_selection_id_source_id_pk" PRIMARY KEY("selection_id","source_id")
);
--> statement-breakpoint
CREATE TABLE "drive_selections" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"tool_source_id" text,
	"kind" "drive_selection_kind" NOT NULL,
	"drive_id" text NOT NULL,
	"title" text NOT NULL,
	"confirmed_at" timestamp with time zone NOT NULL,
	"cursor" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rate_limit_counters" DROP CONSTRAINT "rate_limit_counters_action";--> statement-breakpoint
ALTER TABLE "drive_check_settings" ADD CONSTRAINT "drive_check_settings_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_check_settings" ADD CONSTRAINT "drive_check_settings_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_checks" ADD CONSTRAINT "drive_checks_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_checks" ADD CONSTRAINT "drive_checks_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_document_creations" ADD CONSTRAINT "drive_document_creations_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_document_creations" ADD CONSTRAINT "drive_document_creations_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_document_creations" ADD CONSTRAINT "drive_document_creations_tool_source_id_tool_sources_id_fk" FOREIGN KEY ("tool_source_id") REFERENCES "public"."tool_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_files" ADD CONSTRAINT "drive_files_source_id_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_files" ADD CONSTRAINT "drive_files_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_files" ADD CONSTRAINT "drive_files_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_files" ADD CONSTRAINT "drive_files_tool_source_id_tool_sources_id_fk" FOREIGN KEY ("tool_source_id") REFERENCES "public"."tool_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_pending_additions" ADD CONSTRAINT "drive_pending_additions_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_pending_additions" ADD CONSTRAINT "drive_pending_additions_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_pending_additions" ADD CONSTRAINT "drive_pending_additions_selection_id_drive_selections_id_fk" FOREIGN KEY ("selection_id") REFERENCES "public"."drive_selections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_selection_files" ADD CONSTRAINT "drive_selection_files_selection_id_drive_selections_id_fk" FOREIGN KEY ("selection_id") REFERENCES "public"."drive_selections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_selection_files" ADD CONSTRAINT "drive_selection_files_source_id_drive_files_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."drive_files"("source_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_selection_files" ADD CONSTRAINT "drive_selection_files_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_selections" ADD CONSTRAINT "drive_selections_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_selections" ADD CONSTRAINT "drive_selections_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_selections" ADD CONSTRAINT "drive_selections_tool_source_id_tool_sources_id_fk" FOREIGN KEY ("tool_source_id") REFERENCES "public"."tool_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "drive_check_settings_due_idx" ON "drive_check_settings" USING btree ("next_check_at");--> statement-breakpoint
CREATE INDEX "drive_checks_owner_idx" ON "drive_checks" USING btree ("owner_id","persona_id","started_at");--> statement-breakpoint
CREATE INDEX "drive_document_creations_owner_idx" ON "drive_document_creations" USING btree ("owner_id","persona_id");--> statement-breakpoint
CREATE UNIQUE INDEX "drive_files_persona_file_uq" ON "drive_files" USING btree ("persona_id","drive_file_id");--> statement-breakpoint
CREATE INDEX "drive_files_owner_idx" ON "drive_files" USING btree ("owner_id","persona_id");--> statement-breakpoint
CREATE UNIQUE INDEX "drive_pending_selection_file_uq" ON "drive_pending_additions" USING btree ("selection_id","drive_file_id");--> statement-breakpoint
CREATE INDEX "drive_pending_owner_idx" ON "drive_pending_additions" USING btree ("owner_id","persona_id","status");--> statement-breakpoint
CREATE INDEX "drive_selection_files_source_idx" ON "drive_selection_files" USING btree ("owner_id","source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "drive_selections_persona_kind_id_uq" ON "drive_selections" USING btree ("persona_id","kind","drive_id");--> statement-breakpoint
CREATE INDEX "drive_selections_owner_idx" ON "drive_selections" USING btree ("owner_id","persona_id");--> statement-breakpoint
ALTER TABLE "rate_limit_counters" ADD CONSTRAINT "rate_limit_counters_action" CHECK ("rate_limit_counters"."action" in ('chat_reply', 'tool_execution', 'source_ingest', 'oauth_sign_in', 'scheduled_run', 'schedule_proposal', 'webhook_test', 'drive_check'));