// Builds the PDF report of a call.
import { PDFDocument, StandardFonts } from "npm:pdf-lib@1.17.1";

export type ReportCall = {
  business_name: string;
  task: string;
  mode: string | null;
  outcome: string;
  summary: string;
  details: string[];
  next_steps: string[];
  transcript: string;
};

// The built-in PDF fonts only have Western European letters.
function printable(value: string): string {
  return value
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/\t/g, " ")
    .replace(/[^\n\x20-\x7e\xa1-\xff]/g, "?");
}

export async function buildReport(call: ReportCall, date: Date): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [width, height, margin] = [612, 792, 56];
  let page = pdf.addPage([width, height]);
  let y = height - margin;

  function write(value: string, size = 11, font = regular) {
    for (const paragraph of printable(value).split("\n")) {
      let line = "";
      const flush = () => {
        if (y < margin) {
          page = pdf.addPage([width, height]);
          y = height - margin;
        }
        page.drawText(line, { x: margin, y, size, font });
        y -= size * 1.45;
        line = "";
      };
      for (let word of paragraph.split(" ")) {
        // Break a word that is wider than the page.
        while (font.widthOfTextAtSize(word, size) > width - 2 * margin) {
          if (line) flush();
          line = word.slice(0, 60);
          word = word.slice(60);
          flush();
        }
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) > width - 2 * margin) {
          flush();
          line = word;
        } else line = next;
      }
      flush();
    }
  }
  function section(title: string, body: string) {
    y -= 10;
    write(title, 13, bold);
    write(body);
  }

  write(`Relay call report: ${call.business_name}`, 18, bold);
  write(`${date.toISOString().slice(0, 10)}   Outcome: ${call.outcome}`);
  if (call.mode === "practice") write("PRACTICE CALL: nobody was called and nothing was booked.", 11, bold);
  section("Task", call.task);
  section("What happened", call.summary);
  if (call.details.length) section("Details", call.details.map((item) => `- ${item}`).join("\n"));
  if (call.next_steps.length) section("Next steps", call.next_steps.map((item) => `- ${item}`).join("\n"));
  section("Transcript", call.transcript.replace(/^Business: /gm, "Other person: "));
  return await pdf.save();
}
