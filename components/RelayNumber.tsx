"use client";

import { useCallback, useEffect, useState } from "react";
import { Notice } from "@/components/Notice";
import { readable } from "@/lib/phone-number";
import { callFunction, messageOf, supabase } from "@/lib/supabase";
import type { RelayNumber as Row } from "@/lib/types";

const day = (date: string) => new Date(date).toLocaleDateString("en-US", { month: "long", day: "numeric" });

/** A number of the user's own for Relay's calls, paid monthly. They don't need their phone for it. */
export function RelayNumber() {
  const [row, setRow] = useState<Row | null>(null);
  const [open, setOpen] = useState<boolean | null>(null);
  const [area, setArea] = useState("");
  const [paid, setPaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase().from("relay_numbers").select("status, phone_number, ends_at, refunded").order("created_at", { ascending: false }).limit(1);
    setRow((data?.[0] as Row | undefined) ?? null);
  }, []);

  useEffect(() => {
    void load();
    callFunction<{ open: boolean }>("rent-number", { action: "check" }).then((reply) => setOpen(reply.open), () => setOpen(false));
    if (!new URLSearchParams(window.location.search).has("number")) return;
    // Stripe tells the server about a payment a moment after it sends the user back here.
    setPaid(true);
    const timers = [2000, 5000, 10000, 20000].map((wait) => setTimeout(() => void load(), wait));
    return () => timers.forEach(clearTimeout);
  }, [load]);

  async function act(action: "start" | "stop" | "keep") {
    setBusy(true);
    setError(null);
    try {
      const reply = await callFunction<{ url?: string }>("rent-number", { action, area });
      if (reply.url) return void (window.location.href = reply.url);
      await load();
    } catch (problem) {
      setError(messageOf(problem));
    }
    setBusy(false);
  }

  const active = row?.status === "active";
  const waiting = row?.status === "waiting" || (paid && !row);
  return (
    <section id="number" className="space-y-4 rounded-2xl bg-wash p-6">
      <div>
        <h2>Your own Relay number</h2>
        <p className="text-soft">$5.00 a month. Relay calls from a US number that&apos;s only yours, and your phone isn&apos;t used. Each call still uses 1 credit.</p>
      </div>
      {error && <Notice>{error}</Notice>}
      {active ? (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p role="status"><span className="text-xl font-semibold">{row.phone_number && readable(row.phone_number)}</span><br />
            <span className="text-soft">{row.ends_at ? `Yours until ${day(row.ends_at)}. You won't be charged again.` : "People see this number when Relay calls them."}</span></p>
          <button className="btn-plain" disabled={busy} onClick={() => void act(row.ends_at ? "keep" : "stop")}>
            {row.ends_at ? "Keep my number" : "Stop at the end of the month"}
          </button>
        </div>
      ) : waiting ? (
        <p role="status">Thanks for your payment. Relay is getting your number. This usually takes a few seconds.</p>
      ) : open ? (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); void act("start"); }}>
          <label className="block">
            <span className="text-sm">Area code, if you want one</span>
            <input className="field w-32" inputMode="numeric" maxLength={3} placeholder="212" value={area} onChange={(event) => setArea(event.target.value.replace(/\D/g, ""))} />
          </label>
          <button className="btn" disabled={busy}>{busy ? "Opening Stripe…" : "Get a number for $5 a month"}</button>
        </form>
      ) : open === false && <p className="font-medium">Coming soon. It opens when Relay starts taking real payments.</p>}
      {row?.status === "ended" && row.refunded && !waiting && <p role="status">There was no number to give you last time, so your payment was returned.</p>}
    </section>
  );
}
