ALTER TYPE "public"."incident_type" ADD VALUE 'crowding';--> statement-breakpoint
ALTER TYPE "public"."zone_type" ADD VALUE 'crowd';--> statement-breakpoint
ALTER TABLE "zones" ADD COLUMN "max_people" integer;--> statement-breakpoint
ALTER TABLE "zones" ADD CONSTRAINT "zones_max_people_positive" CHECK ("zones"."max_people" > 0);