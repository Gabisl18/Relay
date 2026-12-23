"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { HowItWorks } from "@/components/HowItWorks";
import { Notice } from "@/components/Notice";
import { keepFirstWords } from "@/lib/first-words";
import { APPLE_SIGN_IN, IN_APP, wantedPage } from "@/lib/store-app";

const IDEAS = [
  ["Book a dentist visit", "Book a dentist cleaning for my mom, mornings are best."],
  ["Question a bill", "Ask my internet company why this month's bill is higher."],
  ["Cancel a membership", "Ask my gym how to cancel, and what the last bill would be."],
  ["Cancel on a friend", "Tell Maya I can't make dinner on Saturday, and that I'm sorry."],
];

const FACTS = [
  ["Nothing is dialed until you say so", "Relay can only prepare a call. Starting it always takes a button press from you."],
  ["It always says it's an AI", "That's the first thing the other person hears, on every call."],
  ["Every call follows its own rules", "The plan shows what's allowed, based on what the call is for and which state it likely goes to. Where the law is strict, Relay asks before it takes notes."],
  ["You can practice first", "In a practice call nobody's phone rings, so you can see how Relay handles it."],
  ["If a call doesn't go through, it uses no minutes", "You start with 10 free minutes. They count only when someone talks with Relay, and practice calls are free."],
];

export default function Home() {
  const { ready, session, error, signIn } = useAccount();
  const router = useRouter();
  const notice = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [words, setWords] = useState("");

  /** The words wait in this tab, and are in the message box after signing in. */
  function start(provider?: "google" | "apple") {
    keepFirstWords(words);
    void signIn(provider);
  }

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
      <section className="on-dark flex min-h-[calc(100dvh-3.8rem)] flex-col justify-center bg-pine-dark text-white">
        <div className="mx-auto w-full max-w-[52rem] px-4 py-8">
          <h1 className="text-[2.5rem] leading-[1.05] md:text-6xl md:leading-[1.05]">Relay makes the calls you don&apos;t want to make.</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/85">Tell it what you need. You check the plan, then its AI makes the call and writes down what happened.</p>
          <form className="composer mt-7 p-2 pt-3 text-ink" onSubmit={(event) => { event.preventDefault(); start(); }}>
            <textarea ref={input} aria-label="What call don't you want to make?" className="block max-h-40 min-h-14 w-full resize-none bg-transparent px-3 text-[1.0625rem] outline-none placeholder:text-soft" rows={2} maxLength={1000}
              placeholder="What call don't you want to make?" value={words} onChange={(event) => setWords(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); start(); } }} />
            <div className="mt-1 flex flex-wrap justify-end gap-2">
              {APPLE_SIGN_IN && <button type="button" className="btn-plain !rounded-full" onClick={() => start("apple")}>Continue with Apple</button>}
              <button className="btn !rounded-full !px-5">Continue with Google</button>
            </div>
          </form>
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Ideas">
            {IDEAS.map(([title, text]) => <button key={title} type="button" className="chip !border-white/40 hover:!bg-white/10" onClick={() => { setWords(text); input.current?.focus(); }}>{title}</button>)}
          </div>
          <p className="mt-5 text-sm text-white/80">10 free minutes to start. Relay always says it&apos;s an AI.</p>
          {error && <div ref={notice} className="mt-6 rounded-lg bg-paper text-ink"><Notice>{error}</Notice></div>}
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl items-center gap-8 px-4 pt-14 md:grid-cols-2 md:gap-14 md:pt-20">
        <div>
          <h2 className="text-3xl tracking-tight text-balance">You ask, Relay calls, you read the answer</h2>
          <p className="mt-3 max-w-md text-lg text-soft">The doctor, the bill, the friend you have to cancel on. If the first answer is no, Relay tries your backup plan.</p>
        </div>
        <figure className="overflow-hidden rounded-2xl border border-line">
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
            <h2 className="text-3xl tracking-tight text-balance">10 minutes free, then $9.99 a month</h2>
            <p className="mt-2 max-w-xl text-soft">
              Relay Plus will have 100 minutes a month, about 50 short calls. You can also buy 30 minutes once for $5. Practice calls are free. Relay is still being tested: payments don&apos;t charge real money, and real calls have daily limits.
            </p>
          </div>
          <button className="btn shrink-0" onClick={() => start()}>Continue with Google</button>
        </div>
      </section>}
    </>
  );
}
