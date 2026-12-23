import { expect, test } from "vitest";
import { calendarFile, eventDay } from "../lib/calendar";

test("the calendar file has the time that was said, and long or odd words don't break it", () => {
  const event = { title: "Dinner; table for 4, at Café Luna", start: "2026-12-31T23:30" };
  const file = calendarFile(event, "c1", `Booked.\nEND:VEVENT ${"שלום ".repeat(40)}`, new Date("2026-12-23T08:00:00Z"));
  const lines = file.split("\r\n");
  expect(lines).toContain("DTSTART:20261231T233000");
  expect(lines).toContain("DTEND:20270101T003000");
  expect(lines).toContain("DTSTAMP:20261223T080000Z");
  expect(lines).toContain("SUMMARY:Dinner\\; table for 4\\, at Café Luna");
  expect(lines.filter((line) => line === "END:VEVENT")).toHaveLength(1);
  for (const line of lines) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  expect(eventDay(event)).toContain("Thursday, December 31");
});
