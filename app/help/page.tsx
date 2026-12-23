import type { Metadata } from "next";
import Link from "next/link";
import { CallGuide } from "@/components/CallGuide";

export const metadata: Metadata = { title: "Help: Relay" };

export default function Help() {
  return (
    <div className="space-y-12">
      <h1>Help</h1>
      <CallGuide />
      <section>
        <h2 className="text-2xl tracking-tight">Something wrong, or an idea?</h2>
        <p className="mt-2 text-soft">Open the chat or call and choose <strong>Report a problem</strong>. For anything else, choose <strong>Write to us</strong> in Settings.</p>
        <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 font-medium text-leaf underline"><Link href="/settings">Settings</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></p>
      </section>
    </div>
  );
}
