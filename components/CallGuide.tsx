import { HowItWorks } from "@/components/HowItWorks";

const KINDS = [
  ["Practice call", "The AI plays both sides. Nobody's phone rings and nothing is booked. Best for your first try, or for trying out a hard conversation."],
  ["Talk to Relay yourself", "You play the person who answers, out loud or by typing, and hear how Relay handles it."],
  ["Real call", "One click, and Relay calls and does all the talking. Not for sales, surveys or debt collection. Real calls use your minutes and have daily limits."],
];

/** Explains Relay to someone who has signed in, on the Help page. */
export function CallGuide() {
  return (
    <div className="space-y-12">
      <section>
        <h2 className="mb-5 text-2xl tracking-tight">How it works</h2>
        <HowItWorks />
      </section>
      <section>
        <h2 className="text-2xl tracking-tight">Three ways to run a call</h2>
        <p className="mt-1 text-soft">When the plan is ready, you choose. The first two are free, up to 10 a day.</p>
        <dl className="mt-5 divide-y divide-line rounded-2xl border border-line">
          {KINDS.map(([title, text]) => (
            <div key={title} className="grid gap-x-5 gap-y-0.5 px-5 py-4 sm:grid-cols-[12rem_1fr]">
              <dt className="font-semibold">{title}</dt>
              <dd className="text-soft">{text}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="rounded-2xl border border-line bg-wash p-6">
        <h2 className="text-2xl tracking-tight">Good to know</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-soft">
          <li>Chatting is free, up to 200 messages a day. Only real calls use minutes.</li>
          <li>If a call doesn&apos;t go through, it uses no minutes.</li>
          <li>AI can make mistakes, so check important dates and prices against the transcript.</li>
          <li>You can delete your chats and calls at any time.</li>
        </ul>
      </section>
    </div>
  );
}
