// What Relay may do on a call, decided from its purpose and the state it probably goes to.
// Plain code, not AI, so every rule can be tested. This is a careful guess, not legal advice.
// Sources, read on 2026-12-22:
// - Recording: https://recordinglaw.com/united-states-recording-laws/ and
//   https://ktslaw.com/en/Blog/GlobalPrivacy-and-CybersecurityLaw/2024/7/Wiretap-Laws-in-the-United-States
// - AI voices and sales calls: https://www.law.cornell.edu/cfr/text/47/64.1200
import { numberFromUser } from "./rules.ts";
import { AREA_CODES } from "./area-codes.ts";

export const PURPOSES = {
  personal: "Personal message",
  appointment: "Appointment or booking",
  service: "Customer service",
  sales: "Sales or advertising",
  survey: "Survey, political or fundraising",
  debt: "Debt collection",
  other: "Something else",
};
export type Purpose = keyof typeof PURPOSES;
export const readPurpose = (value: unknown): Purpose =>
  typeof value === "string" && Object.hasOwn(PURPOSES, value) ? (value as Purpose) : "other";

/** What the chat asks for each kind of call, so Relay can finish it without the user. */
export const QUESTIONS: Record<Purpose, string> = {
  personal: "how they know the person, what to say and what not to mention, and whether the person is OK with a call from an AI",
  appointment: "who it is for, which days and times work, and whether they have been there before",
  service: "what is wrong, the name on the account, the result they want and what they would settle for",
  sales: "what they offer, who it is for and what the next step should be",
  survey: "what to ask, and for which group or cause",
  debt: "what is owed, since when, and which ways to pay they accept",
  other: "what a good result looks like",
};

// These need written consent or follow special laws, and Relay can't check either one.
const NO_REAL_CALLS: Purpose[] = ["sales", "survey", "debt"];

// States where everyone on a phone call may have to agree before it is recorded. The sources
// disagree about Michigan and Oregon, so Relay follows the stricter reading for both.
const EVERYONE_AGREES = ["CA", "CT", "DE", "FL", "IL", "MD", "MA", "MI", "MT", "NV", "NH", "OR", "PA", "WA"];

const names = new Intl.DisplayNames(["en"], { type: "region" });
const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "Washington, DC", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
  MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
  SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", CNMI: "Northern Mariana Islands",
};

// One city in each time zone of a state. States with only one zone in them are in the first four lists.
const ZONES: [string, string][] = [
  ["America/New_York", "CT DE DC GA ME MD MA NH NJ NY NC OH PA RI SC VT VA WV FL IN KY MI TN"],
  ["America/Chicago", "AL AR IL IA LA MN MS MO OK WI FL IN KY KS MI NE ND SD TN TX"],
  ["America/Denver", "CO MT NM UT WY ID KS NE ND OR SD TX"],
  ["America/Los_Angeles", "CA NV WA ID OR"],
  ["America/Phoenix", "AZ"], ["America/Anchorage", "AK"], ["Pacific/Honolulu", "HI"], ["America/Puerto_Rico", "PR VI"],
];

/** The time there when it's a bad hour to call: before 8 AM or from 9 PM, anywhere in the state. Null when it's fine or unknown. */
export function badHour(call: { phone_number: string | null; stated_state?: string | null }, at: Date): string | null {
  const area = call.phone_number?.match(/^\+1(\d{3})\d{7}$/)?.[1];
  const state = readState(call.stated_state) ?? Object.keys(AREA_CODES).find((name) => area && AREA_CODES[name].split(" ").includes(area));
  for (const [zone, states] of ZONES) {
    if (!state || !states.split(" ").includes(state)) continue;
    const hour = Number(at.toLocaleString("en-US", { timeZone: zone, hour: "numeric", hourCycle: "h23" }));
    if (hour < 8 || hour >= 21) return at.toLocaleTimeString("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" });
  }
  return null;
}

const TOLL_FREE = ["800", "833", "844", "855", "866", "877", "888"];

/** A normal US number, including toll-free ones. Leaves out other countries and paid lines (900 and 976), which can cost a lot. */
export function isUsNumber(number: string): boolean {
  const [, area, exchange] = number.match(/^\+1(\d{3})([2-9]\d{2})\d{4}$/) ?? [];
  return !!area && exchange !== "976" && (TOLL_FREE.includes(area) || Object.values(AREA_CODES).some((codes) => codes.split(" ").includes(area)));
}

const NOT_A_PHONE = /\b(account|reference|confirmation|policy|order|case|member|ticket|invoice|id|zip|code)\b[^\d]*$/i;

/** Looks for a phone number in one message. "wrong" means it looks like one, but can't be right, such as one with a digit missing. */
export function phoneIn(message: string): { number: string } | { wrong: number } | null {
  let wrong: number | null = null;
  const words = message.replace(/\b\d{1,4}([/-])\d{1,2}\1\d{1,4}\b/g, " "); // Dates aren't phone numbers.
  for (const match of words.matchAll(/\+?\(?\d[\d\s().-]{5,}\d/g)) {
    const digits = match[0].replace(/\D/g, "");
    if (digits.length > 15 || NOT_A_PHONE.test(words.slice(0, match.index).slice(-40))) continue;
    if (match[0].startsWith("+") && !digits.startsWith("1")) return { number: `+${digits}` };
    const number = `+${digits.length === 10 ? "1" : ""}${digits}`;
    if (isUsNumber(number)) return { number };
    wrong ??= digits.length;
  }
  return wrong ? { wrong } : null;
}

/** The number to call: the AI's reading if the user really typed it and it can exist, or else the last good one they typed. */
export function phoneFromChat(found: string, userMessages: string[]): string | null {
  const read = numberFromUser(found, userMessages);
  if (read && (!read.startsWith("+1") || isUsNumber(read))) return read;
  for (const message of [...userMessages].reverse()) {
    const typed = phoneIn(message);
    if (typed && "number" in typed) return typed.number;
  }
  return null;
}

export type Rules = {
  purpose: string;
  /** The likely state, or null when the number doesn't show one. People keep their number when they move. */
  state: string | null;
  areaCode: string | null;
  /** Relay must hear a yes before it saves anything the other person says. */
  askFirst: boolean;
  realCall: boolean;
  /** The user must confirm that the person agreed to a call from an AI. US rules generally require that for cell phones. */
  needsYes: boolean;
};

/** Reads "CA" or "California". Anything else is unknown. */
export function readState(value: unknown): string | null {
  const words = typeof value === "string" ? value.trim().toLowerCase() : "";
  return Object.keys(STATES).find((code) => code.length === 2 && (code.toLowerCase() === words || STATES[code].toLowerCase() === words)) ?? null;
}

/** The AI names the purpose twice, in the chat and in the plan. The one with the stricter rules counts. */
export function stricterPurpose(chat: Purpose, plan: Purpose): Purpose {
  if (NO_REAL_CALLS.includes(chat) || NO_REAL_CALLS.includes(plan)) return NO_REAL_CALLS.includes(plan) ? plan : chat;
  return chat === "personal" ? chat : plan;
}

export function rulesFor(call: { phone_number: string | null; purpose: string; stated_state?: string | null }): Rules {
  const areaCode = call.phone_number?.match(/^\+1(\d{3})\d{7}$/)?.[1] ?? null;
  const code = areaCode && Object.keys(AREA_CODES).find((state) => AREA_CODES[state].split(" ").includes(areaCode));
  const purpose = readPurpose(call.purpose);
  const stated = readState(call.stated_state);
  const state = stated ?? code;
  return {
    purpose: PURPOSES[purpose],
    state: state ? STATES[state] ?? names.of(state) ?? null : null,
    areaCode: code && !stated ? areaCode : null,
    // What the user said in the chat can add a reason to ask first, but never takes one away.
    askFirst: !code || EVERYONE_AGREES.includes(code) || (!!stated && EVERYONE_AGREES.includes(stated)),
    realCall: !NO_REAL_CALLS.includes(purpose),
    needsYes: purpose === "personal" || purpose === "other",
  };
}
