import { NextResponse } from "next/server";
import { SESSION_COOKIE, signSession } from "@/lib/auth";

export async function POST(request?: Request) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  const accept = request?.headers.get("accept") ?? "";
  const contentType = request?.headers.get("content-type") ?? "";
  const secFetchDest = request?.headers.get("sec-fetch-dest") ?? "";
  const isFormSubmit =
    Boolean(request) &&
    !accept.includes("application/json") &&
    (secFetchDest === "document" ||
      contentType.includes("application/x-www-form-urlencoded") ||
      contentType.includes("multipart/form-data"));

  const res = isFormSubmit
    ? NextResponse.redirect(new URL("/recipes", request!.url), 303)
    : NextResponse.json({ ok: true });

  res.cookies.set(SESSION_COOKIE, await signSession(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}
