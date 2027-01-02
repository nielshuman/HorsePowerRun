-- Written by hand: another order of the columns, for Mathesar and its export. Postgres cannot move columns, so the
-- table is made again, as in 0008_organiser.sql.
CREATE TABLE "old_registrations" AS SELECT * FROM "registrations";
--> statement-breakpoint
DROP TABLE "registrations" CASCADE;
--> statement-breakpoint
CREATE TABLE "registrations" (
	"Inschrijfnummer" text GENERATED ALWAYS AS ('HPR' || "registrations"."edition" % 100 || '-' || lpad("registrations"."number"::text, 3, '0')) STORED NOT NULL,
	"Ingeschreven" timestamp with time zone DEFAULT now() NOT NULL,
	"Voornaam" text NOT NULL,
	"Achternaam" text NOT NULL,
	"Land" text NOT NULL,
	"Te beoordelen" boolean DEFAULT false NOT NULL,
	"Afgemeld" boolean DEFAULT false NOT NULL,
	"Opmerkingen" text NOT NULL,
	"Notities" text DEFAULT '' NOT NULL,
	"Bedrag" numeric(8, 2) GENERATED ALWAYS AS ("registrations"."amount_cents" / 100.0) STORED,
	"Betaalt via" text,
	"Online betaling" text DEFAULT '' NOT NULL,
	"Overboeking ontvangen" boolean DEFAULT false NOT NULL,
	"Merk" text NOT NULL,
	"Model" text NOT NULL,
	"Bouwjaar" integer NOT NULL,
	"Cilinderinhoud" integer NOT NULL,
	"HorsePower" text NOT NULL,
	"Soort" text NOT NULL,
	"Kenteken" text NOT NULL,
	"Framenummer" text NOT NULL,
	"Motornummer" text NOT NULL,
	"Motortype" text NOT NULL,
	"Merk motorblok" text NOT NULL,
	"Pioneercertificaat" text NOT NULL,
	"Extra informatie" text NOT NULL,
	"Passagiers" text NOT NULL,
	"Medaille" boolean NOT NULL,
	"Eerder meegedaan" boolean NOT NULL,
	"Aanhef" text,
	"E-mail" text NOT NULL,
	"Telefoon" text NOT NULL,
	"Noodtelefoon" text NOT NULL,
	"Adres" text NOT NULL,
	"Postcode" text NOT NULL,
	"Woonplaats" text NOT NULL,
	"Geboortedatum" date NOT NULL,
	"Betaallink" text DEFAULT '' NOT NULL,
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "registrations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"submission_id" uuid NOT NULL,
	"edition" integer NOT NULL,
	"number" integer NOT NULL,
	"lang" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"amount_gbp_pence" integer,
	"pay_token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"confirmation_sent_at" timestamp with time zone,
	"paid_email_sent_at" timestamp with time zone,
	"confirmation_attempts" integer DEFAULT 0 NOT NULL,
	"confirmation_next_try" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registrations_submission_id_unique" UNIQUE("submission_id"),
	CONSTRAINT "registrations_pay_token_unique" UNIQUE("pay_token"),
	CONSTRAINT "registrations_edition_number_unique" UNIQUE("edition","number"),
	CONSTRAINT "naam_ingevuld" CHECK ("registrations"."Voornaam" <> '' and "registrations"."Achternaam" <> ''),
	CONSTRAINT "soort_klopt" CHECK ("registrations"."Soort" in ('solo', 'sidecar', 'forecar', 'tricycle')),
	CONSTRAINT "aanhef_klopt" CHECK ("registrations"."Aanhef" in ('mr', 'ms'))
);
--> statement-breakpoint
INSERT INTO "registrations" ("Ingeschreven", "Voornaam", "Achternaam", "Land", "Te beoordelen", "Afgemeld", "Opmerkingen", "Notities", "Betaalt via", "Online betaling", "Overboeking ontvangen", "Merk", "Model", "Bouwjaar", "Cilinderinhoud", "HorsePower", "Soort", "Kenteken", "Framenummer", "Motornummer", "Motortype", "Merk motorblok", "Pioneercertificaat", "Extra informatie", "Passagiers", "Medaille", "Eerder meegedaan", "Aanhef", "E-mail", "Telefoon", "Noodtelefoon", "Adres", "Postcode", "Woonplaats", "Geboortedatum", "Betaallink", "id", "submission_id", "edition", "number", "lang", "amount_cents", "amount_gbp_pence", "pay_token", "confirmation_sent_at", "paid_email_sent_at", "confirmation_attempts", "confirmation_next_try")
OVERRIDING SYSTEM VALUE
SELECT "Ingeschreven", "Voornaam", "Achternaam", "Land", "Te beoordelen", "Afgemeld", "Opmerkingen", "Notities", "Betaalt via", "Online betaling", "Overboeking ontvangen", "Merk", "Model", "Bouwjaar", "Cilinderinhoud", "HorsePower", "Soort", "Kenteken", "Framenummer", "Motornummer", "Motortype", "Merk motorblok", "Pioneercertificaat", "Extra informatie", "Passagiers", "Medaille", "Eerder meegedaan", "Aanhef", "E-mail", "Telefoon", "Noodtelefoon", "Adres", "Postcode", "Woonplaats", "Geboortedatum", "Betaallink", "id", "submission_id", "edition", "number", "lang", "amount_cents", "amount_gbp_pence", "pay_token", "confirmation_sent_at", "paid_email_sent_at", "confirmation_attempts", "confirmation_next_try"
FROM "old_registrations";
--> statement-breakpoint
SELECT setval('registrations_id_seq', (SELECT coalesce(max("id"), 0) + 1 FROM "registrations"), false);
--> statement-breakpoint
-- NOT VALID: sign-ups from before this rule may stay as they are
ALTER TABLE "registrations" ADD CONSTRAINT "bouwjaar_klopt" CHECK ("registrations"."Bouwjaar" between 1880 and 1929) NOT VALID;
--> statement-breakpoint
-- NOT VALID: sign-ups from before this rule may stay as they are
ALTER TABLE "registrations" ADD CONSTRAINT "cilinderinhoud_klopt" CHECK ("registrations"."Cilinderinhoud" between 1 and 30000) NOT VALID;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "originals" ADD CONSTRAINT "originals_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
DROP TABLE "old_registrations";
--> statement-breakpoint
GRANT SELECT, UPDATE ON "registrations" TO "organiser";
--> statement-breakpoint
CREATE TRIGGER "lock_registrations" AFTER UPDATE ON "registrations"
FOR EACH ROW WHEN (current_user = 'organiser') EXECUTE FUNCTION "lock_registrations"();
