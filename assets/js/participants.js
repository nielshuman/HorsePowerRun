// Fills the public list of participants (_includes/table.html) and the counter above it
(async () => {
  const table = document.getElementById("participants");
  const status = document.getElementById("participants-status");
  const texts = JSON.parse(document.getElementById("participants-texts").textContent);
  const countries = JSON.parse(document.getElementById("participants-countries").textContent);
  const columns = [...table.querySelectorAll("th")].map((th) => th.dataset.column);

  /** The flag of a country in the sign-up form, or an empty space for another one. */
  function flag(country) {
    const known = Object.hasOwn(countries, country);
    const element = document.createElement(known ? "img" : "span");
    element.className = "flag";
    if (known) {
      element.src = `/assets/img/${country === "UK" ? "en" : country.toLowerCase()}.svg`;
      element.alt = element.title = countries[country];
    }
    return element;
  }

  try {
    const response = await fetch(`${document.documentElement.dataset.api}/participants`);
    if (!response.ok) throw new Error(`The API answered ${response.status}`);
    const { participants } = await response.json();

    for (const participant of participants) {
      const row = table.tBodies[0].insertRow();
      for (const column of columns) row.insertCell().textContent = participant[column];
      const name = document.createElement("div");
      name.className = "with-flag";
      name.append(flag(participant.country), participant.name);
      row.cells[columns.indexOf("name")].replaceChildren(name);
    }
    // Deelnemercounter.html reads the first one if it starts later than this
    window.numberOfParticipants = participants.length;
    if (window.deelnemersTick) window.deelnemersTick.value = participants.length;

    status.textContent = texts.empty;
    status.hidden = participants.length > 0;
    table.hidden = participants.length === 0;
  } catch (error) {
    console.error(error);
    status.textContent = texts.unavailable;
  }
})();
