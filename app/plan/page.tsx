"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Notice } from "@/components/Notice";
import { RelayNumber } from "@/components/RelayNumber";
import { SignedIn } from "@/components/SignedIn";
import { inMinutes, minutesLeft, planOf } from "@/lib/minutes";
import { IN_APP } from "@/lib/store-app";
import { callFunction, messageOf, supabase } from "@/lib/supabase";

type Payment = { stripe_session_id: string; minutes: number; amount_cents: number; created_at: string };
const day = (date: string) => new Date(date).toLocaleDateString("en-US", { month: "long", day: "numeric" });

function Plan() {
  const { profile, refreshProfile } = useAccount();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [open, setOpen] = useState<boolean | null>(null);
  const [justPaid, setJustPaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase().from("payments").select("stripe_session_id, minutes, amount_cents, created_at").order("created_at", { ascending: false });
    setPayments(data ?? []);
    await refreshProfile();
  }, [refreshProfile]);

  useEffect(() => {
    void load();
    // The server also asks Stripe about a new month here, so load again after it.
    if (!IN_APP) callFunction<{ open: boolean }>("monthly-plan", { action: "check" }).then((reply) => { setOpen(reply.open); void load(); }, () => setOpen(false));
    if (!new URLSearchParams(window.location.search).has("paid")) return;
    // Stripe tells the server about a payment a moment after it sends the user back here.
    setJustPaid(true);
    const timers = [2000, 5000, 10000].map((wait) => setTimeout(() => void load(), wait));
    return () => timers.forEach(clearTimeout);
  }, [load]);

  async function act(name: string, body?: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const { url } = await callFunction<{ url?: string }>(name, body);
      if (url) return void (window.location.href = url);
      await load();
    } catch (problem) {
      setError(messageOf(problem));
    }
    setBusy(false);
  }

  const plan = planOf(profile);
  const left = profile ? minutesLeft(profile) : 0;
  return (
    <div className="space-y-8">
      <div>
        <h1>{profile ? `You have ${inMinutes(left)} left` : "Your minutes"}</h1>
        <p className="mt-2 max-w-2xl text-soft">
          {left > 3 && `That's about ${Math.floor(left / 2)} short calls. `}Relay counts whole minutes from when someone picks up, so a call of 2 minutes and 10 seconds uses 3.
          If a call doesn&apos;t go through, it uses none. Practice calls are free, up to 10 a day.
        </p>
      </div>
      {justPaid && <p role="status" className="rounded-lg bg-wash px-4 py-3">Thanks for your payment. Your minutes usually show up within a few seconds.</p>}
      {error && <Notice>{error}</Notice>}
      {plan && (
        <section className="space-y-4 rounded-2xl bg-wash p-6">
          <div>
            <h2>Relay Plus</h2>
            <p className="text-soft">{inMinutes(plan.minutes)} left from this month{plan.carried > 0 && `, and ${plan.carried} from last month, which are used first`}{profile!.minutes > 0 && `. You also have ${inMinutes(profile!.minutes)} that don't expire`}.</p>
            <p className="text-soft">{plan.cancels ? `Your plan ends on ${day(plan.period_end)}. You won't be charged again.` : `100 new minutes come on ${day(plan.period_end)}. What's left then stays for one more month.`}</p>
          </div>
          {!IN_APP && <button className="btn-plain" disabled={busy} onClick={() => void act("monthly-plan", { action: plan.cancels ? "keep" : "stop" })}>{plan.cancels ? "Keep my plan" : "Cancel my plan"}</button>}
        </section>
      )}
      {/* The app stores allow paying for minutes only through them, so the apps don't sell any. See spec 017. */}
      {!IN_APP && !plan && <section className="space-y-4 rounded-2xl bg-wash p-6">
        <div>
          <h2>Relay Plus</h2>
          <p className="mt-1"><span className="text-3xl font-semibold tracking-tight">$9.99</span> <span className="text-soft">a month</span></p>
          <ul className="mt-3 list-disc space-y-1 pl-5">
            <li>100 minutes every month, about 50 short calls</li>
            <li>Minutes you don&apos;t use stay for one more month</li>
            <li>Cancel any time, and keep the plan until the paid month ends</li>
            <li>We never take a share of what you save</li>
          </ul>
        </div>
        {open ? <button className="btn" disabled={busy} onClick={() => void act("monthly-plan", { action: "start" })}>{busy ? "Opening Stripe…" : "Get Relay Plus"}</button>
          : open === false && <p className="font-medium">Coming soon. It opens when Relay starts taking real payments.</p>}
      </section>}
      {!IN_APP && <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-wash p-6">
        <div>
          <h2>30 extra minutes</h2>
          <p className="text-soft">$5.00, paid once. They don&apos;t expire.</p>
        </div>
        <button className="btn-plain" disabled={busy} onClick={() => void act("create-checkout")}>{busy ? "Opening Stripe…" : "Buy for $5"}</button>
      </section>}
      {!IN_APP && <RelayNumber />}
      {!IN_APP && <p className="text-sm text-soft">Payments are in Stripe&apos;s test mode, so no real money is charged. Use card 4242 4242 4242 4242 with any future date and any CVC.</p>}
      {!IN_APP && payments.length > 0 && (
        <section>
          <h2>Past payments</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {payments.map((item) => (
              <li key={item.stripe_session_id} className="flex justify-between gap-4 py-3">
                <span>{inMinutes(item.minutes)}</span>
                <span className="text-soft">${(item.amount_cents / 100).toFixed(2)} on {new Date(item.created_at).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function PlanPage() {
  return <SignedIn><Plan /></SignedIn>;
}
