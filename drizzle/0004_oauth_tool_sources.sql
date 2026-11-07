CREATE TYPE "public"."oauth_registration" AS ENUM('dynamic', 'manual');--> statement-breakpoint
CREATE TYPE "public"."oauth_status" AS ENUM('not_connected', 'connected', 'reconnect_needed');--> statement-breakpoint
CREATE TYPE "public"."tool_auth_method" AS ENUM('none', 'header', 'oauth');--> statement-breakpoint
ALTER TYPE "public"."tool_source_status" ADD VALUE 'needs_sign_in';--> statement-breakpoint
CREATE TABLE "oauth_clients" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"issuer" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"client_id" text NOT NULL,
	"client_secret_ciphertext" "bytea",
	"client_secret_expires_at" timestamp with time zone,
	"registration" "oauth_registration" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"resource_url" text NOT NULL,
	"issuer" text NOT NULL,
	"oauth_client_id" text,
	"provider_name" text NOT NULL,
	"scopes" text DEFAULT '' NOT NULL,
	"access_token_ciphertext" "bytea",
	"refresh_token_ciphertext" "bytea",
	"token_type" text,
	"expires_at" timestamp with time zone,
	"status" "oauth_status" DEFAULT 'not_connected' NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"refresh_lease_until" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oauth_connections_tokens_when_connected" CHECK ("oauth_connections"."status" <> 'connected' or "oauth_connections"."access_token_ciphertext" is not null),
	CONSTRAINT "oauth_connections_no_tokens_when_not_connected" CHECK ("oauth_connections"."status" = 'connected' or ("oauth_connections"."access_token_ciphertext" is null and "oauth_connections"."refresh_token_ciphertext" is null))
);
--> statement-breakpoint
CREATE TABLE "oauth_pending_sign_ins" (
	"state_hash" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"session_hash" text NOT NULL,
	"resource_url" text NOT NULL,
	"tool_source_id" text NOT NULL,
	"oauth_client_id" text NOT NULL,
	"code_verifier_ciphertext" "bytea" NOT NULL,
	"issuer" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oauth_pending_ttl" CHECK ("oauth_pending_sign_ins"."expires_at" <= "oauth_pending_sign_ins"."created_at" + interval '10 minutes')
);
--> statement-breakpoint
ALTER TABLE "rate_limit_counters" DROP CONSTRAINT "rate_limit_counters_action";--> statement-breakpoint
ALTER TABLE "tool_sources" ADD COLUMN "auth_method" "tool_auth_method" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "tool_sources" ADD COLUMN "oauth_connection_id" text;--> statement-breakpoint
ALTER TABLE "oauth_clients" ADD CONSTRAINT "oauth_clients_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_connections" ADD CONSTRAINT "oauth_connections_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_connections" ADD CONSTRAINT "oauth_connections_oauth_client_id_oauth_clients_id_fk" FOREIGN KEY ("oauth_client_id") REFERENCES "public"."oauth_clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_pending_sign_ins" ADD CONSTRAINT "oauth_pending_sign_ins_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_pending_sign_ins" ADD CONSTRAINT "oauth_pending_sign_ins_tool_source_id_tool_sources_id_fk" FOREIGN KEY ("tool_source_id") REFERENCES "public"."tool_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_pending_sign_ins" ADD CONSTRAINT "oauth_pending_sign_ins_oauth_client_id_oauth_clients_id_fk" FOREIGN KEY ("oauth_client_id") REFERENCES "public"."oauth_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_clients_owner_issuer_redirect_uq" ON "oauth_clients" USING btree ("owner_id","issuer","redirect_uri");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_connections_owner_resource_uq" ON "oauth_connections" USING btree ("owner_id","resource_url");--> statement-breakpoint
CREATE INDEX "oauth_pending_owner_resource_idx" ON "oauth_pending_sign_ins" USING btree ("owner_id","resource_url");--> statement-breakpoint
ALTER TABLE "tool_sources" ADD CONSTRAINT "tool_sources_oauth_connection_id_oauth_connections_id_fk" FOREIGN KEY ("oauth_connection_id") REFERENCES "public"."oauth_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tool_sources_oauth_idx" ON "tool_sources" USING btree ("owner_id","oauth_connection_id");--> statement-breakpoint
ALTER TABLE "rate_limit_counters" ADD CONSTRAINT "rate_limit_counters_action" CHECK ("rate_limit_counters"."action" in ('chat_reply', 'tool_execution', 'source_ingest', 'oauth_sign_in'));--> statement-breakpoint
-- 010 FR-001a: existing sources keep their header token; the rest have no auth.
UPDATE "tool_sources" SET "auth_method" = 'header' WHERE "auth_header_ciphertext" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "tool_sources" ADD CONSTRAINT "tool_sources_one_auth_method" CHECK (("tool_sources"."auth_method" = 'header' and "tool_sources"."oauth_connection_id" is null)
        or ("tool_sources"."auth_method" = 'oauth' and "tool_sources"."auth_header_ciphertext" is null and "tool_sources"."auth_header_name" is null)
        or ("tool_sources"."auth_method" = 'none' and "tool_sources"."auth_header_ciphertext" is null and "tool_sources"."oauth_connection_id" is null));