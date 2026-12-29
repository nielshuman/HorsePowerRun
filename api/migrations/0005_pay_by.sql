ALTER TABLE "registrations" ADD COLUMN "pay_by" text;--> statement-breakpoint
UPDATE "registrations" SET "pay_by" = 'online' WHERE "pay_in_advance";