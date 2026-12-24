"use client";

import type { Session } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { askGoogle, forgetGoogle } from "@/lib/google-sign-in";
import { setHumanVoice } from "@/lib/human-voice";
import { noticePhoneApp } from "@/lib/phone-app";
import { IN_APP, listenToPhone, openOver, returnAddress } from "@/lib/store-app";
import { messageOf, supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";

type Account = {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  error: string | null;
  refreshProfile: () => Promise<Profile | null>;
  signIn: (provider?: "google" | "apple") => Promise<void>;
};

const AccountContext = createContext<Account | null>(null);

export function useAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error("useAccount needs AccountProvider");
  return account;
}

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const userId = session?.user.id;

  useEffect(noticePhoneApp, []); // Before signing in, which drops the rest of the address.

  useEffect(() => {
    try {
      const { data } = supabase().auth.onAuthStateChange((event, next) => {
        if (event === "SIGNED_OUT") void forgetGoogle();
        setSession(next);
        setReady(true);
      });
      return () => data.subscription.unsubscribe();
    } catch (problem) {
      setError(messageOf(problem));
      setReady(true);
    }
  }, []);

  const router = useRouter();
  useEffect(() => listenToPhone({
    code: (code) => {
      void supabase().auth.exchangeCodeForSession(code).then(({ error: problem }) => problem && setError("Signing in didn't work. Try again."));
    },
    problem: () => setError("Signing in didn't work. Try again."),
    open: (path) => router.push(path),
  }), [router]);

  const signIn = useCallback(async (provider: "google" | "apple" = "google") => {
    setError(null);
    try {
      const answer = provider === "google" ? await askGoogle() : "browser";
      if (answer === "closed") return;
      if (answer !== "browser") {
        const { error: refused } = await supabase().auth.signInWithIdToken({ provider: "google", ...answer });
        if (refused) throw new Error("Signing in didn't work. Try again.");
        return;
      }
      const { data, error: problem } = await supabase().auth.signInWithOAuth({
        provider,
        options: { redirectTo: returnAddress(), skipBrowserRedirect: IN_APP },
      });
      if (problem) throw problem;
      if (IN_APP) await openOver(data.url!); // Google refuses to sign people in inside an app's own pages.
    } catch (problem) {
      setError(messageOf(problem));
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!userId) return null;
    const { data, error: problem } = await supabase()
      .from("profiles").select("user_id, full_name, minutes, voice, agreed_at, plans(minutes, carried, period_end, cancels, ended)").eq("user_id", userId).single();
    if (problem) {
      setError("Couldn't load your account. Reload the page to try again.");
      return null;
    }
    setError(null);
    setHumanVoice(data.voice);
    const loaded = data as unknown as Profile;
    setProfile(loaded);
    return loaded;
  }, [userId]);

  useEffect(() => {
    setProfile(null);
    void refreshProfile();
  }, [refreshProfile]);

  return (
    <AccountContext.Provider value={{ ready, session, profile, error, refreshProfile, signIn }}>
      {children}
    </AccountContext.Provider>
  );
}
