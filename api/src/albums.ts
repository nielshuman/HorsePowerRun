import { z } from "zod";

export interface Album {
  id: string;
  title: string;
  /** The id of the album it is in, or null. */
  parent: string | null;
  /** Photos in it, also those in the albums inside it. */
  count: number;
  /** Address of a photo to show on it. */
  cover: string;
}

// Lychee answers with one list per property
const answer = z.object({
  ids: z.array(z.string()),
  titles: z.array(z.string()),
  cover_ids: z.array(z.string().nullable()),
  num_photos: z.array(z.number()),
  has_subalbums: z.array(z.boolean()),
  is_password_requireds: z.array(z.boolean()),
  is_link_requireds: z.array(z.boolean()),
});

/** The public albums in Lychee, read at most once a minute. If Lychee fails, the last list stays. */
export function albumList(lychee: string, ask: typeof fetch = fetch) {
  let list: Album[] | undefined;
  let readAt = -Infinity;
  let reading: Promise<void> | undefined;

  /** The albums in another one, each followed by the albums inside it. Without any photos they are left out. */
  async function read(id: string, parent: string | null): Promise<Album[]> {
    const response = await ask(`${lychee}/api/v3/Albums/${id}`, {
      // Lychee refuses the request without this content type
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`Lychee answered ${response.status}`);
    const found = answer.parse(await response.json());

    const all = await Promise.all(
      found.ids.map(async (id, i) => {
        if (found.is_password_requireds[i] || found.is_link_requireds[i]) return [];
        const inside = found.has_subalbums[i] ? await read(id, id) : [];
        const count = inside.filter((album) => album.parent === id).reduce((sum, album) => sum + album.count, found.num_photos[i]);
        const cover = `${lychee}/api/v3/Asset/${id}/${found.cover_ids[i]}/small2x`;
        return count ? [{ id, title: found.titles[i], parent, count, cover }, ...inside] : [];
      }),
    );
    const albums = all.filter((group) => group.length);
    albums.sort(([a], [b]) => a.title.localeCompare(b.title, "nl", { numeric: true }));
    // The newest year first
    return (parent ? albums : albums.reverse()).flat();
  }

  return async (): Promise<Album[] | undefined> => {
    if (Date.now() - readAt > 60_000) {
      reading ??= read("root", null)
        .then((albums) => void (list = albums))
        .catch((error) => console.error("Reading the albums failed:", error.message))
        .finally(() => {
          readAt = Date.now();
          reading = undefined;
        });
      await reading;
    }
    return list;
  };
}
