// The sign-up form (_includes/formulier.html). The API checks everything again and sets the price.
(() => {
  const form = document.getElementById("signup");
  const status = document.getElementById("signup-status");
  const errorBox = document.getElementById("signup-error");
  const button = form.querySelector("[type=submit]");
  const passengerCount = document.getElementById("signup-passenger-count");
  const messages = JSON.parse(document.getElementById("signup-messages").textContent);
  const unavailable = JSON.parse(document.getElementById("signup-unavailable").textContent);

  // Stays the same when sending again, so nobody is registered twice
  const submissionId = crypto.randomUUID();
  let costs;

  const money = (cents, currency = "EUR") =>
    (cents / 100).toLocaleString(form.lang === "en" ? "en-GB" : form.lang, { style: "currency", currency });

  function show(element, visible) {
    element.hidden = !visible;
    // Hidden fields must not be required or sent
    const inputs = element.matches("input") ? [element] : element.querySelectorAll("input");
    inputs.forEach((input) => (input.disabled = !visible));
  }

  function update() {
    const passengers = Number(passengerCount.value);
    const payment = form.elements.pay_in_advance.value;
    const extra = payment === "no" ? costs.extra : 0;
    const totals = { EUR: costs.participant + passengers * costs.passenger + extra };
    if (costs.pounds) totals.GBP = costs.pounds.participant + passengers * costs.pounds.passenger;
    const canChoose = Boolean(costs.pounds) && payment === "yes" && form.elements.country.value === "UK";
    show(document.getElementById("signup-currency"), canChoose);
    form.querySelectorAll("[data-total]").forEach((place) => {
      const currency = place.dataset.total;
      if (currency in totals) place.textContent = money(totals[currency], currency);
    });
    const currency = canChoose ? form.elements.currency.value : "EUR";
    form.querySelectorAll("[data-passenger]").forEach((row) => show(row, row.dataset.passenger <= passengers));
    form.querySelectorAll("[data-other]").forEach((input) => show(input, form.elements[input.dataset.other].value === "other"));
    document.getElementById("signup-total").textContent = money(totals[currency], currency);
    updateButton();
  }

  function updateButton() {
    if (button.disabled) return; // it shows that the form is being sent
    button.textContent = form.elements.pay_in_advance.value === "yes" ? button.dataset.pay : button.dataset.submit;
  }

  function collect() {
    const data = new FormData(form);
    const values = Object.fromEntries(data);
    form.querySelectorAll("[data-other]:not([disabled])").forEach((input) => (values[input.dataset.other] = input.value));
    return {
      ...values,
      submission_id: submissionId,
      lang: form.lang,
      agree: form.elements.agree.checked,
      passengers: data.getAll("passengers"),
      build_year: Number(values.build_year),
      engine_cc: Number(values.engine_cc),
      participated_before: values.participated_before === "yes",
      pay_in_advance: values.pay_in_advance === "yes",
      medal: values.medal === "yes",
    };
  }

  function showError(message, fields = []) {
    errorBox.textContent = message;
    errorBox.hidden = false;
    const wrong = fields.flatMap((name) => {
      const [field, index] = name.split("."); // "passengers.0" is the first passenger
      if (index !== undefined) return [form.querySelector(`[data-passenger="${Number(index) + 1}"] input`)];
      return [...form.querySelectorAll(`[name="${field}"], [data-other="${field}"]:not([disabled])`)];
    });
    wrong.forEach((input) => input.classList.add("is-invalid"));
    (wrong[0] || errorBox).scrollIntoView({ block: "center" });
    if (wrong[0]) wrong[0].focus({ preventScroll: true });
  }

  async function submit(event) {
    event.preventDefault();
    const values = collect();
    errorBox.hidden = true;
    form.querySelectorAll(".is-invalid").forEach((input) => input.classList.remove("is-invalid"));
    button.disabled = true;
    button.textContent = messages.sending;
    let leaving = false;

    try {
      const response = await fetch("/api/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const result = await response.json();
      if (!response.ok) {
        showError(messages[result.error] || messages.failed, result.fields);
        return;
      }
      if (result.pay_url) {
        // The confirmation email has the same link, for who stops here
        leaving = true;
        button.textContent = messages.to_payment;
        location.assign(result.pay_url);
        return;
      }
      const success = document.getElementById("signup-success");
      success.querySelector("[data-success=number]").textContent = result.number;
      success.querySelector("[data-success=email]").textContent = values.email;
      form.hidden = true;
      document.getElementById("signup-language").hidden = true;
      success.hidden = false;
      success.scrollIntoView({ block: "center" });
      success.focus({ preventScroll: true });
    } catch (error) {
      console.error(error);
      showError(messages.failed);
    } finally {
      if (!leaving) {
        button.disabled = false;
        updateButton();
      }
    }
  }

  async function start() {
    try {
      const response = await fetch("/api/edition");
      if (!response.ok) throw new Error(`The API answered ${response.status}`);
      const edition = await response.json();
      if (!edition.open) {
        status.textContent = unavailable.closed;
        return;
      }
      costs = { pounds: edition.pounds, participant: edition.cost_per_participant, passenger: edition.cost_per_passenger, extra: edition.extra_cost_pay_at_event || 0 };
    } catch (error) {
      console.error(error);
      status.textContent = unavailable.unavailable;
      return;
    }
    form.querySelectorAll("[data-cost]").forEach((place) => (place.textContent = money(costs[place.dataset.cost])));
    form.querySelectorAll("[data-extra]").forEach((place) => (place.hidden = !costs.extra));
    form.elements.birthdate.max = new Date().toISOString().slice(0, 10);
    form.addEventListener("change", update);
    form.addEventListener("submit", submit);
    update();
    status.hidden = true;
    form.hidden = false;
  }

  // Back from the payment page: a browser may show this page as it was, with the button still off
  window.addEventListener("pageshow", (event) => event.persisted && location.reload());

  start();
})();
