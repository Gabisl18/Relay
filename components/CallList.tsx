"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Notice } from "@/components/Notice";
import { StatusLabel } from "@/components/StatusLabel";
import { usePageId } from "@/lib/page-id";
import { callPath } from "@/lib/store-app";
import { supabase } from "@/lib/supabase";
import type { CallRow } from "@/lib/types";

/** CallView sends this when a call starts or ends, so the list next to it stays right. */
export const CALLS_CHANGED = "relay-calls-changed";

/** All calls. Next to an open call it is a narrow column. */
export function CallList({ beside }: { beside: boolean }) {
  const open = usePageId();
  const [calls, setCalls] = useState<CallRow[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let current = true;
    const load = () => void supabase().from("calls").select("call_id, business_name, task, status, mode, outcome, scheduled_at, created_at")
      .order("created_at", { ascending: false }).limit(50)
      .then(({ data, error: problem }) => { if (current) { setError(!!problem); if (data) setCalls(data as CallRow[]); } });
    load();
    window.addEventListener(CALLS_CHANGED, load);
    return () => { current = false; window.removeEventListener(CALLS_CHANGED, load); };
  }, [open, beside]);

  const Title = beside ? "h2" : "h1";
  return (
    <section aria-label="Your calls">
      <div className="flex items-center justify-between gap-4">
        <Title>Your calls</Title>
        {!beside && <Link href="/dashboard" className="btn">Plan a call</Link>}
      </div>
      {error && <div className="mt-4"><Notice>Couldn&apos;t load your calls. Reload the page to try again.</Notice></div>}
      {calls?.length === 0 && <p className="mt-3 text-soft">No calls yet. Start a chat to plan your first one.</p>}
      {!!calls?.length && (
        <ul className={beside ? "mt-3 space-y-1" : "mt-4 divide-y divide-line border-y border-line"}>
          {calls.map((call) => {
            const here = beside && call.call_id === open;
            return (
              <li key={call.call_id}>
                <Link href={callPath(call.call_id)} aria-current={here ? "page" : undefined}
                  className={`flex justify-between ${beside ? `flex-col gap-1 rounded-xl px-3 py-3 ${here ? "bg-wash" : "hover:bg-wash"}` : "items-start gap-4 px-2 py-4 hover:bg-wash"}`}>
                  <span className="min-w-0">
                    <span className="block font-medium">{call.business_name}</span>
                    <span className="block truncate text-sm text-soft">{call.task}</span>
                  </span>
                  <span className={beside ? "flex items-center justify-between gap-2" : "shrink-0 text-right"}>
                    <StatusLabel call={call} />
                    <span className={`text-sm text-soft ${beside ? "" : "mt-1 block"}`}>{new Date(call.created_at).toLocaleDateString()}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
