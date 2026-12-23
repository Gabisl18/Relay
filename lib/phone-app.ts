// The Android app in android/ calls from the user's own number. It opens the website with ?app=1,
// so this browser remembers that the app is on this phone. ?app=0 means it didn't open this time. That also happens while
// the app updates, so only the user can say that it's gone.
const HAS_APP = "relay-phone-app";
const keyName = (callId: string) => `relay-call-${callId}`;

/** Runs when any page loads. */
export function noticePhoneApp() {
  if (new URLSearchParams(window.location.search).get("app") === "1") rememberPhoneApp();
}

export const rememberPhoneApp = () => localStorage.setItem(HAS_APP, "1");
export const forgetPhoneApp = () => localStorage.removeItem(HAS_APP);
export const appDidntOpen = () => new URLSearchParams(window.location.search).get("app") === "0";
export const onAndroid = () => /Android/i.test(navigator.userAgent);
export const hasPhoneApp = () => onAndroid() && localStorage.getItem(HAS_APP) === "1";

/** The link that hands one call to the app, now or for its scheduled time. If the app is gone, the browser opens the call's page instead. */
export function appLink(callId: string, key: string, site: string, later = false) {
  const back = encodeURIComponent(`${site}/calls/${callId}?app=0`);
  return `intent://call/${callId}#Intent;scheme=relay;package=com.relay.phone;S.key=${key};${later ? "S.later=1;" : ""}S.browser_fallback_url=${back};end`;
}

/** Keeps the key in this tab, so the app can be opened again if the first try didn't work. */
export const saveKey = (callId: string, key: string) => sessionStorage.setItem(keyName(callId), key);

export function savedLink(callId: string, later = false) {
  const key = sessionStorage.getItem(keyName(callId));
  return key && appLink(callId, key, window.location.origin, later);
}
