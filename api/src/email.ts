import type { Config } from "./config.ts";
import type { PaymentStatus } from "./payments.ts";
import { isRequest, onlinePrice, registrationNumber } from "./registrations.ts";
import type { Registration } from "./schema.ts";

const LOCALES = { nl: "nl-NL", en: "en-GB", de: "de-DE", fr: "fr-FR" };

interface Strings {
  subject: string;
  title: string;
  intro: string;
  /** For who pays in advance, until the payment is in. */
  provisional: { subject: string; title: string; intro: string };
  /** The same, when the payment is on its way: do not ask for it again. */
  processing: { subject: string; title: string; intro: string };
  request: { subject: string; title: string; intro: string; payment: string }; // see isRequest
  number: string;
  name: string;
  birthdate: string;
  passengers: string;
  brand: string;
  model: string;
  year: string;
  none: string;
  paidSubject: string;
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
    subject: "Inschrijving gelukt",
    title: "De inschrijving is gelukt!",
    intro: "U bent nu ingeschreven voor de HorsePowerRun. We hebben de volgende informatie geregistreerd:",
    provisional: {
      subject: "Voorlopig ingeschreven: betaling nog nodig",
      title: "U bent voorlopig ingeschreven",
      intro: "We hebben alleen uw betaling nog nodig: zodra die binnen is, is uw inschrijving voor de HorsePowerRun compleet. We hebben de volgende informatie geregistreerd:",
    },
    processing: {
      subject: "Voorlopig ingeschreven: betaling wordt verwerkt",
      title: "U bent voorlopig ingeschreven",
      intro: "Zodra uw betaling is verwerkt, is uw inschrijving voor de HorsePowerRun compleet. We hebben de volgende informatie geregistreerd:",
    },
    request: {
      subject: "Aanvraag ontvangen",
      title: "We hebben uw aanvraag ontvangen",
      intro: "U wilt meedoen aan de HorsePowerRun met een motorfiets van na 1920. We beoordelen of dat mogelijk is en nemen daarna contact met u op. We hebben de volgende informatie geregistreerd:",
      payment: "Uw inschrijving is nog niet definitief. U hoeft nog niets te betalen. Kunt u meedoen, dan sturen we u een e-mail met de betaalinformatie.",
    },
    number: "Inschrijfnummer",
    name: "Naam",
    birthdate: "Geboortedatum",
    passengers: "Passagiers",
    brand: "Merk motorfiets",
    model: "Model",
    year: "Bouwjaar",
    none: "geen",
    paidSubject: "Inschrijving compleet: betaling ontvangen",
    paidTitle: "Uw inschrijving is compleet!",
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
    subject: "Registration complete",
    title: "Your registration was successful!",
    intro: "You are now on the list of participants for the HorsePowerRun. We have received the following information:",
    provisional: {
      subject: "Provisionally registered: payment needed",
      title: "You are provisionally registered",
      intro: "All we still need is your payment: once we have received it, your registration for the HorsePowerRun is complete. We have received the following information:",
    },
    processing: {
      subject: "Provisionally registered: payment being processed",
      title: "You are provisionally registered",
      intro: "As soon as your payment has been processed, your registration for the HorsePowerRun is complete. We have received the following information:",
    },
    request: {
      subject: "Request received",
      title: "We have received your request",
      intro: "You would like to take part in the HorsePowerRun with a motorcycle built after 1920. We will look at whether this is possible and then contact you. We have received the following information:",
      payment: "Your registration is not final yet. You do not have to pay anything now. If you can take part, we will send you an email with the payment information.",
    },
    number: "Registration number",
    name: "Name",
    birthdate: "Date of birth",
    passengers: "Passengers",
    brand: "Motorcycle brand",
    model: "Model",
    year: "Year of manufacture",
    none: "none",
    paidSubject: "Registration complete: payment received",
    paidTitle: "Your registration is complete!",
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
    subject: "Anmeldung erfolgreich",
    title: "Ihre Anmeldung war erfolgreich!",
    intro: "Sie stehen jetzt auf der Teilnehmerliste des HorsePowerRun. Wir haben die folgenden Informationen erhalten:",
    provisional: {
      subject: "Vorläufig angemeldet: Zahlung noch offen",
      title: "Sie sind vorläufig angemeldet",
      intro: "Es fehlt nur noch Ihre Zahlung: Sobald sie eingegangen ist, ist Ihre Anmeldung zum HorsePowerRun vollständig. Wir haben die folgenden Informationen erhalten:",
    },
    processing: {
      subject: "Vorläufig angemeldet: Zahlung wird bearbeitet",
      title: "Sie sind vorläufig angemeldet",
      intro: "Sobald Ihre Zahlung bearbeitet ist, ist Ihre Anmeldung zum HorsePowerRun vollständig. Wir haben die folgenden Informationen erhalten:",
    },
    request: {
      subject: "Anfrage erhalten",
      title: "Wir haben Ihre Anfrage erhalten",
      intro: "Sie möchten mit einem nach 1920 gebauten Motorrad am HorsePowerRun teilnehmen. Wir prüfen, ob das möglich ist, und melden uns dann bei Ihnen. Wir haben die folgenden Informationen erhalten:",
      payment: "Ihre Anmeldung ist noch nicht endgültig. Sie brauchen jetzt noch nichts zu bezahlen. Wenn Sie teilnehmen können, senden wir Ihnen eine E-Mail mit den Zahlungsinformationen.",
    },
    number: "Anmeldenummer",
    name: "Name",
    birthdate: "Geburtsdatum",
    passengers: "Beifahrer",
    brand: "Motorradmarke",
    model: "Modell",
    year: "Baujahr",
    none: "keine",
    paidSubject: "Anmeldung vollständig: Zahlung erhalten",
    paidTitle: "Ihre Anmeldung ist vollständig!",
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
    subject: "Inscription confirmée",
    title: "Votre inscription a bien été enregistrée !",
    intro: "Vous êtes désormais inscrit à la HorsePowerRun. Nous avons reçu les informations suivantes :",
    provisional: {
      subject: "Inscription provisoire : paiement en attente",
      title: "Votre inscription est provisoire",
      intro: "Il ne nous manque plus que votre paiement : dès sa réception, votre inscription à la HorsePowerRun sera complète. Nous avons reçu les informations suivantes :",
    },
    processing: {
      subject: "Inscription provisoire : paiement en cours de traitement",
      title: "Votre inscription est provisoire",
      intro: "Dès que votre paiement aura été traité, votre inscription à la HorsePowerRun sera complète. Nous avons reçu les informations suivantes :",
    },
    request: {
      subject: "Demande reçue",
      title: "Nous avons bien reçu votre demande",
      intro: "Vous souhaitez participer à la HorsePowerRun avec une moto construite après 1920. Nous allons examiner si c’est possible, puis nous vous contacterons. Nous avons reçu les informations suivantes :",
      payment: "Votre inscription n’est pas encore définitive. Vous n’avez rien à payer pour l’instant. Si vous pouvez participer, nous vous enverrons un e-mail avec les informations de paiement.",
    },
    number: "Numéro d’inscription",
    name: "Nom",
    birthdate: "Date de naissance",
    passengers: "Passagers",
    brand: "Marque de la moto",
    model: "Modèle",
    year: "Année de construction",
    none: "aucun",
    paidSubject: "Inscription complète : paiement reçu",
    paidTitle: "Votre inscription est complète !",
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
  const kind = isRequest(r)
    ? s.request
    : !r.pay_in_advance || status === "paid"
      ? s
      : status === "pending"
        ? s.processing
        : s.provisional;
  const { subject, title, intro } = kind;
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
  } else if (isRequest(r)) {
    payment = [s.request.payment];
  } else if (link) {
    payment = [s.transferInstead(amount, config.PAYMENT_IBAN, config.PAYMENT_NAME, reference), before, s.alreadyPaid];
  } else if (r.pay_in_advance) {
    payment = [s.transfer(amount, config.PAYMENT_IBAN, config.PAYMENT_NAME, reference), before];
  } else {
    payment = [s.payAtEvent(amount)];
  }

  return {
    subject: `${subject} – HorsePowerRun ${r.edition}`,
    text: [
      title,
      intro,
      details.map(([label, value]) => `${label}: ${value}`).join("\n"),
      ...(link ? [`${s.payOnline(online)}\n${link}`] : []),
      payment.join("\n"),
      `${s.greetings}\nTeam HorsePowerRun`,
    ].join("\n\n"),
    html: layout(r, config, title, [
      text(intro),
      table(details),
      ...(link
        ? [
            box([
              text(s.payOnline(online), "font-weight: bold;"),
              button(link, s.payButton),
              `<p style="margin: 0; ${FONT} font-size: 13px; color: #5c636a;">${escapeHtml(s.buttonFails)}<br>
<a href="${link}" style="color: #5c636a; word-break: break-all;">${link}</a></p>`,
            ]),
            payment.map((line) => text(line)).join(GAP),
          ]
        : [box([text(payment.join(" "), "font-weight: bold;")], status === "paid")]),
    ]),
  };
}

/** For who pays after the confirmation was sent. */
export function paidEmail(r: Registration, config: Config) {
  const s = strings[r.lang];
  const details = [
    [s.number, registrationNumber(r)],
    [s.name, `${r.first_name} ${r.last_name}`],
  ];
  return {
    subject: `${s.paidSubject} – HorsePowerRun ${r.edition}`,
    text: [
      s.paidTitle,
      s.paid(money(r, onlinePrice(r))),
      details.map(([label, value]) => `${label}: ${value}`).join("\n"),
      `${s.greetings}\nTeam HorsePowerRun`,
    ].join("\n\n"),
    html: layout(r, config, s.paidTitle, [
      box([text(s.paid(money(r, onlinePrice(r))), "font-weight: bold;")], true),
      table(details),
    ]),
  };
}

const money = (r: Registration, { currency, cents }: ReturnType<typeof onlinePrice>) =>
  (cents / 100).toLocaleString(LOCALES[r.lang], { style: "currency", currency });

// The look of the emails. Outlook for Windows shows them with Word, which ignores margins around tables,
// padding on anything but a table cell, and max-width. So: tables, space from cells, and the font on
// every piece of text. Rounded corners are extra, for who can show them.

const FONT = "font-family: Helvetica, Arial, sans-serif; font-size: 16px; line-height: 24px; color: #212529;";
const TABLE = 'role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0"';
const GAP = `<table ${TABLE}><tr><td height="12" style="height: 12px; font-size: 12px; line-height: 12px;">&nbsp;</td></tr></table>`;

function layout(r: Registration, config: Config, title: string, parts: string[]) {
  const signature = `<p style="margin: 0; ${FONT}">${escapeHtml(strings[r.lang].greetings)}<br>Team HorsePowerRun</p>`;
  const heading = `<h1 style="margin: 0; ${FONT} font-size: 24px; line-height: 30px; font-weight: bold;">${escapeHtml(title)}</h1>`;
  const rows = [heading, ...parts, signature].map(
    (part) => `<tr><td bgcolor="#ffffff" style="padding: 0 24px 24px 24px;">${part}</td></tr>`,
  );
  return `<!DOCTYPE html>
<html lang="${r.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(title)}</title>
</head>
<body bgcolor="#f1f3f5" style="margin: 0; padding: 0; background-color: #f1f3f5;">
<table ${TABLE} bgcolor="#f1f3f5"><tr><td align="center" style="padding: 24px 12px 24px 12px;">
<!--[if mso]><table role="presentation" width="600" border="0" cellspacing="0" cellpadding="0" align="center"><tr><td><![endif]-->
<table ${TABLE} bgcolor="#ffffff" style="max-width: 600px; text-align: left;">
<tr><td bgcolor="#343a40" style="padding: 16px 24px 16px 24px; border-radius: 8px 8px 0 0;">
<table role="presentation" border="0" cellspacing="0" cellpadding="0"><tr>
<td width="55" valign="middle"><img src="${config.SITE_URL}/assets/img/logo_burned.png" width="39" height="50" alt="" border="0" style="display: block;"></td>
<td valign="middle" style="${FONT} font-size: 20px; font-weight: bold; color: #ffffff;">HorsePowerRun ${r.edition}</td>
</tr></table>
</td></tr>
<tr><td height="24" style="height: 24px; font-size: 24px; line-height: 24px;">&nbsp;</td></tr>
${rows.join("\n")}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`;
}

const text = (content: string, style = "") => `<p style="margin: 0; ${FONT} ${style}">${escapeHtml(content)}</p>`;

function table(rows: string[][]) {
  const cell = `padding: 8px 12px 8px 0; border-bottom: 1px solid #dee2e6; ${FONT} font-size: 15px;`;
  const lines = rows.map(
    ([label, value]) =>
      `<tr><td width="40%" valign="top" style="${cell} color: #5c636a;">${escapeHtml(label)}</td><td valign="top" style="${cell}">${escapeHtml(value)}</td></tr>`,
  );
  return `<table width="100%" border="0" cellspacing="0" cellpadding="0">${lines.join("\n")}</table>`;
}

/** Makes the payment stand out; green when it was received. */
function box(parts: string[], good = false) {
  const [background, line] = good ? ["#e6f4ea", "#2e7d32"] : ["#f1f3f5", "#343a40"];
  return `<table ${TABLE}><tr><td bgcolor="${background}" style="padding: 16px 16px 16px 16px; border-left: 4px solid ${line};">${parts.join(GAP)}</td></tr></table>`;
}

/** Outlook takes the space around the text from the cell (mso-padding-alt), the others from the link. */
function button(link: string, label: string) {
  return `<table role="presentation" border="0" cellspacing="0" cellpadding="0"><tr><td align="center" bgcolor="#343a40" style="border-radius: 4px; mso-padding-alt: 12px 24px 12px 24px;">
<a href="${link}" target="_blank" style="display: inline-block; padding: 12px 24px 12px 24px; ${FONT} font-weight: bold; color: #ffffff; text-decoration: none;">${escapeHtml(label)}</a>
</td></tr></table>`;
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}
