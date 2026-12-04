"use client";
import { useEffect, useState } from "react";
import {
  isIosUserAgent,
  isStandaloneDisplay,
  urlBase64ToUint8Array,
} from "@/lib/pwa/installState";

interface SubStatus {
  configured: boolean;
  vapidPublicKey: string | null;
  subscriptionCount: number;
  subscription: {
    dinnerReminderEnabled: boolean;
    dinnerReminderHour: number;
    groceryReminderEnabled: boolean;
    autoPlanReminderEnabled?: boolean;
  } | null;
}

export default function NotificationSettings() {
  const [supported, setSupported] = useState(false);
  const [isIosBrowser, setIsIosBrowser] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [dinnerEnabled, setDinnerEnabled] = useState(true);
  const [groceryEnabled, setGroceryEnabled] = useState(true);
  const [autoPlanEnabled, setAutoPlanEnabled] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setMessage(null);

      const hasSw = "serviceWorker" in navigator;
      const hasPush = "PushManager" in window;
      const ios = isIosUserAgent(navigator.userAgent);
      const standalone = isStandaloneDisplay({
        matchMediaStandalone: window.matchMedia("(display-mode: standalone)").matches,
        navigatorStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
      });

      if (active) {
        setSupported(hasSw && hasPush);
        setIsIosBrowser(ios && !standalone);
      }

      let currentEndpoint: string | null = null;
      if (hasSw && hasPush) {
        try {
          const reg = await navigator.serviceWorker.ready;
          const sub = await reg.pushManager.getSubscription();
          currentEndpoint = sub?.endpoint ?? null;
        } catch {
          // Ignore SW readiness failures in unsupported contexts
        }
      }

      const qs = currentEndpoint
        ? `?endpoint=${encodeURIComponent(currentEndpoint)}`
        : "";
      const res = await fetch(`/api/push/subscribe${qs}`).catch(() => null);
      if (res && res.ok && active) {
        const data = (await res.json()) as SubStatus;
        setConfigured(data.configured);
        setVapidPublicKey(data.vapidPublicKey);
        setEndpoint(currentEndpoint);
        if (data.subscription) {
          setDinnerEnabled(data.subscription.dinnerReminderEnabled);
          setGroceryEnabled(data.subscription.groceryReminderEnabled);
          setAutoPlanEnabled(data.subscription.autoPlanReminderEnabled ?? true);
        }
      }

      if (active) setLoading(false);
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  async function handleEnablePush() {
    if (!supported) return;
    setBusy(true);
    setMessage(null);
    try {
      const key =
        vapidPublicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
      if (!key) {
        setMessage("Push notifications are not configured on this server yet.");
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("Notifications permission was declined in this browser.");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key).buffer as ArrayBuffer,
      });
      const serialized = JSON.parse(JSON.stringify(sub)) as {
        endpoint: string;
        keys: { p256dh: string; auth: string };
      };

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: serialized.endpoint,
          keys: serialized.keys,
          dinnerReminderEnabled: dinnerEnabled,
          groceryReminderEnabled: groceryEnabled,
          autoPlanReminderEnabled: autoPlanEnabled,
        }),
      });
      if (!res.ok) {
        setMessage("Could not save push subscription.");
        return;
      }
      setEndpoint(serialized.endpoint);
      setMessage("Push reminders enabled on this device!");
    } catch {
      setMessage("Could not enable push notifications on this browser.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisablePush() {
    setBusy(true);
    setMessage(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const targetEndpoint = sub?.endpoint ?? endpoint;
      await sub?.unsubscribe();
      if (targetEndpoint) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: targetEndpoint }),
        });
      }
      setEndpoint(null);
      setMessage("Push reminders turned off for this device.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePrefChange(
    field: "dinnerReminderEnabled" | "groceryReminderEnabled" | "autoPlanReminderEnabled",
    value: boolean,
  ) {
    if (field === "dinnerReminderEnabled") setDinnerEnabled(value);
    else if (field === "groceryReminderEnabled") setGroceryEnabled(value);
    else setAutoPlanEnabled(value);

    if (!endpoint) return;
    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint,
        [field]: value,
      }),
    });
  }

  async function handleTestNotification() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (res.ok && data.ok) {
        setMessage("Test notification sent! Check your notifications.");
      } else {
        setMessage(data.error || "Could not send test notification.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="App & Notifications" className="max-w-lg">
      {loading ? (
        <p className="mt-4 text-sm text-ink/70">Checking notification status…</p>
      ) : (
        <div className="mt-4 space-y-4 text-sm">
          {isIosBrowser && (
            <div className="rounded-2xl border-2 border-buttercream bg-card p-4 text-xs text-ink/80">
              <p className="font-bold text-ink">Using iPhone Safari?</p>
              <p className="mt-1">
                Tap <strong>Share → Add to Home Screen</strong> first, then open{" "}
                <strong>Recipe Book</strong> from your Home Screen to enable iPhone push
                notifications.
              </p>
            </div>
          )}

          {!supported ? (
            <p className="text-ink/70">
              Push notifications are not supported in this browser view.
            </p>
          ) : !configured ? (
            <p className="text-ink/70">
              Server push keys are not configured yet for this environment.
            </p>
          ) : (
            <>
              <div className="rounded-2xl border-2 border-buttercream bg-card p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-ink">Push Reminders</p>
                    <p className="text-xs text-ink/70">
                      {endpoint ? "Enabled on this device" : "Off on this device"}
                    </p>
                  </div>
                  {endpoint ? (
                    <button
                      type="button"
                      onClick={handleDisablePush}
                      disabled={busy}
                      className="min-h-[40px] rounded-full border-2 border-buttercream px-4 py-1 text-xs font-bold text-ink disabled:opacity-50"
                    >
                      Turn off
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleEnablePush}
                      disabled={busy}
                      className="min-h-[40px] rounded-full bg-canyon px-4 py-1 text-xs font-bold text-cream disabled:opacity-50"
                    >
                      Turn on
                    </button>
                  )}
                </div>

                <div className="mt-4 space-y-2 border-t border-buttercream/60 pt-3">
                  <label className="flex items-center justify-between gap-3">
                    <span className="text-ink">Tonight’s dinner prep reminder</span>
                    <input
                      type="checkbox"
                      checked={dinnerEnabled}
                      onChange={(e) =>
                        handlePrefChange("dinnerReminderEnabled", e.target.checked)
                      }
                      className="h-5 w-5 accent-canyon"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3">
                    <span className="text-ink">Unchecked grocery list reminder</span>
                    <input
                      type="checkbox"
                      checked={groceryEnabled}
                      onChange={(e) =>
                        handlePrefChange("groceryReminderEnabled", e.target.checked)
                      }
                      className="h-5 w-5 accent-canyon"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3">
                    <span className="text-ink">Weekly meal plan auto-draft ready</span>
                    <input
                      type="checkbox"
                      checked={autoPlanEnabled}
                      onChange={(e) =>
                        handlePrefChange("autoPlanReminderEnabled", e.target.checked)
                      }
                      className="h-5 w-5 accent-canyon"
                    />
                  </label>
                </div>
              </div>

              {endpoint && (
                <button
                  type="button"
                  onClick={handleTestNotification}
                  disabled={busy}
                  className="w-full rounded-full border-2 border-buttercream bg-card py-2.5 text-sm font-bold text-olive disabled:opacity-50"
                >
                  Send test notification
                </button>
              )}
            </>
          )}

          {message && (
            <p className="rounded-xl bg-buttercream/50 px-3 py-2 text-xs font-bold text-ink">
              {message}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
