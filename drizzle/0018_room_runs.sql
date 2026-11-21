CREATE TYPE "public"."room_run_end_reason" AS ENUM('goal_met', 'round_limit', 'time_limit', 'token_limit', 'stopped', 'expired', 'failed', 'too_few_members', 'rooms_off');--> statement-breakpoint
CREATE TYPE "public"."room_run_start_kind" AS ENUM('manual', 'schedule');--> statement-breakpoint
ALTER TYPE "public"."run_kind" ADD VALUE 'room';--> statement-breakpoint
ALTER TYPE "public"."run_status" ADD VALUE 'awaiting_approval' BEFORE 'complete';--> statement-breakpoint
ALTER TYPE "public"."schedule_paused_reason" ADD VALUE 'target_missing';--> statement-breakpoint
ALTER TYPE "public"."scheduled_run_reason" ADD VALUE 'room_busy';--> statement-breakpoint
CREATE TABLE "room_runs" (
	"run_id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"room_id" text NOT NULL,
	"goal" text NOT NULL,
	"start_kind" "room_run_start_kind" DEFAULT 'manual' NOT NULL,
	"scheduled_run_id" text,
	"limits" jsonb NOT NULL,
	"rounds_done" integer DEFAULT 0 NOT NULL,
	"tokens_used" integer DEFAULT 0 NOT NULL,
	"active_ms" bigint DEFAULT 0 NOT NULL,
	"typing_until" timestamp with time zone,
	"approval_deadline" timestamp with time zone,
	"pending_tool_call_id" text,
	"outcome_id" text,
	"end_reason" "room_run_end_reason",
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "room_runs_goal_len" CHECK (char_length("room_runs"."goal") BETWEEN 1 AND 1000),
	CONSTRAINT "room_runs_end_reason" CHECK (("room_runs"."end_reason" IS NULL) = ("room_runs"."ended_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "persona_schedules" DROP CONSTRAINT "persona_schedules_target";--> statement-breakpoint
ALTER TABLE "scheduled_runs" ALTER COLUMN "persona_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "room_rounds" ADD COLUMN "run_id" text;--> statement-breakpoint
ALTER TABLE "room_rounds" ADD COLUMN "run_position" integer;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "active_run_id" text;--> statement-breakpoint
ALTER TABLE "scheduled_runs" ADD COLUMN "room_id" text;--> statement-breakpoint
ALTER TABLE "room_runs" ADD CONSTRAINT "room_runs_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_runs" ADD CONSTRAINT "room_runs_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_runs" ADD CONSTRAINT "room_runs_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_runs" ADD CONSTRAINT "room_runs_scheduled_run_id_scheduled_runs_id_fk" FOREIGN KEY ("scheduled_run_id") REFERENCES "public"."scheduled_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_runs" ADD CONSTRAINT "room_runs_outcome_id_room_outcomes_id_fk" FOREIGN KEY ("outcome_id") REFERENCES "public"."room_outcomes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "room_runs_owner_room_created_idx" ON "room_runs" USING btree ("owner_id","room_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "room_runs_one_active_uq" ON "room_runs" USING btree ("room_id") WHERE "room_runs"."ended_at" IS NULL;--> statement-breakpoint
ALTER TABLE "persona_schedules" ADD CONSTRAINT "persona_schedules_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_rounds" ADD CONSTRAINT "room_rounds_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_runs" ADD CONSTRAINT "scheduled_runs_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "room_rounds_run_idx" ON "room_rounds" USING btree ("run_id");--> statement-breakpoint
ALTER TABLE "persona_schedules" ADD CONSTRAINT "persona_schedules_target" CHECK (("persona_schedules"."target_kind" = 'persona' and "persona_schedules"."persona_id" is not null and "persona_schedules"."room_id" is null)
        or ("persona_schedules"."target_kind" = 'room' and "persona_schedules"."persona_id" is null));--> statement-breakpoint
ALTER TABLE "scheduled_runs" ADD CONSTRAINT "scheduled_runs_one_target" CHECK (not ("scheduled_runs"."persona_id" is not null and "scheduled_runs"."room_id" is not null));