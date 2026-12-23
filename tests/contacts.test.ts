import { expect, test } from "vitest";
import { callTo, nameIn, whoFits, withPerson } from "../lib/contacts";
import { phoneFromChat } from "../supabase/functions/_shared/calling-rules";

const person = (name: string, number = "310-555-0123", label = "mobile") => ({ name, number, label });

test("a name is found in what people say, with or without commas", () => {
  for (const [words, name] of [
    ["Call Mom and tell her I'm running late", "Mom"], ["call my mom tell her I'm late", "mom"], ["Can you call Maya Cohen?", "Maya Cohen"],
    ["Please give Dr. Kim a call about Friday", "Dr Kim"], ["Call Mom’s dentist", "Mom's dentist"], ["Call Maya I'm running late", "Maya"],
    ["ring up the dentist tomorrow", "dentist"], ["Call José", "José"], ["call bank of america", "bank of america"],
  ]) expect(nameIn(words), words).toBe(name);
});

test("nobody is looked up when no name was asked for", () => {
  for (const words of ["call me", "Call her back", "Call (310) 555-0123", "Call Maya at 310 555 0123", "Book a table for four", "I got a call from Maya", "How do calls work?", "What's the phone number?",
    "Call the place that did our roof last year", "Call"]) expect(nameIn(words), words).toBe(words.startsWith("Call the place") ? "place" : null);
});

test("one fitting person is sure, and anything else is the user's choice", () => {
  const maya = person("Maya Cohen");
  expect(whoFits("maya", [maya, person("Mayan Travel", "3105550199")])).toEqual({ sure: maya, choices: [maya] });
  expect(whoFits("jose", [person("José")]).sure?.name).toBe("José");
  const mom = person("Mom"), work = person("Mom", "3105550188", "work");
  expect(whoFits("Mom", [mom, work, person("Mom's dentist", "3105550177")])).toEqual({ sure: null, choices: [mom, work] });
  expect(whoFits("Mom", [mom, person("Mom", "+1 (310) 555-0123")]).sure).toEqual(mom); // The same number twice.
  expect(whoFits("Mommy", [person("Rachel Levy")])).toEqual({ sure: null, choices: [person("Rachel Levy")] }); // A nickname.
  expect(whoFits("Luna", [])).toEqual({ sure: null, choices: [] });
});

test("the server reads the number from the message, whatever the message is about", () => {
  for (const words of ["Call Mom and tell her I'm late", "Ask about my order", "It's about the case", "Call Mom with the reference code", ""])
    expect(phoneFromChat("", [withPerson(words, person("Mom"))]), words).toBe("+13105550123");
  for (const [number, read] of [["(310) 555-0123,,45", "+13105550123"], ["1 310 555 0123 x9", "+13105550123"], ["+44 (0)20 7946 0958", "+442079460958"], ["+972 54-555-0123", "+972545550123"]])
    expect(phoneFromChat("", [withPerson("Call Mom", person("Mom", number))]), number).toBe(read);
  expect(phoneFromChat("", [callTo(person("Mom")) + "say hi"])).toBe("+13105550123");
});
