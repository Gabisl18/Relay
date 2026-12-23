"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { canListen, HEARD_NOTHING, listen, say, stopSpeaking, wakeVoice } from "@/lib/speech";

/** Talking in the chat: the user talks, a silence sends it, Relay answers out loud, and listens again when it asked something. */
export type Phase = "off" | "listening" | "thinking" | "speaking";
const PAUSE_MS = 1600; // People stop to think in the middle of a request, so this is longer than in a call.

export function useTalking(on: { words: (soFar: string) => void; said: (words: string) => void }) {
  const [able, setAble] = useState(false);
  const [phase, show] = useState<Phase>("off");
  const [hint, setHint] = useState<string | null>(null);
  const now = useRef<Phase>("off"); // The same, for steps that started before it changed.
  const step = useRef(0); // Anything that belongs to an older step is ignored.
  const stopListening = useRef<(() => void) | null>(null);
  const latest = useRef(on);
  useEffect(() => { latest.current = on; });

  const setPhase = useCallback((next: Phase) => { now.current = next; show(next); }, []);
  /** Stops the voice and the microphone, and starts a new step. */
  const next = useCallback(() => {
    stopListening.current?.();
    stopListening.current = null;
    stopSpeaking();
    return ++step.current;
  }, []);
  const stop = useCallback(() => { if (now.current !== "off") { next(); setPhase("off"); } }, [next, setPhase]);

  /** The page may only start this after a press, or while the user is already talking with Relay. */
  const hear = useCallback(() => {
    wakeVoice();
    const mine = next();
    setHint(null);
    setPhase("listening");
    try {
      stopListening.current = listen({
        pause: PAUSE_MS,
        onWords: (words) => { if (mine === step.current) latest.current.words(words); },
        onEnd: (words, problem) => {
          if (mine !== step.current) return;
          stopListening.current = null;
          if (words) { setPhase("thinking"); return latest.current.said(words); }
          setPhase("off");
          setHint(!problem || problem === HEARD_NOTHING ? "Relay didn't hear anything. Press the microphone to try again, or type." : problem);
        },
      });
    } catch {
      setPhase("off");
      setHint("Relay couldn't start listening. Try again, or type.");
    }
  }, [next, setPhase]);

  /** The words are on their way to Relay. */
  const wait = useCallback(() => { next(); setPhase("thinking"); }, [next, setPhase]);
  const answer = useCallback((words: string, listenAgain: boolean) => {
    const mine = next();
    setPhase("speaking");
    say(words, () => { if (mine === step.current) { if (listenAgain) hear(); else setPhase("off"); } });
  }, [next, setPhase, hear]);

  useEffect(() => {
    setAble(canListen());
    const away = () => { if (document.hidden) stop(); }; // Never listen while the user is somewhere else.
    document.addEventListener("visibilitychange", away);
    return () => { document.removeEventListener("visibilitychange", away); next(); };
  }, [next, stop]);

  return { able, phase, hint, isOn: () => now.current !== "off", hear, wait, answer, stop };
}
