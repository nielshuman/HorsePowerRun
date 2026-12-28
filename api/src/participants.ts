import { asc, eq, isNull } from "drizzle-orm";
import type { Db } from "./db.ts";
import type { Cell, GoogleSheet } from "./google.ts";
import { registrationNumber } from "./registrations.ts";
import { registrations, type Registration } from "./schema.ts";

// The organiser's list in Google Sheets. We add one row per sign-up and never touch it again:
// from then on the row is the organiser's. Columns are found by their name in the first row, so
// they may be moved, removed or added.

export const TAB = "Deelnemers";
const NUMBER = "Nummer";
const CANCELLED = "Afgemeld";

type Value = Cell | { date: string } | { euros: number };

const yesNo = (value: boolean) => (value ? "Ja" : "Nee");
const TYPES = { solo: "Solo", sidecar: "Zijspan", forecar: "Forecar", tricycle: "Driewieler" };

/** The columns of a new list, in order. true and false become a checkbox. */
const COLUMNS: Record<string, (r: Registration) => Value> = {
  [NUMBER]: registrationNumber,
  Voornaam: (r) => r.first_name,
  Achternaam: (r) => r.last_name,
  Aanwezig: () => false,
  "Ter plaatse betaald": () => false,
  [CANCELLED]: () => false,
  Merk: (r) => r.brand,
  Model: (r) => r.model,
  Bouwjaar: (r) => r.build_year,
  Cilinderinhoud: (r) => r.engine_cc,
  Pk: (r) => r.power,
  Soort: (r) => TYPES[r.vehicle_type],
  Kenteken: (r) => r.plate,
  "Eerder meegedaan": (r) => yesNo(r.participated_before),
  "Extra informatie": (r) => r.vehicle_info,
  Pioneercertificaat: (r) => r.pioneer_certificate,
  Framenummer: (r) => r.frame_number,
  Motornummer: (r) => r.engine_number,
  Motortype: (r) => r.engine_type,
  "Merk motorblok": (r) => r.engine_brand,
  "Aantal passagiers": (r) => r.passengers.length,
  Passagiers: (r) => r.passengers.join(", "),
  "Betaalt vooraf": (r) => yesNo(r.pay_in_advance),
  Bedrag: (r) => ({ euros: r.amount_cents / 100 }),
  Medaille: (r) => yesNo(r.medal),
  Opmerkingen: (r) => r.remarks,
  Aanhef: (r) => (r.salutation === "mr" ? "Dhr." : "Mevr."),
  Adres: (r) => r.address,
  Postcode: (r) => r.postcode,
  Woonplaats: (r) => r.city,
  Land: (r) => r.country,
  Geboortedatum: (r) => ({ date: r.birthdate }),
  Telefoon: (r) => r.phone,
  Noodtelefoon: (r) => r.emergency_phone,
  "E-mail": (r) => r.email,
  Taal: (r) => r.lang,
  Ingeschreven: (r) => ({ date: r.created_at.toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" }) }),
};

/** Add the sign-ups that are not in the list yet. The database remembers which ones are. */
export async function addToSheet(db: Db, sheet: GoogleSheet) {
  const waiting = await db
    .select()
    .from(registrations)
    .where(isNull(registrations.sheet_added_at))
    .orderBy(asc(registrations.id));
  if (waiting.length === 0) return;

  let tabId = (await sheet.tabs()).get(TAB);
  if (tabId === undefined) {
    tabId = Math.floor(Math.random() * 2 ** 31);
    await sheet.update(newTab(tabId));
  }
  const [header = [], ...rows] = await sheet.rows(TAB);
  const numberColumn = header.indexOf(NUMBER);
  if (numberColumn < 0) throw new Error(`The tab ${TAB} has no column ${NUMBER} in its first row`);

  // If we did not hear back from Google last time, the row may be there after all
  const present = new Set(rows.map((row) => row[numberColumn]));
  const missing = waiting.filter((r) => !present.has(registrationNumber(r)));
  if (missing.length > 0) {
    await sheet.update([
      {
        appendCells: {
          sheetId: tabId,
          rows: missing.map((r) => ({ values: header.map((name) => cell(COLUMNS[String(name)]?.(r))) })),
          fields: "userEnteredValue,userEnteredFormat.numberFormat,dataValidation",
        },
      },
    ]);
  }
  for (const { id } of waiting) {
    await db.update(registrations).set({ sheet_added_at: new Date() }).where(eq(registrations.id, id));
  }
}

function newTab(sheetId: number) {
  const names = Object.keys(COLUMNS);
  return [
    {
      addSheet: {
        properties: {
          sheetId,
          title: TAB,
          gridProperties: { rowCount: 200, columnCount: names.length, frozenRowCount: 1 },
        },
      },
    },
    {
      appendCells: {
        sheetId,
        rows: [
          { values: names.map((name) => ({ ...cell(name), userEnteredFormat: { textFormat: { bold: true } } })) },
        ],
        fields: "userEnteredValue,userEnteredFormat.textFormat.bold",
      },
    },
  ];
}

/** Typed values, so that Google never reads what someone filled in as a formula. */
function cell(value: Value | undefined) {
  switch (typeof value) {
    case "undefined":
      return {};
    case "string":
      return value ? { userEnteredValue: { stringValue: value } } : {};
    case "number":
      return { userEnteredValue: { numberValue: value } };
    case "boolean":
      return { userEnteredValue: { boolValue: value }, dataValidation: { condition: { type: "BOOLEAN" } } };
  }
  if ("date" in value) {
    // Sheets counts days since 30 December 1899
    const days = Date.parse(value.date) / 86_400_000 + 25_569;
    return {
      userEnteredValue: { numberValue: days },
      userEnteredFormat: { numberFormat: { type: "DATE", pattern: "dd-mm-yyyy" } },
    };
  }
  return {
    userEnteredValue: { numberValue: value.euros },
    userEnteredFormat: { numberFormat: { type: "CURRENCY", pattern: "€ 0.00" } },
  };
}

export interface Participant {
  name: string;
  brand: string;
  model: string;
  build_year: string;
  engine_cc: string;
}

/** What everyone may see. Do not add personal details: the form says what is public. */
async function publicList(sheet: GoogleSheet): Promise<Participant[]> {
  if (!(await sheet.tabs()).has(TAB)) return []; // no sign-ups yet
  const [header = [], ...rows] = await sheet.rows(TAB);
  if (!header.includes(CANCELLED)) throw new Error(`The tab ${TAB} has no column ${CANCELLED} in its first row`);

  return rows
    .map((row) => (name: string) => row[header.indexOf(name)] ?? "")
    .filter((get) => get(CANCELLED) !== true)
    .map((get) => ({
      name: `${get("Voornaam")} ${get("Achternaam")}`.trim(),
      brand: String(get("Merk")),
      model: String(get("Model")),
      build_year: String(get("Bouwjaar")),
      engine_cc: String(get("Cilinderinhoud")),
    }))
    .filter((participant) => participant.name);
}

/** The public list, read at most once a minute. If Google fails, the last list stays. */
export function participantList(sheet: GoogleSheet) {
  const MINUTE = 60_000;
  let list: Participant[] | undefined;
  let readAt = -Infinity;
  let reading: Promise<void> | undefined;

  return async (): Promise<Participant[] | undefined> => {
    if (Date.now() - readAt > MINUTE) {
      reading ??= publicList(sheet)
        .then((participants) => void (list = participants))
        .catch((error) => console.error("Reading the participant list failed:", error.message))
        .finally(() => {
          readAt = Date.now();
          reading = undefined;
        });
      await reading;
    }
    return list;
  };
}
