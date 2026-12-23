"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Notice } from "@/components/Notice";
import { SignedIn } from "@/components/SignedIn";
import { StatusLabel } from "@/components/StatusLabel";
import { callPath } from "@/lib/store-app";
import { supabase } from "@/lib/supabase";
import type { CallRow } from "@/lib/types";

function CallList() {
  const [calls, setCalls] = useState<CallRow[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    void supabase().from("calls").select("call_id, business_name, task, status, mode, outcome, scheduled_at, created_at")
      .order("created_at", { ascending: false }).limit(50)
      .then(({ data, error: problem }) => (problem ? setError(true) : setCalls(data as CallRow[])));
  }, []);

  return (
    <section>
      <div className="flex items-center justify-between gap-4">
        <h1>Your calls</h1>
        <Link href="/dashboard" className="btn">Plan a call</Link>
      </div>
      {error && <div className="mt-4"><Notice>Couldn&apos;t load your calls. Reload the page to try again.</Notice></div>}
      {calls?.length === 0 && <p className="mt-3 text-soft">No calls yet. Start a chat to plan your first one.</p>}
      {!!calls?.length && (
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {calls.map((call) => (
            <li key={call.call_id}>
              <Link href={callPath(call.call_id)} className="flex items-start justify-between gap-4 px-2 py-4 hover:bg-wash">
                <span className="min-w-0">
                  <span className="block font-medium">{call.business_name}</span>
                  <span className="block truncate text-sm text-soft">{call.task}</span>
                </span>
                <span className="shrink-0 text-right">
                  <StatusLabel call={call} />
                  <span className="mt-1 block text-sm text-soft">{new Date(call.created_at).toLocaleDateString()}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function CallsPage() {
  return <SignedIn><CallList /></SignedIn>;
}
