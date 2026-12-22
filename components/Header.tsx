"use client";

import Link from "next/link";
import { useAccount } from "@/components/AccountProvider";
import { supabase } from "@/lib/supabase";

export function Header() {
  const { ready, session, profile, signIn } = useAccount();
  return (
    <header className="border-b border-line">
      <div className={`mx-auto flex ${session ? "max-w-4xl" : "max-w-5xl"} items-center justify-between gap-4 px-4 py-3`}>
        <Link href={session ? "/dashboard" : "/"} className="flex items-center gap-2 text-xl font-semibold tracking-tight text-pine">
          <img src="/icon.svg" alt="" className="size-7" />
          Relay
        </Link>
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
        {ready && !session && (
          <nav className="flex items-center gap-6 text-sm">
            <Link href="/#how" className="hidden hover:underline sm:inline">How it works</Link>
            <Link href="/#price" className="hidden hover:underline sm:inline">Price</Link>
            <button className="btn-plain !px-3.5 !py-2" onClick={() => void signIn()}>Sign in</button>
          </nav>
        )}
      </div>
    </header>
  );
}
