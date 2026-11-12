CREATE TYPE "public"."schedule_delivery_content" AS ENUM('link', 'summary');--> statement-breakpoint
CREATE TYPE "public"."schedule_goal_outcome" AS ENUM('met', 'max_runs', 'ended');--> statement-breakpoint
CREATE TYPE "public"."schedule_mode" AS ENUM('recurring', 'goal');--> statement-breakpoint
CREATE TYPE "public"."schedule_paused_reason" AS ENUM('failures');--> statement-breakpoint
CREATE TYPE "public"."schedule_proposal_action" AS ENUM('create', 'update');--> statement-breakpoint
CREATE TYPE "public"."schedule_proposal_status" AS ENUM('proposed', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."schedule_target_kind" AS ENUM('persona', 'room');--> statement-breakpoint
CREATE TYPE "public"."scheduled_run_delivery" AS ENUM('none', 'pending', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."scheduled_run_reason" AS ENUM('missed', 'previous_active', 'daily_limit', 'rate_limited', 'did_not_finish', 'needs_sign_in', 'provider_not_configured', 'model_error', 'deadline_passed', 'schedule_deleted');--> statement-breakpoint
CREATE TYPE "public"."scheduled_run_status" AS ENUM('queued', 'running', 'awaiting_approval', 'completed', 'failed', 'skipped', 'expired', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."tool_call_decided_by" AS ENUM('owner', 'schedule');--> statement-breakpoint
CREATE TABLE "persona_schedules" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"target_kind" "schedule_target_kind" DEFAULT 'persona' NOT NULL,
	"persona_id" text,
	"room_id" text,
	"name" text NOT NULL,
	"instructions" text NOT NULL,
	"cadence" jsonb NOT NULL,
	"time_zone" text NOT NULL,
	"approval_deadline_hours" integer DEFAULT 24 NOT NULL,
	"max_runs_per_day" integer,
	"enabled" boolean DEFAULT true NOT NULL,
	"paused_reason" "schedule_paused_reason",
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"next_run_at" timestamp with time zone,
	"mode" "schedule_mode" DEFAULT 'recurring' NOT NULL,
	"goal_text" text,
	"max_runs" integer,
	"ends_at" timestamp with time zone,
	"runs_count" integer DEFAULT 0 NOT NULL,
	"goal_outcome" "schedule_goal_outcome",
	"delivery_url_ciphertext" "bytea",
	"delivery_secret_ciphertext" "bytea",
	"delivery_events" text[] DEFAULT '{}' NOT NULL,
	"delivery_content" "schedule_delivery_content" DEFAULT 'link' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "persona_schedules_target" CHECK (("persona_schedules"."target_kind" = 'persona' and "persona_schedules"."persona_id" is not null and "persona_schedules"."room_id" is null)
        or ("persona_schedules"."target_kind" = 'room' and "persona_schedules"."room_id" is not null and "persona_schedules"."persona_id" is null)),
	CONSTRAINT "persona_schedules_text_len" CHECK (char_length("persona_schedules"."name") between 1 and 80 and char_length("persona_schedules"."instructions") between 1 and 4000),
	CONSTRAINT "persona_schedules_limits" CHECK ("persona_schedules"."approval_deadline_hours" between 1 and 168
        and ("persona_schedules"."max_runs_per_day" is null or "persona_schedules"."max_runs_per_day" between 1 and 24)
        and "persona_schedules"."consecutive_failures" >= 0 and "persona_schedules"."runs_count" >= 0),
	CONSTRAINT "persona_schedules_goal" CHECK ("persona_schedules"."mode" = 'recurring'
        or ("persona_schedules"."goal_text" is not null and char_length("persona_schedules"."goal_text") between 1 and 2000
            and "persona_schedules"."max_runs" between 1 and 20)),
	CONSTRAINT "persona_schedules_delivery_events" CHECK ("persona_schedules"."delivery_events" <@ array['completed', 'needs_you', 'failed']::text[])
);
--> statement-breakpoint
CREATE TABLE "schedule_proposals" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"message_id" text NOT NULL,
	"action" "schedule_proposal_action" NOT NULL,
	"schedule_id" text,
	"proposed" jsonb NOT NULL,
	"status" "schedule_proposal_status" DEFAULT 'proposed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "schedule_proposals_update_target" CHECK ("schedule_proposals"."action" = 'create' or "schedule_proposals"."schedule_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "schedule_tool_preapprovals" (
	"owner_id" text NOT NULL,
	"schedule_id" text NOT NULL,
	"tool_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_tool_preapprovals_schedule_id_tool_id_pk" PRIMARY KEY("schedule_id","tool_id")
);
--> statement-breakpoint
CREATE TABLE "scheduled_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"schedule_id" text,
	"schedule_name" text NOT NULL,
	"persona_id" text NOT NULL,
	"occurrence" text NOT NULL,
	"run_number" integer NOT NULL,
	"status" "scheduled_run_status" NOT NULL,
	"reason" "scheduled_run_reason",
	"reason_detail" text,
	"conversation_id" text,
	"scheduled_for" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"approval_deadline" timestamp with time zone,
	"summary" text,
	"next_note" text,
	"delivery_status" "scheduled_run_delivery" DEFAULT 'none' NOT NULL,
	"delivery_attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheduled_runs_reason" CHECK ("scheduled_runs"."status" not in ('skipped', 'expired', 'cancelled') or "scheduled_runs"."reason" is not null),
	CONSTRAINT "scheduled_runs_notes_len" CHECK (coalesce(char_length("scheduled_runs"."summary"), 0) <= 1000 and coalesce(char_length("scheduled_runs"."next_note"), 0) <= 1000),
	CONSTRAINT "scheduled_runs_delivery_attempts" CHECK ("scheduled_runs"."delivery_attempts" between 0 and 3)
);
--> statement-breakpoint
ALTER TABLE "rate_limit_counters" DROP CONSTRAINT "rate_limit_counters_action";--> statement-breakpoint
ALTER TABLE "tool_calls" ADD COLUMN "decided_by" "tool_call_decided_by";--> statement-breakpoint
ALTER TABLE "tool_calls" ADD COLUMN "schedule_id" text;--> statement-breakpoint
ALTER TABLE "persona_schedules" ADD CONSTRAINT "persona_schedules_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persona_schedules" ADD CONSTRAINT "persona_schedules_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_proposals" ADD CONSTRAINT "schedule_proposals_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_proposals" ADD CONSTRAINT "schedule_proposals_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_proposals" ADD CONSTRAINT "schedule_proposals_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_proposals" ADD CONSTRAINT "schedule_proposals_schedule_id_persona_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."persona_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_tool_preapprovals" ADD CONSTRAINT "schedule_tool_preapprovals_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_tool_preapprovals" ADD CONSTRAINT "schedule_tool_preapprovals_schedule_id_persona_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."persona_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_tool_preapprovals" ADD CONSTRAINT "schedule_tool_preapprovals_tool_id_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_runs" ADD CONSTRAINT "scheduled_runs_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_runs" ADD CONSTRAINT "scheduled_runs_schedule_id_persona_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."persona_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_runs" ADD CONSTRAINT "scheduled_runs_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_runs" ADD CONSTRAINT "scheduled_runs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "persona_schedules_name_uq" ON "persona_schedules" USING btree ("persona_id",lower("name"));--> statement-breakpoint
CREATE INDEX "persona_schedules_due_idx" ON "persona_schedules" USING btree ("owner_id","enabled","next_run_at");--> statement-breakpoint
CREATE INDEX "schedule_proposals_owner_idx" ON "schedule_proposals" USING btree ("owner_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_runs_occurrence_uq" ON "scheduled_runs" USING btree ("schedule_id","occurrence");--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_runs_conversation_uq" ON "scheduled_runs" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "scheduled_runs_owner_status_idx" ON "scheduled_runs" USING btree ("owner_id","status");--> statement-breakpoint
CREATE INDEX "scheduled_runs_schedule_idx" ON "scheduled_runs" USING btree ("schedule_id","scheduled_for");--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_schedule_id_persona_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."persona_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rate_limit_counters" ADD CONSTRAINT "rate_limit_counters_action" CHECK ("rate_limit_counters"."action" in ('chat_reply', 'tool_execution', 'source_ingest', 'oauth_sign_in', 'scheduled_run', 'schedule_proposal'));