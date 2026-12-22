export type Line = { speaker: "Relay" | "Business"; words: string };

/** Splits a saved transcript into lines, and says who is talking in each one. */
export function readTranscript(text: string): Line[] {
  return text.split("\n").filter((line) => line.trim()).map((line) => {
    const [, speaker, words] = line.match(/^(Relay|AI|Assistant|Business|User|Customer):\s*(.*)$/) ?? [null, "", line];
    return { speaker: ["Relay", "AI", "Assistant"].includes(speaker ?? "") ? "Relay" : "Business", words };
  });
}

type VoiceInfo = { name: string; lang: string; localService: boolean };

// Clear voices on Windows, Mac, iPhone and Chrome. Macs also list joke voices, so the first one isn't always usable.
const GOOD = {
  Relay: /Zira|Samantha|Aria|Jenny|Google US English/,
  Business: /David|Daniel|Alex|Mark|Guy|Google UK English Male/,
};

/** Picks two different English voices. Voices on the device come first, so the words stay on it when possible. */
export function pickVoices<T extends VoiceInfo>(voices: T[]): { Relay?: T; Business?: T } {
  const english = voices.filter((voice) => /^en\b/i.test(voice.lang));
  const local = english.filter((voice) => voice.localService);
  const choices = local.length ? local : english;
  const relay = choices.find((voice) => GOOD.Relay.test(voice.name)) ?? choices[0];
  const others = choices.filter((voice) => voice !== relay);
  return { Relay: relay, Business: others.find((voice) => GOOD.Business.test(voice.name)) ?? others[0] ?? relay };
}
