import Link from "next/link";
import Sidebar from "./Sidebar";
import BottomTabs from "./BottomTabs";
import SwRegister from "@/components/pwa/SwRegister";
import OfflineBanner from "@/components/pwa/OfflineBanner";
import InstallPrompt from "@/components/pwa/InstallPrompt";
import SnowOverlay from "@/components/events/SnowOverlay";
import {
  HollySprig,
  StringLightsGarland,
} from "@/components/events/FestiveHeaderTrim";

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <SnowOverlay />
      <SwRegister />
      <Sidebar />
      <div className="flex flex-1 flex-col">
        <header className="relative flex items-center justify-between border-b border-buttercream/70 bg-card/80 px-4 py-2.5 md:hidden">
          <p className="flex items-center gap-1.5 font-[family-name:var(--font-display)] text-lg font-semibold text-canyon">
            <span>Recipe Book</span>
            <HollySprig />
          </p>
          <Link
            href="/settings"
            className="inline-flex min-h-[34px] items-center rounded-full border-2 border-buttercream px-3 py-0.5 text-xs font-bold text-ink"
          >
            Alerts
          </Link>
          <StringLightsGarland variant="mobile" />
        </header>
        <OfflineBanner />
        <InstallPrompt />
        <main className="flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
          {children}
        </main>
      </div>
      <BottomTabs />
    </div>
  );
}
