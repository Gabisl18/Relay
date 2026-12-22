"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Notice } from "@/components/Notice";

/** Sends visitors who aren't signed in to the home page. The database's rules do the real protecting. */
export function SignedIn({ children }: { children: React.ReactNode }) {
  const { ready, session, error } = useAccount();
  const router = useRouter();
  useEffect(() => {
    if (ready && !session && !error) router.replace("/");
  }, [ready, session, error, router]);

  if (error) return <Notice>{error}</Notice>;
  if (!session) return <p className="text-soft" role="status">Loading…</p>;
  return <>{children}</>;
}
