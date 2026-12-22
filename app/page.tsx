"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Notice } from "@/components/Notice";
import { messageOf, supabase } from "@/lib/supabase";

export default function Home() {
  const { session, error: setupError } = useAccount();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) router.replace("/dashboard");
  }, [session, router]);

  async function signIn() {
    try {
      const { error: problem } = await supabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/dashboard` },
      });
      if (problem) throw problem;
    } catch (problem) {
      setError(messageOf(problem));
    }
  }

  return (
    <div className="grid items-center gap-12 py-6 md:grid-cols-2 md:py-14">
      <div>
        <h1 className="text-4xl md:text-5xl">The phone calls you keep putting off, made for you.</h1>
        <p className="mt-5 text-lg text-soft">
          Chat with Relay about what you need: a doctor&apos;s appointment for your mom, a table for four, an answer about a bill.
          You check the plan, then its AI makes the call and writes down what happened.
        </p>
        <button className="btn mt-8" onClick={() => void signIn()}>Continue with Google</button>
        <p className="mt-3 text-sm text-soft">Your first 3 calls are free.</p>
        {(error ?? setupError) && <div className="mt-6"><Notice>{error ?? setupError}</Notice></div>}
      </div>
      <figure className="rounded-2xl bg-wash p-6">
        <div className="space-y-3">
          <p className="mr-8 rounded-2xl rounded-bl-sm bg-pine px-4 py-3 text-white">
            Hi, I&apos;m an AI assistant calling on behalf of Dana. I&apos;d like to book a table for four this Friday at seven.
          </p>
          <p className="ml-8 rounded-2xl rounded-br-sm bg-white px-4 py-3">We&apos;re full at seven. I could do seven thirty?</p>
          <p className="mr-8 rounded-2xl rounded-bl-sm bg-pine px-4 py-3 text-white">
            Seven thirty works. That&apos;s Friday, 7:30, four people, under Dana. Thank you. Goodbye.
          </p>
        </div>
        <figcaption className="mt-5 text-sm text-soft">An example call. Relay always says it&apos;s an AI first.</figcaption>
      </figure>
    </div>
  );
}
