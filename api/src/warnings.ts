import type { SendMail } from "./mailer.ts";

/** Tell the person who looks after this API about a problem. Never throws, and is not waited for. */
export type Warn = (problem: string, error: unknown) => void;

const HOURS = 60 * 60 * 1000;

/** One email per problem every 6 hours, so a long problem does not fill the inbox. */
export function warnings(sendMail: SendMail, to: string): Warn {
  const warnedAt = new Map<string, number>();

  return (problem, error) => {
    const before = warnedAt.get(problem);
    if (before !== undefined && Date.now() - before < 6 * HOURS) return;
    warnedAt.set(problem, Date.now());

    const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
    const text = `${problem}.\n\n${message}\n\nThe log of the API in Dokploy says more. If this goes on, the next email about it comes in 6 hours.`;
    const html = `<p>${text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`).replaceAll("\n", "<br>")}</p>`;
    // An empty bcc: the organisers get a copy of the confirmations, but not of this
    sendMail({ to, bcc: "", subject: `HorsePowerRun sign-up: ${problem}`, text, html }).catch((failure) => {
      warnedAt.delete(problem); // nobody was told, so try again next time
      console.error(`Could not send the warning "${problem}":`, failure instanceof Error ? failure.message : failure);
    });
  };
}
