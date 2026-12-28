// Fills the public list of participants (_includes/table.html) and the counter above it
(async () => {
  const table = document.getElementById("participants");
  const status = document.getElementById("participants-status");
  const texts = JSON.parse(document.getElementById("participants-texts").textContent);
  const columns = [...table.querySelectorAll("th")].map((th) => th.dataset.column);

  try {
    const response = await fetch("/api/participants");
    if (!response.ok) throw new Error(`The API answered ${response.status}`);
    const { participants } = await response.json();

    for (const participant of participants) {
      const row = table.tBodies[0].insertRow();
      for (const column of columns) row.insertCell().textContent = participant[column];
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
