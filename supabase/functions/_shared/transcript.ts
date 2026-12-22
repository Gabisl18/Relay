export type Line = { speaker: "Relay" | "Business"; words: string };

/** Splits a saved transcript into lines, and says who is talking in each one. */
export function readTranscript(text: string): Line[] {
  return text.split("\n").filter((line) => line.trim()).map((line) => {
    const [, speaker, words] = line.match(/^(Relay|AI|Assistant|Business|User|Customer):\s*(.*)$/) ?? [null, "", line];
    return { speaker: ["Relay", "AI", "Assistant"].includes(speaker ?? "") ? "Relay" : "Business", words };
  });
}
