import { describe, expect, it, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { proxy, isPublicPath } from "@/proxy";
import { SESSION_COOKIE, signSession } from "@/lib/auth";

describe("proxy public PWA asset allowlist", () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = "test-secret-value-for-proxy";
  });

  const publicPaths = [
    "/apple-icon.png",
    "/icon.png",
    "/icon-192.png",
    "/icon-512.png",
    "/manifest.webmanifest",
    "/sw.js",
    "/offline",
    "/login",
    "/api/login",
    "/api/health",
    "/api/cron/reminders",
    "/api/cron/auto-plan",
  ];

  it.each(publicPaths)("allows unauthenticated GET %s without redirect", async (path) => {
    expect(isPublicPath(path)).toBe(true);
    const req = new NextRequest(`http://localhost:3000${path}`);
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirects unauthenticated page requests to /login", async () => {
    const req = new NextRequest("http://localhost:3000/recipes");
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
  });

  it("returns 401 JSON for unauthenticated protected API requests", async () => {
    const req = new NextRequest("http://localhost:3000/api/push/subscribe");
    const res = await proxy(req);
    expect(res.status).toBe(401);
  });

  it("allows authenticated requests to protected pages", async () => {
    const token = await signSession(process.env.SESSION_SECRET!);
    const req = new NextRequest("http://localhost:3000/recipes", {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
    });
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });
});
