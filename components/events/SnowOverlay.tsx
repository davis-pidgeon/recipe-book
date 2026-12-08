"use client";

import { useEffect, useRef } from "react";
import {
  useEventEffectsEnabled,
  useReducedMotion,
  useSnowOverlayPaused,
} from "@/lib/eventMode";

interface Flake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftX: number;
  phase: number;
  tone: "ice" | "cream" | "butter";
}

function createFlakes(width: number, height: number, count: number): Flake[] {
  const tones: Flake["tone"][] = ["ice", "cream", "ice", "butter"];
  return Array.from({ length: count }, (_, idx) => ({
    x: ((idx * 97) % Math.max(width, 320)) + (idx % 7) * 5,
    y: ((idx * 61) % Math.max(height, 480)),
    radius: 1.7 + (idx % 4) * 0.55,
    speedY: 16 + (idx % 5) * 4.5,
    driftX: 6 + (idx % 3) * 3.5,
    phase: idx * 0.7,
    tone: tones[idx % tones.length],
  }));
}

function drawFlake(ctx: CanvasRenderingContext2D, flake: Flake) {
  ctx.beginPath();
  ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
  if (flake.tone === "ice") {
    ctx.fillStyle = "rgba(141, 166, 204, 0.34)";
  } else if (flake.tone === "butter") {
    ctx.fillStyle = "rgba(247, 216, 154, 0.42)";
  } else {
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  }
  ctx.fill();
  ctx.beginPath();
  ctx.arc(
    flake.x - flake.radius * 0.2,
    flake.y - flake.radius * 0.2,
    flake.radius * 0.48,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.fill();
}

export default function SnowOverlay() {
  const enabled = useEventEffectsEnabled("christmas");
  const reducedMotion = useReducedMotion();
  const paused = useSnowOverlayPaused();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const flakeCount = width < 640 ? 22 : 34;
    const flakes = createFlakes(width, height, flakeCount);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const renderStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        drawFlake(ctx, flake);
      }
    };

    resize();
    if (paused) {
      ctx.clearRect(0, 0, width, height);
      return;
    }
    if (reducedMotion) {
      renderStatic();
      window.addEventListener("resize", resize);
      return () => {
        window.removeEventListener("resize", resize);
      };
    }

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      ctx.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.y += flake.speedY * dt;
        flake.phase += dt * 0.9;
        flake.x += Math.sin(flake.phase) * flake.driftX * dt;
        if (flake.y - flake.radius > height) {
          flake.y = -flake.radius;
          flake.x = (flake.x + width * 0.37) % Math.max(width, 1);
        }
        if (flake.x < -4) flake.x = width + 4;
        if (flake.x > width + 4) flake.x = -4;
        drawFlake(ctx, flake);
      }
      rafId = window.requestAnimationFrame(step);
    };

    const startLoop = () => {
      if (rafId || document.visibilityState === "hidden") return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(step);
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const onResize = () => {
      resize();
    };

    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibilityChange);
    startLoop();

    return () => {
      stopLoop();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled, paused, reducedMotion]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="snow-overlay"
      data-paused={paused ? "true" : "false"}
      className={`pointer-events-none fixed inset-0 z-0 transition-opacity duration-200 print:hidden ${
        paused ? "opacity-0" : "opacity-100"
      }`}
    />
  );
}
