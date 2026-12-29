// Brings the pages up to date with what the API knows about this edition: prices (_includes/price.html), the
// date (_includes/event_date.html), until when people get a refund (_includes/refund_policy.html) and the
// countdown on the homepage. The pages already have these texts from when they were built (_plugins/edition.rb),
// so write them the same way as there. Loaded as a module, so it runs once per page.
const lang = document.documentElement.lang;
const euro = (cents) =>
  (cents / 100).toLocaleString(lang === "en" ? "en-GB" : lang, { style: "currency", currency: "EUR" });

const response = await fetch("/api/edition");
if (!response.ok) throw new Error(`The API answered ${response.status}`);
const edition = await response.json();

const prices = { participant: edition.cost_per_participant, passenger: edition.cost_per_passenger };
for (const place of document.querySelectorAll("[data-price]")) {
  place.textContent = euro(prices[place.dataset.price]);
}

const date = (iso, options) =>
  new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : lang, {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC", ...options,
  });

for (const place of document.querySelectorAll("[data-refund-date]")) {
  // In French the first of the month is "1er"
  place.textContent = date(edition.refund_before).replace(/^1 /, lang === "fr" ? "1er " : "1 ");
}

for (const place of document.querySelectorAll("[data-event-date]")) {
  const text = date(edition.event_date, { weekday: "long" });
  // "Sunday 18 April 2027", and in German "am Sonntag, dem 18. April 2027"
  place.textContent = text.replace(", ", lang === "de" ? ", dem " : " ");
}

const countdown = document.getElementById("countdown");
if (countdown) {
  // Until the day starts in the Netherlands, wherever the visitor is
  const midnight = Date.parse(edition.event_date); // in UTC
  const hoursAhead = Number(
    new Date(midnight).toLocaleString("en-GB", { timeZone: "Europe/Amsterdam", hour: "2-digit", hourCycle: "h23" }),
  );
  const headings = JSON.parse(countdown.dataset.headings);
  new FlipDown(midnight / 1000 - hoursAhead * 3600, "countdown", { headings }).start();
}
