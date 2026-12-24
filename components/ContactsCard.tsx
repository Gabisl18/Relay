"use client";

import { useEffect, useState } from "react";
import { askForContacts, mayLook } from "@/lib/contacts";
import { IN_APP } from "@/lib/store-app";

const LATER = "relay-contacts-answered";
type May = Awaited<ReturnType<typeof mayLook>>;

/** What the phone says about the contacts. Null until it's known, and always on the website, which can't read them. */
function useContacts() {
  const [may, setMay] = useState<May | null>(null);
  useEffect(() => {
    if (!IN_APP) return;
    const look = () => void mayLook().then(setMay, () => setMay(null));
    look();
    document.addEventListener("visibilitychange", look); // The user may come back from the phone's settings.
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  return { may, allow: async () => setMay(await askForContacts().catch(() => null)) };
}

/** In the apps, asks once before the first chat. The phone's own question comes only after the user read this. */
export function ContactsCard() {
  const { may, allow } = useContacts();
  const [answered, setAnswered] = useState(true);
  useEffect(() => setAnswered(localStorage.getItem(LATER) === "1"), []);
  if (may !== "ask" || answered) return null;
  const answer = () => { localStorage.setItem(LATER, "1"); setAnswered(true); };
  return (
    <section aria-labelledby="contacts-card" className="rounded-2xl border border-line p-5">
      <h2 id="contacts-card">Call people by name</h2>
      <p className="mt-1.5">Say &ldquo;Call Mom&rdquo; and Relay finds her number in your contacts. The list stays on this phone. Relay, Google&apos;s AI and the phone company only get the person you ask for.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => void allow().then(answer)}>Use my contacts</button>
        <button type="button" className="btn-plain" onClick={answer}>Not now</button>
      </div>
    </section>
  );
}

/** The same choice in Settings. */
export function ContactsChoice() {
  const { may, allow } = useContacts();
  if (may === "ask") return <button type="button" className="btn-plain" onClick={() => void allow()}>Use my contacts</button>;
  return <p className="font-medium" role="status">{may === "yes" ? "On" : may === "no" ? "Off. You can allow it in your phone's settings." : ""}</p>;
}
