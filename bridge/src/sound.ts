// Changes sound between Twilio's format (8-bit mu-law, 8,000 samples a second) and Google's (16-bit, 24,000 a second).

const LOUDNESS = Int16Array.from({ length: 256 }, (_, byte) => {
  const bits = ~byte & 0xff;
  const size = ((((bits & 0x0f) << 3) + 0x84) << ((bits & 0x70) >> 4)) - 0x84;
  return bits & 0x80 ? -size : size;
});

/** Twilio's sound as 16-bit samples, two bytes each. */
export function fromPhone(phone: Uint8Array): Uint8Array {
  const samples = new DataView(new ArrayBuffer(phone.length * 2));
  phone.forEach((byte, i) => samples.setInt16(i * 2, LOUDNESS[byte], true));
  return new Uint8Array(samples.buffer);
}

export function toPhone(sample: number): number {
  const sign = sample < 0 ? 0x80 : 0;
  const size = Math.min(Math.abs(Math.round(sample)), 32_635) + 0x84;
  const step = 24 - Math.clz32(size); // How often the loudness doubled: 0 to 7.
  return ~(sign | (step << 4) | ((size >> (step + 3)) & 0x0f)) & 0xff;
}

const REACH = 24;
/** Keeps what a phone line can carry. Without it, high sounds like "s" would come back as a whistle. */
const FILTER = (() => {
  const cut = 3_500 / 24_000;
  const weights = Array.from({ length: REACH * 2 + 1 }, (_, i) => {
    const x = i - REACH;
    const wave = x === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * x) / (Math.PI * x);
    return wave * (0.54 + 0.46 * Math.cos((Math.PI * x) / REACH));
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return Float64Array.from(weights, (weight) => weight / total);
})();

/** Turns Google's sound into Twilio's, piece by piece, without clicks between the pieces. Use a new one for each turn. */
export class PhoneSound {
  #waiting = new Float64Array(REACH); // Silence before the first sample.
  #half: number | null = null; // The first byte of a sample whose second byte is in the next piece.

  add(piece: Uint8Array): Uint8Array {
    const bytes = this.#half === null ? piece : Uint8Array.of(this.#half, ...piece);
    this.#half = bytes.length % 2 ? bytes[bytes.length - 1] : null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length - (bytes.length % 2));
    const samples = new Float64Array(this.#waiting.length + view.byteLength / 2);
    samples.set(this.#waiting);
    for (let i = 0; i < view.byteLength; i += 2) samples[this.#waiting.length + i / 2] = view.getInt16(i, true);
    return this.#change(samples);
  }

  /** The last bit, which waited for more sound. */
  end(): Uint8Array {
    const samples = new Float64Array(this.#waiting.length + REACH);
    samples.set(this.#waiting);
    return this.#change(samples);
  }

  #change(samples: Float64Array): Uint8Array {
    const count = Math.max(0, Math.ceil((samples.length - REACH * 2) / 3));
    const phone = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let j = 0; j < FILTER.length; j++) sum += FILTER[j] * (samples[i * 3 + j] ?? 0);
      phone[i] = toPhone(sum);
    }
    this.#waiting = samples.slice(count * 3);
    return phone;
  }
}

export const toBase64 = (bytes: Uint8Array) => {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
};
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
