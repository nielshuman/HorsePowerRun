import type { Config } from "./config.ts";
import { registrationNumber } from "./registrations.ts";
import type { Registration } from "./schema.ts";

const LOCALES = { nl: "nl-NL", en: "en-GB", de: "de-DE", fr: "fr-FR" };

interface Strings {
  title: string;
  intro: string;
  number: string;
  name: string;
  birthdate: string;
  passengers: string;
  brand: string;
  model: string;
  year: string;
  none: string;
  transfer: (amount: string, iban: string, name: string, reference: string) => string;
  payBefore: (date: string) => string;
  payAtEvent: (amount: string) => string;
  greetings: string;
}

const strings: Record<Registration["lang"], Strings> = {
  nl: {
    title: "De inschrijving is gelukt!",
    intro: "U bent nu ingeschreven voor de HorsePowerRun. We hebben de volgende informatie geregistreerd:",
    number: "Inschrijfnummer",
    name: "Naam",
    birthdate: "Geboortedatum",
    passengers: "Passagiers",
    brand: "Merk motorfiets",
    model: "Model",
    year: "Bouwjaar",
    none: "geen",
    transfer: (amount, iban, name, reference) =>
      `U kunt het inschrijfgeld van ${amount} overmaken naar IBAN ${iban} ten name van ${name}, onder vermelding van ${reference}.`,
    payBefore: (date) => `Wij verzoeken u om dit vóór ${date} te doen.`,
    payAtEvent: (amount) => `Op het evenement verzoeken wij u om ${amount} te betalen.`,
    greetings: "Groeten,",
  },
  en: {
    title: "Your registration was successful!",
    intro: "You are now on the list of participants for the HorsePowerRun. We have received the following information:",
    number: "Registration number",
    name: "Name",
    birthdate: "Date of birth",
    passengers: "Passengers",
    brand: "Motorcycle brand",
    model: "Model",
    year: "Year of manufacture",
    none: "none",
    transfer: (amount, iban, name, reference) =>
      `You can transfer the registration fee of ${amount} to IBAN ${iban} in the name of ${name}, quoting ${reference}.`,
    payBefore: (date) => `We kindly ask you to do this before ${date}.`,
    payAtEvent: (amount) => `The total fee payable at the event will be ${amount}.`,
    greetings: "Kind regards,",
  },
  de: {
    title: "Ihre Anmeldung war erfolgreich!",
    intro: "Sie stehen jetzt auf der Teilnehmerliste des HorsePowerRun. Wir haben die folgenden Informationen erhalten:",
    number: "Anmeldenummer",
    name: "Name",
    birthdate: "Geburtsdatum",
    passengers: "Beifahrer",
    brand: "Motorradmarke",
    model: "Modell",
    year: "Baujahr",
    none: "keine",
    transfer: (amount, iban, name, reference) =>
      `Sie können die Anmeldegebühr von ${amount} auf das Konto IBAN ${iban} von ${name} überweisen. Bitte geben Sie ${reference} als Verwendungszweck an.`,
    payBefore: (date) => `Wir bitten Sie, dies vor dem ${date} zu tun.`,
    payAtEvent: (amount) => `Bei der Veranstaltung bitten wir Sie, ${amount} zu bezahlen.`,
    greetings: "Mit freundlichen Grüßen",
  },
  fr: {
    title: "Votre inscription a bien été enregistrée !",
    intro: "Vous êtes désormais inscrit à la HorsePowerRun. Nous avons reçu les informations suivantes :",
    number: "Numéro d’inscription",
    name: "Nom",
    birthdate: "Date de naissance",
    passengers: "Passagers",
    brand: "Marque de la moto",
    model: "Modèle",
    year: "Année de construction",
    none: "aucun",
    transfer: (amount, iban, name, reference) =>
      `Vous pouvez virer les frais d’inscription de ${amount} sur le compte IBAN ${iban} au nom de ${name}, en indiquant la référence ${reference}.`,
    payBefore: (date) => `Nous vous prions de le faire avant le ${date}.`,
    payAtEvent: (amount) => `Nous vous prions de régler ${amount} sur place, le jour de l’événement.`,
    greetings: "Cordialement,",
  },
};

export function confirmationEmail(r: Registration, config: Config) {
  const s = strings[r.lang];
  const locale = LOCALES[r.lang];
  const date = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Date(iso).toLocaleDateString(locale, { ...options, timeZone: "UTC" });

  const reference = registrationNumber(r);
  const amount = (r.amount_cents / 100).toLocaleString(locale, { style: "currency", currency: "EUR" });

  const details = [
    [s.number, reference],
    [s.name, `${r.first_name} ${r.last_name}`],
    [s.birthdate, date(r.birthdate, { day: "numeric", month: "long", year: "numeric" })],
    [s.passengers, r.passengers.join(", ") || s.none],
    [s.brand, r.brand],
    [s.model, r.model],
    [s.year, String(r.build_year)],
  ];
  const payment = r.pay_in_advance
    ? [
        s.transfer(amount, config.PAYMENT_IBAN, config.PAYMENT_NAME, reference),
        s.payBefore(date(config.PAY_BEFORE, { day: "numeric", month: "long" })),
      ]
    : [s.payAtEvent(amount)];

  return {
    subject: `HorsePowerRun ${r.edition} – ${reference}`,
    text: [
      s.title,
      s.intro,
      details.map(([label, value]) => `${label}: ${value}`).join("\n"),
      payment.join("\n"),
      `${s.greetings}\nTeam HorsePowerRun`,
    ].join("\n\n"),
    html: [
      `<h2>${escapeHtml(s.title)}</h2>`,
      `<p>${escapeHtml(s.intro)}</p>`,
      ...details.map(([label, value]) => `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`),
      `<p>${payment.map(escapeHtml).join("<br>")}</p>`,
      `<p>${escapeHtml(s.greetings)}<br>Team HorsePowerRun</p>`,
    ].join("\n"),
  };
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}
