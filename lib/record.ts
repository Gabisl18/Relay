// Records the microphone for the copy of the user's own voice. Nothing leaves the device until the caller sends it.
export const MOST_SECONDS = 120;

export const canRecord = () => "MediaRecorder" in window && !!navigator.mediaDevices;

export type Recording = { stop: () => Promise<{ audio: string; type: string }>; cancel: () => void };

/** Asks for the microphone and starts. It calls onFull when the longest time is over. */
export async function record(onFull: () => void): Promise<Recording> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); // The copy should sound like the person, not like a filter.
  } catch {
    throw new Error("Relay can't use the microphone. Allow it for this site, then try again.");
  }
  const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 128_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
  const ended = new Promise<void>((done) => { recorder.onstop = () => done(); });
  const timer = setTimeout(onFull, MOST_SECONDS * 1000);
  const close = () => {
    clearTimeout(timer);
    if (recorder.state !== "inactive") recorder.stop();
    for (const track of stream.getTracks()) track.stop();
  };
  recorder.start();
  return {
    cancel: close,
    stop: async () => {
      close();
      await ended;
      const type = recorder.mimeType || "audio/webm";
      const reader = new FileReader();
      const read = new Promise<string>((done, fail) => { reader.onload = () => done(String(reader.result)); reader.onerror = () => fail(new Error("The recording couldn't be read. Try again.")); });
      reader.readAsDataURL(new Blob(parts, { type }));
      const text = await read;
      return { audio: text.slice(text.indexOf("base64,") + 7), type };
    },
  };
}
