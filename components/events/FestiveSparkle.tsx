"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useEventEffectsEnabled, useReducedMotion } from "@/lib/eventMode";

const PARTICLES = [
  { tx: "-14px", ty: "-14px", color: "#DF6D41", delay: "0ms" },
  { tx: "14px", ty: "-14px", color: "#F7D89A", delay: "30ms" },
  { tx: "-18px", ty: "4px", color: "#AAA648", delay: "50ms" },
  { tx: "18px", ty: "4px", color: "#8DA6CC", delay: "20ms" },
  { tx: "-8px", ty: "16px", color: "#F7D89A", delay: "40ms" },
  { tx: "9px", ty: "15px", color: "#DF6D41", delay: "60ms" },
] as const;

export default function FestiveSparkle({ burstKey }: { burstKey: number }) {
  const enabled = useEventEffectsEnabled("christmas");
  const reducedMotion = useReducedMotion();
  const [dismissedKey, setDismissedKey] = useState(0);

  useEffect(() => {
    if (!enabled || reducedMotion || burstKey <= 0) return;
    const timer = window.setTimeout(() => {
      setDismissedKey(burstKey);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [burstKey, enabled, reducedMotion]);

  if (!enabled || reducedMotion || burstKey <= 0 || burstKey === dismissedKey) {
    return null;
  }

  return (
    <span
      key={burstKey}
      aria-hidden="true"
      data-testid="festive-sparkle"
      className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-10 w-10 -translate-x-1/2 -translate-y-1/2 print:hidden"
    >
      {PARTICLES.map((p, idx) => {
        const style: CSSProperties = {
          ["--sparkle-tx" as string]: p.tx,
          ["--sparkle-ty" as string]: p.ty,
          animationDelay: p.delay,
        };
        return (
          <svg
            key={idx}
            viewBox="0 0 12 12"
            width="10"
            height="10"
            style={style}
            className="animate-festive-sparkle absolute left-1/2 top-1/2"
          >
            <path
              d="M6 0 L7.4 4.6 L12 6 L7.4 7.4 L6 12 L4.6 7.4 L0 6 L4.6 4.6 Z"
              fill={p.color}
            />
          </svg>
        );
      })}
    </span>
  );
}
