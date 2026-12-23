import { expect, test } from "vitest";
import { type ChatCall, chatFile, type ChatLine, fileName, summaryFile } from "../lib/chat-files";

const chat = { title: "Dinner on Friday", created_at: "2026-12-22T17:00:00Z", brief: null };
const plan: ChatCall = {
  call_id: "a", business_name: "Luna Trattoria", phone_number: "+13105550123", task: "Book a table for 4.", status: "planned", mode: null, outcome: null,
  scheduled_at: null, summary: null, details: [], next_steps: [], error: null,
};
const done: ChatCall = { ...plan, call_id: "b", status: "completed", mode: "real", outcome: "done", summary: "Relay booked a table at 7:30pm.", details: ["4 people"], next_steps: ["Tell your group."] };
const lines = (...calls: ChatCall[]): ChatLine[] => [
  { sender: "user", body: "Book dinner.", calls: null }, ...calls.map((call) => ({ sender: "relay" as const, body: "Check the plan.", calls: call })),
];

test("the chat file has every message, and the plan where it came up", () => {
  expect(chatFile(chat, lines(plan))).toBe(`Dinner on Friday
A chat with Relay, started December 22, 2026

You: Book dinner.

Relay: Check the plan.
[Plan: Luna Trattoria, (310) 555-0123. Book a table for 4. Not called yet]
`);
});

test("the summary has what happened, and leaves out plans that were replaced", () => {
  expect(summaryFile(chat, lines(plan, done, done))).toBe(`Dinner on Friday
Summary of a chat with Relay, started December 22, 2026

Call: Luna Trattoria, (310) 555-0123
What you wanted: Book a table for 4.
Status: Finished, done
What happened: Relay booked a table at 7:30pm.
Details:
- 4 people
What's left for you:
- Tell your group.
`);
  expect(summaryFile(chat, lines(done, plan))).toContain("Not called yet"); // The newest plan stays.
  expect(summaryFile(chat, lines({ ...done, mode: "practice" }))).toContain("Nothing was really booked");
  expect(summaryFile(chat, lines({ ...plan, status: "failed", error: "Nobody answered." }))).toContain("Didn't go through. Nobody answered.");
});

test("without a call, the summary says what Relay understood, or at least what was asked", () => {
  const brief = { purpose: "service", who: "My internet company", goal: "Ask about the bill", backup: "", limits: "", state: "", suggestions: [] };
  expect(summaryFile({ ...chat, brief }, lines())).toContain("No call is planned yet.\nWho to call: My internet company\nGoal: Ask about the bill\n");
  expect(summaryFile(chat, lines())).toContain("You asked: Book dinner.");
});

test("a file's name is safe in every language", () => {
  expect(fileName("Dinner: Café / Friday?", "chat")).toBe("relay-chat-dinner-café-friday.txt");
  expect(fileName("שלום", "summary")).toBe("relay-summary-שלום.txt");
  expect(fileName("???", "chat")).toBe("relay-chat-untitled.txt");
});
