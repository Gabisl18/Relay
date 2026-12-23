"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Icon } from "@/components/Icon";
import { Notice } from "@/components/Notice";
import { canRecord, record, type Recording } from "@/lib/record";
import { IN_APP } from "@/lib/store-app";
import { callFunction, messageOf } from "@/lib/supabase";

/** A copy of the user's own voice. Being tested, so the server says who can use it. It isn't in the phone apps yet. */
export function OwnVoice({ choice, onStart }: { choice: React.ReactNode; onStart: () => void }) {
  const { refreshProfile } = useAccount();
  const [state, setState] = useState<{ open: boolean; made: boolean; needsKey?: boolean } | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [text, setText] = useState<string[] | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const recorder = useRef<Recording | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const gone = useRef(false);

  useEffect(() => {
    gone.current = false;
    if (!IN_APP) callFunction<{ open: boolean; made: boolean }>("own-voice", { action: "status" }).then(setState, () => {}); // Then the other voices are still there.
    return () => { gone.current = true; recorder.current?.cancel(); player.current?.pause(); };
  }, []);

  if (!state) return null;
  if (!state.open && !state.made) {
    return (
      <section aria-label="Your own voice" className="max-w-2xl rounded-xl border border-line p-5">
        <h2>Your own voice</h2>
        <p className="mt-1 text-soft">Record yourself for about a minute, and Relay can call in a copy of your voice. Every call still starts by saying it&apos;s an AI, and that the voice is a copy.</p>
        <p className="mt-3 font-medium">{state.needsKey ? "Almost ready. It needs an ElevenLabs key: save it in Supabase, under Edge Functions, Secrets, as ELEVENLABS_API_KEY. Then you can record here." : "Coming soon."}</p>
      </section>
    );
  }

  /** Runs one step, shows what is happening, and says what went wrong. */
  async function step(words: string, work: () => Promise<void>) {
    setError(null);
    setBusy(words);
    try { await work(); } catch (problem) { setError(messageOf(problem)); }
    setBusy("");
  }

  const start = () => step("Getting your text…", async () => {
    player.current?.pause();
    setPlaying(false);
    onStart();
    if (!canRecord()) throw new Error("This browser can't record. Try Chrome, Edge or Safari.");
    setText((await callFunction<{ text: string[] }>("own-voice", { action: "start", agreed: true })).text);
  });

  const speak = () => step("Waiting for the microphone…", async () => {
    const started = await record(() => void finish());
    if (gone.current) return started.cancel();
    recorder.current = started;
    setRecording(true);
  });

  const finish = () => step("Making your voice. This can take a minute…", async () => {
    const mine = recorder.current;
    recorder.current = null;
    setRecording(false);
    if (!mine) return;
    setText(null); // The five words work once, so another try starts with new ones.
    await callFunction("own-voice", { action: "make", ...await mine.stop() });
    setState({ open: true, made: true });
  });

  function cancel() {
    recorder.current?.cancel();
    recorder.current = null;
    setRecording(false);
    setText(null);
  }

  const hear = () => step("Getting the sample…", async () => {
    player.current?.pause();
    if (playing) return setPlaying(false);
    const { audio } = await callFunction<{ audio: string }>("own-voice", { action: "hear" });
    if (gone.current) return;
    const sound = (player.current = new Audio(`data:audio/mpeg;base64,${audio}`));
    sound.onended = () => setPlaying(false);
    await sound.play();
    setPlaying(true);
  });

  const remove = () => {
    if (!window.confirm("Delete the copy of your voice, here and at ElevenLabs? This can't be undone.")) return;
    void step("Deleting…", async () => {
      player.current?.pause();
      setPlaying(false);
      await callFunction("own-voice", { action: "delete" });
      setState({ ...state, made: false });
      await refreshProfile();
    });
  };

  return (
    <section aria-label="Your own voice" className="max-w-2xl space-y-4 rounded-xl border border-line p-5">
      <div>
        <h2>Your own voice</h2>
        <p className="mt-1 text-soft">Relay can call in a copy of your voice. Every call still starts by saying it&apos;s an AI, and that the voice is a copy. This is a test for approved accounts.</p>
      </div>
      {error && <Notice>{error}</Notice>}
      <p role="status" className={busy ? "text-soft" : "sr-only"}>{busy}</p>

      {text ? (
        <>
          <p>{recording ? "Relay is recording. Read this aloud, the way you talk on the phone:" : "You'll read this aloud, the way you talk on the phone. Find a quiet place, then start."}</p>
          <div className="space-y-3 rounded-lg bg-wash px-4 py-3 text-lg">{text.map((part) => <p key={part}>{part}</p>)}</div>
          <div className="flex flex-wrap gap-3">
            {recording
              ? <button className="btn gap-2" onClick={() => void finish()}><Icon name="stop" />I&apos;m done reading</button>
              : <button className="btn gap-2" disabled={!!busy} onClick={() => void speak()}><Icon name="mic" />Start recording</button>}
            <button className="btn-plain" onClick={cancel}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          {state.made && (
            <div className="flex flex-wrap items-center gap-3">
              {state.open && <button className="btn-plain gap-2" disabled={!!busy} onClick={() => void hear()}>{!playing && <Icon name="play" />}{playing ? "Stop" : "Hear your voice"}</button>}
              {state.open && choice}
              <button className="btn-plain" disabled={!!busy} onClick={remove}>Delete my voice</button>
            </div>
          )}
          {state.open && (
            <>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 size-5 shrink-0 accent-leaf" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
                <span>I&apos;m 18 or older, I don&apos;t live in Illinois, and I&apos;ll record only my own voice. Relay may send the recording to ElevenLabs, which makes and keeps the copy until I delete it, as the <Link href="/privacy" className="text-leaf underline">privacy page</Link> says.</span>
              </label>
              <button className={state.made ? "btn-plain" : "btn"} disabled={!agreed || !!busy} onClick={() => void start()}>{state.made ? "Record it again" : "Record my voice"}</button>
            </>
          )}
        </>
      )}
    </section>
  );
}
