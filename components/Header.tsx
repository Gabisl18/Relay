"use client";

import Link from "next/link";
import { useAccount } from "@/components/AccountProvider";
import { supabase } from "@/lib/supabase";

export function Header() {
  const { session, profile } = useAccount();
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3">
        <Link href={session ? "/dashboard" : "/"} className="text-xl font-semibold tracking-tight text-pine">Relay</Link>
        {session && (
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/dashboard" className="whitespace-nowrap hover:underline">New chat</Link>
            <Link href="/calls" className="hover:underline">Calls</Link>
            <Link href="/credits" className="whitespace-nowrap hover:underline">
              {profile ? `${profile.credits} ${profile.credits === 1 ? "credit" : "credits"}` : "Credits"}
            </Link>
            <button className="whitespace-nowrap text-soft hover:underline" onClick={() => void supabase().auth.signOut()}>Sign out</button>
          </nav>
        )}
      </div>
    </header>
  );
}
