import type { Brief as Known } from "@/lib/types";
import { PURPOSES, readPurpose, rulesFor } from "@/supabase/functions/_shared/calling-rules";

/** What Relay has understood so far in a chat, and what it could still use. */
export function Brief({ brief }: { brief: Known }) {
  const purpose = brief.purpose && readPurpose(brief.purpose);
  const rows: [string, string, string][] = [
    ["Kind of call", purpose && PURPOSES[purpose], "Still working it out"],
    ["Who to call", brief.who, "Needed"],
    ["Goal", brief.goal, "Needed"],
    ["Backup plan", brief.backup, "Not said yet"],
    ["Don't say or agree to", brief.limits, "Not said yet"],
    ["Their state", brief.state && (rulesFor({ phone_number: null, purpose: "other", stated_state: brief.state }).state ?? ""), "Not said yet"],
  ];
  const practiceOnly = purpose && !rulesFor({ phone_number: null, purpose }).realCall;
  return (
    <section aria-label="What Relay knows so far" className="rounded-2xl bg-wash p-5">
      <h2>What Relay knows so far</h2>
      <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-1">
        {rows.map(([name, value, missing]) => (
          <div key={name}>
            <dt className="text-sm text-soft">{name}</dt>
            <dd className={value ? "break-words font-medium" : "text-soft"}>{value || missing}</dd>
          </div>
        ))}
      </dl>
      {practiceOnly && <p className="mt-4 text-sm font-medium">This kind of call is practice only for now. An AI calling for it generally needs written permission first.</p>}
    </section>
  );
}
