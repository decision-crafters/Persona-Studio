CREATE TABLE "account_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"client_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_events_kind" CHECK ("account_events"."kind" in ('reset_request', 'reset_failure', 'reset_email', 'test_email', 'change_attempt')),
	CONSTRAINT "account_events_client_key" CHECK ("account_events"."client_key" ~ '^([0-9a-f]{64}|untrusted)$')
);
--> statement-breakpoint
CREATE TABLE "password_reset" (
	"id" text PRIMARY KEY DEFAULT 'singleton' NOT NULL,
	"owner_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"password_fingerprint" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "password_reset_singleton" CHECK ("password_reset"."id" = 'singleton'),
	CONSTRAINT "password_reset_token_hash" CHECK ("password_reset"."token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "password_reset" ADD CONSTRAINT "password_reset_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_events_kind_created_idx" ON "account_events" USING btree ("kind","created_at");