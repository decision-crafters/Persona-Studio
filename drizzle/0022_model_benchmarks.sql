CREATE TYPE "public"."benchmark_check_status" AS ENUM('pass', 'fail', 'error');--> statement-breakpoint
ALTER TYPE "public"."run_kind" ADD VALUE 'benchmark';--> statement-breakpoint
CREATE TABLE "benchmark_results" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"check_id" text NOT NULL,
	"status" "benchmark_check_status" NOT NULL,
	"ms" integer NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"excerpt" text DEFAULT '' NOT NULL,
	"calls" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "benchmark_results_text_len" CHECK (char_length("benchmark_results"."reason") <= 300 AND char_length("benchmark_results"."excerpt") <= 300)
);
--> statement-breakpoint
CREATE TABLE "benchmark_runs" (
	"run_id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"model_id" text NOT NULL,
	"suite_version" integer NOT NULL,
	"calls_used" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "benchmark_runs_model_len" CHECK (char_length("benchmark_runs"."model_id") <= 200)
);
--> statement-breakpoint
ALTER TABLE "rate_limit_counters" DROP CONSTRAINT "rate_limit_counters_action";--> statement-breakpoint
ALTER TABLE "benchmark_results" ADD CONSTRAINT "benchmark_results_run_id_benchmark_runs_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."benchmark_runs"("run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "benchmark_results" ADD CONSTRAINT "benchmark_results_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "benchmark_runs" ADD CONSTRAINT "benchmark_runs_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "benchmark_runs" ADD CONSTRAINT "benchmark_runs_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "benchmark_results_run_check_uq" ON "benchmark_results" USING btree ("run_id","check_id");--> statement-breakpoint
CREATE UNIQUE INDEX "benchmark_runs_one_active_uq" ON "benchmark_runs" USING btree ("owner_id") WHERE "benchmark_runs"."active";--> statement-breakpoint
CREATE INDEX "benchmark_runs_owner_model_created_idx" ON "benchmark_runs" USING btree ("owner_id","model_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "rate_limit_counters" ADD CONSTRAINT "rate_limit_counters_action" CHECK ("rate_limit_counters"."action" in ('chat_reply', 'tool_execution', 'source_ingest', 'oauth_sign_in', 'scheduled_run', 'schedule_proposal', 'webhook_test', 'drive_check', 'research_run', 'artifact_upload', 'benchmark_run'));