import Sidebar from "./Sidebar";
import BottomTabs from "./BottomTabs";
import SwRegister from "@/components/pwa/SwRegister";
import OfflineBanner from "@/components/pwa/OfflineBanner";

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <SwRegister />
      <Sidebar />
      <div className="flex flex-1 flex-col">
        <OfflineBanner />
        <main className="flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
          {children}
        </main>
      </div>
      <BottomTabs />
    </div>
  );
}
