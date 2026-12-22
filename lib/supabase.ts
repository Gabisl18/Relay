import { createClient, FunctionsHttpError, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

/** The browser's connection to Supabase. It holds only the publishable key, so RLS applies. */
export function supabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase isn't set up: fill in .env.local (see docs/installation-guide.md).");
  return (client ??= createClient(url, key, { auth: { flowType: "pkce" } }));
}

/** Calls an Edge Function and turns its error reply into a readable message. */
export async function callFunction<T>(name: string, body: object = {}): Promise<T> {
  const { data, error } = await supabase().functions.invoke(name, { body });
  if (error instanceof FunctionsHttpError) {
    const reply = await error.context.json().catch(() => null);
    throw new Error(reply?.error ?? "Something went wrong. Try again.");
  }
  if (error) throw new Error("Couldn't reach Relay. Check your connection and try again.");
  return data as T;
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";
