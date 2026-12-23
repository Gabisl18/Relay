// Looks up a business's phone number in Google's business listings (Places API, Text Search):
// https://developers.google.com/maps/documentation/places/web-service/text-search
// The AI never supplies a number. It only writes the search, such as "Mike's Pizza, New Haven CT".
import { isUsNumber } from "./calling-rules.ts";
import { normalizeNumber } from "./rules.ts";

export type Match = { name: string; address: string; number: string; maps_url: string };

export const MAX_MATCHES = 5;

/**
 * Up to 5 businesses that match the search and list a phone number.
 * Returns null when no Places key is set, so the caller knows nothing was searched.
 */
export async function findBusinesses(key: string | undefined, search: string, fetcher: typeof fetch = fetch): Promise<Match[] | null> {
  if (!key) return null;
  const query = search.trim().slice(0, 200);
  if (!query) return [];
  const response = await fetcher("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      // Ask only for what the plan card shows. Google charges by the fields asked for.
      "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.internationalPhoneNumber,places.googleMapsUri",
    },
    body: JSON.stringify({ textQuery: query, pageSize: MAX_MATCHES }),
  });
  if (!response.ok) {
    console.error("Places error", response.status, (await response.text()).slice(0, 300));
    throw new Error("The business search didn't answer.");
  }
  const data = await response.json();
  const matches: Match[] = [];
  for (const place of Array.isArray(data.places) ? data.places : []) {
    let number: string;
    try {
      number = normalizeNumber(String(place.internationalPhoneNumber ?? ""));
    } catch {
      continue; // No phone number listed.
    }
    if ( matches.some((match) => match.number === number)) continue;
    const mapsUrl = String(place.googleMapsUri ?? "");
    matches.push({
      name: String(place.displayName?.text ?? "").slice(0, 100) || query,
      address: String(place.formattedAddress ?? "").slice(0, 200),
      number,
      // Only a Google Maps link, so a strange reply can't put another kind of link on the page.
      maps_url: mapsUrl.startsWith("https://maps.google.com/") || mapsUrl.startsWith("https://www.google.com/maps") ? mapsUrl : "",
    });
    if (matches.length === MAX_MATCHES) break;
  }
  return matches;
}

/**
 * What the plan card offers. With no typed number: the matches, for the user to choose from.
 * With a typed number and a known town: the matches only if none has that number, so the card can
 * warn about a typo. Null means nothing to show. A failed search doesn't stop the plan.
 */
export async function choicesFor(
  key: string | undefined, search: string, typed: string | null, knowsTown: boolean, fetcher: typeof fetch = fetch,
): Promise<Match[] | null> {
  if (typed && !knowsTown) return null;
  let matches: Match[] | null;
  try {
    matches = await findBusinesses(key, search, fetcher);
  } catch (error) {
    console.error(error);
    matches = [];
  }
  // Relay calls only US numbers, so a match it couldn't call isn't offered.
  matches = matches && matches.filter((match) => isUsNumber(match.number));
  if (typed && (!matches?.length || matches.some((match) => match.number === typed))) return null;
  return matches;
}
