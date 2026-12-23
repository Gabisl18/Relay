/** @type {import('next').NextConfig} */
export default {
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  // Other sites can't show Relay inside theirs to trick someone into pressing a call button, and only Relay's own pages may ask for the microphone.
  headers: async () => [{ source: "/:path*", headers: [
    { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
  ] }],
};
