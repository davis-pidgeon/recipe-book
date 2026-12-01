import { expect, test } from "vitest";
import { SESSION_COOKIE, signSession, verifySession } from "./auth";
import { POST as loginPost } from "@/app/api/login/route";

const secret = "test-secret";

test("a freshly signed session verifies true", async () => {
  const token = await signSession(secret);
  expect(await verifySession(token, secret)).toBe(true);
});

test("a tampered token verifies false", async () => {
  const token = (await signSession(secret)) + "x";
  expect(await verifySession(token, secret)).toBe(false);
});

test("an undefined token verifies false", async () => {
  expect(await verifySession(undefined, secret)).toBe(false);
});

test("a token signed with a different secret verifies false", async () => {
  const token = await signSession(secret);
  expect(await verifySession(token, "other-secret")).toBe(false);
});

test("POST /api/login issues a valid session cookie without a password", async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = secret;
  try {
    const res = await loginPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const cookie = res.cookies.get(SESSION_COOKIE)?.value;
    expect(cookie).toBeTruthy();
    expect(await verifySession(cookie, secret)).toBe(true);
  } finally {
    process.env.SESSION_SECRET = prevSecret;
  }
});

test("POST /api/login returns 500 when SESSION_SECRET is missing", async () => {
  const prevSecret = process.env.SESSION_SECRET;
  delete process.env.SESSION_SECRET;
  try {
    const res = await loginPost();
    expect(res.status).toBe(500);
  } finally {
    process.env.SESSION_SECRET = prevSecret;
  }
});

test("POST /api/login redirects native form submits to /recipes with a session cookie", async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = secret;
  try {
    const req = new Request("http://localhost:3000/api/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "text/html,application/xhtml+xml",
      },
    });
    const res = await loginPost(req);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/recipes");
    const cookie = res.cookies.get(SESSION_COOKIE)?.value;
    expect(cookie).toBeTruthy();
    expect(await verifySession(cookie, secret)).toBe(true);
  } finally {
    process.env.SESSION_SECRET = prevSecret;
  }
});
