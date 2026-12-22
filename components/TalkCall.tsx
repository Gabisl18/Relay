"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Notice } from "@/components/Notice";
import { Bubble } from "@/components/Transcript";
import { canListen, canSpeak, listen, speakLine, stopSpeaking } from "@/lib/speech";
import { callFunction, messageOf } from "@/lib/supabase";
import { readTranscript } from "@/lib/transcript";

type Phase = "waiting" | "speaking" | "listening" | "thinking" | "ending";
const STATUS: Record<Phase, string> = {
  waiting: "It's your turn. You're the business.",
  speaking: "Relay is talking…",
  listening: "Relay is listening. Answer as the business.",
  thinking: "Relay is thinking…",
  ending: "The call ended. Relay is writing the summary…",
};

// Calls started since the page was loaded. A browser speaks only after a click, so a reloaded page waits for one.
const justStarted = new Set<string>();

export async function startTalking(callId: string) {
  if (canSpeak()) window.speechSynthesis.getVoices(); // Some browsers load their voices only after the first request.
  await callFunction("talk", { callId, action: "start" });
  justStarted.add(callId);
}

/** A practice call with the user playing the business, out loud or by typing. */
export function TalkCall({ callId, saved, onEnded }: { callId: string; saved: string; onEnded: () => Promise<unknown> }) {
  const [transcript, setTranscript] = useState(saved);
  const [phase, setPhase] = useState<Phase>("waiting");
  const [draft, setDraft] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [mic, setMic] = useState(false);
  const step = useRef(0); // Answers from an older step are ignored.
  const stopListening = useRef<(() => void) | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => readTranscript(transcript), [transcript]);

  /** Stops the voice and the microphone, and starts a new step. */
  function next() {
    stopListening.current?.();
    stopListening.current = null;
    stopSpeaking();
    return ++step.current;
  }

  function hear() {
    const mine = next();
    setHint(null);
    if (!canListen()) return setPhase("waiting");
    try {
      stopListening.current = listen({
        onWords: setDraft,
        onEnd: (words, problem) => {
          if (mine !== step.current) return;
          stopListening.current = null;
          if (words) return void answer(words);
          setHint(problem);
          setPhase("waiting");
        },
      });
      setPhase("listening");
    } catch {
      setPhase("waiting");
    }
  }

  function talk(text: string, finished: boolean) {
    const mine = next();
    const after = () => { if (mine === step.current) finished ? void end() : hear(); };
    const last = readTranscript(text).at(-1);
    if (!last || !canSpeak()) return after();
    setPhase("speaking");
    speakLine(last, after, after);
  }

  async function answer(words: string) {
    if (!words.trim()) return;
    const mine = next();
    setPhase("thinking");
    setHint(null);
    setError(null);
    setDraft(words);
    try {
      const reply = await callFunction<{ transcript: string; finished: boolean }>("talk", { callId, action: "say", words });
      if (mine !== step.current) return;
      setTranscript(reply.transcript);
      setDraft("");
      setOver(reply.finished);
      talk(reply.transcript, reply.finished);
    } catch (problem) {
      if (mine !== step.current) return;
      setError(messageOf(problem));
      setPhase("waiting");
    }
  }

  async function end() {
    const mine = next();
    setPhase("ending");
    setError(null);
    try {
      await callFunction("talk", { callId, action: "end" });
      await onEnded();
    } catch (problem) {
      if (mine !== step.current) return;
      setError(messageOf(problem));
      setPhase("waiting");
    }
  }

  useEffect(() => {
    setMic(canListen());
    if (justStarted.has(callId)) talk(saved, false);
    return () => { next(); };
    // Runs once, when the call opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [lines.length, phase]);

  const busy = phase === "thinking" || phase === "ending";
  return (
    <section className="space-y-4">
      <div className="space-y-3" role="log" aria-label="Practice call">
        {lines.map((line, index) => <Bubble key={index} line={line} active={phase === "speaking" && index === lines.length - 1} />)}
      </div>
      <div ref={bottom} className="space-y-3 rounded-2xl bg-wash p-4">
        <p role="status" className="font-medium">{over && phase === "waiting" ? "The call is over. Choose End call to get the summary." : STATUS[phase]}</p>
        {hint && <p className="text-sm text-soft">{hint}</p>}
        {error && <Notice>{error}</Notice>}
        {!over && phase !== "ending" && (
          <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void answer(draft); }}>
            <input aria-label="What the business says" className="field !mt-0 flex-1" maxLength={1000} value={draft} disabled={busy}
              placeholder={mic ? "Speak, or type here" : "Type what the business says"}
              onChange={(event) => { if (phase !== "waiting") { next(); setPhase("waiting"); } setDraft(event.target.value); }} />
            <button className="btn" disabled={busy || !draft.trim()}>Say it</button>
          </form>
        )}
        <div className="flex flex-wrap gap-3">
          {!over && mic && phase === "waiting" && <button className="btn-plain" onClick={hear}>Speak</button>}
          {!over && phase === "speaking" && <button className="btn-plain" onClick={hear}>Skip to my turn</button>}
          {phase !== "ending" && <button className="btn-plain" disabled={busy} onClick={() => void end()}>End call</button>}
        </div>
      </div>
    </section>
  );
}
