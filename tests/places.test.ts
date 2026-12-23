import { expect, test } from "vitest";
import { choicesFor, findBusinesses } from "../supabase/functions/_shared/places";

// A stand-in for Google's Places API, so the tests need no key and cost nothing.
function fakeGoogle(places: unknown[] | null, status = 200) {
  const requests: { url: string; headers: Record<string, string>; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    requests.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return status === 200 ? Response.json(places ? { places } : {}) : new Response("no", { status });
  }) as unknown as typeof fetch;
  return { fetcher, requests };
}
const place = (name: string, phone: string | undefined, address = "1 Main St, New Haven, CT") =>
  ({ displayName: { text: name }, formattedAddress: address, internationalPhoneNumber: phone, googleMapsUri: "https://maps.google.com/?cid=1" });

test("several matches come back with name, address, number and a Maps link", async () => {
  const { fetcher, requests } = fakeGoogle([
    place("Mike's Pizza", "+1 203-555-0123"),
    place("Mike's Pizza", "+1 203-555-0188", "90 Elm St, New Haven, CT"),
    place("No Phone Cafe", undefined),
    place("Same Number Twice", "+1 203-555-0123"),
  ]);
  const matches = await findBusinesses("key", "Mike's Pizza, New Haven, CT", fetcher);
  expect(matches).toEqual([
    { name: "Mike's Pizza", address: "1 Main St, New Haven, CT", number: "+12035550123", maps_url: "https://maps.google.com/?cid=1" },
    { name: "Mike's Pizza", address: "90 Elm St, New Haven, CT", number: "+12035550188", maps_url: "https://maps.google.com/?cid=1" },
  ]);
  expect(requests[0].body).toEqual({ textQuery: "Mike's Pizza, New Haven, CT", pageSize: 5 });
  expect(requests[0].headers["X-Goog-FieldMask"]).toContain("internationalPhoneNumber");
});

test("at most 5 matches, and only Google Maps links", async () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ ...place(`Shop ${i}`, `+1 203-555-01${10 + i}`), googleMapsUri: "https://evil.example/x" }));
  const matches = await findBusinesses("key", "shop", fakeGoogle(many).fetcher);
  expect(matches).toHaveLength(5);
  expect(matches!.every((match) => match.maps_url === "")).toBe(true);
});

test("one match, no match, no key and an error", async () => {
  expect(await findBusinesses("key", "Luna", fakeGoogle([place("Luna", "+1 212-555-0123")]).fetcher)).toHaveLength(1);
  expect(await findBusinesses("key", "Nowhere", fakeGoogle(null).fetcher)).toEqual([]);
  const unused = fakeGoogle([]);
  expect(await findBusinesses(undefined, "Luna", unused.fetcher)).toBeNull();
  expect(unused.requests).toHaveLength(0);
  await expect(findBusinesses("key", "Luna", fakeGoogle([], 403).fetcher)).rejects.toThrow("didn't answer");
});

test("the plan offers matches with no typed number, and warns only when Google lists a different one", async () => {
  const google = () => fakeGoogle([place("Luna", "+1 212-555-0123"), place("Luna Uptown", "+1 212-555-0188"), place("Luna London", "+44 20 7946 0958")]).fetcher;
  const offered = await choicesFor("key", "Luna, New York, NY", null, true, google());
  expect(offered!.map((match) => match.number)).toEqual(["+12125550123", "+12125550188"]); // Not the London one: Relay calls only US numbers.
  expect(await choicesFor("key", "Luna, New York, NY", "+12125550123", true, google())).toBeNull();
  expect(await choicesFor("key", "Luna, New York, NY", "+12125550132", true, google())).toHaveLength(2);
  const unused = fakeGoogle([]);
  expect(await choicesFor("key", "Luna", "+12125550132", false, unused.fetcher)).toBeNull();
  expect(unused.requests).toHaveLength(0);
  expect(await choicesFor("key", "Luna", null, false, fakeGoogle([], 500).fetcher)).toEqual([]);
  expect(await choicesFor(undefined, "Luna", null, true, google())).toBeNull();
});
