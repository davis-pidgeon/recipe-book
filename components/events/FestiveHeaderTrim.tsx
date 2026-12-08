"use client";

import { useEventEffectsEnabled, useReducedMotion } from "@/lib/eventMode";

const BULB_COLORS = ["#DF6D41", "#AAA648", "#F7D89A", "#8DA6CC"] as const;

export function HollySprig({ className = "" }: { className?: string }) {
  const enabled = useEventEffectsEnabled("christmas");
  if (!enabled) return null;

  return (
    <svg
      viewBox="0 0 24 18"
      width="22"
      height="16"
      aria-hidden="true"
      data-testid="festive-holly"
      className={`inline-block shrink-0 print:hidden ${className}`}
    >
      {/* Left holly leaf */}
      <path
        d="M11 10 C8 5, 3 4, 1 7 C3 9, 3 11, 2 13 C5 12, 8 13, 11 10 Z"
        fill="#AAA648"
        stroke="#6E6C2A"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      {/* Right holly leaf */}
      <path
        d="M13 10 C16 5, 21 4, 23 7 C21 9, 21 11, 22 13 C19 12, 16 13, 13 10 Z"
        fill="#AAA648"
        stroke="#6E6C2A"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      {/* Three canyon berries */}
      <circle cx="12" cy="8.5" r="2.3" fill="#DF6D41" />
      <circle cx="10.2" cy="11.6" r="2.1" fill="#DF6D41" />
      <circle cx="13.8" cy="11.6" r="2.1" fill="#DF6D41" />
      <circle cx="11.4" cy="7.8" r="0.6" fill="#FDF6E7" />
      <circle cx="9.6" cy="11" r="0.55" fill="#FDF6E7" />
      <circle cx="13.2" cy="11" r="0.55" fill="#FDF6E7" />
    </svg>
  );
}

export function StringLightsGarland({
  variant,
}: {
  variant: "mobile" | "sidebar";
}) {
  const enabled = useEventEffectsEnabled("christmas");
  const reducedMotion = useReducedMotion();
  if (!enabled) return null;

  const bulbCount = variant === "mobile" ? 12 : 7;
  const viewBoxWidth = variant === "mobile" ? 360 : 168;
  const step = viewBoxWidth / bulbCount;

  // Build smooth scalloped cord segments between adjacent bulb positions
  const pathParts: string[] = [];
  for (let i = 0; i < bulbCount; i += 1) {
    const x1 = i * step;
    const x2 = (i + 1) * step;
    const midX = (x1 + x2) / 2;
    if (i === 0) pathParts.push(`M ${x1} 1.5`);
    pathParts.push(`Q ${midX} 5.2 ${x2} 1.5`);
  }

  return (
    <div
      aria-hidden="true"
      data-testid="festive-header-lights"
      className={
        variant === "mobile"
          ? "pointer-events-none absolute inset-x-0 -bottom-[9px] z-10 h-3 overflow-hidden print:hidden"
          : "pointer-events-none mt-1 h-3.5 w-full overflow-hidden print:hidden"
      }
    >
      <svg
        viewBox={`0 0 ${viewBoxWidth} 14`}
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        <path
          d={pathParts.join(" ")}
          fill="none"
          stroke="#5C5044"
          strokeWidth="1.2"
          strokeOpacity="0.65"
        />
        {Array.from({ length: bulbCount }, (_, i) => {
          const cx = (i + 0.5) * step;
          const color = BULB_COLORS[i % BULB_COLORS.length];
          const delayMs = (i % 4) * 450;
          return (
            <g
              key={i}
              className={reducedMotion ? undefined : "animate-festive-bulb"}
              style={
                reducedMotion ? undefined : { animationDelay: `${delayMs}ms` }
              }
            >
              <rect
                x={cx - 1.4}
                y={2.4}
                width="2.8"
                height="2.2"
                rx="0.6"
                fill="#4A4036"
              />
              <ellipse cx={cx} cy={7.8} rx="2.7" ry="3.7" fill={color} />
              <circle cx={cx - 0.8} cy={6.7} r="0.7" fill="#FDF6E7" fillOpacity="0.85" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
