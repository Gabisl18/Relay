"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Header } from "@/components/Header";
import { Icon } from "@/components/Icon";
import { Menu } from "@/components/Menu";
import { ThemeChoice } from "@/components/ThemeChoice";
import { CHATS_CHANGED } from "@/lib/chats";
import { IN_APP } from "@/lib/store-app";
import { supabase } from "@/lib/supabase";
import type { Chat } from "@/lib/types";

const OWN_PAGES = ["/dashboard", "/chats", "/calls", "/voice", "/plan", "/settings"]; // They always need an account.
const COMPUTER = "(min-width: 64rem)"; // The same width as lg: in the classes below.

/** Everything around a page. With an account: the menu, beside the page on a computer and behind a button on a phone.
 *  For visitors: the green bar and the footer. The page itself keeps its place in both, so signing out never restarts it. */
export function Shell({ children }: { children: React.ReactNode }) {
  const { ready, session } = useAccount();
  const path = usePathname();
  const home = path === "/";
  const inside = !home && (ready ? !!session : OWN_PAGES.some((page) => path.startsWith(page)));
  const alone = IN_APP && home; // The apps' first screen fills the phone.
  const chatting = path.startsWith("/dashboard") || path.startsWith("/chats");
  const [chats, setChats] = useState<Chat[]>([]);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const userId = session?.user.id;

  useEffect(() => setChats([]), [userId]);
  useEffect(() => {
    if (!userId || home) return;
    let current = true;
    // Again on every page, because a chat may be new.
    const load = () => void supabase().from("chats").select("chat_id, title, created_at, pinned").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(30)
      .then(({ data, error }) => { if (current) { setFailed(!!error); if (data) setChats(data as Chat[]); } });
    load();
    window.addEventListener(CHATS_CHANGED, load);
    return () => { current = false; window.removeEventListener(CHATS_CHANGED, load); };
  }, [userId, home, path]);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const element = drawer.current;
    const wide = matchMedia(COMPUTER);
    const close = () => setOpen(false);
    element?.showModal();
    wide.addEventListener("change", close); // The menu is already on the page there.
    return () => { wide.removeEventListener("change", close); element?.close(); };
  }, [open]);

  return (
    <div className={inside ? "lg:flex" : ""}>
      {/* Keeps the phone's white clock and battery on green when the page scrolls. */}
      {IN_APP && <div className="fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-pine-dark" />}
      {inside && (
        <>
          <a href="#page" className="btn sr-only !fixed left-3 top-3 z-40 focus:not-sr-only focus:!px-4 focus:!py-2.5">Skip the menu</a>
          <div className="on-dark sticky top-0 hidden h-dvh w-68 shrink-0 bg-pine-dark text-white lg:block"><Menu chats={chats} failed={failed} /></div>
          <dialog ref={drawer} aria-label="Menu" className="drawer on-dark" onClose={() => setOpen(false)}
            onClick={(event) => { if (event.target === drawer.current || (event.target as Element).closest("a")) setOpen(false); }}>
            {open && <Menu chats={chats} failed={failed} onClose={() => setOpen(false)} />}
          </dialog>
        </>
      )}
      <div className="page flex min-h-dvh min-w-0 flex-1 flex-col">
        {inside ? (
          <header className="sticky top-0 z-20 flex items-center justify-between bg-paper px-2 pb-1 pt-[calc(0.25rem+env(safe-area-inset-top))] lg:hidden">
            <button className="btn-round" aria-label="Open the menu" aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="menu" className="size-6" /></button>
            <Link href="/dashboard" className="px-3 py-2 text-lg font-semibold tracking-tight">Relay</Link>
            <Link href="/dashboard" className="btn-round" aria-label="New chat"><Icon name="plus" className="size-6" /></Link>
          </header>
        ) : !alone && <Header />}
        <main id="page" className={home ? "flex-1" : `mx-auto w-full flex-1 px-4 ${!inside ? "max-w-4xl py-10"
          : chatting ? "flex max-w-[52rem] flex-col pt-3 lg:pt-8" : `${path.startsWith("/calls/") ? "max-w-5xl xl:max-w-[90rem]" : "max-w-5xl"} pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-4 lg:px-10 lg:pt-10`}`}>{children}</main>
        {!inside && !alone && (
          <footer className="border-t border-line pb-[env(safe-area-inset-bottom)] text-sm text-soft">
            <div className={`mx-auto flex flex-wrap items-center justify-between gap-4 px-4 py-6 ${home ? "max-w-5xl" : "max-w-4xl"}`}>
              <p>Relay makes the calls you don&apos;t want to make, and always says it&apos;s an AI.</p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <Link href="/privacy" className="hover:underline">Privacy</Link>
                <Link href="/terms" className="hover:underline">Terms</Link>
                <ThemeChoice />
              </div>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
