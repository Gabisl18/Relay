"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { ChatMenu, menuAt, MoreButton, type OpenMenu } from "@/components/ChatMenu";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { inMinutes, minutesLeft } from "@/lib/minutes";
import { usePageId } from "@/lib/page-id";
import { chatPath } from "@/lib/store-app";
import type { Chat } from "@/lib/types";

const row = (here: boolean) => `flex min-h-11 items-center gap-3 rounded-xl px-3 transition-colors ${here ? "bg-white/15 font-medium" : "hover:bg-white/10"}`;

function Entry({ to, icon, note, children }: { to: string; icon: React.ComponentProps<typeof Icon>["name"]; note?: string; children: React.ReactNode }) {
  const here = usePathname().startsWith(to);
  return (
    <Link href={to} aria-current={here ? "page" : undefined} className={row(here)}>
      <Icon name={icon} />{children}{note && <span className="ml-auto text-sm text-white/80">{note}</span>}
    </Link>
  );
}

function PastChats({ chats }: { chats: Chat[] }) {
  const open = usePageId();
  const inChat = usePathname().startsWith("/chats");
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const close = useCallback(() => setMenu(null), []);
  return (
    <>
      <ul aria-labelledby="past-chats">
        {chats.map((chat) => {
          const { chat_id, title, pinned } = chat;
          const here = inChat && chat_id === open;
          return (
            <li key={chat_id} className="relative" onContextMenu={(event) => { event.preventDefault(); setMenu(menuAt(chat, event, event.currentTarget.querySelector("button"))); }}>
              <Link href={chatPath(chat_id)} aria-current={here ? "page" : undefined} className={`${row(here)} !pr-11`}>
                {pinned && <><Icon name="pin" className="-mr-1 size-4 shrink-0" /><span className="sr-only">Pinned: </span></>}<span className="truncate">{title}</span>
              </Link>
              <MoreButton chat={chat} open={menu?.chat.chat_id === chat_id} onOpen={setMenu} className="!absolute right-0 top-0 hover:bg-white/10" />
            </li>
          );
        })}
      </ul>
      {menu && <ChatMenu key={`${menu.chat.chat_id} ${menu.x} ${menu.y}`} menu={menu} onClose={close} />}
    </>
  );
}

/** The green menu: beside the page on a computer, over it on a phone. */
export function Menu({ chats, failed, onClose }: { chats: Chat[]; failed: boolean; onClose?: () => void }) {
  const { profile } = useAccount();
  return (
    <nav aria-label="Main pages" className="flex h-full flex-col px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))]">
      <div className="mb-3 flex min-h-11 items-center justify-between pl-3">
        <Link href="/dashboard" className="flex items-center gap-2 text-xl font-semibold tracking-tight"><Logo on="menu" />Relay</Link>
        {onClose && <button className="grid size-11 place-items-center rounded-full hover:bg-white/10" aria-label="Close the menu" onClick={onClose}><Icon name="close" /></button>}
      </div>
      <Link href="/dashboard" className="mb-2 flex min-h-11 items-center gap-3 rounded-full bg-menu-button px-4 font-semibold text-on-menu-button transition-colors hover:bg-menu-button/85"><Icon name="plus" />New chat</Link>
      <Entry to="/calls" icon="phone">Calls</Entry>
      <Entry to="/voice" icon="voice" note={profile ? profile.voice ?? "Usual" : undefined}>Relay&apos;s voice</Entry>
      <div className="-mx-1 mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-2 [scrollbar-color:#ffffff66_transparent] [scrollbar-width:thin]">
        {chats.length > 0 && <p id="past-chats" className="px-3 pb-1 text-sm text-white/80">Past chats</p>}
        {failed && <p role="alert" className="px-3 text-sm">Couldn&apos;t load your past chats. They&apos;re safe, and Relay tries again on the next page.</p>}
        <Suspense><PastChats chats={chats} /></Suspense>
      </div>
      <div className="border-t border-white/20 pt-2">
        <Entry to="/help" icon="help">Help</Entry>
        <Entry to="/plan" icon="clock">{profile ? `${inMinutes(minutesLeft(profile))} left` : "Minutes"}</Entry>
        <Entry to="/settings" icon="settings">Settings</Entry>
      </div>
    </nav>
  );
}
