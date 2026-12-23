"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useAccount } from "@/components/AccountProvider";
import { HowItWorks } from "@/components/HowItWorks";
import { Notice } from "@/components/Notice";
import { APPLE_SIGN_IN, IN_APP, wantedPage } from "@/lib/store-app";

const FACTS = [
  ["Nothing is dialed until you say so", "Relay can only prepare a call. Starting it always takes a button press from you."],
  ["It always says it's an AI", "That's the first thing the other person hears, on every call."],
  ["Every call follows its own rules", "The plan shows what's allowed, based on what the call is for and which state it likely goes to. Where the law is strict, Relay asks before it takes notes."],
  ["You can practice first", "In a practice call nobody's phone rings, so you can see how Relay handles it."],
  ["If a call doesn't go through, you get your credit back", "One call uses one credit, and a failed call returns it."],
];

export default function Home() {
  const { ready, session, error, signIn } = useAccount();
  const router = useRouter();
  const notice = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ready) return;
    const page = wantedPage() ?? (session ? "/dashboard" : null);
    if (page) router.replace(page);
  }, [ready, session, router]);

  // The button that failed may be far down the page.
  useEffect(() => {
    if (error) notice.current?.scrollIntoView({ block: "center" });
  }, [error]);

  return (
    <>
      <section className="on-dark bg-pine-dark text-white">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-12 md:grid-cols-2 md:gap-14 md:py-20">
          <div>
            <h1 className="text-4xl leading-[1.08] md:text-5xl md:leading-[1.08]">Relay makes the calls you don&apos;t want to make.</h1>
            <p className="mt-5 max-w-md text-lg text-white/85">
              The doctor, the bill, the friend you have to cancel on. Tell Relay what you need. You check the plan, then its AI makes the call and writes down what happened.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button className="btn-white" onClick={() => void signIn()}>Continue with Google</button>
              {APPLE_SIGN_IN && <button className="btn-white" onClick={() => void signIn("apple")}>Continue with Apple</button>}
            </div>
            <p className="mt-3 text-sm text-white/80">Your first 3 calls are free.</p>
            {error && <div ref={notice} className="mt-6 rounded-lg bg-paper text-ink"><Notice>{error}</Notice></div>}
          </div>
          <figure className="overflow-hidden rounded-2xl bg-paper text-ink">
            <figcaption className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3.5">
              <span className="font-semibold">Table for four</span>
              <span className="text-sm text-soft">Example call</span>
            </figcaption>
            <div className="space-y-2.5 p-5 text-[0.9375rem]">
              <p className="w-fit max-w-[86%] rounded-2xl rounded-bl-sm bg-pine px-4 py-2.5 text-white">
                Hi, I&apos;m an AI assistant calling on behalf of Dana. I&apos;d like to book a table for four this Friday at seven.
              </p>
              <p className="ml-auto w-fit max-w-[86%] rounded-2xl rounded-br-sm bg-wash px-4 py-2.5">We&apos;re full at seven. I could do seven thirty?</p>
              <p className="w-fit max-w-[86%] rounded-2xl rounded-bl-sm bg-pine px-4 py-2.5 text-white">Seven thirty works. Thank you. Goodbye.</p>
            </div>
            <div className="border-t border-line px-5 py-4">
              <p className="font-semibold text-leaf">Table booked</p>
              <p>Friday at 7:30, four people, under Dana.</p>
            </div>
          </figure>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-5xl px-4 py-14 md:py-20">
        <h2 className="mb-9 text-3xl tracking-tight">How it works</h2>
        <HowItWorks />
      </section>

      <section className="border-t border-line">
        <div className="mx-auto grid max-w-5xl gap-6 px-4 py-14 md:grid-cols-[1fr_1.5fr] md:gap-14 md:py-20">
          <h2 className="text-3xl tracking-tight">You stay in control</h2>
          <dl className="divide-y divide-line">
            {FACTS.map(([title, text]) => (
              <div key={title} className="py-4 first:pt-1 last:pb-0">
                <dt className="font-semibold">{title}</dt>
                <dd className="mt-0.5 text-soft">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {!IN_APP && <section id="price" className="mx-auto max-w-5xl px-4 pb-14 md:pb-20">
        <div className="flex flex-col items-start justify-between gap-7 rounded-2xl border border-line bg-wash p-6 md:flex-row md:items-center md:p-9">
          <div>
            <h2 className="text-3xl tracking-tight text-balance">3 calls free, then $5 for 10</h2>
            <p className="mt-2 max-w-xl text-soft">
              You pay once for calls. Your own Relay number will be an optional $5 a month. Relay is still being tested: payments don&apos;t charge real money, and real calls have daily limits.
            </p>
          </div>
          <button className="btn shrink-0" onClick={() => void signIn()}>Continue with Google</button>
        </div>
      </section>}
    </>
  );
}
