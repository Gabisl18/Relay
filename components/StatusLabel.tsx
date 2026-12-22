import type { Call } from "@/lib/types";

const WORDS = { planned: "Ready for your OK", calling: "On the call", completed: "Finished", failed: "Didn't go through" };

export function StatusLabel({ call }: { call: Pick<Call, "status" | "outcome" | "mode"> }) {
  const word = call.outcome ? call.outcome[0].toUpperCase() + call.outcome.slice(1) : WORDS[call.status];
  const color =
    call.status === "failed" || call.outcome === "not done" ? "text-signal"
    : call.outcome === "done" ? "text-pine" : "text-ink";
  return (
    <span className="whitespace-nowrap text-sm">
      <span className={`font-medium ${color}`}>{word}</span>
      {call.mode === "practice" && <span className="text-soft"> · practice</span>}
    </span>
  );
}
