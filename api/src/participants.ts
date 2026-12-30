import { asc, eq } from "drizzle-orm";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import type { Cell, GoogleSheet } from "./google.ts";
import { paymentState } from "./payments.ts";
import { isRequest, LAST_BUILD_YEAR, onlinePrice, registrationNumber } from "./registrations.ts";
import { payments, registrations, type Payment, type Registration } from "./schema.ts";

// The organiser's list in Google Sheets. We add one row per sign-up and never touch it again:
// from then on the row is the organiser's. Columns are found by their name in the first row, so
// they may be moved, removed or added.
//
// What was paid online is in a second tab, which only we change. The organiser's list refers to it.

export const TAB = "Deelnemers";
const NUMBER = "Nummer";
const CANCELLED = "Afgemeld"; // not made by us, but it works when the organiser adds it
const TO_JUDGE = "Te beoordelen"; // a request, see isRequest
const TRANSFERRED = "Overboeking ontvangen"; // ticked by the organiser

/** The colour of the row of a request, so it stands out. */
const YELLOW = { rgbColor: { red: 1, green: 0.95, blue: 0.7 } };

const PAYMENTS_TAB = "Betalingen";
const PAYMENT_STATUS = "Online betaling";

type Value = Cell | { date: string } | { euros: number } | { pounds: number } | { formula: string };

const yesNo = (value: boolean) => (value ? "Ja" : "Nee");
const TYPES = { solo: "Solo", sidecar: "Zijspan", forecar: "Forecar", tricycle: "Driewieler" };

/** The columns of a new list, in order. true and false become a checkbox. */
const COLUMNS: Record<string, (r: Registration, paymentRow: number, config?: Config) => Value> = {
  [NUMBER]: registrationNumber,
  Ingeschreven: (r) => ({ date: dutchDate(r.created_at) }),
  Aanhef: (r) => (r.salutation ? { mr: "Dhr.", ms: "Mevr." }[r.salutation] : ""),
  Voornaam: (r) => r.first_name,
  Achternaam: (r) => r.last_name,
  Merk: (r) => r.brand,
  Model: (r) => r.model,
  Cilinderinhoud: (r) => r.engine_cc,
  Pk: (r) => r.power,
  Bouwjaar: (r) => r.build_year,
  Bedrag: (r) => ({ euros: r.amount_cents / 100 }),
  // Fixed to one cell, so it still fits after sorting; without , or ; it works in every language
  [PAYMENT_STATUS]: (_, paymentRow) => ({ formula: `=${PAYMENTS_TAB}!$C$${paymentRow}` }),
  "Betaalt via": (r) => (r.pay_by === null ? "" : { online: "Online", transfer: "Overboeking" }[r.pay_by]),
  [TRANSFERRED]: () => false,
  // Stays when Te beoordelen is unticked
  Aanvraag: (r) => (isRequest(r) ? "Ja" : ""),
  [TO_JUDGE]: isRequest,
  // To send to someone whose request is accepted
  Betaallink: (r, _, config) =>
    isRequest(r) && config?.MOLLIE_API_KEY ? `${config.SITE_URL}/api/pay/${r.pay_token}` : "",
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
  Medaille: (r) => yesNo(r.medal),
  Opmerkingen: (r) => r.remarks,
  Adres: (r) => r.address,
  Postcode: (r) => r.postcode,
  Woonplaats: (r) => r.city,
  Land: (r) => r.country,
  Geboortedatum: (r) => ({ date: r.birthdate }),
  Telefoon: (r) => r.phone,
  Noodtelefoon: (r) => r.emergency_phone,
  "E-mail": (r) => r.email,
  Taal: (r) => r.lang,
};

const STATUS = {
  open: "Nog niet betaald",
  pending: "In behandeling",
  paid: "Betaald",
  partly_returned: "Deels terugbetaald",
  returned: "Terugbetaald",
};

const PAYMENT_COLUMNS = [NUMBER, "Naam", "Status", "Ontvangen", "Betaald op", "Betaalwijze"];

function paymentCells(r: Registration, all: Payment[]): Value[] {
  const { status, received } = paymentState(r, all);
  const paid = all.findLast((payment) => payment.status === "paid");
  return [
    registrationNumber(r),
    `${r.first_name} ${r.last_name}`,
    status === "open" && r.pay_by !== "online" ? "" : STATUS[status],
    onlinePrice(r).currency === "GBP" ? { pounds: received / 100 } : { euros: received / 100 },
    paid?.paid_at ? { date: dutchDate(paid.paid_at) } : "",
    paid?.method ?? "",
  ];
}

const dutchDate = (time: Date) => time.toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });

/** Every registration, with the payments made for it. */
async function withPayments(db: Db) {
  const all = await db.select().from(registrations).orderBy(asc(registrations.id));
  const allPayments = Map.groupBy(
    await db.select().from(payments).orderBy(asc(payments.id)),
    (payment) => payment.registration_id,
  );
  return all.map((r) => ({ r, attempts: allPayments.get(r.id) ?? [] }));
}

/**
 * Add new sign-ups to the organiser's list, and bring the payments tab up to date.
 * The database remembers what the sheet says, so nothing is sent when nothing changed.
 */
export async function updateSheet(db: Db, sheet: GoogleSheet, config?: Config) {
  const changed = (await withPayments(db))
    .map(({ r, attempts }) => ({ r, cells: paymentCells(r, attempts) }))
    .filter(({ r, cells }) => !r.sheet_added_at || r.sheet_payment !== JSON.stringify(cells));
  if (changed.length === 0) return;

  const tabs = await sheet.tabs();
  const listTab = tabs.get(TAB) ?? (await makeTab(sheet, TAB, Object.keys(COLUMNS)));
  const paymentsTab = tabs.get(PAYMENTS_TAB) ?? (await makeTab(sheet, PAYMENTS_TAB, PAYMENT_COLUMNS, true));

  const [header = [], ...list] = await sheet.rows(TAB);
  const numberColumn = header.indexOf(NUMBER);
  if (numberColumn < 0) throw new Error(`The tab ${TAB} has no column ${NUMBER} in its first row`);
  // If we did not hear back from Google last time, the row may be there after all
  const listed = new Set(list.map((row) => row[numberColumn]));

  const paymentNumbers = (await sheet.rows(PAYMENTS_TAB)).map((row) => row[0]);
  const requests: object[] = [];
  const newRows: object[] = [];
  for (const { r, cells } of changed) {
    const number = registrationNumber(r);
    if (!paymentNumbers.includes(number)) paymentNumbers.push(number);
    const rowIndex = paymentNumbers.indexOf(number);
    requests.push({
      updateCells: {
        start: { sheetId: paymentsTab, rowIndex, columnIndex: 0 },
        rows: [{ values: cells.map(cell) }],
        fields: "userEnteredValue,userEnteredFormat.numberFormat",
      },
    });
    if (!r.sheet_added_at && !listed.has(number)) {
      const values = header.map((name) => cell(COLUMNS[String(name)]?.(r, rowIndex + 1, config)));
      newRows.push({ values: isRequest(r) ? values.map(inYellow) : values });
    }
  }
  if (newRows.length > 0) {
    const fields = "userEnteredValue,userEnteredFormat(numberFormat,backgroundColorStyle),dataValidation";
    requests.push({ appendCells: { sheetId: listTab, rows: newRows, fields } });
  }
  await sheet.update(requests);

  for (const { r, cells } of changed) {
    await db
      .update(registrations)
      .set({ sheet_added_at: r.sheet_added_at ?? new Date(), sheet_payment: JSON.stringify(cells) })
      .where(eq(registrations.id, r.id));
  }
}

async function makeTab(sheet: GoogleSheet, title: string, names: string[], warnOnEdit = false) {
  const sheetId = Math.floor(Math.random() * 2 ** 31);
  const gridProperties = { rowCount: 1000, columnCount: names.length, frozenRowCount: 1 };
  const header = names.map((name) => ({ ...cell(name), userEnteredFormat: { textFormat: { bold: true } } }));
  await sheet.update([
    { addSheet: { properties: { sheetId, title, gridProperties } } },
    {
      appendCells: {
        sheetId,
        rows: [{ values: header }],
        fields: "userEnteredValue,userEnteredFormat.textFormat.bold",
      },
    },
    ...(warnOnEdit ? [{ addProtectedRange: { protectedRange: { range: { sheetId }, warningOnly: true } } }] : []),
  ]);
  return sheetId;
}

const inYellow = (cell: { userEnteredFormat?: object }) => ({
  ...cell,
  userEnteredFormat: { ...cell.userEnteredFormat, backgroundColorStyle: YELLOW },
});

/** Typed values, so that Google never reads what someone filled in as a formula. */
function cell(value: Value | undefined): object {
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
  if ("formula" in value) return { userEnteredValue: { formulaValue: value.formula } };
  if ("date" in value) {
    // Sheets counts days since 30 December 1899
    const days = Date.parse(value.date) / 86_400_000 + 25_569;
    return {
      userEnteredValue: { numberValue: days },
      userEnteredFormat: { numberFormat: { type: "DATE", pattern: "dd-mm-yyyy" } },
    };
  }
  const [amount, pattern] = "pounds" in value ? [value.pounds, "£ 0.00"] : [value.euros, "€ 0.00"];
  return {
    userEnteredValue: { numberValue: amount },
    userEnteredFormat: { numberFormat: { type: "CURRENCY", pattern } },
  };
}

export interface Participant {
  name: string;
  /** Two letters as in the form, such as NL. Empty when someone typed another country. */
  country: string;
  brand: string;
  model: string;
  build_year: string;
  engine_cc: string;
  power: string;
}

/** The numbers of who paid online. Who got a part back, for example for a passenger, still takes part. */
async function paidOnline(db: Db): Promise<Set<unknown>> {
  return new Set(
    (await withPayments(db))
      .filter(({ r, attempts }) => ["paid", "partly_returned"].includes(paymentState(r, attempts).status))
      .map(({ r }) => registrationNumber(r)),
  );
}

/**
 * What everyone may see. Do not add personal details: the form says what is public.
 * Only who paid, so nobody can put something on the website just by filling in the form.
 */
async function publicList(db: Db, sheet: GoogleSheet): Promise<Participant[]> {
  if (!(await sheet.tabs()).has(TAB)) return []; // no sign-ups yet
  const [header = [], ...rows] = await sheet.rows(TAB);
  if (!header.includes(NUMBER)) throw new Error(`The tab ${TAB} has no column ${NUMBER} in its first row`);

  const paid = await paidOnline(db);
  return rows
    .map((row) => (name: string) => row[header.indexOf(name)] ?? "")
    .filter((get) => get(CANCELLED) !== true)
    // Without a number, the organiser added the row by hand
    .filter((get) => !get(NUMBER) || paid.has(get(NUMBER)) || get(TRANSFERRED) === true)
    // A list from before there were requests may not have the column
    .filter((get) => (header.includes(TO_JUDGE) ? get(TO_JUDGE) !== true : !(Number(get("Bouwjaar")) > LAST_BUILD_YEAR)))
    .map((get) => ({
      name: `${get("Voornaam")} ${get("Achternaam")}`.trim(),
      country: String(get("Land")).match(/^\s*([A-Z]{2})\s*$/)?.[1] ?? "",
      brand: String(get("Merk")),
      model: String(get("Model")),
      build_year: String(get("Bouwjaar")),
      engine_cc: String(get("Cilinderinhoud")),
      power: String(get("Pk")),
    }))
    .filter((participant) => participant.name);
}

/** The public list, read at most once a minute. If Google fails, the last list stays. */
export function participantList(db: Db, sheet: GoogleSheet) {
  const MINUTE = 60_000;
  let list: Participant[] | undefined;
  let readAt = -Infinity;
  let reading: Promise<void> | undefined;

  return async (): Promise<Participant[] | undefined> => {
    if (Date.now() - readAt > MINUTE) {
      reading ??= publicList(db, sheet)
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
