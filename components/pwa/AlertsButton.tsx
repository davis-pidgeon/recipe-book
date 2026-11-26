"use client";
import { useState } from "react";
import NotificationSettings from "./NotificationSettings";

export function AlertsButton({
  className = "",
  label = "App & Alerts",
}: {
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className}
      >
        {label}
      </button>
      <NotificationSettings open={open} onClose={() => setOpen(false)} />
    </>
  );
}
