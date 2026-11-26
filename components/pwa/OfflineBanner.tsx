"use client";
import { useEffect, useState } from "react";
import { OFFLINE_QUEUE_EVENT, readGroceryQueue } from "@/lib/pwa/offlineQueue";

export default function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    function syncState() {
      setOffline(!navigator.onLine);
      setPendingCount(readGroceryQueue().length);
    }

    syncState();
    window.addEventListener("online", syncState);
    window.addEventListener("offline", syncState);
    window.addEventListener(OFFLINE_QUEUE_EVENT, syncState);
    return () => {
      window.removeEventListener("online", syncState);
      window.removeEventListener("offline", syncState);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, syncState);
    };
  }, []);

  if (!offline && pendingCount === 0) return null;

  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="border-b border-buttercream bg-buttercream/60 px-4 py-2 text-center text-xs font-bold text-ink"
    >
      {offline ? (
        <span>
          Offline — showing saved view
          {pendingCount > 0
            ? ` (${pendingCount} grocery check-off${pendingCount === 1 ? "" : "s"} queued to sync)`
            : ""}
        </span>
      ) : (
        <span>
          Syncing {pendingCount} offline grocery check-off{pendingCount === 1 ? "" : "s"}…
        </span>
      )}
    </div>
  );
}
