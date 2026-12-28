CREATE TABLE "payments" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"registration_id" integer NOT NULL,
	"mollie_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"amount_cents" integer NOT NULL,
	"returned_cents" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"method" text,
	"paid_at" timestamp with time zone,
	CONSTRAINT "payments_mollie_id_unique" UNIQUE("mollie_id")
);
--> statement-breakpoint
ALTER TABLE "registrations" ADD COLUMN "sheet_payment" text;--> statement-breakpoint
ALTER TABLE "registrations" ADD COLUMN "pay_token" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_pay_token_unique" UNIQUE("pay_token");