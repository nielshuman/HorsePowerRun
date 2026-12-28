/**
 * Run a job every minute, and when asked. Never twice at the same time: asking while it runs
 * makes it run once more afterwards.
 */
export function background(name: string, job: () => Promise<void>) {
  let running = false;
  let again = false;

  async function run() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      await job().catch((error) => console.error(`${name} failed:`, error.message));
    } while (again);
    running = false;
  }

  run();
  setInterval(run, 60_000);
  return run;
}
