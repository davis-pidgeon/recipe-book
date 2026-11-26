import Link from "next/link";
import ReloadButton from "@/components/pwa/ReloadButton";

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-cream p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md rounded-3xl border-2 border-buttercream bg-card p-6 text-center shadow-sm">
        <h1 className="text-3xl text-canyon">You’re offline</h1>
        <p className="mt-3 text-ink/80">
          This page hasn’t been saved for offline viewing yet. Any Recipes, Plan, or Grocery
          pages you’ve already opened are still available while you’re disconnected.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/grocery"
            className="rounded-full bg-canyon px-4 py-2 text-sm font-bold text-cream"
          >
            Grocery list
          </Link>
          <Link
            href="/recipes"
            className="rounded-full border-2 border-buttercream px-4 py-2 text-sm font-bold text-ink"
          >
            Recipes
          </Link>
          <Link
            href="/plan"
            className="rounded-full border-2 border-buttercream px-4 py-2 text-sm font-bold text-ink"
          >
            Plan
          </Link>
          <ReloadButton />
        </div>
      </div>
    </main>
  );
}
