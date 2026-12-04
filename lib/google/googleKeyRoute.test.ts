import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decryptServiceAccountJson } from "@/lib/google/auth";

let storedEncrypted: string | null = null;

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  default: {
    plannerConfig: {
      findUnique: vi.fn(async () =>
        storedEncrypted ? { encryptedServiceAccountJson: storedEncrypted } : null,
      ),
      upsert: vi.fn(async ({ update }: { update?: { encryptedServiceAccountJson?: string | null } }) => {
        if (update && "encryptedServiceAccountJson" in update) {
          storedEncrypted = update.encryptedServiceAccountJson ?? null;
        }
        return {
          id: "default",
          encryptedServiceAccountJson: storedEncrypted,
        };
      }),
    },
  },
}));

import { DELETE, POST } from "@/app/api/settings/planner/google-key/route";

describe("/api/settings/planner/google-key", () => {
  beforeEach(() => {
    storedEncrypted = null;
    process.env.SESSION_SECRET = "unit-test-session-secret";
  });

  it("encrypts and stores a valid Service Account key, then removes it on DELETE", async () => {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });

    const rawJson = JSON.stringify({
      type: "service_account",
      client_email: "route-test@test.iam.gserviceaccount.com",
      private_key: privateKey,
    });

    const postRes = await POST(
      new Request("http://localhost/api/settings/planner/google-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawJson }),
      }),
    );
    expect(postRes.status).toBe(200);
    const postJson = (await postRes.json()) as {
      ok: boolean;
      googleStatus: { configured: boolean; clientEmail: string | null; source?: string };
    };
    expect(postJson.ok).toBe(true);
    expect(postJson.googleStatus).toEqual({
      configured: true,
      clientEmail: "route-test@test.iam.gserviceaccount.com",
      source: "uploaded",
    });
    expect(storedEncrypted?.startsWith("v1:")).toBe(true);
    expect(decryptServiceAccountJson(storedEncrypted, "unit-test-session-secret")).toContain(
      "route-test@test.iam.gserviceaccount.com",
    );

    const delRes = await DELETE();
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as {
      ok: boolean;
      googleStatus: { configured: boolean; source?: string };
    };
    expect(delJson.ok).toBe(true);
    expect(storedEncrypted).toBeNull();
  });

  it("rejects OAuth Client ID JSON and oversized payloads with helpful messages", async () => {
    const oauthRes = await POST(
      new Request("http://localhost/api/settings/planner/google-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawJson: JSON.stringify({ installed: { client_id: "123" } }),
        }),
      }),
    );
    expect(oauthRes.status).toBe(400);
    const oauthJson = (await oauthRes.json()) as { ok: boolean; error: string };
    expect(oauthJson.ok).toBe(false);
    expect(oauthJson.error).toContain("OAuth Client ID file");

    const bigRes = await POST(
      new Request("http://localhost/api/settings/planner/google-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawJson: "x".repeat(260_000) }),
      }),
    );
    expect(bigRes.status).toBe(400);
    const bigJson = (await bigRes.json()) as { ok: boolean; error: string };
    expect(bigJson.error).toContain("too large");
  });
});
