ALTER TABLE "room_rounds" ADD COLUMN "uptake" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "uptake" boolean DEFAULT false NOT NULL;