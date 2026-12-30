import assert from "node:assert/strict";
import { test } from "node:test";
import { setup, signUp } from "./helpers.ts";

test("names the fields that are wrong and saves nothing", async () => {
  const { post, count } = await setup();
  const { status, body } = await post(
    signUp({ build_year: 1930, email: "nope", agree: false, first_name: "  ", birthdate: "2999-01-01", phone: "abc" }),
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

test("nobody can pretend to be another visitor each time", async () => {
  const { post, app } = await setup();
  const accepted = async (address: (i: number) => string) => {
    let count = 0;
    for (let i = 0; i < 12; i++) count += Number((await post(signUp(), { "x-forwarded-for": address(i) })).status === 201);
    return count;
  };
  assert.equal(await accepted((i) => `1.1.1.${i}, 9.9.9.9`), 10, "made-up addresses in front of the real one");
  assert.equal(await accepted((i) => `2.2.2.${i}`), 12, "different visitors");

  const health = await app.request("/api/health", { headers: { "x-forwarded-for": "3.3.3.3" } });
  assert.deepEqual(await health.json(), { ok: true, your_address: "3.3.3.3" });
});

test("only our own websites may use the API from the browser", async () => {
  const { app } = await setup();
  const allowed = async (origin: string, path: string, init: RequestInit = {}) =>
    (await app.request(path, { ...init, headers: { ...init.headers, origin } })).headers.get("access-control-allow-origin");
  for (const site of ["https://horsepowerrun.nl", "https://hpr-preview.netlify.app"]) {
    assert.equal(await allowed(site, "/api/edition"), site);
    const asks = { "access-control-request-method": "POST", "access-control-request-headers": "content-type" };
    assert.equal(await allowed(site, "/api/registrations", { method: "OPTIONS", headers: asks }), site);
    // Also when something is wrong, or the form cannot say what
    const wrong = { method: "POST", body: "{}", headers: { "content-type": "application/json" } };
    assert.equal(await allowed(site, "/api/registrations", wrong), site);
  }
  assert.equal(await allowed("https://evil.example", "/api/edition"), null);
});
