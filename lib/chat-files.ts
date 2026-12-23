// The text files of a chat: all its messages, or what came out of it.
import { readable } from "./phone-number";
import type { Brief, Call } from "@/lib/types";

export type ChatCall = Pick<Call, "call_id" | "business_name" | "phone_number" | "task" | "status" | "mode" | "outcome" | "scheduled_at" | "summary" | "details" | "next_steps" | "error">;
export type ChatLine = { sender: "user" | "relay"; body: string; calls: ChatCall | null };

const day = (time: string) => new Date(time).toLocaleDateString("en-US", { dateStyle: "long" });
const who = (call: ChatCall) => `${call.business_name}${call.phone_number ? `, ${readable(call.phone_number)}` : ""}`;
const list = (title: string, items: string[]) => (items.length ? [title, ...items.map((item) => `- ${item}`)] : []);

function progress(call: ChatCall) {
  if (call.status === "planned") return call.scheduled_at ? `Set for ${new Date(call.scheduled_at).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" })}` : "Not called yet";
  if (call.status === "calling") return "On the call now";
  if (call.status === "failed") return `Didn't go through. ${call.error ?? ""}`.trim();
  return call.mode === "practice" ? "Practice call. Nothing was really booked or changed." : `Finished${call.outcome ? `, ${call.outcome}` : ""}`;
}

export function chatFile(chat: { title: string; created_at: string }, lines: ChatLine[]) {
  return [
    chat.title, `A chat with Relay, started ${day(chat.created_at)}`,
    ...lines.map(({ sender, body, calls }) => `\n${sender === "user" ? "You" : "Relay"}: ${body}${calls ? `\n[Plan: ${who(calls)}. ${calls.task} ${progress(calls)}]` : ""}`),
  ].join("\n") + "\n";
}

export function summaryFile(chat: { title: string; created_at: string; brief: Brief | null }, lines: ChatLine[]) {
  const all = [...new Map(lines.flatMap(({ calls }) => (calls ? [[calls.call_id, calls] as const] : []))).values()];
  // A plan that never became a call was replaced by the next one.
  const calls = all.filter((call, index) => call.status !== "planned" || call.scheduled_at || index === all.length - 1);
  const known = ([["Who to call", chat.brief?.who], ["Goal", chat.brief?.goal], ["Backup plan", chat.brief?.backup], ["Don't say or agree to", chat.brief?.limits]] as const)
    .flatMap(([name, value]) => (value ? [`${name}: ${value}`] : []));
  const asked = lines.find(({ sender }) => sender === "user")?.body;
  return [
    chat.title, `Summary of a chat with Relay, started ${day(chat.created_at)}`,
    ...(calls.length ? calls.flatMap((call) => [
      "", `Call: ${who(call)}`, `What you wanted: ${call.task}`, `Status: ${progress(call)}`,
      ...(call.summary ? [`What happened: ${call.summary}`] : []), ...list("Details:", call.details), ...list("What's left for you:", call.next_steps),
    ]) : ["", "No call is planned yet.", ...(known.length ? known : asked ? [`You asked: ${asked}`] : [])]),
  ].join("\n") + "\n";
}

export const fileName = (title: string, kind: "chat" | "summary") =>
  `relay-${kind}-${title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 50) || "untitled"}.txt`;
