"use client";

export default function ReloadButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="rounded-full border-2 border-buttercream px-4 py-2 text-sm font-bold text-olive"
    >
      Try again
    </button>
  );
}
