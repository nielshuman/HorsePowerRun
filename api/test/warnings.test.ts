import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { createApp } from "../src/app.ts";
import { background } from "../src/background.ts";
import { sendEmails, type Mail } from "../src/mailer.ts";
import { paymentService } from "../src/payments.ts";
import { registrations } from "../src/schema.ts";
import { warnings } from "../src/warnings.ts";
import { fakeMollie } from "./fake-mollie.ts";
import { setup, signUp } from "./helpers.ts";

test("one email per problem every 6 hours, and again when it could not be sent", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const sent: Mail[] = [];
  let broken = true;
  const warn = warnings(async (mail) => {
    if (broken) throw new Error("mail server is down (expected in this test)");
    sent.push(mail);
  }, "me@example.com");

  warn("A", new Error("<oops>"));
  await tick();
  broken = false;
  warn("A", new Error("<oops>"));
  warn("A", new Error("<oops>"));
  warn("B", "other");
  await tick();
  assert.deepEqual(sent.map((mail) => mail.subject), ["HorsePowerRun sign-up: A", "HorsePowerRun sign-up: B"]);
  assert.equal(sent[0].bcc, "", "no copy for the organisers");
  assert.doesNotMatch(sent[0].html, /<oops>/);
  t.mock.timers.tick(6 * 60 * 60 * 1000);
  warn("A", "still");
  await tick();
  assert.equal(sent.length, 3);
});

test("a job warns after failing 5 times in a row", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let warned = 0;
  let fails = true;
  background("Test (expected)", async () => { if (fails) throw new Error("failed"); }, () => warned++);
  const minutes = async (n: number) => {
    for (let i = 0; i < n; i++) {
      await tick();
      t.mock.timers.tick(60_000);
    }
    await tick();
  };
  await minutes(3);
  fails = false;
  await minutes(1);
  fails = true;
  await minutes(4);
  assert.equal(warned, 0, "it worked in between");
  await minutes(1);
  assert.equal(warned, 1);
});

test("warns when an email fails 3 times, and when Mollie fails", async () => {
  const { db, config, post } = await setup({ MOLLIE_API_KEY: "test_key" });
  const warned: string[] = [];
  const warn = (problem: string) => void warned.push(problem);
  const fake = fakeMollie();
  const app = createApp({ db, config, payments: paymentService(db, config, fake.mollie), warn, onChange: () => {} });

  await post(signUp({ country: "DE", pay_by: "transfer" }));
  const fail = async () => { throw new Error("mail server is down (expected in this test)"); };
  for (const expected of [0, 0, 1]) {
    await db.update(registrations).set({ confirmation_next_try: new Date(0) });
    await sendEmails(db, config, fail, warn);
    assert.equal(warned.length, expected);
  }

  const response = await app.request("/api/registrations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(signUp()),
  });
  fake.down = true;
  await app.request(((await response.json()) as any).pay_url);
  assert.deepEqual(warned, ["Emails keep failing", "Someone could not pay online"]);
});
