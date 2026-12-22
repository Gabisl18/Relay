"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccount } from "@/components/AccountProvider";
import { supabase } from "@/lib/supabase";

export function Header() {
  const { session, profile } = useAccount();
  const path = usePathname();
  const link = (here: boolean) => `whitespace-nowrap py-1 underline-offset-4 hover:underline ${here ? "font-semibold underline decoration-sun decoration-2" : ""}`;
  return (
    <header className="on-dark bg-pine-dark text-white">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
        <Link href={session ? "/dashboard" : "/"} className="text-xl font-semibold tracking-tight">Relay</Link>
        {session && (
          <nav className="flex items-center gap-4 text-sm sm:gap-6">
            <Link href="/dashboard" className={link(path === "/dashboard")}>New chat</Link>
            <Link href="/calls" className={link(path.startsWith("/calls"))}>Calls</Link>
            <Link href="/credits" className={link(path === "/credits")}>
              {profile ? `${profile.credits} ${profile.credits === 1 ? "credit" : "credits"}` : "Credits"}
            </Link>
            <button className="whitespace-nowrap text-white/75 hover:underline" onClick={() => void supabase().auth.signOut()}>Sign out</button>
          </nav>
        )}
      </div>
    </header>
  );
}
