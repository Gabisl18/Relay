"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { setHumanVoice } from "@/lib/human-voice";
import { noticePhoneApp } from "@/lib/phone-app";
import { messageOf, supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";

type Account = {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  error: string | null;
  refreshProfile: () => Promise<Profile | null>;
  signIn: () => Promise<void>;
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
      const { data } = supabase().auth.onAuthStateChange((_event, next) => {
        setSession(next);
        setReady(true);
      });
      return () => data.subscription.unsubscribe();
    } catch (problem) {
      setError(messageOf(problem));
      setReady(true);
    }
  }, []);

  const signIn = useCallback(async () => {
    setError(null);
    try {
      const { error: problem } = await supabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/dashboard` },
      });
      if (problem) throw problem;
    } catch (problem) {
      setError(messageOf(problem));
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!userId) return null;
    const { data, error: problem } = await supabase()
      .from("profiles").select("user_id, full_name, credits, voice, agreed_at").eq("user_id", userId).single();
    if (problem) {
      setError("Couldn't load your account. Reload the page to try again.");
      return null;
    }
    setError(null);
    setHumanVoice(data.voice);
    setProfile(data);
    return data as Profile;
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
