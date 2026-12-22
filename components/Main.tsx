"use client";

import { usePathname } from "next/navigation";

/** The home page has full-width sections, so it sets its own width. Every other page shares one column. */
export function Main({ children }: { children: React.ReactNode }) {
  const home = usePathname() === "/";
  return <main className={home ? "flex-1" : "mx-auto w-full max-w-4xl flex-1 px-4 py-10"}>{children}</main>;
}
