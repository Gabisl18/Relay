"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Notice } from "@/components/Notice";
import { Bubble } from "@/components/Transcript";
import { canInterrupt, noticeSpeech, prepareInterrupting } from "@/lib/interrupt";
import { canListen, canSpeak, HEARD_NOTHING, listen, prepareLine, speakLine, stopSpeaking, wakeVoice } from "@/lib/speech";
import { callFunction, messageOf } from "@/lib/supabase";
import { readTranscript } from "@/lib/transcript";

type Phase = "dialing" | "waiting" | "speaking" | "listening" | "thinking" | "ending";
const STATUS: Record<Phase, string> = {
  dialing: "",
  waiting: "It's your turn. You're the one who answered.",
  speaking: "Relay is talking…",
  listening: "Relay is listening. Answer as the person being called.",
  thinking: "Relay is thinking…",
  ending: "The call ended. Relay is writing the summary…",
};
const PHONE_STATUS: Record<Phase, string> = {
  ...STATUS,
  dialing: "Ready to call from your phone",
  waiting: "It's their turn to talk.",
  listening: "Relay is listening to them…",
};
const TRIES = 3; // How often Relay listens again when a real person stays quiet.

// Calls started since the page was loaded. A browser speaks only after a click, so a reloaded page waits for one.
const justStarted = new Set<string>();

export async function startTalking(callId: string) {
  wakeVoice();
  await callFunction("talk", { callId, action: "start" });
  justStarted.add(callId);
}

/** Starts a call that the user's own phone makes. The key lets the phone app take over this one call. */
export const startOnPhone = (callId: string, personAgreed: boolean) =>
  callFunction<{ appKey: string }>("talk", { callId, action: "start", onPhone: true, personAgreed });

/** A call that this browser listens to and speaks on. With a phone number, the user's own phone makes a real call,
 *  and Relay talks through the computer that the phone is connected to. Without one, the user plays the person who answers. */
export function TalkCall({ callId, saved, phone, onEnded }: { callId: string; saved: string; phone?: string; onEnded: () => Promise<unknown> }) {
  const [transcript, setTranscript] = useState(saved);
  const [reaction, setReaction] = useState<string | null>(null); // Relay's last words, when it says more than it may save.
  const [phase, setPhase] = useState<Phase>(phone && readTranscript(saved).length < 2 ? "dialing" : "waiting");
  const [draft, setDraft] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [mic, setMic] = useState(false);
  const quiet = useRef(0);
  const step = useRef(0); // Answers from an older step are ignored.
  const stopListening = useRef<(() => void) | null>(null);
  const [interrupting, setInterrupting] = useState<"off" | "loading" | "on">("off");
  const mayInterrupt = useRef(false); // The same choice, for steps that started before it changed.
  const bottom = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => {
    const all = readTranscript(transcript);
    return reaction ? all.map((line, index) => (index === all.length - 1 ? { ...line, words: reaction } : line)) : all;
  }, [transcript, reaction]);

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
          if (words) { quiet.current = 0; return void answer(words); }
          if (phone && (!problem || problem === HEARD_NOTHING) && ++quiet.current < TRIES) return hear();
          quiet.current = 0;
          setHint(problem);
          setPhase("waiting");
        },
      });
      setPhase("listening");
    } catch {
      setPhase("waiting");
    }
  }

  function talk(text: string, finished: boolean, more: string | null = null) {
    const mine = next();
    const after = () => { if (mine === step.current) finished ? void end() : hear(); };
    const spoken = readTranscript(text);
    const line = spoken.at(-1);
    if (!line || !canSpeak()) return after();
    setPhase("thinking");
    void speakLine({ callId, index: more ? undefined : spoken.length - 1, line: more ? { ...line, words: more } : line, onStart: () => {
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
      const reply = await callFunction<{ transcript: string; words?: string; finished: boolean }>("talk", { callId, action: "say", words });
      if (mine !== step.current) return;
      const more = reply.words && reply.words !== readTranscript(reply.transcript).at(-1)?.words ? reply.words : null;
      setTranscript(reply.transcript);
      setReaction(more);
      setDraft("");
      setOver(reply.finished);
      talk(reply.transcript, reply.finished, more);
    } catch (problem) {
      if (mine !== step.current) return;
      setError(messageOf(problem));
      setPhase("waiting");
    }
  }

  /** Gets the first sentence ready while the phone rings, so nobody waits in silence. */
  function getReady() {
    wakeVoice();
    prepareLine(callId, 0).catch(() => {});
  }

  function answered() {
    wakeVoice();
    talk(transcript, false);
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
      setPhase(phone && lines.length < 2 ? "dialing" : "waiting");
    }
  }

  useEffect(() => {
    setMic(canListen());
    if (!phone && justStarted.has(callId)) talk(saved, false);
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
        <p role="status" className="text-lg font-semibold">{over && phase === "waiting" ? "The call is over. Choose End call to get the summary." : (phone ? PHONE_STATUS : STATUS)[phase]}</p>
      </div>
      {phase === "dialing" && (
        <div className="space-y-5 px-5 py-6 sm:px-7">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Choose <strong>Call {phone}</strong>. If your computer asks which app to use, pick the one connected to your phone, such as Phone Link.</li>
            <li>Start the call there, and keep its sound on this computer.</li>
            <li>When they answer, choose <strong>They answered</strong>. Then stay quiet, because Relay does the talking.</li>
          </ol>
          <div className="flex flex-wrap gap-3">
            <a href={`tel:${phone}`} className="btn-white gap-2" onClick={getReady}><Icon name="phone" />Call {phone}</a>
            <button className="btn-white gap-2" onClick={answered}><Icon name="mic" />They answered</button>
            <button className="btn-dark" onClick={() => void end()}>Nobody answered</button>
          </div>
          {error && <div className="rounded-lg bg-white"><Notice>{error}</Notice></div>}
        </div>
      )}
      <div hidden={phase === "dialing"} className="min-h-48 space-y-3 px-5 py-6 sm:px-7" role="log" aria-label={phone ? "Call" : "Practice call"}>
        {lines.map((line, index) => <Bubble key={index} dark line={line} active={phase === "speaking" && index === lines.length - 1} />)}
      </div>
      <div ref={bottom} hidden={phase === "dialing"} className="space-y-3 border-t border-white/15 px-5 py-5 sm:px-7">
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
        {!over && mic && !phone && phase !== "ending" && canInterrupt() && (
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
