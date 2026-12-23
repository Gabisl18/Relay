"use client";

import { useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Notice } from "@/components/Notice";
import { callFunction, messageOf, supabase } from "@/lib/supabase";

/** Anyone can open this page. The app stores ask for an address that works without the app. */
export default function DeleteAccountPage() {
  const { ready, session, signIn } = useAccount();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await callFunction("account", { action: "delete" });
      setDone(true);
      await supabase().auth.signOut({ scope: "local" });
    } catch (problem) {
      setError(messageOf(problem));
    }
    setBusy(false);
  }

  if (done) return <div role="status"><h1>Your Relay account is deleted</h1><p className="mt-3 text-soft">Thanks for trying Relay.</p></div>;
  return (
    <div className="max-w-2xl space-y-6">
      <h1>Delete your Relay account</h1>
      <div>
        <h2>What is deleted</h2>
        <p className="mt-1">Your account, chats, calls, transcripts, summaries, PDF reports, purchase list and the copy of your own voice, if you made one. A monthly Relay number stops right away, without a refund for the rest of the month. This can&apos;t be undone.</p>
      </div>
      <div>
        <h2>What stays</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>The numbers Relay called and when, without your name, so the call limits keep working.</li>
          <li>A fingerprint of your email address and how many credits you had. If you come back, you get those credits instead of new free ones.</li>
          <li>Numbers whose owner asked Relay not to call again.</li>
          <li>What Google, Twilio, Stripe and ElevenLabs keep under their own rules.</li>
        </ul>
      </div>
      {error && <Notice>{error}</Notice>}
      {!ready ? <p className="text-soft" role="status">Loading…</p> : !session ? (
        <div className="space-y-3">
          <p>Sign in first, so we know the account is yours. Then open <strong>Settings</strong> and choose <strong>Delete my account</strong>.</p>
          <button className="btn" onClick={() => void signIn()}>Continue with Google</button>
        </div>
      ) : (
        <form className="space-y-3" onSubmit={(event) => void remove(event)}>
          <label className="block max-w-xs font-medium">Type <em>delete</em> to confirm
            <input className="field font-normal" autoComplete="off" autoCapitalize="none" value={typed} onChange={(event) => setTyped(event.target.value)} />
          </label>
          <button className="inline-flex rounded-lg border border-signal px-4 py-2.5 font-medium text-signal hover:bg-signal/5 disabled:opacity-60" disabled={busy || typed.trim().toLowerCase() !== "delete"}>{busy ? "Deleting…" : "Delete my account"}</button>
        </form>
      )}
    </div>
  );
}
