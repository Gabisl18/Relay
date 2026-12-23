/** A business found on Google, offered on the plan card. */
export type NumberMatch = { name: string; address: string; number: string; maps_url: string };

/** `minutes` don't expire. The plan has this month's, and last month's in `carried`. */
export type Profile = { user_id: string; full_name: string; minutes: number; plans: { minutes: number; carried: number; period_end: string; cancels: boolean; ended: boolean } | null; voice: string | null; agreed_at: string | null };

export type Call = {
  call_id: string;
  business_name: string;
  phone_number: string | null;
  number_source: "typed" | "lookup" | null;
  number_choices: NumberMatch[] | null;
  task: string;
  purpose: string;
  stated_state: string | null;
  status: "planned" | "calling" | "completed" | "failed";
  mode: "practice" | "real" | null;
  minutes: number | null; // What a finished call used. Only calls through Relay's number use any.
  phone_call_id: string | null; // Set only when Twilio made the call.
  scheduled_at: string | null;
  scheduled_way: "phone" | "relay" | null;
  opening_line: string;
  instructions: string;
  outcome: "done" | "partly done" | "not done" | null;
  summary: string | null;
  details: string[];
  next_steps: string[];
  event: { title: string; start: string } | null;
  transcript: string | null;
  error: string | null;
  report_path: string | null;
  created_at: string;
};

export type CallRow = Pick<Call, "call_id" | "business_name" | "task" | "status" | "mode" | "outcome" | "scheduled_at" | "created_at">;
export type Brief = { purpose: string; who: string; goal: string; backup: string; limits: string; state: string; suggestions: string[] };
export type Chat = { chat_id: string; title: string; created_at: string; pinned: boolean };
export type Message = { message_id: number; sender: "user" | "relay"; body: string; call_id: string | null };
export type Template = { template_id: number; title: string; business_name: string; task: string };
export type RelayNumber = { status: "waiting" | "active" | "ended"; phone_number: string | null; ends_at: string | null; refunded: boolean };
