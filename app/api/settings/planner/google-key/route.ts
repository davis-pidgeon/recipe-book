import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/db";
import {
  clearGoogleTokenCache,
  encryptServiceAccountJson,
  getEffectiveGoogleAuthStatus,
  parseServiceAccountJson,
  validateServiceAccountSigning,
} from "@/lib/google/auth";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body" }, { status: 400 });
  }

  const rawJson =
    body && typeof body === "object" && typeof (body as { rawJson?: unknown }).rawJson === "string"
      ? (body as { rawJson: string }).rawJson
      : "";

  if (!rawJson.trim()) {
    return NextResponse.json(
      { ok: false, error: "Please choose a valid Google Service Account .json key file." },
      { status: 400 },
    );
  }

  if (rawJson.length > 256_000) {
    return NextResponse.json(
      { ok: false, error: "That file is too large to be a Google Service Account .json key." },
      { status: 400 },
    );
  }

  const { creds, error } = parseServiceAccountJson(rawJson);
  if (!creds) {
    const looksLikeOAuth =
      rawJson.includes('"installed"') || rawJson.includes('"web"');
    return NextResponse.json(
      {
        ok: false,
        error: looksLikeOAuth
          ? "That looks like an OAuth Client ID file, not a Service Account key. In Google Cloud → IAM & Admin → Service Accounts → Keys → Add Key → Create new key (JSON)."
          : error ||
            "That file is missing client_email or private_key. Make sure you downloaded a Service Account JSON key (not an OAuth Client ID).",
      },
      { status: 400 },
    );
  }

  try {
    validateServiceAccountSigning(creds);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error:
          "The private_key in that JSON file could not sign RSA tokens. Re-download the Service Account JSON key from Google Cloud.",
      },
      { status: 400 },
    );
  }

  try {
    const encrypted = encryptServiceAccountJson(JSON.stringify(creds));
    await prisma.plannerConfig.upsert({
      where: { id: "default" },
      update: { encryptedServiceAccountJson: encrypted },
      create: { id: "default", encryptedServiceAccountJson: encrypted },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to save encrypted Service Account key.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }

  clearGoogleTokenCache();
  revalidatePath("/settings");
  revalidatePath("/plan");
  revalidatePath("/grocery");

  return NextResponse.json({
    ok: true,
    googleStatus: await getEffectiveGoogleAuthStatus(),
  });
}

export async function DELETE() {
  await prisma.plannerConfig.upsert({
    where: { id: "default" },
    update: { encryptedServiceAccountJson: null },
    create: { id: "default", encryptedServiceAccountJson: null },
  });
  clearGoogleTokenCache();
  revalidatePath("/settings");
  revalidatePath("/plan");
  revalidatePath("/grocery");

  return NextResponse.json({
    ok: true,
    googleStatus: await getEffectiveGoogleAuthStatus(),
  });
}
