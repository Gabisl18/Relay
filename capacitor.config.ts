import type { CapacitorConfig } from "@capacitor/cli";

// The apps for the App Store and Google Play. See docs/specs/017-store-apps.md.
const config: CapacitorConfig = {
  appId: "com.relaycalls.app", // Can't change after the first upload to a store.
  appName: "Relay",
  webDir: ".next-phone",
  backgroundColor: "#084739",
  android: { path: "phone/android" },
  ios: { path: "phone/ios" },
  plugins: {
    // The bar at the top of every page is dark green, so the clock and battery are white.
    SystemBars: { style: "DARK", initialViewportFitValueHint: "cover" },
    LocalNotifications: { smallIcon: "ic_stat_relay", iconColor: "#0b5c4a" },
  },
};
export default config;
