// The phone apps carry the pages inside them (npm run build:phone), so those have to be plain files.
const phone = process.env.NEXT_PUBLIC_STORE_APP === "1";

/** @type {import('next').NextConfig} */
export default {
  turbopack: { root: import.meta.dirname },
  ...(phone ? { output: "export", distDir: ".next-phone" } : {
    poweredByHeader: false,
    redirects: async () => [{ source: "/credits", destination: "/plan", permanent: true }], // The page's address until December 2026.
    // Other sites can't show Relay inside theirs to trick someone into pressing a call button, and only Relay's own pages may ask for the microphone.
    headers: async () => [{ source: "/:path*", headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
    ] }],
  }),
};
