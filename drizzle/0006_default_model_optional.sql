ALTER TABLE "workspace_settings" ALTER COLUMN "default_chat_model" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "workspace_settings" ALTER COLUMN "default_chat_model" DROP NOT NULL;--> statement-breakpoint
-- R6 T105: the old column default was never a choice the owner made; clear it so the
-- deployment's OLLAMA_MODEL applies until a model is picked in Settings.
UPDATE "workspace_settings" SET "default_chat_model" = NULL WHERE "default_chat_model" = 'ollama:gpt-oss:120b';
