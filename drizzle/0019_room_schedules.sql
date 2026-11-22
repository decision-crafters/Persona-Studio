ALTER TYPE "public"."schedule_paused_reason" ADD VALUE 'rooms_off';--> statement-breakpoint
ALTER TYPE "public"."scheduled_run_reason" ADD VALUE 'stopped';--> statement-breakpoint
ALTER TYPE "public"."scheduled_run_reason" ADD VALUE 'rooms_off';--> statement-breakpoint
ALTER TYPE "public"."scheduled_run_reason" ADD VALUE 'too_few_members';--> statement-breakpoint
ALTER TABLE "persona_schedules" ADD COLUMN "room_run_limits" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "persona_schedules_room_name_uq" ON "persona_schedules" USING btree ("room_id",lower("name")) WHERE "persona_schedules"."target_kind" = 'room';