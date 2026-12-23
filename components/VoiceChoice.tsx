"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Icon } from "@/components/Icon";
import { Notice } from "@/components/Notice";
import { OwnVoice } from "@/components/OwnVoice";
import { loadHumanVoice, setHumanVoice } from "@/lib/human-voice";
import { callFunction, messageOf } from "@/lib/supabase";
import { OWN_VOICE, VOICE_FILES, VOICES } from "@/lib/voices";

/** One choice for the website and the phone app. */
export function VoiceChoice() {
  const { profile, refreshProfile } = useAccount();
  const [playing, setPlaying] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => player.current?.pause(), []);

  function hear(name: string, sample: string) {
    player.current?.pause();
    if (playing === name) return setPlaying(null);
    setError(null);
    const sound = (player.current = new Audio(`${VOICE_FILES}/${sample}`));
    const mine = (then: () => void) => () => { if (player.current === sound) then(); };
    sound.onended = mine(() => setPlaying(null));
    sound.onerror = mine(() => { setPlaying(null); setError("That voice didn't play. Check your internet, and try again."); });
    setPlaying(name);
    void sound.play().catch(() => {});
  }

  async function choose(name: string | null) {
    player.current?.pause();
    setPlaying(null);
    setError(null);
    setNote("");
    setSaving(name ?? "usual");
    try {
      await callFunction("choose-voice", { voice: name });
      await refreshProfile();
      if (name === OWN_VOICE) {
        setNote("Saved. Relay uses the copy of your voice on practice calls and on calls from its own number.");
      } else if (name) {
        setHumanVoice(name);
        setNote(`Saved. Getting ${name} ready on this device…`);
        await loadHumanVoice((percent) => setNote(`Saved. Getting ${name} ready on this device: ${percent}%`));
        setNote(`${name} is ready. You'll hear it on your next practice call.`);
      } else {
        setNote("Saved. Relay uses its usual voice.");
      }
    } catch (problem) {
      setNote("");
      setError(messageOf(problem));
    }
    setSaving(null);
  }

  const current = profile?.voice ?? null;
  const Choice = ({ name, label }: { name: string | null; label: string }) => current === name
    ? <span className="text-sm font-medium text-leaf">Relay&apos;s voice now</span>
    : <button className="btn-plain" disabled={saving !== null} aria-label={label} onClick={() => void choose(name)}>Use this voice</button>;

  return (
    <div className="space-y-6">
      <div>
        <h1>Relay&apos;s voice</h1>
        <p className="mt-2 max-w-2xl text-soft">
          Choose how Relay sounds on practice calls and in the phone app. The voice is made on your own device, so the first time it downloads about 65 MB.
          Relay always says it&apos;s an AI, in any voice.
        </p>
      </div>
      {error && <Notice>{error}</Notice>}
      <p role="status" className={note ? "rounded-lg bg-wash px-4 py-3" : "sr-only"}>{note}</p>
      <OwnVoice choice={<Choice name={OWN_VOICE} label="Use this voice: your own" />} onStart={() => { player.current?.pause(); setPlaying(null); setNote(""); }} />
      {[true, false].map((woman) => (
        <section key={String(woman)}>
          <h2>{woman ? "Female voices" : "Male voices"}</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {VOICES.filter((voice) => voice.woman === woman).map(({ name, sample }) => (
              <li key={name} className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${current === name ? "border-leaf bg-wash" : "border-line"}`}>
                <span className="font-medium">{name}</span>
                <span className="flex flex-wrap items-center gap-3">
                  <button className="btn-plain gap-2" aria-label={playing === name ? `Stop ${name}` : `Hear ${name}`} onClick={() => hear(name, sample)}>
                    {playing !== name && <Icon name="play" />}{playing === name ? "Stop" : "Hear"}
                  </button>
                  <Choice name={name} label={`Use this voice: ${name}`} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="flex max-w-2xl flex-wrap items-center justify-between gap-3">
        <div><h2>Relay&apos;s usual voice</h2><p className="text-soft">Nothing to download.</p></div>
        <Choice name={null} label="Use this voice: Relay's usual one" />
      </section>
      <p className="max-w-2xl text-sm text-soft">Calls that Relay makes from its own number use the closest Google voice. The samples and voices come from Phonon, on Hugging Face.</p>
    </div>
  );
}
