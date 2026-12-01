"use client";
import { useState } from "react";

export default function LoginForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      if (res.ok) {
        // Hard navigation ensures the newly-set session cookie is active across
        // fresh RSC routes without racing an aborted client transition.
        window.location.assign("/recipes");
      } else {
        setError(true);
        setPending(false);
      }
    } catch {
      setError(true);
      setPending(false);
    }
  }

  return (
    <form action="/api/login" method="POST" onSubmit={submit} className="w-full">
      <button
        type="submit"
        disabled={pending}
        aria-label="Go"
        className="mt-6 w-full cursor-pointer rounded-full bg-canyon px-4 py-3 text-lg font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60"
      >
        {pending ? "Opening…" : "Go"}
      </button>
      {error && (
        <p className="mt-2 text-sm text-canyon">
          Couldn’t open Recipe Book right now. Try again.
        </p>
      )}
    </form>
  );
}
