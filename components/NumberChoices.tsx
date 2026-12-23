"use client";

import { useState } from "react";
import { readable } from "@/lib/phone-number";
import type { Call } from "@/lib/types";

/**
 * Where the plan's phone number comes from: the businesses Google found, a warning when a typed
 * number isn't the one Google lists, or a note that nothing was found. The user always chooses.
 */
export function NumberChoices({ call, busy, onChoose }: { call: Call; busy: boolean; onChoose: (choice: number) => void }) {
  const [keepTyped, setKeepTyped] = useState(false);
  const choices = call.number_choices;
  const typedWarning = call.number_source === "typed" && !!choices?.length;

  if (!choices) return null; // Nothing was searched: the plan card asks for the number.
  if (!choices.length) {
    return (
      <p className="max-w-2xl rounded-lg bg-wash px-4 py-3">
        Relay couldn&apos;t find a phone number for {call.business_name} on Google. Check the name and town in the chat, or send the number.
        You can still run a practice call.
      </p>
    );
  }
  if (typedWarning && keepTyped) return null;

  return (
    <section className="space-y-3">
      {typedWarning ? (
        <div className="max-w-2xl rounded-lg border border-signal/40 bg-signal/5 px-4 py-3" role="alert">
          <p>
            The number you typed, {readable(call.phone_number!)}, isn&apos;t the one Google lists for {call.business_name}.
            Check for a typo, then choose which number Relay should call.
          </p>
          <button className="btn-plain mt-3" disabled={busy} onClick={() => setKeepTyped(true)}>
            Keep {readable(call.phone_number!)}
          </button>
        </div>
      ) : (
        <div>
          <h2>Which one should Relay call?</h2>
          <p className="mt-1 max-w-2xl text-sm text-soft">
            Found on Google. Check it&apos;s the right place. If none is right, add a detail in the chat, like the street, or send the number.
          </p>
        </div>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {choices.map((match, index) => {
          const chosen = call.number_source === "lookup" && call.phone_number === match.number;
          return (
            <li key={index} className={`rounded-lg border px-4 py-3 ${chosen ? "border-leaf bg-wash" : "border-line"}`}>
              <p className="font-medium">{match.name}</p>
              {match.address && <p className="text-sm text-soft">{match.address}</p>}
              <p className="mt-1">{readable(match.number)}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {chosen
                  ? <span className="text-sm font-medium text-leaf" role="status">Relay will call this one</span>
                  : <button className="btn-plain" disabled={busy} onClick={() => onChoose(index)}>Use this number</button>}
                {match.maps_url && (
                  <a href={match.maps_url} target="_blank" rel="noopener noreferrer" className="text-sm underline">
                    See on Google Maps<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
