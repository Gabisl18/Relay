// A pretend Supabase for the browser tests: a signed-in user, made-up calls and a chat.
import type { Page } from "@playwright/test";
import type { Call } from "../../lib/types";

const day = "2026-12-22T15:00:00Z";
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "dana@example.com", app_metadata: {}, user_metadata: {}, created_at: day };
const planned: Call = {
  call_id: "planned", business_name: "Luna Trattoria", phone_number: "+13105550123", task: "Book a table for 4 this Friday at 7pm.",
  purpose: "appointment", stated_state: null, status: "planned", mode: null, minutes: null, phone_call_id: null, scheduled_at: null, scheduled_way: null, opening_line: "Hi, I'm an AI assistant calling on behalf of Dana. I'd like to book a table.",
  instructions: "Book a table for 4.", outcome: null, summary: null, details: [], next_steps: [], event: null, transcript: null, error: null, report_path: null, created_at: day,
};
const said = `Relay: ${planned.opening_line} Is it OK if I take written notes on this call?`;
const done: Call = {
  ...planned, call_id: "done", status: "completed", mode: "practice", outcome: "done", summary: "Relay booked a table for 4 at 7:30pm.",
  details: ["Friday at 7:30pm"], next_steps: ["Tell your group."], transcript: `${said}\nBusiness: Yes, go ahead.\nRelay: Thank you. Goodbye.`, report_path: "u1/done.pdf",
};
const booked: Call = { ...done, call_id: "booked", mode: "real", minutes: 3, event: { title: "Dinner at Luna Trattoria, table for 4", start: "2026-12-25T19:30" } };
const failed: Call = { ...planned, call_id: "failed", status: "failed", mode: "practice", error: "The call didn't go through. No minutes were used." };
const personal: Call = { ...planned, call_id: "personal", business_name: "Maya", purpose: "personal", stated_state: "FL" };
export const calls: Call[] = [planned, personal, done, { ...planned, call_id: "talking", status: "calling", mode: "practice", transcript: said },
  { ...planned, call_id: "phone", status: "calling", mode: "real", transcript: said },
  { ...planned, call_id: "live" },
  { ...planned, call_id: "nonumber", phone_number: null }, failed, booked,
  { ...planned, call_id: "later", business_name: "Dr. Kim", scheduled_at: "2027-01-04T15:00:00Z", scheduled_way: "phone" },
  { ...planned, call_id: "missed", business_name: "Bank", error: "This call didn't start at its time." }];

const tables: Record<string, unknown[]> = {
  profiles: [{ user_id: "u1", full_name: "Dana", minutes: 10, plans: null, voice: null, agreed_at: day }],
  chats: [
    { chat_id: "c1", title: "Dinner on Friday", created_at: day, pinned: false, brief: null },
    { chat_id: "c2", title: "Internet bill", created_at: day, pinned: false, brief: { purpose: "sales", who: "Cafés nearby", goal: "Book a tasting", backup: "", limits: "", state: "CA", suggestions: ["Next week", "Skip"] } },
  ],
  messages: [
    { message_id: 2, sender: "relay", body: "Check the plan below, then choose a button to start.", call_id: "planned", calls: planned },
    { message_id: 1, sender: "user", body: "Book dinner at Luna Trattoria.", call_id: null, calls: null },
  ],
  payments: [{ stripe_session_id: "s1", minutes: 30, amount_cents: 500, created_at: day }],
  call_templates: [{ template_id: 1, title: "Reserve a table", business_name: "Luna Trattoria", task: "Book a table for 4." }, { template_id: 2, title: "Schedule a dentist visit", business_name: "Bright Smile", task: "Book a cleaning." },
    { template_id: 3, title: "Cancel a membership", business_name: "Peak Fitness Gym", task: "Ask how to cancel." }, { template_id: 4, title: "Question a bill", business_name: "City Water Company", task: "Ask why it is higher." },
    { template_id: 5, title: "Cancel on a friend", business_name: "my friend Maya", task: "Tell her I can't make it." }, { template_id: 6, title: "Practice a sales pitch", business_name: "a local café", task: "Offer a tasting." }],
};

/** Answers every request to Supabase from the data above. Functions can be answered per test. */
export async function pretend(page: Page, functions: Record<string, (body: Record<string, unknown>) => unknown> = {}, data: Record<string, unknown[]> = {}) {
  let chats = (data.chats ?? tables.chats) as { chat_id: string; pinned?: boolean }[]; // They can be renamed, pinned and deleted.
  await page.route("http://127.0.0.1:54999/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const [, kind, , name] = url.pathname.split("/");
    if (kind === "functions") {
      const answer = functions[name]?.(request.postDataJSON() ?? {});
      return route.fulfill({ status: answer ? 200 : 502, headers, json: answer ?? { error: "Not in this test." } });
    }
    if (kind === "auth") return route.fulfill({ headers, json: user });
    const id = url.searchParams.get("call_id")?.replace("eq.", "");
    const chat = url.searchParams.get("chat_id")?.replace("eq.", "");
    if (name === "chats" && request.method() === "PATCH") chats = chats.map((item) => (item.chat_id === chat ? { ...item, ...request.postDataJSON() } : item));
    if (name === "chats" && request.method() === "DELETE") { chats = chats.filter((item) => item.chat_id !== chat); return route.fulfill({ status: 204, headers }); }
    const rows = name === "calls" ? ((data.calls as Call[]) ?? calls).filter((call) => !id || call.call_id === id)
      : name === "chats" ? chats.filter((item) => !chat || item.chat_id === chat).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
      : name === "messages" && chat === "c2" ? [{ message_id: 1, sender: "relay", body: "When would you like to meet them?", call_id: null }]
      : data[name] ?? tables[name] ?? [];
    const one = request.headers().accept?.includes("pgrst.object");
    return route.fulfill({ headers, json: one ? rows[0] : rows });
  });
}

export async function signIn(page: Page) {
  const expires = Math.floor(Date.now() / 1000) + 36_000;
  const session = { access_token: "pretend", refresh_token: "pretend", token_type: "bearer", expires_in: 36_000, expires_at: expires, user };
  await page.addInitScript((saved) => localStorage.setItem("sb-127-auth-token", saved), JSON.stringify(session));
}
