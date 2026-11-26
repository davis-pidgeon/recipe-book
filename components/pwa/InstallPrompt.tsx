"use client";
import { useEffect, useState } from "react";
import {
  INSTALL_DISMISS_KEY,
  isIosUserAgent,
  isStandaloneDisplay,
} from "@/lib/pwa/installState";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function InstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const standalone = isStandaloneDisplay({
      matchMediaStandalone: window.matchMedia("(display-mode: standalone)").matches,
      navigatorStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
    });
    if (standalone) return;

    try {
      if (window.localStorage.getItem(INSTALL_DISMISS_KEY) === "1") return;
    } catch {
      // Ignore storage errors
    }

    const ios = isIosUserAgent(navigator.userAgent);
    setIsIos(ios);
    if (ios) {
      setVisible(true);
    }

    function onBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setVisible(true);
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    };
  }, []);

  if (!visible) return null;

  function handleDismiss() {
    setVisible(false);
    try {
      window.localStorage.setItem(INSTALL_DISMISS_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  }

  async function handleInstall() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === "accepted") {
        setVisible(false);
      }
      return;
    }
    if (isIos) {
      setShowIosGuide((prev) => !prev);
    }
  }

  return (
    <div
      data-testid="install-prompt"
      className="mx-4 mt-3 rounded-2xl border-2 border-buttercream bg-card px-4 py-3 text-sm shadow-sm md:mx-6"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-bold text-ink">Install Recipe Book</p>
          <p className="text-xs text-ink/70">
            Add to your Home Screen for full-screen cooking & grocery shopping.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleInstall}
            className="min-h-[36px] rounded-full bg-canyon px-3 py-1 text-xs font-bold text-cream"
          >
            {deferredPrompt ? "Install" : "How to install"}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install prompt"
            className="min-h-[36px] rounded-full border-2 border-buttercream px-2.5 py-1 text-xs font-bold text-ink/70"
          >
            Dismiss
          </button>
        </div>
      </div>

      {showIosGuide && isIos && (
        <ol className="mt-3 list-inside list-decimal space-y-1 border-t border-buttercream/60 pt-2 text-xs text-ink/80">
          <li>
            Tap the <strong>Share</strong> button in Safari’s toolbar.
          </li>
          <li>
            Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
          </li>
        </ol>
      )}
    </div>
  );
}
