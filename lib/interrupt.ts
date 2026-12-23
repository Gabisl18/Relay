// Notices when someone starts talking while Relay speaks, with the open source Silero speech detector
// (https://github.com/ricky0123/vad). It runs in the browser, so this sound never leaves the device.
import type { MicVAD } from "@ricky0123/vad-web";

export const canInterrupt = () => "mediaDevices" in navigator && "AudioWorkletNode" in window;

// Echo cancellation keeps Relay's own voice from counting as speech. Headphones work better still.
const microphone = () =>
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });

let detector: Promise<MicVAD> | undefined;
let heard = () => {};

const load = () => detector ??= import("@ricky0123/vad-web").then(({ MicVAD }) => MicVAD.new({
  model: "v6",
  baseAssetPath: "/listen/",
  onnxWASMBasePath: "/listen/",
  startOnLoad: false,
  positiveSpeechThreshold: 0.7,
  minSpeechMs: 250, // A cough or a click is shorter than this.
  getStream: microphone,
  resumeStream: microphone,
  onSpeechRealStart: () => heard(),
}));

// Turning the microphone on and off takes a moment, so those steps wait for each other.
let queue: Promise<unknown> = Promise.resolve();
function inOrder(step: () => Promise<void>): Promise<void> {
  const result = queue.then(step).catch((problem) => {
    detector = undefined; // Start fresh next time.
    throw problem;
  });
  queue = result.catch(() => {});
  return result;
}

/** Loads the detector and asks for the microphone. Fails if either isn't available. */
export const prepareInterrupting = () => inOrder(async () => {
  const mic = await load();
  await mic.start();
  await mic.pause();
});

/** Calls onSpeech once when someone starts talking. Returns a function that stops listening for it. */
export function noticeSpeech(onSpeech: () => void) {
  let stopped = false;
  inOrder(async () => {
    if (stopped) return;
    const mic = await load();
    heard = () => { if (!stopped) onSpeech(); };
    await mic.start();
  }).catch(() => {}); // Without it, Relay just finishes its sentence.
  return () => {
    stopped = true;
    inOrder(async () => (await detector)?.pause()).catch(() => {});
  };
}
