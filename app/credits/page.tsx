"use client";

import { useEffect, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Notice } from "@/components/Notice";
import { RelayNumber } from "@/components/RelayNumber";
import { SignedIn } from "@/components/SignedIn";
import { IN_APP } from "@/lib/store-app";
import { callFunction, messageOf, supabase } from "@/lib/supabase";

type Payment = { stripe_session_id: string; credits: number; amount_cents: number; created_at: string };

function Credits() {
  const { profile, refreshProfile } = useAccount();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [justPaid, setJustPaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase().from("payments").select("*").order("created_at", { ascending: false });
      setPayments(data ?? []);
      await refreshProfile();
    };
    void load();
    if (!new URLSearchParams(window.location.search).has("paid")) return;
    // Stripe tells the server about a payment a moment after it sends the user back here.
    setJustPaid(true);
    const timers = [2000, 5000, 10000].map((wait) => setTimeout(() => void load(), wait));
    return () => timers.forEach(clearTimeout);
  }, [refreshProfile]);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await callFunction<{ url: string }>("create-checkout");
      window.location.href = url;
    } catch (problem) {
      setError(messageOf(problem));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1>{profile ? `You have ${profile.credits} call ${profile.credits === 1 ? "credit" : "credits"}` : "Call credits"}</h1>
        <p className="mt-2 text-soft">Each call uses 1 credit. If a call doesn&apos;t go through, you get it back.</p>
      </div>
      {justPaid && <p role="status" className="rounded-lg bg-wash px-4 py-3">Thanks for your payment. New credits usually show up within a few seconds.</p>}
      {error && <Notice>{error}</Notice>}
      {/* The app stores allow paying for credits only through them, so the apps don't sell any. See spec 017. */}
      {!IN_APP && <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-wash p-6">
        <div>
          <h2>10 call credits</h2>
          <p className="text-soft">$5.00, paid once. No subscription.</p>
        </div>
        <button className="btn" disabled={busy} onClick={() => void buy()}>{busy ? "Opening Stripe…" : "Buy for $5"}</button>
      </section>}
      {!IN_APP && <RelayNumber />}
      {!IN_APP && <p className="text-sm text-soft">Payments are in Stripe&apos;s test mode, so no real money is charged. Use card 4242 4242 4242 4242 with any future date and any CVC.</p>}
      {!IN_APP && payments.length > 0 && (
        <section>
          <h2>Past purchases</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {payments.map((item) => (
              <li key={item.stripe_session_id} className="flex justify-between gap-4 py-3">
                <span>{item.credits} credits</span>
                <span className="text-soft">${(item.amount_cents / 100).toFixed(2)} on {new Date(item.created_at).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function CreditsPage() {
  return <SignedIn><Credits /></SignedIn>;
}
