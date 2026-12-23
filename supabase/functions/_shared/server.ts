// Things every Edge Function needs: who is calling, the database, and replies.
import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";
import { type AiKeys, summarizeCall } from "./ai.ts";
import { buildReport } from "./report.ts";
import { rulesFor } from "./calling-rules.ts";
import { agreedToNotes, checkRealCall, linesOf, UserError } from "./rules.ts";
import type { TwilioKeys } from "./twilio.ts";

export const env = (name: string) => Deno.env.get(name)?.trim() || undefined;

function secretKey(): string {
  // New projects list their keys as JSON; older ones have one service role key.
  try {
    const keys = JSON.parse(env("SUPABASE_SECRET_KEYS") ?? "{}");
    const key = keys.default ?? Object.values(keys)[0];
    if (key) return key as string;
  } catch {
    // Use the older key below.
  }
  const old = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!old) throw new Error("No Supabase secret key found.");
  return old;
}

/** Full access to the database. It ignores Row Level Security, so always filter by user. */
export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL")!, secretKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export const aiKeys = (): AiKeys => ({
  openai: env("OPENAI_API_KEY"),
  gemini: env("GEMINI_API_KEY"),
  openaiModel: env("OPENAI_MODEL"),
  geminiModel: env("GEMINI_MODEL"),
});

export const twilioKeys = (): TwilioKeys => ({
  sid: env("TWILIO_ACCOUNT_SID"),
  token: env("TWILIO_AUTH_TOKEN"),
  from: env("TWILIO_PHONE_NUMBER"),
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
export const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Context = { user: User; db: SupabaseClient; body: Record<string, unknown> };

/** Runs a function only for a signed-in user, and turns errors into clear replies. */
export function serveUser(handler: (context: Context) => Promise<unknown>) {
  Deno.serve(async (request) => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      if (request.method !== "POST") throw new UserError("Use POST.", 405);
      const db = adminClient();
      const token = request.headers.get("Authorization")?.replace(/^Bearer /i, "") ?? "";
      const { data, error } = await db.auth.getUser(token);
      if (error || !data.user) throw new UserError("Please sign in again.", 401);
      const body = await request.json().catch(() => ({}));
      return reply(await handler({ user: data.user, db, body: body ?? {} }));
    } catch (error) {
      if (error instanceof UserError) return reply({ error: error.message }, error.status);
      console.error(error);
      return reply({ error: "Something went wrong on our side. Try again." }, 500);
    }
  });
}

/** Stops on a database error, so a failed query is never mistaken for an empty one. */
export function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function ownCall(db: SupabaseClient, user: User, callId: unknown) {
  if (typeof callId !== "string" || !/^[0-9a-f-]{36}$/i.test(callId)) throw new UserError("That call doesn't exist.", 404);
  const call = must(await db.from("calls").select("*").eq("call_id", callId).eq("user_id", user.id).maybeSingle());
  if (!call) throw new UserError("That call doesn't exist.", 404);
  return call;
}

/** Every check on a real call, however it is dialed. Returns the number it may call. */
export function realCallNumber(call: Record<string, any>, user: User, personAgreed: unknown): string {
  const rules = rulesFor(call as Parameters<typeof rulesFor>[0]);
  if (!rules.realCall) {
    throw new UserError("Relay doesn't make real calls for sales, surveys, fundraising or debt collection. You can run a practice call.", 403);
  }
  // The user says this by checking a box. The AI can't say it for them.
  if (rules.needsYes && personAgreed !== true) {
    throw new UserError("Confirm that this person agreed to a call from an AI first. You can run a practice call.");
  }
  // Only trust an email that Google verified. Anyone can type any address into an email sign-up.
  const viaGoogle = user.app_metadata.providers?.includes("google");
  return checkRealCall(call.phone_number, viaGoogle ? user.email : undefined, {
    allowedNumbers: env("ALLOWED_NUMBERS"),
    callerEmails: env("REAL_CALLER_EMAILS"),
  });
}

/** Closes a live call: saves the result, or returns the credit when there is nothing to save. */
export async function endCall(db: SupabaseClient, call: Record<string, any>, nobodyTalked: string) {
  if (agreedToNotes(call.transcript)) {
    await finishCall(db, call, call.transcript);
    return "completed";
  }
  const reason = linesOf(call.transcript, "Business").length
    ? "The other person didn't agree to written notes, so Relay kept none."
    : nobodyTalked;
  must(await db.rpc("fail_call", { p_call: call.call_id, p_error: `${reason} Your credit was returned.` }));
  return "failed";
}

/** Summarizes a finished conversation, stores the PDF report, and saves the result. */
export async function finishCall(db: SupabaseClient, call: Record<string, any>, transcript: string) {
  const result = await summarizeCall(aiKeys(), call.task, transcript);
  const path = `${call.user_id}/${call.call_id}.pdf`;
  const pdf = await buildReport({
    business_name: call.business_name, task: call.task, mode: call.mode, transcript, ...result,
  }, new Date());
  const upload = await db.storage.from("call-reports").upload(path, pdf, { contentType: "application/pdf", upsert: true });
  if (upload.error) console.error("Report upload failed:", upload.error.message);
  must(await db.from("calls").update({
    ...result, transcript, status: "completed", ended_at: new Date().toISOString(),
    report_path: upload.error ? null : path,
  }).eq("call_id", call.call_id).eq("status", "calling"));
}
