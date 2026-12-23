// Makes the pictures for the App Store and Google Play, with made-up calls. Run it with: PICTURES=1 npm run test:phone
import { mkdirSync, readFileSync } from "node:fs";
import { test } from "@playwright/test";
import { calls, pretend, signIn } from "../browser/pretend";

test.skip(!process.env.PICTURES, "Only when asked for.");
const logo = readFileSync("app/icon.svg", "utf8");
const white = logo.replace("#0b5c4a", "#fff").replace('stroke="#fff"', 'stroke="#084739"');
const font = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@500;700&display=block">`;

const SHOTS = [
  { name: "1-ask", path: "/dashboard", title: "The calls you don't want to make" },
  { name: "2-plan", path: "/calls/open?id=planned", title: "Check the plan before anyone is called" },
  { name: "3-result", path: "/calls/open?id=booked", title: "Read what happened" },
  { name: "4-calls", path: "/calls", title: "All your calls in one place" },
  { name: "5-dark", path: "/calls/open?id=booked", title: "Light or dark", dark: true },
];
// Apple's size for its largest iPhone, and a size that Google Play takes.
const SIZES = [{ store: "apple", width: 1320, height: 2868 }, { store: "google", width: 1080, height: 1920 }];

for (const { store, width, height } of SIZES) for (const shot of SHOTS)
  test(`${store} ${shot.name}`, async ({ browser }) => {
    mkdirSync(`phone/store/${store}`, { recursive: true });
    const scale = store === "apple" ? 3 : 2.5;
    const inside = { width: Math.round((width * 0.86) / scale), height: Math.round((height * 0.79) / scale) };
    const context = await browser.newContext({ viewport: inside, deviceScaleFactor: scale, isMobile: true, colorScheme: shot.dark ? "dark" : "light", baseURL: "http://localhost:3211" });
    const page = await context.newPage();
    await signIn(page);
    await pretend(page, {}, { calls: calls.filter(({ call_id }) => ["booked", "planned", "later"].includes(call_id)) });
    await page.goto(shot.path);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    if (shot.name === "2-plan") await page.getByRole("heading", { name: "Luna Trattoria" }).evaluate((title) => window.scrollTo(0, title.getBoundingClientRect().top - 24));
    const picture = (await page.screenshot()).toString("base64");
    const frame = await browser.newPage({ viewport: { width, height }, isMobile: false });
    await frame.setContent(`${font}<body style="margin:0;height:${height}px;background:#084739;color:#fff;font:700 ${width * 0.066}px/1.12 Figtree,sans-serif;text-align:center;overflow:hidden">
      <p style="margin:0;height:${height * 0.18}px;padding:0 ${width * 0.09}px;display:flex;align-items:center;justify-content:center;text-wrap:balance">${shot.title}</p>
      <img src="data:image/png;base64,${picture}" style="width:${inside.width * scale}px;border-radius:${width * 0.05}px;border:${width * 0.008}px solid #ffffff2e;box-sizing:border-box"></body>`, { waitUntil: "networkidle" });
    await frame.evaluate(() => document.fonts.ready);
    await frame.screenshot({ path: `phone/store/${store}/${shot.name}.png` });
    await Promise.all([context.close(), frame.close()]);
  });

test("icons", async ({ browser }) => {
  const draw = async (path: string, width: number, height: number, html: string) => {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: false });
    await page.setContent(`${font}<body style="margin:0;width:${width}px;height:${height}px;background:#084739;color:#fff;display:flex;align-items:center;justify-content:center;font-family:Figtree,sans-serif">${html}</body>`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path });
    await page.close();
  };
  const sized = (size: number) => white.replace("<svg ", `<svg width="${size}" height="${size}" style="margin-top:${size * 0.04}px" `);
  await draw("phone/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png", 1024, 1024, sized(760));
  await draw("phone/ios/App/App/Assets.xcassets/Splash.imageset/splash.png", 1366, 1366, sized(210));
  await draw("phone/store/google/icon.png", 512, 512, sized(380));
  await draw("phone/store/google/banner.png", 1024, 500, `${sized(190)}<div style="margin-left:36px"><b style="font-size:104px;line-height:1">Relay</b><div style="font-size:34px;font-weight:500;margin-top:14px">The calls you don't want to make</div></div>`);
});
