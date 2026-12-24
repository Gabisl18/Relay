"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccount } from "@/components/AccountProvider";
import { Logo } from "@/components/Logo";
import { IN_APP } from "@/lib/store-app";

/** The green bar for visitors. People who signed in have the menu in Shell.tsx instead. */
export function Header() {
  const { ready, session, signIn } = useAccount();
  const home = usePathname() === "/";
  return (
    <header className="on-dark bg-pine-dark pt-[env(safe-area-inset-top)] text-white">
      <div className={`mx-auto flex ${home ? "max-w-5xl" : "max-w-4xl"} flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3`}>
        <Link href="/" className="flex items-center gap-2 text-xl font-semibold tracking-tight"><Logo />Relay</Link>
        {ready && !session && (
          <nav aria-label="Main pages" className="flex items-center gap-6 text-sm">
            {!IN_APP && <Link href="/#how" className="hidden underline-offset-4 hover:underline sm:inline">How it works</Link>}
            {!IN_APP && <Link href="/#price" className="hidden underline-offset-4 hover:underline sm:inline">Price</Link>}
            <button className="btn-dark !px-3.5 !py-1.5" onClick={() => void signIn()}>Sign in</button>
          </nav>
        )}
      </div>
    </header>
  );
}
