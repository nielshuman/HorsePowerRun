import { createSign } from "node:crypto";

export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

export type Cell = string | number | boolean;

const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** The few calls to the Google Sheets API that we need, for one spreadsheet. */
export function googleSheet(spreadsheetId: string, account: ServiceAccount) {
  let token: { value: string; expires: number } | undefined;

  async function accessToken() {
    if (token && token.expires > Date.now()) return token.value;
    const now = Math.floor(Date.now() / 1000);
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url");
    const result = await request(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${unsigned}.${signature}`,
      }),
    });
    token = { value: result.access_token, expires: Date.now() + (result.expires_in - 60) * 1000 };
    return token.value;
  }

  async function call(path: string, body?: object) {
    return request(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
  }

  return {
    /** The id of each tab, by name. */
    async tabs(): Promise<Map<string, number>> {
      const { sheets } = await call("?fields=sheets.properties(sheetId,title)");
      return new Map(sheets.map(({ properties }: any) => [properties.title, properties.sheetId]));
    },
    /** All rows of a tab. Dates come as numbers; empty cells at the end of a row are left out. */
    async rows(tab: string): Promise<Cell[][]> {
      const range = encodeURIComponent(`'${tab}'`);
      return (await call(`/values/${range}?valueRenderOption=UNFORMATTED_VALUE`)).values ?? [];
    },
    /** Make changes: all of them, or none if one fails. */
    async update(requests: object[]): Promise<void> {
      await call(":batchUpdate", { requests });
    },
  };
}

export type GoogleSheet = ReturnType<typeof googleSheet>;

async function request(url: string, init: RequestInit): Promise<any> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  const text = await response.text();
  if (!response.ok) throw new Error(`Google answered ${response.status}: ${text.slice(0, 500)}`);
  return JSON.parse(text);
}
