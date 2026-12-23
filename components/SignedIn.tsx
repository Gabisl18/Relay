"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Consent } from "@/components/Consent";
import { Notice } from "@/components/Notice";

/** Sends visitors who aren't signed in to the home page. The database's rules do the real protecting.
 *  People first agree to how the AI is used, except on pages that don't use it. */
export function SignedIn({ children, beforeAgreeing = false }: { children: React.ReactNode; beforeAgreeing?: boolean }) {
  const { ready, session, profile, error } = useAccount();
  const router = useRouter();
  useEffect(() => {
    if (ready && !session && !error) router.replace("/");
  }, [ready, session, error, router]);

  if (error) return <Notice>{error}</Notice>;
  if (!session || !profile) return <p className="text-soft" role="status">Loading…</p>;
  if (!profile.agreed_at && !beforeAgreeing) return <Consent />;
  return <>{children}</>;
}
