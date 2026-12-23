// Tells the user that a call ended while they were looking at something else. Works on computers.
// Phones show these notices only from an app, so the button isn't offered there.
export const canNotify = () => "Notification" in window && !/Android|iPhone|iPad/i.test(navigator.userAgent) && Notification.permission !== "denied";
export const willNotify = () => canNotify() && Notification.permission === "granted";
export const askToNotify = async () => (await Notification.requestPermission()) === "granted";

/** Shows a notice, unless the user is already looking at this page. */
export function noticeEnded(callId: string, failed: boolean) {
  if (!document.hidden) return;
  const title = document.title;
  document.title = failed ? "Your call didn't go through" : "Your call ended";
  document.addEventListener("visibilitychange", () => { document.title = title; }, { once: true });
  if (!willNotify()) return;
  // Who was called stays out of it, because a notice can show on a locked or shared screen.
  const notice = new Notification(failed ? "Your call didn't go through" : "Your call ended", { body: failed ? "You got your credit back." : "See what happened.", icon: "/icon.svg", tag: callId });
  notice.onclick = () => { window.focus(); notice.close(); };
}
