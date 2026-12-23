// The phone apps carry the pages inside them (npm run build:phone), so those have to be plain files.
const phone = process.env.NEXT_PUBLIC_STORE_APP === "1";

/** @type {import('next').NextConfig} */
export default {
  turbopack: { root: import.meta.dirname },
  ...(phone && { output: "export", distDir: ".next-phone" }),
};
