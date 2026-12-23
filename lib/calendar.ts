// A calendar file for what a call arranged. Every calendar app can open it.
export type CallEvent = { title: string; start: string };

const plain = (words: string) => words.replace(/\s+/g, " ").trim().replace(/[\\;,]/g, "\\$&");
/** Lines longer than 75 bytes go on in the next line, after a space. */
function fold(line: string): string {
  const parts: string[] = [];
  let part = "";
  let size = 0;
  for (const letter of line) {
    const bytes = new TextEncoder().encode(letter).length;
    if (size + bytes > 73) { parts.push(part); part = ""; size = 0; }
    part += letter;
    size += bytes;
  }
  return [...parts, part].join("\r\n ");
}

/** The time has no time zone, so it shows as it was said on the call. */
export function calendarFile(event: CallEvent, id: string, notes: string, now = new Date()): string {
  const start = new Date(`${event.start}:00Z`);
  const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d+/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Relay//Calls//EN", "BEGIN:VEVENT",
    `UID:${id}@relay`, `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start).slice(0, -1)}`, `DTEND:${stamp(new Date(start.getTime() + 3_600_000)).slice(0, -1)}`,
    `SUMMARY:${plain(event.title)}`, `DESCRIPTION:${plain(notes)}`,
    "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
}

export const eventDay = ({ start }: CallEvent) =>
  new Date(`${start}:00Z`).toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
