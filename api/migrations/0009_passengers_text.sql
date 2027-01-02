ALTER TABLE "registrations" DROP CONSTRAINT "passagiers_is_een_lijst";--> statement-breakpoint
-- Written by hand: from ["Jan", "Anna"] to Jan, Anna
CREATE FUNCTION "names_as_text"(names jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
	SELECT coalesce(string_agg(name, ', ' ORDER BY position), '')
	FROM jsonb_array_elements_text(names) WITH ORDINALITY AS list(name, position)
$$;--> statement-breakpoint
ALTER TABLE "registrations" ALTER COLUMN "Passagiers" SET DATA TYPE text USING "names_as_text"("Passagiers");--> statement-breakpoint
DROP FUNCTION "names_as_text"(jsonb);
