ALTER TYPE "public"."tool_call_decided_by" ADD VALUE 'room';--> statement-breakpoint
CREATE TABLE "room_read_preapproval_tools" (
	"room_id" text NOT NULL,
	"persona_id" text NOT NULL,
	"tool_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"server_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "room_read_preapproval_tools_room_id_persona_id_tool_id_pk" PRIMARY KEY("room_id","persona_id","tool_id"),
	CONSTRAINT "room_read_preapproval_tools_fingerprint" CHECK ("room_read_preapproval_tools"."fingerprint" <> '')
);
--> statement-breakpoint
CREATE TABLE "room_read_preapprovals" (
	"room_id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"confirmed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "tool_calls" ADD COLUMN "room_round_id" text;--> statement-breakpoint
ALTER TABLE "room_read_preapproval_tools" ADD CONSTRAINT "room_read_preapproval_tools_tool_id_tools_id_fk" FOREIGN KEY ("tool_id") REFERENCES "public"."tools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_read_preapproval_tools" ADD CONSTRAINT "room_read_preapproval_tools_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_read_preapproval_tools" ADD CONSTRAINT "room_read_preapproval_tools_member_fk" FOREIGN KEY ("room_id","persona_id") REFERENCES "public"."room_members"("room_id","persona_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_read_preapprovals" ADD CONSTRAINT "room_read_preapprovals_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_read_preapprovals" ADD CONSTRAINT "room_read_preapprovals_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_room_round_id_room_rounds_id_fk" FOREIGN KEY ("room_round_id") REFERENCES "public"."room_rounds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tool_calls_room_round_idx" ON "tool_calls" USING btree ("room_round_id") WHERE "tool_calls"."room_round_id" is not null;