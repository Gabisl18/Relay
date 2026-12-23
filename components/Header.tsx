"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccount } from "@/components/AccountProvider";
import { supabase } from "@/lib/supabase";

export function Header() {
  const { ready, session, profile, signIn } = useAccount();
  const path = usePathname();
  const link = (here: boolean) => `whitespace-nowrap py-1 underline-offset-4 hover:underline ${here ? "font-semibold underline decoration-white decoration-2" : ""}`;
  return (
    <header className="on-dark bg-pine-dark text-white">
      <div className={`mx-auto flex ${path === "/" ? "max-w-5xl" : "max-w-4xl"} flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3`}>
        <Link href={session ? "/dashboard" : "/"} className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          {/* The same shape as app/icon.svg, in colors that show on the green bar. */}
          <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
            <path d="M8 4h16a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H13l-8 5V9a5 5 0 0 1 3-5z" className="fill-white" />
            <path d="M12 19V9h5a3 3 0 0 1 0 6h-5m4 0 4 4" className="fill-none stroke-pine-dark" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Relay
        </Link>
        {session && (
          <nav className="flex items-center gap-4 text-sm sm:gap-6">
            <Link href="/dashboard" className={link(path === "/dashboard")}>New chat</Link>
            <Link href="/calls" className={link(path.startsWith("/calls"))}>Calls</Link>
            <Link href="/credits" className={link(path === "/credits")}>
              {profile ? `${profile.credits} ${profile.credits === 1 ? "credit" : "credits"}` : "Credits"}
            </Link>
            <Link href="/voice" className={link(path === "/voice")}>Voice</Link>
            <button className="whitespace-nowrap text-white/75 hover:underline" onClick={() => void supabase().auth.signOut()}>Sign out</button>
          </nav>
        )}
        {ready && !session && (
          <nav className="flex items-center gap-6 text-sm">
            <Link href="/#how" className="hidden underline-offset-4 hover:underline sm:inline">How it works</Link>
            <Link href="/#price" className="hidden underline-offset-4 hover:underline sm:inline">Price</Link>
            <button className="btn-dark !px-3.5 !py-1.5" onClick={() => void signIn()}>Sign in</button>
          </nav>
        )}
      </div>
    </header>
  );
}
