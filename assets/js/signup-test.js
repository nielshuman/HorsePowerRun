// A button that fills in the sign-up form for a test. Open /testsignup, or add ?test to the address of the form.
// Sending the form is a real sign-up: it sends an email, and adds a row to the organiser's list.
const form = document.getElementById("signup");

const EXAMPLE = {
  salutation: "mr", first_name: "Test", last_name: "Rijder", address: "Teststraat 1", postcode: "1234 AB", city: "Teststad",
  country: "NL", birthdate: "1960-05-04", phone: "+31 6 12345678", emergency_phone: "+31 6 87654321",
  vehicle_type: "solo", brand: "Eysink", model: "Test", build_year: "1912", engine_cc: "365", power: "2 ¾", plate: "TE-ST-01",
  participated_before: "no", frame_number: "123", engine_number: "456", medal: "yes", remarks: "Dit is een test",
};

function fill() {
  form.elements.agree.checked = true;
  for (const [name, value] of Object.entries(EXAMPLE)) {
    form.elements[name].value = value;
    const input = form.querySelector(`[name="${name}"]`);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const { email } = form.elements;
  email.value ||= localStorage.getItem("test-email") || "";
  (email.value ? form.querySelector("[type=submit]") : email).focus();
}

const button = document.createElement("button");
button.type = "button";
button.className = "btn btn-outline-dark mb-3";
button.textContent = "Vul in voor een test";
button.addEventListener("click", fill);
form.before(button);

// So the email address has to be typed only once
form.elements.email.addEventListener("change", ({ target }) => localStorage.setItem("test-email", target.value));
// Keep the button in another language, and for the next test
document.querySelectorAll("#signup-language a, #signup-success a").forEach((link) => (link.search = "?test"));
