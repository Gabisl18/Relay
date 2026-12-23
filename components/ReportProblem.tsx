"use client";

import { useId, useState } from "react";
import { Notice } from "@/components/Notice";
import { callFunction, messageOf } from "@/lib/supabase";

/** Tells Relay's makers about something the AI said, or anything else that went wrong. */
export function ReportProblem({ callId, chatId, button = false }: { callId?: string; chatId?: string; button?: boolean }) {
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useId();

  async function send(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await callFunction("account", { action: "report", words, callId, chatId });
      setSent(true);
      setOpen(false);
      setWords("");
    } catch (problem) {
      setError(messageOf(problem));
    }
    setBusy(false);
  }

  if (!open) return (
    <span className="inline-flex flex-wrap items-center text-left text-sm text-soft">
      <span role="status" className={sent ? "mr-3" : undefined}>{sent && "Thanks, we got your report."}</span>
      <button className={button ? "btn-plain text-base text-ink" : "hover:text-ink hover:underline"} onClick={() => { setOpen(true); setSent(false); }}>{button ? "Write to us" : "Report a problem"}</button>
    </span>
  );
  return (
    <form className="w-full max-w-xl space-y-3 rounded-xl border border-line p-4 text-left" onSubmit={(event) => void send(event)}>
      <label htmlFor={field} className="block font-medium">What went wrong?</label>
      <p className="text-sm text-soft">For example, something wrong or offensive that Relay said. We can see {callId ? "this call" : chatId ? "this chat" : "your account"} when we read your report.</p>
      <textarea id={field} className="field" rows={3} maxLength={1000} required autoFocus value={words} onChange={(event) => setWords(event.target.value)} />
      {error && <Notice>{error}</Notice>}
      <div className="flex gap-3">
        <button className="btn" disabled={busy || !words.trim()}>{busy ? "Sending…" : "Send"}</button>
        <button type="button" className="btn-plain" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
