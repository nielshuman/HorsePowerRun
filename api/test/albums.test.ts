import assert from "node:assert/strict";
import { test } from "node:test";
import { albumList } from "../src/albums.ts";
import { createApp } from "../src/app.ts";
import { setup } from "./helpers.ts";

type Row = [id: string, title: string, photos: number, changes?: { inside?: boolean; password?: boolean; link?: boolean }];

/** Answers like Lychee 8: one list per property. */
const lycheeAnswer = (rows: Row[]) => ({
  ids: rows.map(([id]) => id),
  titles: rows.map(([, title]) => title),
  cover_ids: rows.map(([id]) => `cover-${id}`),
  num_photos: rows.map(([, , photos]) => photos),
  has_subalbums: rows.map(([, , , changes]) => changes?.inside ?? false),
  is_password_requireds: rows.map(([, , , changes]) => changes?.password ?? false),
  is_link_requireds: rows.map(([, , , changes]) => changes?.link ?? false),
});

test("lists the public albums, newest first, with the albums inside them", async (t) => {
  const { db, config } = await setup();
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const albums: Record<string, Row[]> = {
    root: [["a", "2024", 72], ["b", "2026", 0, { inside: true }], ["c", "Leeg", 0], ["d", "Geheim", 5, { password: true }], ["e", "Alleen met link", 5, { link: true }]],
    b: [["b2", "Route", 3], ["b1", "Feest", 2]],
  };
  let down = false;
  let reads = 0;
  const lychee = async (url: any) => {
    reads++;
    const rows = albums[String(url).split("/").at(-1)!];
    return down ? new Response("", { status: 502 }) : Response.json(lycheeAnswer(rows));
  };
  const app = createApp({ db, config, albums: albumList("https://photos.test", lychee as typeof fetch), onChange: () => {} });
  const get = async () => {
    const response = await app.request("/api/albums");
    return { status: response.status, body: (await response.json()) as any };
  };

  down = true;
  assert.equal((await get()).status, 503, "never read yet");
  down = false;
  t.mock.timers.tick(61_000);
  const list = (await get()).body.albums;
  assert.deepEqual(
    list.map((album: any) => [album.id, album.title, album.parent, album.count]),
    [["b", "2026", null, 5], ["b1", "Feest", "b", 2], ["b2", "Route", "b", 3], ["a", "2024", null, 72]],
  );
  assert.equal(list[0].cover, "https://photos.test/api/v3/Asset/b/cover-b/small2x");

  const before = reads;
  await Promise.all([get(), get()]);
  assert.equal(reads, before, "at most one read a minute");
  down = true;
  t.mock.timers.tick(61_000);
  assert.deepEqual((await get()).body.albums, list, "keeps the last list when Lychee fails");
});
