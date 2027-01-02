-- Written by hand: the columns get a Dutch name and another order, so that the organisers can work with this table in
-- Mathesar instead of in a Google Sheet. Postgres cannot move columns, so the table is made again.
CREATE TABLE "old_registrations" AS SELECT * FROM "registrations";
--> statement-breakpoint
DROP TABLE "registrations" CASCADE;
--> statement-breakpoint
CREATE TABLE "registrations" (
	"Inschrijfnummer" text GENERATED ALWAYS AS ('HPR' || "registrations"."edition" % 100 || '-' || lpad("registrations"."number"::text, 3, '0')) STORED NOT NULL,
	"Voornaam" text NOT NULL,
	"Achternaam" text NOT NULL,
	"Online betaling" text DEFAULT '' NOT NULL,
	"Overboeking ontvangen" boolean DEFAULT false NOT NULL,
	"Afgemeld" boolean DEFAULT false NOT NULL,
	"Te beoordelen" boolean DEFAULT false NOT NULL,
	"Notities" text DEFAULT '' NOT NULL,
	"Merk" text NOT NULL,
	"Model" text NOT NULL,
	"Bouwjaar" integer NOT NULL,
	"Cilinderinhoud" integer NOT NULL,
	"HorsePower" text NOT NULL,
	"Soort" text NOT NULL,
	"Kenteken" text NOT NULL,
	"Extra informatie" text NOT NULL,
	"Eerder meegedaan" boolean NOT NULL,
	"Pioneercertificaat" text NOT NULL,
	"Framenummer" text NOT NULL,
	"Motornummer" text NOT NULL,
	"Motortype" text NOT NULL,
	"Merk motorblok" text NOT NULL,
	"Passagiers" jsonb NOT NULL,
	"Medaille" boolean NOT NULL,
	"Opmerkingen" text NOT NULL,
	"Aanhef" text,
	"Adres" text NOT NULL,
	"Postcode" text NOT NULL,
	"Woonplaats" text NOT NULL,
	"Land" text NOT NULL,
	"Geboortedatum" date NOT NULL,
	"Telefoon" text NOT NULL,
	"Noodtelefoon" text NOT NULL,
	"E-mail" text NOT NULL,
	"Bedrag" numeric(8, 2) GENERATED ALWAYS AS ("registrations"."amount_cents" / 100.0) STORED,
	"Betaalt via" text,
	"Betaallink" text DEFAULT '' NOT NULL,
	"Ingeschreven" timestamp with time zone DEFAULT now() NOT NULL,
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
	CONSTRAINT "aanhef_klopt" CHECK ("registrations"."Aanhef" in ('mr', 'ms')),
	CONSTRAINT "passagiers_is_een_lijst" CHECK (jsonb_typeof("registrations"."Passagiers") = 'array')
);
--> statement-breakpoint
INSERT INTO "registrations" ("Voornaam", "Achternaam", "Online betaling", "Te beoordelen", "Merk", "Model", "Bouwjaar", "Cilinderinhoud", "HorsePower", "Soort", "Kenteken", "Extra informatie", "Eerder meegedaan", "Pioneercertificaat", "Framenummer", "Motornummer", "Motortype", "Merk motorblok", "Passagiers", "Medaille", "Opmerkingen", "Aanhef", "Adres", "Postcode", "Woonplaats", "Land", "Geboortedatum", "Telefoon", "Noodtelefoon", "E-mail", "Betaalt via", "Ingeschreven", "id", "submission_id", "edition", "number", "lang", "amount_cents", "amount_gbp_pence", "pay_token", "confirmation_sent_at", "paid_email_sent_at", "confirmation_attempts", "confirmation_next_try")
OVERRIDING SYSTEM VALUE
SELECT o."first_name", o."last_name", case
		when exists (select 1 from "payments" p where p."registration_id" = o."id" and p."status" = 'paid' and p."returned_cents" = 0) then 'Betaald'
		when exists (select 1 from "payments" p where p."registration_id" = o."id" and p."status" = 'paid' and p."returned_cents" < p."amount_cents") then 'Deels terugbetaald'
		when exists (select 1 from "payments" p where p."registration_id" = o."id" and p."status" = 'paid') then 'Terugbetaald'
		when exists (select 1 from "payments" p where p."registration_id" = o."id" and p."status" in ('pending', 'authorized')) then 'In behandeling'
		when o."pay_by" = 'online' then 'Nog niet betaald'
		else ''
	end, o."build_year" > 1920, o."brand", o."model", o."build_year", o."engine_cc", o."power", o."vehicle_type", o."plate", o."vehicle_info", o."participated_before", o."pioneer_certificate", o."frame_number", o."engine_number", o."engine_type", o."engine_brand", o."passengers", o."medal", o."remarks", o."salutation", o."address", o."postcode", o."city", o."country", o."birthdate", o."phone", o."emergency_phone", o."email", o."pay_by", o."created_at", o."id", o."submission_id", o."edition", o."number", o."lang", o."amount_cents", o."amount_gbp_pence", o."pay_token", o."confirmation_sent_at", o."paid_email_sent_at", o."confirmation_attempts", o."confirmation_next_try"
FROM "old_registrations" o;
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
CREATE TABLE "originals" (
	"registration_id" integer PRIMARY KEY NOT NULL,
	"submitted" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "originals" ADD CONSTRAINT "originals_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
INSERT INTO "originals" SELECT "id", to_jsonb(o) - 'pay_token' FROM "old_registrations" o;
--> statement-breakpoint
DROP TABLE "old_registrations";
--> statement-breakpoint
-- The database user of the organisers in Mathesar. It gets its password at startup, from ORGANISER_PASSWORD.
-- A user belongs to the whole server and is not in a dump.
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'organiser') THEN CREATE ROLE "organiser" NOLOGIN; END IF;
END $$;
--> statement-breakpoint
GRANT SELECT, UPDATE ON "registrations" TO "organiser";
--> statement-breakpoint
GRANT SELECT ON "originals", "payments" TO "organiser";
--> statement-breakpoint
-- Mathesar cannot open a table with rights per column, so this says what the organisers may change.
-- A new column is locked until its name is added here.
CREATE FUNCTION "lock_registrations"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	may_change CONSTANT text[] := ARRAY[
		'Voornaam',
		'Achternaam',
		'Overboeking ontvangen',
		'Afgemeld',
		'Te beoordelen',
		'Notities',
		'Merk',
		'Model',
		'Bouwjaar',
		'Cilinderinhoud',
		'HorsePower',
		'Soort',
		'Kenteken',
		'Extra informatie',
		'Eerder meegedaan',
		'Pioneercertificaat',
		'Framenummer',
		'Motornummer',
		'Motortype',
		'Merk motorblok',
		'Passagiers',
		'Medaille',
		'Opmerkingen',
		'Aanhef',
		'Adres',
		'Postcode',
		'Woonplaats',
		'Land',
		'Geboortedatum',
		'Telefoon',
		'Noodtelefoon',
		'E-mail'
	];
	field text;
BEGIN
	SELECT n.key INTO field
	FROM jsonb_each(to_jsonb(NEW) - may_change) n
	WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key
	LIMIT 1;
	IF field IS NOT NULL THEN
		RAISE EXCEPTION 'U kunt "%" niet wijzigen.', field;
	END IF;
	RETURN NULL;
END $$;
--> statement-breakpoint
-- After the update, as Postgres only then knows the calculated columns
CREATE TRIGGER "lock_registrations" AFTER UPDATE ON "registrations"
FOR EACH ROW WHEN (current_user = 'organiser') EXECUTE FUNCTION "lock_registrations"();
