// People can tell Relay not to call them again. Code decides this, not the AI, and it counts for every account.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { asksNotToCall } from "./greeting.ts";
import { UserError } from "./rules.ts";
import { must } from "./server.ts";

/** Looks at what someone said on a real call. Only the number is kept. */
export async function blockIfAsked(db: SupabaseClient, call: Record<string, any>, heard: string) {
  if (call.mode !== "real" || !call.phone_number || !asksNotToCall(heard)) return;
  must(await db.from("blocked_numbers").upsert({ phone_number: call.phone_number }, { onConflict: "phone_number", ignoreDuplicates: true }));
}

export async function checkNotBlocked(db: SupabaseClient, number: string | null) {
  if (!number) return;
  if (must(await db.from("blocked_numbers").select("phone_number").eq("phone_number", number).maybeSingle())) {
    throw new UserError("Someone at this number asked Relay not to call again, so Relay can't call it.", 403);
  }
}
