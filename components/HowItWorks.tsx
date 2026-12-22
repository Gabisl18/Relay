const STEPS = [
  {
    title: "Say what you need",
    text: "Write it the way you'd tell a friend. Relay asks if something is missing.",
    example: <p className="ml-auto rounded-2xl rounded-br-sm bg-wash px-3.5 py-2.5">Book a dentist cleaning for my mom. Mornings are best.</p>,
  },
  {
    title: "Check the plan",
    text: "See who Relay will call and what it will ask. Change it, or start the call.",
    example: (
      <>
        <p className="flex justify-between gap-3"><span className="text-soft">Call</span> Mom&apos;s dentist</p>
        <p className="flex justify-between gap-3"><span className="text-soft">Ask for</span> A morning cleaning</p>
      </>
    ),
  },
  {
    title: "Read what happened",
    text: "Get a short summary, what's left for you to do, and a PDF to keep or share.",
    example: (
      <>
        <p className="font-semibold text-pine">Cleaning booked</p>
        <p>Tuesday at 9:15</p>
        <p className="text-soft">To do: bring insurance card</p>
      </>
    ),
  },
];

/** The three steps of a call, each with a small example. */
export function HowItWorks() {
  return (
    <ol className="grid gap-9 md:grid-cols-3">
      {STEPS.map((step, index) => (
        <li key={step.title}>
          <div className="flex min-h-32 flex-col justify-center gap-2 rounded-2xl border border-line p-4 text-[0.9375rem]">{step.example}</div>
          <h3 className="mt-5 text-lg font-semibold">{index + 1}. {step.title}</h3>
          <p className="mt-1 text-soft">{step.text}</p>
        </li>
      ))}
    </ol>
  );
}
