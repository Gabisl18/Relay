"use client";

import Link from "next/link";
import { useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Notice } from "@/components/Notice";
import { callFunction, messageOf } from "@/lib/supabase";

/** Shown once, before the first chat. Nothing the user writes goes to an AI before they agree. */
export function Consent() {
  const { refreshProfile } = useAccount();
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      await callFunction("account", { action: "agree" });
      await refreshProfile();
    } catch (problem) {
      setError(messageOf(problem));
    }
    setBusy(false);
  }

  return (
    <section className="max-w-2xl space-y-5">
      <h1>Before you start</h1>
      <ul className="list-disc space-y-3 pl-5">
        <li><strong>Google&apos;s AI reads your words.</strong> To plan and make calls, Relay sends what you write and what is said on calls to Google (Gemini). While Relay is being tested, people at Google may read them.</li>
        <li><strong>A phone company makes the call.</strong> For a real call, Twilio gets the phone number and carries the sound. Relay doesn&apos;t record the sound.</li>
        <li><strong>Leave out private details,</strong> such as card numbers, Social Security numbers and health details you wouldn&apos;t want shared.</li>
        <li><strong>AI makes mistakes.</strong> Check the plan before a call, and check anything important after it. Never use Relay for an emergency.</li>
      </ul>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-leaf" checked={adult} onChange={(event) => setAdult(event.target.checked)} />
        <span>I&apos;m 18 or older, and I agree to the <Link href="/terms" className="text-leaf underline">terms</Link> and to sending my words to Google and Twilio, as the <Link href="/privacy" className="text-leaf underline">privacy page</Link> says.</span>
      </label>
      {error && <Notice>{error}</Notice>}
      <button className="btn" disabled={!adult || busy} onClick={() => void agree()}>{busy ? "Saving…" : "Agree and continue"}</button>
    </section>
  );
}
