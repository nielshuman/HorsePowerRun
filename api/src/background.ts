/**
 * Run a job every minute (or another period), and when asked. Never twice at the same time: asking while it runs
 * makes it run once more afterwards. After 5 failures in a row, onFailing is called each time it fails.
 */
export function background(name: string, job: () => Promise<void>, onFailing?: (error: Error) => void, period = 60_000) {
  let running = false;
  let again = false;
  let failures = 0;

  async function run() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      try {
        await job();
        failures = 0;
      } catch (error) {
        console.error(`${name} failed:`, (error as Error).message);
        if (++failures >= 5) onFailing?.(error as Error);
      }
    } while (again);
    running = false;
  }

  run();
  setInterval(run, period);
  return run;
}
