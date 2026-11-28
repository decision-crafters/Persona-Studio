CREATE TABLE "demo_rate_counters" (
	"key" text NOT NULL,
	"action" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "demo_rate_counters_key_action_window_start_pk" PRIMARY KEY("key","action","window_start"),
	CONSTRAINT "demo_rate_counters_key" CHECK ("demo_rate_counters"."key" ~ '^([0-9a-f]{64}|untrusted|all)$'),
	CONSTRAINT "demo_rate_counters_action" CHECK ("demo_rate_counters"."action" in ('demo_message', 'demo_lookup')),
	CONSTRAINT "demo_rate_counters_count" CHECK ("demo_rate_counters"."count" >= 0)
);
