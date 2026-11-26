import { describe, expect, it } from "vitest";
import {
  isIosUserAgent,
  isStandaloneDisplay,
  urlBase64ToUint8Array,
} from "./installState";

describe("PWA install & push client helpers", () => {
  it("detects iOS user agents", () => {
    expect(
      isIosUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15",
      ),
    ).toBe(true);
    expect(
      isIosUserAgent(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/123.0",
      ),
    ).toBe(false);
  });

  it("detects standalone mode from either matchMedia or navigator.standalone", () => {
    expect(isStandaloneDisplay({ matchMediaStandalone: true })).toBe(true);
    expect(
      isStandaloneDisplay({ matchMediaStandalone: false, navigatorStandalone: true }),
    ).toBe(true);
    expect(
      isStandaloneDisplay({ matchMediaStandalone: false, navigatorStandalone: false }),
    ).toBe(false);
  });

  it("decodes URL-safe base64 VAPID keys into Uint8Array", () => {
    const bytes = urlBase64ToUint8Array("SGVsbG8");
    expect(Array.from(bytes)).toEqual([72, 101, 108, 108, 111]);
  });
});
