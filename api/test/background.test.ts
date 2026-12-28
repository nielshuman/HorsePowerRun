import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { background } from "../src/background.ts";

test("a job never runs twice at once, runs again when asked, and survives an error", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let runs = 0;
  let finish = () => {};
  const run = background("Test (this error is expected)", () => {
    runs++;
    return new Promise((resolve, reject) => (finish = () => (runs === 1 ? reject(new Error("failed")) : resolve())));
  });
  run();
  run();
  assert.equal(runs, 1);
  finish();
  await tick();
  assert.equal(runs, 2, "asked twice while running: once more");
  finish();
  await tick();
  assert.equal(runs, 2);
  t.mock.timers.tick(60_000);
  assert.equal(runs, 3);
  finish();
});
