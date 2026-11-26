"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { flushGroceryQueue } from "@/lib/pwa/offlineQueue";

export default function SwRegister() {
  const router = useRouter();

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {});
    }

    async function syncPending() {
      if (!navigator.onLine) return;
      const { synced } = await flushGroceryQueue();
      if (synced > 0) {
        router.refresh();
      }
    }

    syncPending();
    window.addEventListener("online", syncPending);
    return () => window.removeEventListener("online", syncPending);
  }, [router]);

  return null;
}
