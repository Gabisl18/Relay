import { expect, test } from "vitest";
import { badHour } from "../supabase/functions/_shared/calling-rules";
import { AREA_CODES } from "../supabase/functions/_shared/area-codes";
import { isDue, readTime } from "../supabase/functions/_shared/schedule";

const now = Date.parse("2026-12-23T12:00:00Z");
const after = (minutes: number) => new Date(now + minutes * 60_000).toISOString();

test("a time must be real, soon enough and not in the past", () => {
  expect(readTime(after(5), now)).toBe(after(5));
  for (const bad of [after(0), after(-60), after(60 * 24 * 31), "tomorrow", "2026-13-45T10:00:00Z", 5, null]) expect(() => readTime(bad, now), String(bad)).toThrow("Choose a");
});

test("the app can start a call only around its time", () => {
  expect([-10, -0.5, 0, 29, 31].map((late) => isDue(after(-late), now))).toEqual([false, true, true, true, false]);
  expect(isDue(null, now)).toBe(false);
});

test("a bad hour is judged where the number is from", () => {
  const nine = new Date("2026-12-23T14:00:00Z"); // 9 AM in New York, 6 AM in Los Angeles.
  const hour = (phone_number: string | null, stated_state?: string) => badHour({ phone_number, stated_state }, nine);
  expect(hour("+12125550123")).toBeNull();
  expect(hour("+13105550123")).toBe("6:00 AM");
  expect(hour("+12125550123", "CA")).toBe("6:00 AM");
  expect(hour("+18005550123")).toBeNull();
  expect(hour(null)).toBeNull();
  const night = new Date("2026-12-23T08:00:00Z"); // The middle of the night in every state.
  for (const [state, codes] of Object.entries(AREA_CODES)) {
    if (!["HI", "AK", "GU", "AS", "CNMI", "MP"].includes(state)) expect(badHour({ phone_number: `+1${codes.slice(0, 3)}5550123` }, night), state).not.toBeNull();
  }
});
