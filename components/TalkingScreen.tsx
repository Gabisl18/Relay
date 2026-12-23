"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/Icon";
import { IN_APP } from "@/lib/store-app";
import type { Phase } from "@/lib/use-talking";

export const DOING: Record<Exclude<Phase, "off">, string> = { listening: "Relay is listening…", thinking: "Relay is thinking…", speaking: "Relay is talking…" };
export const LISTENS = `Your ${IN_APP ? "phone" : "browser"} turns your voice into text, and may send the sound to its maker for that.`;

/** Covers the page while the user and Relay talk. The menu of a computer stays in sight. */
export function TalkingScreen({ phase, words, question, onAnswer, onType, onStop }: {
  phase: Exclude<Phase, "off">; words: string; question: string; onAnswer: () => void; onType: () => void; onStop: () => void;
}) {
  const screen = useRef<HTMLDialogElement>(null);
  const stop = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = screen.current;
    element?.showModal();
    stop.current?.focus();
    return () => element?.close();
  }, []);

  const big = phase === "speaking" ? question : words;
  return (
    <dialog ref={screen} aria-label="Talking with Relay" className="talking on-dark" onCancel={(event) => { event.preventDefault(); onStop(); }}
      onClick={(event) => { if (event.target === screen.current) onStop(); }}>
      <div className="flex min-h-full flex-col items-center gap-6 px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))] text-center lg:pt-20">
        <div className="w-full max-w-2xl space-y-3">
          {phase === "listening" && question && <p className="text-white/80">{question}</p>}
          <p className={`break-words font-medium leading-snug tracking-tight text-balance ${big.length > 160 ? "text-xl" : "text-[1.75rem] lg:text-4xl"} ${big ? "" : "text-white/80"}`}>{big || (question ? "Say your answer" : "Who should Relay call, and what do you need?")}</p>
        </div>
        <div className={`wave big my-auto ${phase === "thinking" ? "" : "on"} ${phase === "listening" ? "text-sun" : "text-white"}`} aria-hidden="true"><i /><i /><i /><i /><i /></div>
        <div className="space-y-1">
          <p role="status" className="text-lg font-medium">{DOING[phase]}</p>
          <p className="max-w-sm text-sm text-balance text-white/80">{phase === "listening" ? `Stop talking to send it. ${LISTENS}` : phase === "speaking" ? "You can answer before it's done." : "This takes a few seconds."}</p>
        </div>
        <div className="flex items-center gap-5">
          <button type="button" className="grid size-15 place-items-center rounded-full bg-white/15 transition-colors hover:bg-white/25" aria-label="Type instead" title="Type instead" onClick={onType}><Icon name="keys" className="size-6" /></button>
          {phase === "speaking" && <button type="button" className="inline-flex h-15 items-center gap-2.5 rounded-full bg-white/15 px-6 font-medium transition-colors hover:bg-white/25" onClick={onAnswer}><Icon name="mic" />Answer now</button>}
          <button ref={stop} type="button" className="grid size-15 place-items-center rounded-full bg-white text-pine-dark transition-colors hover:bg-white/85" aria-label="Stop talking" title="Stop talking" onClick={onStop}><Icon name="stop" className="size-6" /></button>
        </div>
      </div>
    </dialog>
  );
}
