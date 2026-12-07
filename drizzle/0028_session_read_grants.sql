CREATE TYPE "public"."grant_session_end" AS ENUM('idle', 'owner', 'run_ended');--> statement-breakpoint
CREATE TYPE "public"."session_grant_stop" AS ENUM('owner', 'left');--> statement-breakpoint
ALTER TYPE "public"."tool_call_decided_by" ADD VALUE 'session';--> statement-breakpoint
CREATE TABLE "grant_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"room_run_id" text,
	"started_at" timestamp with time zone NOT NULL,
	"last_activity_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"end_reason" "grant_session_end",
	CONSTRAINT "grant_sessions_end_reason" CHECK (("grant_sessions"."ended_at" is null) = ("grant_sessions"."end_reason" is null))
);
--> statement-breakpoint
CREATE TABLE "session_read_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"session_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"tool_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"server_url" text NOT NULL,
	"grants_made" smallint NOT NULL,
	"allowance" smallint NOT NULL,
	"calls_used" smallint NOT NULL,
	"stopped_at" timestamp with time zone,
	"stop_reason" "session_grant_stop",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_read_grants_steps" CHECK ("session_read_grants"."grants_made" between 1 and 3),
	CONSTRAINT "session_read_grants_allowance" CHECK ("session_read_grants"."allowance" in (25, 75, 100)),
	CONSTRAINT "session_read_grants_used" CHECK ("session_read_grants"."calls_used" between 0 and "session_read_grants"."allowance"),
	CONSTRAINT "session_read_grants_fingerprint" CHECK ("session_read_grants"."fingerprint" <> ''),
	CONSTRAINT "session_read_grants_stop_reason" CHECK (("session_read_grants"."stopped_at" is null) = ("session_read_grants"."stop_reason" is null))
);
--> statement-breakpoint
ALTER TABLE "tool_calls" ADD COLUMN "session_grant_id" text;--> statement-breakpoint
ALTER TABLE "grant_sessions" ADD CONSTRAINT "grant_sessions_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grant_sessions" ADD CONSTRAINT "grant_sessions_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grant_sessions" ADD CONSTRAINT "grant_sessions_room_run_id_room_runs_run_id_fk" FOREIGN KEY ("room_run_id") REFERENCES "public"."room_runs"("run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_read_grants" ADD CONSTRAINT "session_read_grants_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_read_grants" ADD CONSTRAINT "session_read_grants_session_id_grant_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."grant_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_read_grants" ADD CONSTRAINT "session_read_grants_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_read_grants" ADD CONSTRAINT "session_read_grants_tool_id_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "grant_sessions_open_own_uq" ON "grant_sessions" USING btree ("owner_id","conversation_id") WHERE "grant_sessions"."ended_at" is null and "grant_sessions"."room_run_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "grant_sessions_open_run_uq" ON "grant_sessions" USING btree ("owner_id","room_run_id") WHERE "grant_sessions"."ended_at" is null and "grant_sessions"."room_run_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "session_read_grants_uq" ON "session_read_grants" USING btree ("owner_id","session_id","persona_id","tool_id");--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_session_grant_id_session_read_grants_id_fk" FOREIGN KEY ("session_grant_id") REFERENCES "public"."session_read_grants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tool_calls_session_grant_idx" ON "tool_calls" USING btree ("session_grant_id") WHERE "tool_calls"."session_grant_id" is not null;