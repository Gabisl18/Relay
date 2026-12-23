"use client";

/** Shown instead of an empty page when something in Relay breaks. */
export default function Broken({ reset }: { reset: () => void }) {
  return (
    <section>
      <h1>Something broke</h1>
      <p className="mt-3 text-soft">Your chats and calls are safe.</p>
      <button className="btn mt-6" onClick={reset}>Try again</button>
    </section>
  );
}
