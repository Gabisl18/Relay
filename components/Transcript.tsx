"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pickVoices, readTranscript, type Line } from "@/lib/transcript";

/** Reads the lines aloud with the browser's own voices, one after the other. */
function useReader(lines: Line[]) {
  const [current, setCurrent] = useState<number | null>(null);
  const [supported, setSupported] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current += 1; // Anything still on its way belongs to an old run.
    window.speechSynthesis?.cancel();
    setCurrent(null);
  }, []);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    setSupported(true);
    window.speechSynthesis.getVoices(); // Some browsers load their voices only after the first request.
    return stop;
  }, [stop]);

  function play() {
    stop();
    setFailed(false);
    const mine = run.current;
    const voices = pickVoices(window.speechSynthesis.getVoices());
    const say = (index: number) => {
      if (mine !== run.current) return;
      if (index >= lines.length) return setCurrent(null);
      const { speaker, words } = lines[index];
      const speech = new SpeechSynthesisUtterance(words);
      speech.lang = "en-US";
      if (voices[speaker]) speech.voice = voices[speaker];
      // With only one voice, a lower pitch still tells the two people apart.
      if (speaker === "Business" && voices.Business === voices.Relay) speech.pitch = 0.6;
      speech.onend = () => say(index + 1);
      speech.onerror = () => {
        if (mine !== run.current) return;
        setCurrent(null);
        setFailed(true);
      };
      setCurrent(index);
      window.speechSynthesis.speak(speech);
    };
    say(0);
  }

  return { current, supported, failed, play, stop };
}

function Bubble({ line, active }: { line: Line; active: boolean }) {
  const relay = line.speaker === "Relay";
  return (
    <p aria-current={active || undefined}
      className={`w-fit max-w-[85%] break-words rounded-2xl px-4 py-2.5 ${relay ? "rounded-bl-sm bg-pine text-white" : "ml-auto rounded-br-sm bg-wash"} ${active ? "outline-2 outline-offset-2 outline-pine" : ""}`}>
      <span className="sr-only">{relay ? "Relay: " : "Business: "}</span>{line.words}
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
          <button className="btn-plain" onClick={playing ? stop : play}>{playing ? "Stop" : "Listen to the call"}</button>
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
