export const INSTALL_DISMISS_KEY = "rb_install_prompt_dismissed";

export function isIosUserAgent(ua: string): boolean {
  return /iPad|iPhone|iPod/.test(ua);
}

export function isStandaloneDisplay({
  matchMediaStandalone,
  navigatorStandalone,
}: {
  matchMediaStandalone: boolean;
  navigatorStandalone?: boolean;
}): boolean {
  return Boolean(matchMediaStandalone || navigatorStandalone);
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
