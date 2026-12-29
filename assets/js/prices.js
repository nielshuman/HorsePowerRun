// Fills in the prices of _includes/price.html. Loaded as a module, so it runs once per page.
const lang = document.documentElement.lang;
const euro = (cents) =>
  (cents / 100).toLocaleString(lang === "en" ? "en-GB" : lang, { style: "currency", currency: "EUR" });

const response = await fetch("/api/edition");
if (!response.ok) throw new Error(`The API answered ${response.status}`);
const edition = await response.json();

const prices = { participant: edition.cost_per_participant, passenger: edition.cost_per_passenger };
for (const place of document.querySelectorAll("[data-price]")) {
  if (place.dataset.price !== "extra") {
    place.textContent = euro(prices[place.dataset.price]);
  } else if (edition.extra_cost_pay_at_event) {
    place.firstElementChild.textContent = euro(edition.extra_cost_pay_at_event);
    place.hidden = false;
  }
}
