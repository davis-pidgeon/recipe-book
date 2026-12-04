import { createSign } from "node:crypto";

export const DEFAULT_SHEET_ID = "1rbqEkCPwmqTRVknMjvR-2YSLS4CQhiWLB7fddP5F2j0";
export const DEFAULT_CALENDAR_IDS = [
  "davispidgeon81@gmail.com",
  "Courtney.eagle.01@gmail.com",
] as const;

export const GOOGLE_SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
export const GOOGLE_CALENDAR_READONLY_SCOPE =
  "https://www.googleapis.com/auth/calendar.readonly";

export interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export interface GoogleAuthStatus {
  configured: boolean;
  clientEmail: string | null;
  error?: string;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

const tokenCache = new Map<string, CachedToken>();

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function parseServiceAccountJson(
  rawJson: string | undefined = process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
): { creds: ServiceAccountCredentials | null; error?: string } {
  const trimmed = rawJson?.trim();
  if (!trimmed) {
    return { creds: null, error: "GOOGLE_SERVICE_ACCOUNT_JSON is not set" };
  }

  const candidates = [trimmed];
  if (!trimmed.startsWith("{")) {
    try {
      candidates.push(Buffer.from(trimmed, "base64").toString("utf8"));
    } catch {
      // Ignore base64 decode errors; fall through to JSON parse error below
    }
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Partial<ServiceAccountCredentials>;
      if (
        typeof parsed?.client_email === "string" &&
        parsed.client_email.trim() &&
        typeof parsed?.private_key === "string" &&
        parsed.private_key.trim()
      ) {
        return {
          creds: {
            client_email: parsed.client_email.trim(),
            private_key: parsed.private_key.replace(/\\n/g, "\n"),
            token_uri:
              typeof parsed.token_uri === "string" && parsed.token_uri.trim()
                ? parsed.token_uri.trim()
                : "https://oauth2.googleapis.com/token",
          },
        };
      }
    } catch {
      // Try next candidate
    }
  }

  return {
    creds: null,
    error: "GOOGLE_SERVICE_ACCOUNT_JSON is invalid (missing client_email or private_key)",
  };
}

export function getGoogleAuthStatus(
  rawJson: string | undefined = process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
): GoogleAuthStatus {
  const { creds, error } = parseServiceAccountJson(rawJson);
  if (!creds) {
    return { configured: false, clientEmail: null, error };
  }
  return { configured: true, clientEmail: creds.client_email };
}

export function getDefaultGoogleEnv(): {
  sheetId: string;
  calendarIds: string[];
} {
  const sheetId = process.env.GOOGLE_SHEET_ID?.trim() || DEFAULT_SHEET_ID;
  const rawCals = process.env.GOOGLE_CALENDAR_IDS?.trim();
  const calendarIds = rawCals
    ? rawCals
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean)
    : [...DEFAULT_CALENDAR_IDS];
  return { sheetId, calendarIds };
}

export function createServiceAccountJwt(
  creds: ServiceAccountCredentials,
  scopes: string[],
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const tokenUri = creds.token_uri || "https://oauth2.googleapis.com/token";
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: scopes.join(" "),
      aud: tokenUri,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const unsigned = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  return `${unsigned}.${signature}`;
}

export function clearGoogleTokenCache(): void {
  tokenCache.clear();
}

export async function getGoogleAccessToken(
  scopes: string[],
  options: {
    rawJson?: string;
    fetchImpl?: typeof fetch;
    nowMs?: number;
  } = {},
): Promise<string> {
  const { creds, error } = parseServiceAccountJson(options.rawJson);
  if (!creds) {
    throw new Error(error || "Google Service Account credentials not configured");
  }

  const normalizedScopes = [...new Set(scopes)].sort();
  const cacheKey = `${creds.client_email}::${normalizedScopes.join(" ")}`;
  const nowMs = options.nowMs ?? Date.now();
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAtMs - 60_000 > nowMs) {
    return cached.accessToken;
  }

  const assertion = createServiceAccountJwt(
    creds,
    normalizedScopes,
    Math.floor(nowMs / 1000),
  );
  const fetchImpl = options.fetchImpl ?? fetch;
  const tokenUri = creds.token_uri || "https://oauth2.googleapis.com/token";

  const response = await fetchImpl(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw new Error(
      `Google OAuth token exchange failed (${response.status}): ${bodyText.slice(0, 300)}`,
    );
  }

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new Error("Google OAuth token response did not include access_token");
  }

  const ttlSec = typeof data.expires_in === "number" ? data.expires_in : 3600;
  tokenCache.set(cacheKey, {
    accessToken: data.access_token,
    expiresAtMs: nowMs + ttlSec * 1000,
  });

  return data.access_token;
}
