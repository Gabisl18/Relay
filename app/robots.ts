import type { MetadataRoute } from "next";

export const dynamic = "force-static";

/** Search engines may show the home page. The other pages need an account. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: ["/dashboard", "/calls", "/chats", "/credits", "/voice"] } };
}
