"use client";

import { useEffect, useId, useState } from "react";
import { Notice } from "@/components/Notice";
import { appDidntOpen, appLink, rememberPhoneApp, savedLink, saveKey } from "@/lib/phone-app";
import { forgetReminder, remind } from "@/lib/store-app";
import { callFunction, messageOf } from "@/lib/supabase";
import type { Call } from "@/lib/types";
import { badHour } from "@/supabase/functions/_shared/calling-rules";

/** A time the way a date and time field writes it, in the user's own time zone. */
const forField = (time: Date) => new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
export const when = (time: string) => new Date(time).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Lets Relay make the call later. With the phone app, the phone starts it. Otherwise it comes from a Relay number. */
export function ScheduleCall({ call, app, personAgreed, disabled, reload }: {
  call: Call; app: boolean; personAgreed: boolean; disabled: boolean; reload: () => Promise<unknown>;
}) {
  const id = useId();
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = time ? new Date(time) : null;
  const there = chosen && badHour(call, chosen);

  async function set() {
    setBusy(true);
    setError(null);
    try {
      const { appKey } = await callFunction<{ appKey?: string }>("schedule-call", {
        callId: call.call_id, action: "set", at: chosen!.toISOString(), way: app ? "phone" : "relay", personAgreed,
      });
      await remind(call, chosen!).catch(() => {}); // The call is set, with or without a reminder.
      await reload();
      if (appKey) {
        saveKey(call.call_id, appKey);
        rememberPhoneApp();
        window.location.href = appLink(call.call_id, appKey, window.location.origin, true); // The app sets its alarm.
      }
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-xl border border-line px-4 py-3">
      <summary className="cursor-pointer font-semibold">Schedule it for later</summary>
      <form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); void set(); }}>
        <div>
          <label htmlFor={id} className="font-medium">Day and time, on your clock</label>
          <input id={id} type="datetime-local" required className="field max-w-xs" value={time}
            min={forField(new Date(Date.now() + 2 * 60_000))} max={forField(new Date(Date.now() + 30 * 24 * 3600_000))} onChange={(event) => setTime(event.target.value)} />
        </div>
        {there && <p role="status" className="rounded-lg bg-sun/30 px-4 py-3">It will be about {there} where this number is from. Most people don&apos;t want a call then.</p>}
        <p className="text-sm text-soft">
          {app ? "Your phone makes this call. At that time it has to be on, online, and with Shizuku running. If you're using it, tap Relay's notification."
            : "The call comes from a Relay number, so your phone and this page can be off."}
        </p>
        <button className="btn" disabled={busy || disabled || !time}>Schedule the call</button>
        {disabled && !busy && <p className="text-sm text-soft">Check the box above first.</p>}
        {error && <Notice>{error}</Notice>}
      </form>
    </details>
  );
}

/** A call that waits for its time. */
export function ScheduledCall({ call, reload }: { call: Call; reload: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const byPhone = call.scheduled_way === "phone";
  useEffect(() => { setLink(appDidntOpen() ? savedLink(call.call_id, true) : null); }, [call.call_id]);
  useEffect(() => {
    const timer = setInterval(() => void reload(), 15_000); // So the page notices when the call starts.
    return () => clearInterval(timer);
  }, [reload]);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      await callFunction("schedule-call", { callId: call.call_id, action: "cancel" });
      await forgetReminder(call.call_id).catch(() => {});
    } catch (problem) {
      setError(messageOf(problem));
    }
    await reload();
    setBusy(false);
  }

  return (
    <section className="space-y-3 rounded-xl bg-wash p-4">
      <p role="status"><span className="font-semibold">Relay will call {call.business_name} on {when(call.scheduled_at!)}.</span>{" "}
        {byPhone ? "Your phone makes the call. Keep it on, online, and with Shizuku running." : "The call comes from a Relay number. You don't need to do anything."}</p>
      {link && <div className="space-y-2"><p>Relay Phone didn&apos;t open, so it doesn&apos;t know the time yet.</p><a href={link} className="btn">Open Relay Phone</a></div>}
      <button className="btn-plain" disabled={busy} onClick={() => void cancel()}>Cancel this time</button>
      {error && <Notice>{error}</Notice>}
    </section>
  );
}
