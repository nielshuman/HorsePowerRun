import type { Config } from "./config.ts";
import type { PaymentStatus } from "./payments.ts";
import { onlinePrice, registrationNumber } from "./registrations.ts";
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
  paidTitle: string;
  paid: (amount: string) => string;
  pending: (amount: string) => string;
  payOnline: (amount: string) => string;
  payButton: string;
  buttonFails: string;
  alreadyPaid: string;
  transferInstead: (amount: string, iban: string, name: string, reference: string) => string;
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
    paidTitle: "Betaling ontvangen",
    paid: (amount) => `Wij hebben uw betaling van ${amount} ontvangen. U hoeft niets meer te doen.`,
    pending: (amount) => `Uw betaling van ${amount} wordt nog verwerkt. U hoeft niets te doen.`,
    payOnline: (amount) => `U kunt het inschrijfgeld van ${amount} online betalen met deze knop:`,
    payButton: "Online betalen",
    buttonFails: "Werkt de knop niet? Ga naar:",
    alreadyPaid: "Hebt u al betaald? Dan hoeft u niets meer te doen.",
    transferInstead: (amount, iban, name, reference) =>
      `Liever zelf overmaken? Maak dan ${amount} over naar IBAN ${iban} ten name van ${name}, onder vermelding van ${reference}.`,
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
    paidTitle: "Payment received",
    paid: (amount) => `We have received your payment of ${amount}. There is nothing more to do.`,
    pending: (amount) => `Your payment of ${amount} is still being processed. There is nothing you need to do.`,
    payOnline: (amount) => `You can pay the registration fee of ${amount} online with this button:`,
    payButton: "Pay online",
    buttonFails: "Button not working? Go to:",
    alreadyPaid: "Have you already paid? Then there is nothing more to do.",
    transferInstead: (amount, iban, name, reference) =>
      `Prefer a bank transfer? Please transfer ${amount} to IBAN ${iban} in the name of ${name}, quoting ${reference}.`,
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
    paidTitle: "Zahlung erhalten",
    paid: (amount) => `Wir haben Ihre Zahlung von ${amount} erhalten. Sie brauchen nichts mehr zu tun.`,
    pending: (amount) => `Ihre Zahlung von ${amount} wird noch bearbeitet. Sie brauchen nichts zu tun.`,
    payOnline: (amount) => `Sie können die Anmeldegebühr von ${amount} mit diesem Button online bezahlen:`,
    payButton: "Online bezahlen",
    buttonFails: "Funktioniert der Button nicht? Gehen Sie zu:",
    alreadyPaid: "Haben Sie schon bezahlt? Dann brauchen Sie nichts mehr zu tun.",
    transferInstead: (amount, iban, name, reference) =>
      `Möchten Sie lieber überweisen? Überweisen Sie ${amount} auf das Konto IBAN ${iban} von ${name} mit dem Verwendungszweck ${reference}.`,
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
    paidTitle: "Paiement reçu",
    paid: (amount) => `Nous avons bien reçu votre paiement de ${amount}. Vous n’avez plus rien à faire.`,
    pending: (amount) => `Votre paiement de ${amount} est en cours de traitement. Vous n’avez rien à faire.`,
    payOnline: (amount) => `Vous pouvez régler les frais d’inscription de ${amount} en ligne avec ce bouton :`,
    payButton: "Payer en ligne",
    buttonFails: "Le bouton ne fonctionne pas ? Rendez-vous sur :",
    alreadyPaid: "Vous avez déjà payé ? Vous n’avez plus rien à faire.",
    transferInstead: (amount, iban, name, reference) =>
      `Vous préférez un virement ? Versez ${amount} sur le compte IBAN ${iban} au nom de ${name}, en indiquant la référence ${reference}.`,
    transfer: (amount, iban, name, reference) =>
      `Vous pouvez virer les frais d’inscription de ${amount} sur le compte IBAN ${iban} au nom de ${name}, en indiquant la référence ${reference}.`,
    payBefore: (date) => `Nous vous prions de le faire avant le ${date}.`,
    payAtEvent: (amount) => `Nous vous prions de régler ${amount} sur place, le jour de l’événement.`,
    greetings: "Cordialement,",
  },
};

export function confirmationEmail(r: Registration, config: Config, status: PaymentStatus = "open") {
  const s = strings[r.lang];
  const locale = LOCALES[r.lang];
  const date = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Date(iso).toLocaleDateString(locale, { ...options, timeZone: "UTC" });

  const reference = registrationNumber(r);
  const amount = money(r, { currency: "EUR", cents: r.amount_cents });
  const online = money(r, onlinePrice(r));

  const details = [
    [s.number, reference],
    [s.name, `${r.first_name} ${r.last_name}`],
    [s.birthdate, date(r.birthdate, { day: "numeric", month: "long", year: "numeric" })],
    [s.passengers, r.passengers.join(", ") || s.none],
    [s.brand, r.brand],
    [s.model, r.model],
    [s.year, String(r.build_year)],
  ];
  const before = s.payBefore(date(config.PAY_BEFORE, { day: "numeric", month: "long" }));
  // This link keeps working: it leads to a new payment when an earlier one has expired
  const canPayOnline = config.MOLLIE_API_KEY && r.pay_in_advance && status !== "paid" && status !== "pending";
  const link = canPayOnline ? `${config.SITE_URL}/api/pay/${r.pay_token}` : undefined;
  let payment: string[];
  if (status === "paid" || status === "pending") {
    payment = [s[status](online)];
  } else if (link) {
    payment = [s.transferInstead(amount, config.PAYMENT_IBAN, config.PAYMENT_NAME, reference), before, s.alreadyPaid];
  } else if (r.pay_in_advance) {
    payment = [s.transfer(amount, config.PAYMENT_IBAN, config.PAYMENT_NAME, reference), before];
  } else {
    payment = [s.payAtEvent(amount)];
  }

  return {
    subject: `HorsePowerRun ${r.edition}`,
    text: [
      s.title,
      s.intro,
      details.map(([label, value]) => `${label}: ${value}`).join("\n"),
      ...(link ? [`${s.payOnline(online)}\n${link}`] : []),
      payment.join("\n"),
      `${s.greetings}\nTeam HorsePowerRun`,
    ].join("\n\n"),
    html: [
      `<h2>${escapeHtml(s.title)}</h2>`,
      `<p>${escapeHtml(s.intro)}</p>`,
      ...details.map(([label, value]) => `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`),
      ...(link
        ? [
            `<p><strong>${escapeHtml(s.payOnline(online))}</strong></p>`,
            button(link, s.payButton),
            `<p>${escapeHtml(s.buttonFails)} <a href="${link}">${link}</a></p>`,
          ]
        : []),
      `<p>${payment.map(escapeHtml).join("<br>")}</p>`,
      `<p>${escapeHtml(s.greetings)}<br>Team HorsePowerRun</p>`,
    ].join("\n"),
  };
}

/** For who pays after the confirmation was sent. */
export function paidEmail(r: Registration) {
  const s = strings[r.lang];
  const details = [
    [s.number, registrationNumber(r)],
    [s.name, `${r.first_name} ${r.last_name}`],
  ];
  return {
    subject: `HorsePowerRun ${r.edition}`,
    text: [
      s.paidTitle,
      s.paid(money(r, onlinePrice(r))),
      details.map(([label, value]) => `${label}: ${value}`).join("\n"),
      `${s.greetings}\nTeam HorsePowerRun`,
    ].join("\n\n"),
    html: [
      `<h2>${escapeHtml(s.paidTitle)}</h2>`,
      `<p>${escapeHtml(s.paid(money(r, onlinePrice(r))))}</p>`,
      ...details.map(([label, value]) => `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`),
      `<p>${escapeHtml(s.greetings)}<br>Team HorsePowerRun</p>`,
    ].join("\n"),
  };
}

const money = (r: Registration, { currency, cents }: ReturnType<typeof onlinePrice>) =>
  (cents / 100).toLocaleString(LOCALES[r.lang], { style: "currency", currency });

/** A table, because Outlook ignores padding on a link. */
function button(link: string, text: string) {
  return `<table cellspacing="0" cellpadding="0"><tr><td style="border-radius: 2px;" bgcolor="#262941">
<a href="${link}" target="_blank" style="padding: 8px 20px; border: 1px solid #262941; border-radius: 2px; font-family: Helvetica, Arial, sans-serif; font-size: 14px; color: #ffffff; text-decoration: none; font-weight: bold; display: inline-block;">${escapeHtml(text)}</a>
</td></tr></table>`;
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}
