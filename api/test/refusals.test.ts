import assert from "node:assert/strict";
import { test } from "node:test";
import { setup, signUp } from "./helpers.ts";

test("names the fields that are wrong and saves nothing", async () => {
  const { post, count } = await setup();
  const { status, body } = await post(
    signUp({ build_year: 1921, email: "nope", agree: false, first_name: "  ", birthdate: "2999-01-01", phone: "abc" }),
  );
  assert.equal(status, 422);
  assert.deepEqual(body.fields.sort(), ["agree", "birthdate", "build_year", "email", "first_name", "phone"]);
  assert.equal((await post(null)).status, 422);
  assert.equal(await count(), 0);
});

test("refuses when closed, from other content types, and too many from one visitor", async () => {
  const closed = await setup({ SIGNUP_OPEN: "false" });
  assert.equal((await closed.post(signUp())).status, 403);

  const { post, count } = await setup();
  assert.equal((await post(signUp(), { "content-type": "text/plain" })).status, 415);
  for (let i = 0; i < 10; i++) assert.equal((await post(signUp())).status, 201);
  assert.equal((await post(signUp())).status, 429);
  assert.equal(await count(), 10);
});
