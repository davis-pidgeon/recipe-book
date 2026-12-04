import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createSign,
  randomBytes,
} from "node:crypto";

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
  source?: "env" | "uploaded" | "none";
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

function normalizeSmartAndOuterQuotes(input: string): string {
  let value = input.trim().replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");
  if (
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('"') && value.endsWith('"'))
  ) {
    const inner = value.slice(1, -1).trim();
    if (inner.startsWith("{") || /^[A-Za-z0-9+/=]+$/.test(inner)) {
      value = inner;
    }
  }
  return value;
}

export function getServiceAccountEncryptionSecret(): string {
  const secret =
    process.env.SESSION_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    process.env.APP_PASSWORD?.trim();
  if (!secret) {
    throw new Error(
      "Server encryption secret (SESSION_SECRET) is not configured",
    );
  }
  return secret;
}

function deriveAesKey(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptServiceAccountJson(
  rawJson: string,
  secret = getServiceAccountEncryptionSecret(),
): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveAesKey(secret), iv);
  const encrypted = Buffer.concat([
    cipher.update(rawJson, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptServiceAccountJson(
  payload: string | null | undefined,
  secret = getServiceAccountEncryptionSecret(),
): string | null {
  if (!payload || !payload.startsWith("v1:")) return null;
  const parts = payload.split(":");
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1], "base64");
    const tag = Buffer.from(parts[2], "base64");
    const encrypted = Buffer.from(parts[3], "base64");
    const decipher = createDecipheriv("aes-256-gcm", deriveAesKey(secret), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

export function parseServiceAccountJson(
  rawJson: string | undefined = process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
): { creds: ServiceAccountCredentials | null; error?: string } {
  const trimmed = rawJson?.trim();
  if (!trimmed) {
    return { creds: null, error: "GOOGLE_SERVICE_ACCOUNT_JSON is not set" };
  }

  const normalized = normalizeSmartAndOuterQuotes(trimmed);
  const candidates = [trimmed];
  if (normalized !== trimmed) {
    candidates.push(normalized);
  }
  for (const seed of [trimmed, normalized]) {
    if (!seed.startsWith("{")) {
      try {
        candidates.push(Buffer.from(seed, "base64").toString("utf8"));
      } catch {
        // Ignore base64 decode errors; fall through to JSON parse error below
      }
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

export function validateServiceAccountSigning(
  creds: ServiceAccountCredentials,
): void {
  createServiceAccountJwt(creds, [GOOGLE_SHEETS_SCOPE]);
}

export function getGoogleAuthStatus(
  rawJson: string | undefined = process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
): GoogleAuthStatus {
  const { creds, error } = parseServiceAccountJson(rawJson);
  if (!creds) {
    return { configured: false, clientEmail: null, source: "none", error };
  }
  return { configured: true, clientEmail: creds.client_email, source: "env" };
}

async function resolveStoredServiceAccountRawJson(): Promise<string | null> {
  try {
    const { default: prisma } = await import("@/lib/db");
    const row = await prisma.plannerConfig.findUnique({
      where: { id: "default" },
      select: { encryptedServiceAccountJson: true },
    });
    if (!row?.encryptedServiceAccountJson) return null;
    return decryptServiceAccountJson(row.encryptedServiceAccountJson);
  } catch {
    return null;
  }
}

export async function getEffectiveGoogleAuthStatus(): Promise<GoogleAuthStatus> {
  const storedRaw = await resolveStoredServiceAccountRawJson();
  if (storedRaw) {
    const parsed = parseServiceAccountJson(storedRaw);
    if (parsed.creds) {
      return {
        configured: true,
        clientEmail: parsed.creds.client_email,
        source: "uploaded",
      };
    }
  }
  return getGoogleAuthStatus();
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
  let parsed: { creds: ServiceAccountCredentials | null; error?: string };
  if (options.rawJson !== undefined) {
    parsed = parseServiceAccountJson(options.rawJson);
  } else {
    const storedRaw = await resolveStoredServiceAccountRawJson();
    const storedParsed = storedRaw ? parseServiceAccountJson(storedRaw) : null;
    parsed =
      storedParsed?.creds ? storedParsed : parseServiceAccountJson();
  }
  const { creds, error } = parsed;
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
