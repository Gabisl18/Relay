"use client";

import Link from "next/link";
import { useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Logo } from "@/components/Logo";
import { Notice } from "@/components/Notice";
import { APPLE_SIGN_IN } from "@/lib/store-app";

/** Google asks for its own colors here. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** The apps' first screen. The website has a longer page in app/page.tsx. */
export function Welcome() {
  const { ready, session, error, signIn } = useAccount();
  const [busy, setBusy] = useState(false);

  async function enter(provider: "google" | "apple") {
    setBusy(true);
    await signIn(provider);
    setBusy(false);
  }

  return (
    <section className="on-dark flex min-h-dvh flex-col items-center bg-pine-dark px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))] text-center text-white">
      <div className="flex flex-1 flex-col items-center justify-center">
        <Logo className="size-20" />
        {ready && !session ? (
          <>
            <h1 className="mt-7 max-w-sm text-[2.25rem] leading-[1.1] text-balance">Relay makes the calls you don&apos;t want to make.</h1>
            <p className="mt-4 max-w-xs text-lg text-white/85">Tell it what you need, check the plan, and its AI makes the call.</p>
          </>
        ) : <p className="sr-only" role="status">Opening Relay…</p>}
      </div>
      {ready && !session && (
        <div className="w-full max-w-sm space-y-3">
          {error && <div className="rounded-lg bg-paper text-left text-ink"><Notice>{error}</Notice></div>}
          <button className="btn-white w-full gap-3 !rounded-full !py-3.5 text-lg" disabled={busy} onClick={() => void enter("google")}><GoogleMark />Continue with Google</button>
          {APPLE_SIGN_IN && <button className="btn-dark w-full !rounded-full !py-3.5 text-lg" disabled={busy} onClick={() => void enter("apple")}>Continue with Apple</button>}
          <p className="pt-3 text-sm text-white/80"><Link href="/terms" className="px-2 py-2 underline underline-offset-4">Terms</Link><Link href="/privacy" className="px-2 py-2 underline underline-offset-4">Privacy</Link></p>
        </div>
      )}
    </section>
  );
}
