import { createVerify, generateKeyPairSync } from "node:crypto";
import { googleSheet, type Cell } from "../src/google.ts";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
export const account = { client_email: "test@example.iam.gserviceaccount.com", private_key: privateKey };

const value = (cell: any) => Object.values(cell.userEnteredValue ?? { empty: "" })[0];

/** Stands in for Google: replaces fetch, checks the login and keeps the tabs in memory. */
export function fakeGoogle() {
  const tabs = new Map<string, { id: number; rows: any[][] }>();
  const google = {
    sheet: googleSheet("sheet-id", account),
    down: false,
    loseAnswer: false, // do the work, but answer with an error
    reads: 0,
    /** The values in a tab, as the organiser sees and changes them. */
    rows: (tab: string) => tabs.get(tab)!.rows as Cell[][],
  };

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (!url.includes("googleapis.com")) return realFetch(input, init);
    if (google.down) return new Response("down", { status: 503 });

    if (url === "https://oauth2.googleapis.com/token") {
      const [header, claims, signature] = (init!.body as URLSearchParams).get("assertion")!.split(".");
      const valid = createVerify("RSA-SHA256").update(`${header}.${claims}`).verify(publicKey, signature, "base64url");
      return valid ? Response.json({ access_token: "token", expires_in: 3600 }) : new Response("bad login", { status: 401 });
    }
    if ((init!.headers as any).Authorization !== "Bearer token") return new Response("no login", { status: 401 });

    const path = decodeURIComponent(url.replace("https://sheets.googleapis.com/v4/spreadsheets/sheet-id", ""));
    if (path.startsWith("?fields=")) {
      return Response.json({ sheets: [...tabs].map(([title, { id }]) => ({ properties: { sheetId: id, title } })) });
    }
    if (path.startsWith("/values/")) {
      google.reads++;
      const tab = tabs.get(path.match(/'(.*)'/)![1]);
      return tab ? Response.json({ values: tab.rows }) : new Response("no such tab", { status: 400 });
    }
    if (path === ":batchUpdate") {
      for (const { addSheet, appendCells, updateCells } of JSON.parse(String(init!.body)).requests) {
        if (addSheet) tabs.set(addSheet.properties.title, { id: addSheet.properties.sheetId, rows: [] });
        if (appendCells) {
          const tab = [...tabs.values()].find(({ id }) => id === appendCells.sheetId)!;
          for (const { values } of appendCells.rows) {
            tab.rows.push(values.map(value));
          }
        }
        if (updateCells) {
          const { sheetId, rowIndex } = updateCells.start;
          [...tabs.values()].find(({ id }) => id === sheetId)!.rows[rowIndex] = updateCells.rows[0].values.map(value);
        }
      }
      return google.loseAnswer ? new Response("lost", { status: 500 }) : Response.json({ replies: [] });
    }
    return new Response(`unknown: ${path}`, { status: 404 });
  };
  return google;
}
