"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { canSpeak, speakLine, stopSpeaking } from "@/lib/speech";
import { readTranscript, type Line } from "@/lib/transcript";

/** Reads the lines aloud with the browser's own voices, one after the other. */
function useReader(lines: Line[]) {
  const [current, setCurrent] = useState<number | null>(null);
  const [supported, setSupported] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current += 1; // Anything still on its way belongs to an old run.
    stopSpeaking();
    setCurrent(null);
  }, []);

  useEffect(() => {
    if (!canSpeak()) return;
    setSupported(true);
    window.speechSynthesis.getVoices(); // Some browsers load their voices only after the first request.
    return stop;
  }, [stop]);

  function play() {
    stop();
    setFailed(false);
    const mine = run.current;
    const say = (index: number) => {
      if (mine !== run.current) return;
      if (index >= lines.length) return setCurrent(null);
      setCurrent(index);
      speakLine(lines[index], () => say(index + 1), () => {
        if (mine !== run.current) return;
        setCurrent(null);
        setFailed(true);
      });
    };
    say(0);
  }

  return { current, supported, failed, play, stop };
}

export function Bubble({ line, active, dark = false }: { line: Line; active: boolean; dark?: boolean }) {
  const relay = line.speaker === "Relay";
  const color = dark ? (relay ? "bg-white/15 text-white" : "bg-white text-ink") : relay ? "bg-pine text-white" : "bg-wash";
  return (
    <p aria-current={active || undefined}
      className={`w-fit max-w-[85%] break-words rounded-2xl px-4 py-2.5 ${color} ${relay ? "rounded-bl-sm" : "ml-auto rounded-br-sm"} ${active ? `outline-2 outline-offset-2 ${dark ? "outline-sun" : "outline-pine"}` : ""}`}>
      <span className="sr-only">{relay ? "Relay: " : "Other person: "}</span>{line.words}
    </p>
  );
}

/** What was said on a call. In a chat (compact) only the line being read aloud is shown. */
export function Transcript({ text, compact = false, live = false }: { text: string; compact?: boolean; live?: boolean }) {
  const lines = useMemo(() => readTranscript(text), [text]);
  const { current, supported, failed, play, stop } = useReader(lines);
  const playing = current !== null;
  return (
    <div className="space-y-3">
      {supported && !live && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button className="btn gap-2" onClick={playing ? stop : play}>{!playing && <Icon name="play" />}{playing ? "Stop" : "Listen to the call"}</button>
          <span className="text-sm text-soft">
            {failed ? "Your browser couldn't read this aloud. Try Chrome, Edge or Safari." : "Computer voices read the transcript. It isn't a recording."}
          </span>
        </div>
      )}
      {compact ? playing && lines[current] && <Bubble line={lines[current]} active={false} />
        : lines.map((line, index) => <Bubble key={index} line={line} active={index === current} />)}
    </div>
  );
}
