"use client";

import { useEffect, useState } from "react";
import { Notice } from "@/components/Notice";
import { Transcript } from "@/components/Transcript";
import { appDidntOpen, forgetPhoneApp, savedLink } from "@/lib/phone-app";
import { callFunction, messageOf } from "@/lib/supabase";

/** A call that the Relay Phone app is making. The app talks, and this page follows along. */
export function AppCall({ callId, name, text, reload }: { callId: string; name: string; text: string; reload: () => Promise<unknown> }) {
  const [link, setLink] = useState<string | null>(null);
  const [notOpened, setNotOpened] = useState(false);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answered = text.includes("\n");

  useEffect(() => { setLink(savedLink(callId)); setNotOpened(appDidntOpen()); }, [callId]);
  useEffect(() => {
    const timer = setInterval(() => void reload(), 3000);
    return () => clearInterval(timer);
  }, [reload]);

  async function end() {
    setEnding(true);
    setError(null);
    try {
      await callFunction("talk", { callId, action: "end" });
    } catch (problem) {
      setError(messageOf(problem));
    }
    await reload(); // The app may have ended the call a moment before.
    setEnding(false);
  }

  function noApp() {
    forgetPhoneApp();
    window.location.replace(`/calls/${callId}`); // The page then offers the ways to call without the app.
  }

  return (
    <section className="space-y-4">
      <p role="status" className="rounded-lg bg-wash px-4 py-4">
        {notOpened && !answered ? "Relay Phone didn't open, so nobody was called yet. If the app was just updating, open it again."
          : answered ? `Relay is talking with ${name}. This page updates when the call ends.` : `Relay Phone is calling ${name} from your number.`}
      </p>
      {answered && <Transcript callId={callId} text={text} live />}
      {error && <Notice>{error}</Notice>}
      {!answered && (
        <div className="flex flex-wrap gap-3">
          {link && <a href={link} className="btn">Open Relay Phone</a>}
          <button className="btn-plain" disabled={ending} onClick={() => void end()}>The call didn&apos;t happen</button>
          {notOpened && <button className="btn-plain" onClick={noApp}>I don&apos;t have the app</button>}
        </div>
      )}
    </section>
  );
}
