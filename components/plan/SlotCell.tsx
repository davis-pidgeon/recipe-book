"use client";
import type { DraftBadgeKind } from "@/lib/plan/draftHighlight";

type SlotData = {
  label: string;
  note: string | null;
  recipe: { id: string; title: string } | null;
  scale: number;
};

export default function SlotCell({
  slot,
  draftBadge = null,
  isGlowing = false,
  glowDelayMs = 0,
  onOpen,
  onCook,
  onRemove,
}: {
  slot: SlotData;
  draftBadge?: DraftBadgeKind | null;
  isGlowing?: boolean;
  glowDelayMs?: number;
  onOpen: () => void;
  onCook: () => void;
  onRemove?: () => void;
}) {
  const handleTap = slot.recipe ? onCook : onOpen;
  const buttonSurfaceClass = isGlowing
    ? "animate-draft-glow border border-canyon/70 bg-buttercream/30"
    : draftBadge !== null
      ? "border border-canyon/30 bg-buttercream/15"
      : "";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleTap}
        data-draft-slot={draftBadge ? "true" : undefined}
        data-draft-glow={draftBadge ? (isGlowing ? "true" : "false") : undefined}
        style={isGlowing && glowDelayMs > 0 ? { animationDelay: `${glowDelayMs}ms` } : undefined}
        className={`w-full rounded-lg p-2 text-left text-sm transition-colors ${buttonSurfaceClass}`}
      >
        <span className={`flex items-center justify-between gap-1 text-[10px] uppercase text-ink/50 ${onRemove ? "pr-5" : ""}`}>
          <span>{slot.label}</span>
          {draftBadge && (
            <span
              data-testid="draft-slot-badge"
              className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-bold normal-case tracking-normal ${
                draftBadge === "cal"
                  ? "bg-sky/25 text-ink"
                  : isGlowing
                    ? "bg-canyon text-cream"
                    : "bg-buttercream/80 text-ink"
              }`}
            >
              {draftBadge === "cal" ? "✨ Cal" : "✨ Draft"}
            </span>
          )}
        </span>
        {slot.recipe ? (
          <span className="mt-1 flex items-center gap-1.5 rounded-md bg-sky px-2 py-1">
            {slot.recipe.title}
            {slot.scale !== 1 && (
              <span className="rounded-full bg-olive px-1.5 py-0.5 text-[10px] font-bold text-white">
                {slot.scale}x
              </span>
            )}
          </span>
        ) : slot.note ? (
          <span className="mt-1 block rounded-md bg-card px-2 py-1">{slot.note}</span>
        ) : (
          <span className="mt-1 block rounded-md border-2 border-dashed border-buttercream px-2 py-1 text-ink/40">+ add</span>
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${slot.label} slot`}
          className="absolute right-1 top-1 rounded-full px-1.5 text-xs leading-4 text-ink/40 hover:text-canyon"
        >
          ×
        </button>
      )}
    </div>
  );
}
