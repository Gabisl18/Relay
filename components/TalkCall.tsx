"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Notice } from "@/components/Notice";
import { Bubble } from "@/components/Transcript";
import { canInterrupt, noticeSpeech, prepareInterrupting } from "@/lib/interrupt";
import { canListen, canSpeak, listen, speakLine, stopSpeaking, wakeVoice } from "@/lib/speech";
import { callFunction, messageOf } from "@/lib/supabase";
import { readTranscript } from "@/lib/transcript";

type Phase = "waiting" | "speaking" | "listening" | "thinking" | "ending";
const STATUS: Record<Phase, string> = {
  waiting: "It's your turn. You're the one who answered.",
  speaking: "Relay is talking…",
  listening: "Relay is listening. Answer as the person being called.",
  thinking: "Relay is thinking…",
  ending: "The call ended. Relay is writing the summary…",
};

// Calls started since the page was loaded. A browser speaks only after a click, so a reloaded page waits for one.
const justStarted = new Set<string>();

export async function startTalking(callId: string) {
  wakeVoice();
  await callFunction("talk", { callId, action: "start" });
  justStarted.add(callId);
}

/** A practice call where the user answers, out loud or by typing. */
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
  const [interrupting, setInterrupting] = useState<"off" | "loading" | "on">("off");
  const mayInterrupt = useRef(false); // The same choice, for steps that started before it changed.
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
    wakeVoice();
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
    const spoken = readTranscript(text);
    const line = spoken.at(-1);
    if (!line || !canSpeak()) return after();
    setPhase("thinking");
    void speakLine({ callId, index: spoken.length - 1, line, onStart: () => {
      setPhase("speaking");
      if (mayInterrupt.current && !finished) stopListening.current = noticeSpeech(() => { if (mine === step.current) hear(); });
    }, onDone: after, onError: after });
  }

  async function chooseInterrupting(wanted: boolean) {
    mayInterrupt.current = false;
    if (!wanted) return setInterrupting("off");
    setInterrupting("loading");
    setHint(null);
    try {
      await prepareInterrupting();
      mayInterrupt.current = true;
      setInterrupting("on");
    } catch {
      setInterrupting("off");
      setHint("Interrupting needs your microphone. Allow it for this site, or use Skip to my turn.");
    }
  }

  async function answer(words: string) {
    if (!words.trim()) return;
    wakeVoice();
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
    <section className="on-dark overflow-hidden rounded-3xl bg-pine-dark text-white">
      <div className="flex items-center gap-4 border-b border-white/15 px-5 py-5 sm:px-7">
        <span className={`wave ${phase === "speaking" || phase === "listening" ? "on" : ""} ${phase === "listening" ? "text-sun" : "text-white"}`} aria-hidden="true"><i /><i /><i /><i /><i /></span>
        <p role="status" className="text-lg font-semibold">{over && phase === "waiting" ? "The call is over. Choose End call to get the summary." : STATUS[phase]}</p>
      </div>
      <div className="min-h-48 space-y-3 px-5 py-6 sm:px-7" role="log" aria-label="Practice call">
        {lines.map((line, index) => <Bubble key={index} dark line={line} active={phase === "speaking" && index === lines.length - 1} />)}
      </div>
      <div ref={bottom} className="space-y-3 border-t border-white/15 px-5 py-5 sm:px-7">
        {hint && <p className="text-sm text-white/85">{hint}</p>}
        {error && <div className="rounded-lg bg-white"><Notice>{error}</Notice></div>}
        {!over && phase !== "ending" && (
          <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void answer(draft); }}>
            <input aria-label="What the other person says" className="field !mt-0 flex-1 text-ink" maxLength={1000} value={draft} disabled={busy}
              placeholder={mic ? "Speak, or type here" : "Type your answer"}
              onChange={(event) => { if (phase !== "waiting") { next(); setPhase("waiting"); } setDraft(event.target.value); }} />
            <button className="btn-white" disabled={busy || !draft.trim()}>Say it</button>
          </form>
        )}
        <div className="flex flex-wrap gap-3">
          {!over && mic && phase === "waiting" && <button className="btn-white gap-2" onClick={hear}><Icon name="mic" />Speak</button>}
          {!over && phase === "speaking" && <button className="btn-dark" onClick={hear}>Skip to my turn</button>}
          {phase !== "ending" && <button className="btn-dark" disabled={busy} onClick={() => void end()}>End call</button>}
        </div>
        {!over && mic && phase !== "ending" && canInterrupt() && (
          <label className="flex w-fit items-center gap-3 text-sm text-white/85">
            <input type="checkbox" className="size-5 accent-white" checked={interrupting !== "off"} disabled={interrupting === "loading"}
              onChange={(event) => void chooseInterrupting(event.target.checked)} />
            {interrupting === "loading" ? "Getting ready…" : "Let me interrupt Relay by talking. Works best with headphones."}
          </label>
        )}
      </div>
    </section>
  );
}
