"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeChoice } from "@/components/ThemeChoice";

/** The page and its footer. The home page has full-width sections, so it sets its own width. Every other page shares one column. */
export function Main({ children }: { children: React.ReactNode }) {
  const home = usePathname() === "/";
  return (
    <>
      <main className={home ? "flex-1" : "mx-auto w-full max-w-4xl flex-1 px-4 py-10"}>{children}</main>
      <footer className="border-t border-line text-sm text-soft">
        <div className={`mx-auto flex flex-wrap items-center justify-between gap-4 px-4 py-6 ${home ? "max-w-5xl" : "max-w-4xl"}`}>
          <p>Relay makes the calls you don&apos;t want to make, and always says it&apos;s an AI.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href="/privacy" className="hover:underline">Privacy</Link>
            <Link href="/terms" className="hover:underline">Terms</Link>
            <ThemeChoice />
          </div>
        </div>
      </footer>
    </>
  );
}
