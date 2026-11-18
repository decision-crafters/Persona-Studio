CREATE TYPE "public"."room_agreement" AS ENUM('agree', 'disagree', 'unclear');--> statement-breakpoint
CREATE TYPE "public"."room_outcome_status" AS ENUM('draft', 'accepted', 'discarded');--> statement-breakpoint
CREATE TYPE "public"."room_round_kind" AS ENUM('message', 'discuss');--> statement-breakpoint
CREATE TYPE "public"."room_round_status" AS ENUM('running', 'complete', 'stopped');--> statement-breakpoint
CREATE TYPE "public"."room_round_style" AS ENUM('independent', 'in_turn');--> statement-breakpoint
ALTER TYPE "public"."conversation_kind" ADD VALUE 'room';--> statement-breakpoint
CREATE TABLE "room_members" (
	"room_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"position" integer NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "room_members_room_id_persona_id_pk" PRIMARY KEY("room_id","persona_id")
);
--> statement-breakpoint
CREATE TABLE "room_outcomes" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"room_id" text NOT NULL,
	"status" "room_outcome_status" DEFAULT 'draft' NOT NULL,
	"revision" integer,
	"drafted_by_persona_id" text,
	"summary" text NOT NULL,
	"positions" jsonb NOT NULL,
	"agreement" "room_agreement" NOT NULL,
	"hold_reason" text,
	"judged_from" jsonb NOT NULL,
	"cited_message_ids" jsonb NOT NULL,
	"resolution_note" text,
	"edited" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "room_outcomes_summary_len" CHECK (char_length("room_outcomes"."summary") BETWEEN 1 AND 4000),
	CONSTRAINT "room_outcomes_accepted_has_revision" CHECK (("room_outcomes"."status" = 'accepted') = ("room_outcomes"."revision" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "room_rounds" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"room_id" text NOT NULL,
	"kind" "room_round_kind" NOT NULL,
	"style" "room_round_style" NOT NULL,
	"owner_message_id" text,
	"speakers" jsonb NOT NULL,
	"addressed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "room_round_status" DEFAULT 'running' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rooms" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"round_style" "room_round_style" DEFAULT 'independent' NOT NULL,
	"facilitator_persona_id" text,
	"active_round_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rooms_name_len" CHECK (char_length("rooms"."name") BETWEEN 1 AND 80)
);
--> statement-breakpoint
ALTER TABLE "conversations" ALTER COLUMN "persona_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_outcomes" ADD CONSTRAINT "room_outcomes_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_outcomes" ADD CONSTRAINT "room_outcomes_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_outcomes" ADD CONSTRAINT "room_outcomes_drafted_by_persona_id_personas_id_fk" FOREIGN KEY ("drafted_by_persona_id") REFERENCES "public"."personas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_rounds" ADD CONSTRAINT "room_rounds_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_rounds" ADD CONSTRAINT "room_rounds_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_facilitator_persona_id_personas_id_fk" FOREIGN KEY ("facilitator_persona_id") REFERENCES "public"."personas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "room_members_position_uq" ON "room_members" USING btree ("room_id","position");--> statement-breakpoint
CREATE INDEX "room_members_owner_idx" ON "room_members" USING btree ("owner_id","persona_id");--> statement-breakpoint
CREATE UNIQUE INDEX "room_outcomes_revision_uq" ON "room_outcomes" USING btree ("room_id","revision");--> statement-breakpoint
CREATE INDEX "room_rounds_room_idx" ON "room_rounds" USING btree ("room_id","created_at");--> statement-breakpoint
CREATE INDEX "rooms_owner_activity_idx" ON "rooms" USING btree ("owner_id","last_activity_at");--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_room_uq" ON "conversations" USING btree ("room_id") WHERE "conversations"."room_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_direct_has_persona" CHECK (("conversations"."kind" = 'direct') = ("conversations"."persona_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_room_has_room" CHECK (("conversations"."kind"::text = 'room') = ("conversations"."room_id" IS NOT NULL));