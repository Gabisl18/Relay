import { when } from "@/components/ScheduleCall";
import type { Call } from "@/lib/types";

const WORDS = { planned: "Ready for your OK", calling: "On the call", completed: "Finished", failed: "Didn't go through" };

export function StatusLabel({ call }: { call: Pick<Call, "status" | "outcome" | "mode" | "scheduled_at"> }) {
  const word = call.outcome ? call.outcome[0].toUpperCase() + call.outcome.slice(1) : call.status === "planned" && call.scheduled_at ? when(call.scheduled_at) : WORDS[call.status];
  const color =
    call.status === "failed" || call.outcome === "not done" ? "bg-signal/10 text-signal"
    : call.outcome === "done" ? "bg-pine/10 text-pine"
    : call.status === "completed" ? "bg-wash text-ink" : "bg-sun/30 text-ink";
  return (
    <span className="whitespace-nowrap text-sm">
      {call.mode === "practice" && <span className="mr-2 text-soft">Practice</span>}
      <span className={`inline-block rounded-full px-2.5 py-0.5 font-medium ${color}`}>{word}</span>
    </span>
  );
}
