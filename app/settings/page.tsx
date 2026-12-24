"use client";

import Link from "next/link";
import { useAccount } from "@/components/AccountProvider";
import { ContactsChoice } from "@/components/ContactsCard";
import { ReportProblem } from "@/components/ReportProblem";
import { SignedIn } from "@/components/SignedIn";
import { ThemeChoice } from "@/components/ThemeChoice";
import { IN_APP } from "@/lib/store-app";
import { supabase } from "@/lib/supabase";

function Row({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-5">
      <div className="max-w-md"><h2>{title}</h2><p className="text-soft">{text}</p></div>
      {children}
    </section>
  );
}

function Settings() {
  const { session, profile } = useAccount();
  return (
    <div>
      <h1>Settings</h1>
      <p className="mt-2 text-soft">{profile?.full_name}{session?.user.email && `, ${session.user.email}`}</p>
      <div className="mt-6 divide-y divide-line border-y border-line">
        <Row title="Relay's voice" text={profile?.voice ? `Relay uses the voice ${profile.voice}.` : "Relay uses its usual voice."}><Link href="/voice" className="btn-plain">Choose a voice</Link></Row>
        {IN_APP && <Row title="Contacts" text="Relay finds the person you ask it to call. The list stays on this phone."><ContactsChoice /></Row>}
        <Row title="Colors" text="Auto follows this device."><ThemeChoice /></Row>
        <Row title="Problems" text="Something wrong or offensive, or an idea? Tell us."><ReportProblem button /></Row>
        <Row title="Privacy and terms" text="What Relay keeps, who sees it, and what Relay is not for."><span className="flex gap-3"><Link href="/privacy" className="btn-plain">Privacy</Link><Link href="/terms" className="btn-plain">Terms</Link></span></Row>
        <Row title="Sign out" text="Your chats and calls stay in your account."><button className="btn-plain" onClick={() => void supabase().auth.signOut()}>Sign out</button></Row>
        <Row title="Delete account" text="Removes your chats, calls, summaries and reports for good."><Link href="/delete-account" className="btn-plain">Delete my account</Link></Row>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return <SignedIn beforeAgreeing><Settings /></SignedIn>;
}
