// People from the phone's contacts, only in the apps. "Call Mom" needs Mom's number, and the phone knows it.
// The phone looks up one name at a time (RelayContacts in phone/), so the contact list never leaves it. Only the person
// that the user asked for goes into the message, where the user sees it too.
import { readable } from "./phone-number";

export type Person = { name: string; number: string; label: string };
type Phone = {
  checkPermissions: () => Promise<{ contacts: string }>;
  requestPermissions: () => Promise<{ contacts: string }>;
  find: (options: { name: string }) => Promise<{ people: Person[] }>;
  pick: () => Promise<{ person?: Person }>;
};
let phone: Phone;
async function connect() {
  const { registerPlugin } = await import("@capacitor/core");
  phone ??= registerPlugin<Phone>("RelayContacts");
}

const END = /[,.!?;:\n]|\s(?:and|to|about|at|on|for|from|tell|ask|say|saying|let|see|that|because|if|how|why|what|who|whether|when|with|then|or|so|but|before|after|today|tonight|tomorrow|now|later|please|again|back|this|next|in|i|i'm|i'll|we|we're|he|he's|she|she's|they|they're|it's|you)(?=\s|$)/i;
const NOBODY = /^(?:me|him|her|them|it|us|you|back|someone|somebody|anyone|everyone|people|this|that|number|center|a|an|the|my|our)$/i;

const TOLD = /^\s*(?:(?:hey|hi|ok|please|relay|(?:can|could|will) you|i (?:want|need)(?: you)? to)[\s,]+)*(?:tell|ask|remind)\s+([\s\S]+)/i;

/** The name in "call Mom and tell her I'm late". Null when the message asks for nobody by name, or has a number already. */
export const nameIn = (message: string) => nameAfter(message, (words) =>
  words.match(/\bgive\s+(.+?)\s+a\s+(?:call|ring)\b/i)?.[1] ?? words.match(/\b(?:call|phone|ring|dial)(?:\s+up)?\s+([\s\S]+)/i)?.[1]);
/** The name in "tell Maya I can't come". It may also be a business, as in "ask my gym how to cancel", so findPerson() is stricter with it. */
export const toldIn = (message: string) => nameAfter(message, (words) => words.match(TOLD)?.[1]);

function nameAfter(message: string, find: (words: string) => string | undefined): string | null {
  const words = message.replace(/[’‘]/g, "'").replace(/\b(dr|mrs?|ms|st)\./gi, "$1");
  if (words.replace(/\D/g, "").length >= 7) return null;
  const asked = find(words);
  if (!asked) return null;
  const name = ` ${asked}`.split(END)[0].trim().replace(/^(?:my|our|the)\s+/i, "");
  return !name || NOBODY.test(name) || !/\p{L}/u.test(name) || name.split(/\s+/).length > 4 ? null : name;
}

const plain = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const digits = (number: string) => number.replace(/\D/g, "").slice(-10);

/** Who the user meant. "sure" is set when only one person and number fit the name. With `strict` the whole name has to fit,
 *  because the user didn't say "call". A part of the name, such as Maya for Maya Cohen, is then a question. */
export function whoFits(name: string, people: Person[], strict = false): { sure: Person | null; choices: Person[] } {
  const wanted = plain(name);
  const known = people.filter((person, index) => person.name && digits(person.number).length > 2
    && people.findIndex((other) => other.name === person.name && digits(other.number) === digits(person.number)) === index);
  const exact = known.filter((person) => plain(person.name) === wanted);
  const part = known.filter((person) => ` ${plain(person.name)} `.includes(` ${wanted} `));
  const fits = exact.length ? exact : part;
  // The rest fit another way, such as a nickname, so the user decides.
  return { sure: fits.length === 1 && (!strict || exact.length) ? fits[0] : null, choices: (fits.length || strict ? fits : known).slice(0, 6) };
}

/** Numbers in a phone can end with an extension, or with a zero that is only for calls inside the country. */
export const clean = (number: string) => {
  const main = number.split(/[,;x#*]/i)[0].replace(/\(0\)/, "").replace(/[^\d+]/g, "");
  return readable(main.replace(/^1?(\d{10})$/, "+1$1"));
};

/** The person as Relay's server reads it. The words before the number are long, so "order" or "case" just before them can't make it look like another kind of number. */
export const withPerson = (message: string, { name, number }: Person) =>
  `${message}\n${name}'s phone number, picked from my contacts, is ${clean(number)}.`.trim();
export const callTo = ({ name, number }: Person) => `Call ${name} at ${clean(number)} and `;

const meaning = ({ contacts }: { contacts: string }) => (contacts.startsWith("prompt") ? "ask" as const : contacts === "denied" ? "no" as const : "yes" as const);

/** "ask" means that the user hasn't chosen yet whether Relay may look. */
export async function mayLook() {
  await connect();
  return meaning(await phone.checkPermissions());
}

/** Looks up a name. */
export async function findPerson(name: string, strict = false): Promise<"ask" | ReturnType<typeof whoFits>> {
  const may = await mayLook();
  if (may === "ask") return "ask";
  if (may === "no") return { sure: null, choices: [] };
  return whoFits(name, (await phone.find({ name })).people, strict);
}

export async function askForContacts() {
  await connect();
  return meaning(await phone.requestPermissions());
}

/** Opens the phone's own list. It needs no permission, because the user hands over one person. */
export async function pickPerson(): Promise<Person | null> {
  await connect();
  return (await phone.pick()).person ?? null;
}
