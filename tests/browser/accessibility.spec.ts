// Checks every page with axe-core (https://github.com/dequelabs/axe-core): unreadable colors, buttons
// without a name and similar problems. It finds many of them, not all, so a person should check too.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

const PAGES = [
  { path: "/", shows: "Continue with Google", signedIn: false },
  { path: "/dashboard", shows: "Reserve a table", signedIn: true },
  { path: "/chats/c1", shows: "Book dinner at Luna Trattoria.", signedIn: true },
  { path: "/chats/c2", shows: "What Relay knows so far", signedIn: true },
  { path: "/calls/personal", shows: "Florida, from what you said", signedIn: true },
  { path: "/calls", shows: "Luna Trattoria", signedIn: true },
  { path: "/calls/planned", shows: "What's allowed on this call", signedIn: true },
  { path: "/calls/done", shows: "What happened", signedIn: true },
  { path: "/calls/talking", shows: "End call", signedIn: true },
  { path: "/calls/phone", shows: "They answered", signedIn: true },
  { path: "/calls/nonumber", shows: "This plan has no phone number", signedIn: true },
  { path: "/calls/failed", shows: "Your credit was returned", signedIn: true },
  { path: "/voice", shows: "Relay's usual voice", signedIn: true },
  { path: "/settings", shows: "Choose a voice", signedIn: true },
  { path: "/help", shows: "Three ways to run a call", signedIn: true },
  { path: "/delete-account", shows: "What stays", signedIn: true },
  { path: "/privacy", shows: "What Relay keeps", signedIn: false },
  { path: "/terms", shows: "What Relay is not for", signedIn: false },
  { path: "/credits", shows: "Past purchases", signedIn: true },
  { path: "/credits?number=1", shows: "Relay is getting your number", signedIn: true },
];

for (const colorScheme of ["light", "dark"] as const) for (const { path, shows, signedIn } of PAGES) {
  test(`everyone can use ${path} in ${colorScheme} colors`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await pretend(page);
    if (signedIn) await signIn(page);
    await page.goto(path);
    await expect(page.getByText(shows).first()).toBeVisible();
    for (const width of [1200, 375]) {
      await page.setViewportSize({ width, height: 800 });
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((problem) => `${problem.id}: ${problem.help}\n  ${problem.nodes.map((node) => node.html.slice(0, 150)).join("\n  ")}`), `at ${width} pixels wide`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling").toBe(true);
    }
  });
}
