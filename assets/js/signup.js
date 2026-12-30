// The sign-up form (_includes/formulier.html). The API checks everything again and sets the price.
(() => {
  const { api } = document.documentElement.dataset; // the address, from _config.yml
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

  /** What is wrong with a field: a name from messages.check, or undefined. The rules are in the HTML. */
  function problem(input) {
    if (!input.willValidate) return undefined;
    const { valid, valueMissing, badInput, rangeOverflow } = input.validity;
    if (!badInput && (valueMissing || (input.required && !input.value.trim()))) return "required";
    if (valid) return undefined;
    if (input.type === "tel") return "phone";
    if (input.name === "build_year" && rangeOverflow) return "too_new";
    return input.name in messages.check ? input.name : "other";
  }

  /** Show what is wrong under a field, or take that away again. */
  function mark(input, wrong) {
    const group = input.type === "radio" ? [...form.querySelectorAll(`[name="${input.name}"]`)] : [input];
    const id = `signup-wrong-${input.name || input.dataset.other}${input.closest("[data-passenger]")?.dataset.passenger || ""}`;
    let message = document.getElementById(id);
    if (wrong && !message) {
      message = document.createElement("div");
      message.id = id;
      message.className = "invalid-feedback d-block";
      if (input.type === "radio") input.closest("[role=radiogroup]").append(message);
      else if (input.type === "checkbox") input.parentElement.append(message);
      else input.after(message);
    }
    if (wrong) message.textContent = messages.check[wrong].replace("{min}", input.min).replace("{max}", input.max);
    else message?.remove();

    group.forEach((field) => {
      field.classList.toggle("is-invalid", Boolean(wrong));
      const described = (field.getAttribute("aria-describedby") || "").split(" ").filter((part) => part && part !== id);
      if (wrong) described.push(id);
      if (described.length) field.setAttribute("aria-describedby", described.join(" "));
      else field.removeAttribute("aria-describedby");
      if (wrong) field.setAttribute("aria-invalid", "true");
      else field.removeAttribute("aria-invalid");
    });
  }

  /** Check fields when someone leaves them, and marked fields while someone corrects them. */
  function checkWhileTyping() {
    let pressed = false;
    let left = [];
    const checkLeft = () => {
      const inputs = left;
      left = [];
      inputs.forEach((input) => {
        if (input === document.activeElement) return; // only went to another window
        const wrong = problem(input);
        // Who passes an empty field may still come back to it; sending the form checks those
        if (wrong && wrong !== "required") mark(input, wrong);
      });
    };
    // A message moves everything below it, so wait for the end of a click or it can miss its button
    const release = () => {
      pressed = false;
      setTimeout(checkLeft);
    };
    document.addEventListener("pointerdown", () => (pressed = true), true);
    document.addEventListener("pointerup", release, true);
    document.addEventListener("pointercancel", release, true);
    form.addEventListener("focusout", ({ target }) => {
      if (!target.matches("input, select, textarea")) return;
      left.push(target);
      if (!pressed) setTimeout(checkLeft);
    });
    form.addEventListener("input", ({ target }) => {
      if (target.classList.contains("is-invalid")) mark(target, problem(target));
    });
  }

  function show(element, visible) {
    element.hidden = !visible;
    // Hidden fields must not be required or sent
    const inputs = element.matches("input") ? [element] : element.querySelectorAll("input");
    inputs.forEach((input) => {
      input.disabled = !visible;
      if (!visible) mark(input);
    });
  }

  /** The organisers first have to judge a motorcycle that is too new, so it cannot be paid yet. */
  const isRequest = () => {
    const { value, max, dataset } = form.elements.build_year;
    return Number(value) > Number(dataset.lastYear) && Number(value) <= Number(max);
  };

  /** The Dutch are not asked how they pay. Also in api/src/registrations.ts. */
  const paysWithIdeal = () => form.elements.country.value === "NL";

  /** online, transfer, or empty when that is not known (yet). */
  function payBy() {
    if (isRequest()) return "";
    return paysWithIdeal() ? "online" : form.elements.pay_by.value;
  }

  function update() {
    const request = isRequest();
    form.querySelectorAll("[data-request-note]").forEach((note) => (note.hidden = !request));
    form.querySelector("[data-ideal-note]").hidden = request || !paysWithIdeal();
    // Which question to ask depends on the country
    show(document.getElementById("signup-payment"), !request && !paysWithIdeal() && form.elements.country.value !== "");
    const passengers = Number(passengerCount.value);
    const totals = { EUR: costs.participant + passengers * costs.passenger };
    if (costs.pounds) totals.GBP = costs.pounds.participant + passengers * costs.pounds.passenger;
    const canChoose = Boolean(costs.pounds) && payBy() === "online" && form.elements.country.value === "UK";
    show(document.getElementById("signup-currency"), canChoose);
    form.querySelectorAll("[data-total]").forEach((place) => {
      const currency = place.dataset.total;
      if (currency in totals) place.textContent = money(totals[currency], currency);
    });
    // Both, until someone chooses
    const chosen = canChoose ? form.elements.currency.value : "EUR";
    const total = (chosen ? [chosen] : ["EUR", "GBP"]).map((currency) => money(totals[currency], currency)).join(" / ");
    form.querySelectorAll("[data-passenger]").forEach((row) => show(row, row.dataset.passenger <= passengers));
    form.querySelectorAll("[data-other]").forEach((input) => show(input, form.elements[input.dataset.other].value === "other"));
    document.getElementById("signup-total").textContent = total;
    updateButton();
  }

  function setButton(text, withIdeal = false) {
    button.querySelector("span").textContent = text;
    button.querySelector("img").hidden = !withIdeal;
  }

  function updateButton() {
    if (button.disabled) return; // it shows that the form is being sent
    if (isRequest()) setButton(button.dataset.request);
    else if (payBy() === "online") setButton(button.dataset.pay, paysWithIdeal());
    else setButton(button.dataset.submit);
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
      pay_by: payBy() || undefined,
      medal: values.medal === "yes",
    };
  }

  /** The inputs of the fields the API does not accept. */
  function inputsOf(fields = []) {
    return fields.flatMap((name) => {
      const [field, index] = name.split("."); // "passengers.0" is the first passenger
      if (index !== undefined) return [form.querySelector(`[data-passenger="${Number(index) + 1}"] input`)];
      const other = form.querySelector(`[data-other="${field}"]:not([disabled])`);
      return other ? [other] : [...form.querySelectorAll(`[name="${field}"]`)];
    });
  }

  function showError(message, wrong = []) {
    errorBox.textContent = message;
    errorBox.hidden = false;
    wrong.forEach((input) => mark(input, problem(input) || "other"));
    (wrong[0] || errorBox).scrollIntoView({ block: "center" });
    if (wrong[0]) wrong[0].focus({ preventScroll: true });
  }

  async function submit(event) {
    event.preventDefault();
    if (button.disabled) return;
    errorBox.hidden = true;
    form.querySelectorAll(".is-invalid").forEach((input) => mark(input));
    const wrong = [...form.elements].filter(problem);
    if (wrong.length) {
      showError(messages.invalid, wrong);
      return;
    }
    const values = collect();
    button.disabled = true;
    setButton(messages.sending);
    let leaving = false;

    try {
      const response = await fetch(`${api}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const result = await response.json();
      if (!response.ok) {
        showError(messages[result.error] || messages.failed, inputsOf(result.fields));
        return;
      }
      if (result.pay_url) {
        // The confirmation email has the same link, for who stops here
        leaving = true;
        setButton(messages.to_payment);
        location.assign(result.pay_url);
        return;
      }
      const success = document.getElementById("signup-success");
      if (result.request) {
        success.querySelectorAll("[data-request]").forEach((place) => (place.textContent = place.dataset.request));
      }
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
      const response = await fetch(`${api}/edition`);
      if (!response.ok) throw new Error(`The API answered ${response.status}`);
      const edition = await response.json();
      if (!edition.open) {
        status.textContent = unavailable.closed;
        return;
      }
      costs = { pounds: edition.pounds, participant: edition.cost_per_participant, passenger: edition.cost_per_passenger };
    } catch (error) {
      console.error(error);
      status.textContent = unavailable.unavailable;
      return;
    }
    form.querySelectorAll("[data-cost]").forEach((place) => {
      const who = place.dataset.cost;
      place.textContent = money(costs[who]);
      // In English also in pounds, if the API has those: "€40 / £35"
      if (form.lang === "en" && costs.pounds) {
        place.textContent = `${place.textContent} / ${money(costs.pounds[who], "GBP")}`.replaceAll(".00", "");
      }
    });
    form.elements.birthdate.max = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    form.noValidate = true; // our own messages, in the language of the page
    checkWhileTyping();
    form.addEventListener("change", update);
    // While typing: on leaving the field, the note would move what someone is clicking
    form.elements.build_year.addEventListener("input", update);
    form.addEventListener("submit", submit);
    update();
    status.hidden = true;
    form.hidden = false;
    if (new URLSearchParams(location.search).has("test")) import("/assets/js/signup-test.js");
  }

  // Back from the payment page: a browser may show this page as it was, with the button still off
  window.addEventListener("pageshow", (event) => event.persisted && location.reload());

  start();
})();
