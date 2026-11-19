CREATE TYPE "public"."research_page_source" AS ENUM('built_in', 'reader_tool');--> statement-breakpoint
CREATE TYPE "public"."research_step_kind" AS ENUM('search', 'read', 'note', 'skip', 'limit', 'stop', 'error', 'finder');--> statement-breakpoint
CREATE TYPE "public"."run_kind" AS ENUM('research');--> statement-breakpoint
CREATE TYPE "public"."run_search_grant" AS ENUM('auto', 'run_grant');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('queued', 'running', 'complete', 'stopped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."source_proposal_status" AS ENUM('proposed', 'approved', 'rejected', 'already_in_knowledge');--> statement-breakpoint
CREATE TABLE "research_briefs" (
	"run_id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"text" text NOT NULL,
	"grounded" boolean DEFAULT false NOT NULL,
	"incomplete" boolean DEFAULT false NOT NULL,
	"invalid_markers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "research_citations" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"run_id" text NOT NULL,
	"n" text NOT NULL,
	"note_id" text,
	"page_id" text,
	"source_title" text NOT NULL,
	"url" text NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"passage" text NOT NULL,
	"context_before" text DEFAULT '' NOT NULL,
	"context_after" text DEFAULT '' NOT NULL,
	CONSTRAINT "research_citations_context_len" CHECK (char_length("research_citations"."context_before") <= 600 and char_length("research_citations"."context_after") <= 600)
);
--> statement-breakpoint
CREATE TABLE "research_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"run_id" text NOT NULL,
	"page_id" text NOT NULL,
	"quote" text NOT NULL,
	"quote_offset" integer NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "research_notes_quote_len" CHECK (char_length("research_notes"."quote") between 1 and 1200),
	CONSTRAINT "research_notes_note_len" CHECK ("research_notes"."note" is null or char_length("research_notes"."note") <= 500)
);
--> statement-breakpoint
CREATE TABLE "research_pages" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"run_id" text NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"snapshot_blob_path" text NOT NULL,
	"snapshot_bytes" integer NOT NULL,
	"fetched_via" "research_page_source" DEFAULT 'built_in' NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "research_runs" (
	"run_id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"question" text NOT NULL,
	"scope_note" text,
	"search_tool_id" text,
	"search_grant" "run_search_grant" NOT NULL,
	"granted_at" timestamp with time zone,
	"finder_tool_id" text,
	"finder_status_tool_id" text,
	"reader_tool_id" text,
	"finder_used" boolean DEFAULT false NOT NULL,
	"max_searches" integer DEFAULT 5 NOT NULL,
	"max_pages" integer DEFAULT 10 NOT NULL,
	"searches_used" integer DEFAULT 0 NOT NULL,
	"pages_used" integer DEFAULT 0 NOT NULL,
	"limit_reached" boolean DEFAULT false NOT NULL,
	CONSTRAINT "research_runs_question_len" CHECK (char_length("research_runs"."question") between 3 and 500),
	CONSTRAINT "research_runs_scope_len" CHECK ("research_runs"."scope_note" is null or char_length("research_runs"."scope_note") <= 1000),
	CONSTRAINT "research_runs_grant" CHECK ("research_runs"."search_grant" = 'auto' or "research_runs"."granted_at" is not null),
	CONSTRAINT "research_runs_finder_status" CHECK ("research_runs"."finder_status_tool_id" is null or "research_runs"."finder_tool_id" is not null),
	CONSTRAINT "research_runs_max_bounds" CHECK ("research_runs"."max_searches" between 1 and 20 and "research_runs"."max_pages" between 1 and 40),
	CONSTRAINT "research_runs_used_bounds" CHECK ("research_runs"."searches_used" between 0 and "research_runs"."max_searches" and "research_runs"."pages_used" between 0 and "research_runs"."max_pages")
);
--> statement-breakpoint
CREATE TABLE "research_steps" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"run_id" text NOT NULL,
	"seq" integer NOT NULL,
	"kind" "research_step_kind" NOT NULL,
	"detail" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"persona_id" text,
	"kind" "run_kind" NOT NULL,
	"status" "run_status" DEFAULT 'queued' NOT NULL,
	"workflow_run_id" text,
	"stop_requested" boolean DEFAULT false NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "runs_workflow_run_id_unique" UNIQUE("workflow_run_id"),
	CONSTRAINT "runs_research_has_persona" CHECK ("runs"."kind" <> 'research' or "runs"."persona_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "source_proposals" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"run_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"page_id" text NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"status" "source_proposal_status" DEFAULT 'proposed' NOT NULL,
	"knowledge_source_id" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "research_briefs" ADD CONSTRAINT "research_briefs_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_briefs" ADD CONSTRAINT "research_briefs_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_citations" ADD CONSTRAINT "research_citations_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_citations" ADD CONSTRAINT "research_citations_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_citations" ADD CONSTRAINT "research_citations_note_id_research_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."research_notes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_citations" ADD CONSTRAINT "research_citations_page_id_research_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."research_pages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_notes" ADD CONSTRAINT "research_notes_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_notes" ADD CONSTRAINT "research_notes_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_notes" ADD CONSTRAINT "research_notes_page_id_research_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."research_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_pages" ADD CONSTRAINT "research_pages_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_pages" ADD CONSTRAINT "research_pages_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_runs" ADD CONSTRAINT "research_runs_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_runs" ADD CONSTRAINT "research_runs_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_runs" ADD CONSTRAINT "research_runs_search_tool_id_tools_id_fk" FOREIGN KEY ("search_tool_id") REFERENCES "public"."tools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_runs" ADD CONSTRAINT "research_runs_finder_tool_id_tools_id_fk" FOREIGN KEY ("finder_tool_id") REFERENCES "public"."tools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_runs" ADD CONSTRAINT "research_runs_finder_status_tool_id_tools_id_fk" FOREIGN KEY ("finder_status_tool_id") REFERENCES "public"."tools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_runs" ADD CONSTRAINT "research_runs_reader_tool_id_tools_id_fk" FOREIGN KEY ("reader_tool_id") REFERENCES "public"."tools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_steps" ADD CONSTRAINT "research_steps_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "research_steps" ADD CONSTRAINT "research_steps_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_proposals" ADD CONSTRAINT "source_proposals_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_proposals" ADD CONSTRAINT "source_proposals_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_proposals" ADD CONSTRAINT "source_proposals_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_proposals" ADD CONSTRAINT "source_proposals_page_id_research_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."research_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_proposals" ADD CONSTRAINT "source_proposals_knowledge_source_id_knowledge_sources_id_fk" FOREIGN KEY ("knowledge_source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "research_citations_run_n_uq" ON "research_citations" USING btree ("run_id","n");--> statement-breakpoint
CREATE UNIQUE INDEX "research_pages_run_url_uq" ON "research_pages" USING btree ("run_id","url");--> statement-breakpoint
CREATE UNIQUE INDEX "research_steps_run_seq_uq" ON "research_steps" USING btree ("run_id","seq");--> statement-breakpoint
CREATE INDEX "runs_owner_persona_created_idx" ON "runs" USING btree ("owner_id","persona_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "source_proposals_run_page_uq" ON "source_proposals" USING btree ("run_id","page_id");