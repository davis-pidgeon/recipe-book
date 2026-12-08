"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TABS } from "./tabs";
import {
  HollySprig,
  StringLightsGarland,
} from "@/components/events/FestiveHeaderTrim";

export default function Sidebar() {
  const pathname = usePathname();
  const settingsActive = pathname.startsWith("/settings");

  return (
    <aside className="hidden w-48 shrink-0 flex-col justify-between border-r border-buttercream bg-card p-4 md:flex">
      <div>
        <h2 className="flex items-center gap-1.5 text-xl text-canyon">
          <span>Recipe Book</span>
          <HollySprig />
        </h2>
        <StringLightsGarland variant="sidebar" />
        <nav className="mt-6 flex flex-col gap-2">
          {TABS.map((tab) => {
            const active = pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-lg px-3 py-2 ${
                  active ? "bg-buttercream text-ink font-bold" : "text-ink"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <Link
        href="/settings"
        aria-current={settingsActive ? "page" : undefined}
        className={`mt-6 block rounded-full border-2 border-buttercream px-3 py-2 text-center text-xs font-bold ${
          settingsActive ? "bg-buttercream text-ink" : "text-ink hover:bg-buttercream/40"
        }`}
      >
        App & Alerts
      </Link>
    </aside>
  );
}
