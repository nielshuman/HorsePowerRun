ALTER TABLE "registrations" ADD COLUMN "paid_email_sent_at" timestamp with time zone;--> statement-breakpoint
-- Who paid before this email existed does not get it afterwards
UPDATE "registrations" SET "paid_email_sent_at" = now() WHERE "confirmation_sent_at" IS NOT NULL AND EXISTS (SELECT 1 FROM "payments" WHERE "registration_id" = "registrations"."id" AND "status" = 'paid');
