// What a visitor typed on the home page, before signing in. It stays in this tab, and Relay's AI never sees it until the user sends it.
const KEY = "relay-first-words";

export function keepFirstWords(words: string) {
  try { if (words.trim()) sessionStorage.setItem(KEY, words.trim().slice(0, 1000)); else sessionStorage.removeItem(KEY); } catch { /* Then they type it again. */ }
}

/** Gives the words once. */
export function takeFirstWords() {
  try {
    const words = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return words;
  } catch {
    return null;
  }
}
