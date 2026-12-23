// The apps for the App Store and Google Play. They hold these same pages, so this file is where they differ from the website.
// The website is built without NEXT_PUBLIC_STORE_APP, so none of the phone code runs there.
import type { Call } from "@/lib/types";

export const IN_APP = process.env.NEXT_PUBLIC_STORE_APP === "1";
/** Apple wants its own sign-in next to Google's. It needs a paid Apple account, so it's off until that is set up. */
export const APPLE_SIGN_IN = IN_APP && process.env.NEXT_PUBLIC_APPLE_SIGN_IN === "1";
const SIGNED_IN = "com.relaycalls.app://signed-in";

// The website has a page for each call. The app's pages are files that were made before the call existed, so its address goes at the end.
export const callPath = (id: string) => (IN_APP ? `/calls/open?id=${encodeURIComponent(id)}` : `/calls/${id}`);
export const chatPath = (id: string) => (IN_APP ? `/chats/open?id=${encodeURIComponent(id)}` : `/chats/${id}`);

/** Opens a page over the app, with a button back. The app itself must never leave its own pages. */
export async function openOver(url: string) {
  const { Browser } = await import("@capacitor/browser");
  await Browser.open({ url });
}

/** Where the phone's browser returns after signing in. */
export const returnAddress = () => (IN_APP ? SIGNED_IN : `${window.location.origin}/dashboard`);

const WANTED = "relay-wanted-page";
/**
 * Runs before React. The phone gives every address the first page's file, so the app has to start there.
 * It then opens the page that was wanted. Happens when the phone reloads the app, for example to save memory.
 */
export const START_SCRIPT = `if(location.pathname!=="/"){sessionStorage.setItem("${WANTED}",location.pathname+location.search);location.replace("/")}`;
export function wantedPage() {
  if (!IN_APP) return null;
  const page = sessionStorage.getItem(WANTED);
  sessionStorage.removeItem(WANTED);
  return page;
}

/** Listens for the browser coming back after signing in, and for a tap on a reminder. Returns a function that stops listening. */
export function listenToPhone(on: { code: (code: string) => void; problem: () => void; open: (path: string) => void }) {
  if (!IN_APP) return () => {};
  const stops: (() => void)[] = [];
  let stopped = false;
  void (async () => {
    const [{ App }, { Browser }, { LocalNotifications }] = await Promise.all([
      import("@capacitor/app"), import("@capacitor/browser"), import("@capacitor/local-notifications"),
    ]);
    const handles = await Promise.all([
      App.addListener("appUrlOpen", ({ url }) => {
        if (!url.startsWith(SIGNED_IN)) return;
        Browser.close().catch(() => {}); // Android closes it by itself.
        const code = new URL(url).searchParams.get("code");
        if (code) on.code(code); else on.problem();
      }),
      LocalNotifications.addListener("localNotificationActionPerformed", ({ notification }) => {
        if (typeof notification.extra?.callId === "string") on.open(callPath(notification.extra.callId));
      }),
    ]);
    stops.push(...handles.map((handle) => () => void handle.remove()));
    if (stopped) stops.forEach((stop) => stop());
  })();
  return () => { stopped = true; stops.forEach((stop) => stop()); };
}

/** Phones know a reminder by a number. */
export const reminderNumber = (callId: string) => parseInt(callId.replace(/-/g, "").slice(0, 7), 16);

/** Reminds the user to look at a scheduled call, a few minutes after it starts. Relay makes the call even if the phone is off. */
export async function remind(call: Pick<Call, "call_id" | "business_name">, at: Date) {
  if (!IN_APP) return;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  if ((await LocalNotifications.requestPermissions()).display !== "granted") return;
  await LocalNotifications.schedule({ notifications: [{
    id: reminderNumber(call.call_id), title: `Your call to ${call.business_name}`, body: "See how it went.",
    isExactNotification: false, // A few minutes late is fine. To the minute, Android would send the user to its settings first.
    schedule: { at: new Date(at.getTime() + 5 * 60_000), allowWhileIdle: true }, extra: { callId: call.call_id },
  }] });
}

export async function forgetReminder(callId: string) {
  if (!IN_APP) return;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  await LocalNotifications.cancel({ notifications: [{ id: reminderNumber(callId) }] });
}

/** Hands a small file to another app, such as the calendar. */
export async function shareFile(name: string, text: string) {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ files: [uri] }).catch(() => {}); // Closing the sheet counts as an error.
}

/** Saves a text file that was made here. The apps open the share sheet, where people can save or send it. */
export async function saveFile(name: string, text: string, type: string) {
  if (IN_APP) return shareFile(name, text);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([type === "text/plain" ? "\uFEFF" : "", text], { type: `${type};charset=utf-8` })); // The mark tells every reader that it's UTF-8.
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

export const canShare = () => IN_APP || "share" in navigator;
export async function shareText(title: string, text: string) {
  if (!IN_APP) return navigator.share({ title, text }).catch(() => {});
  const { Share } = await import("@capacitor/share");
  await Share.share({ title, text }).catch(() => {});
}
