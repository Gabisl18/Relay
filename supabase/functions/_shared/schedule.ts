// When a scheduled call may start.
import { UserError } from "./rules.ts";

const MINUTE = 60_000;
export const LATEST_START = 30 * MINUTE; // After that, nobody expects the call anymore. claim_due_calls uses the same time.
export const MAX_SCHEDULED = 10;

/** Reads the time the user chose. The browser is never trusted. */
export function readTime(value: unknown, now = Date.now()): string {
  const time = typeof value === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value) ? Date.parse(value) : NaN;
  if (Number.isNaN(time)) throw new UserError("Choose a day and a time.");
  if (time < now + MINUTE) throw new UserError("Choose a time that is at least a minute from now.");
  if (time > now + 30 * 24 * 60 * MINUTE) throw new UserError("Choose a time in the next 30 days.");
  return new Date(time).toISOString();
}

/** The app's alarm can ring a few seconds early. */
export function isDue(scheduledAt: string | null, now = Date.now()): boolean {
  const time = scheduledAt ? Date.parse(scheduledAt) : NaN;
  return now >= time - MINUTE && now <= time + LATEST_START;
}
