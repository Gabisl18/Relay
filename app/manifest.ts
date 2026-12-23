import type { MetadataRoute } from "next";

export const dynamic = "force-static";

/** Lets people put Relay on their phone's home screen, where it opens like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Relay", short_name: "Relay", description: "Relay makes the calls you don't want to make.",
    start_url: "/dashboard", display: "standalone", background_color: "#084739", theme_color: "#084739",
    icons: [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png" })),
  };
}
