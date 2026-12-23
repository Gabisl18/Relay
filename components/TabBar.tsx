"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Icon } from "@/components/Icon";
import { IN_APP } from "@/lib/store-app";

const TABS = [
  ["/dashboard", "Chat", "chat", ["/dashboard", "/chats"]],
  ["/calls", "Calls", "phone", ["/calls"]],
  ["/credits", "Credits", "credits", ["/credits"]],
  ["/settings", "Settings", "settings", ["/settings", "/voice", "/delete-account"]],
] as const;

/** The phone apps have their main pages at the bottom, where a thumb reaches. The website has them at the top. */
export function TabBar() {
  const { session } = useAccount();
  const path = usePathname();
  const shown = IN_APP && !!session;
  useEffect(() => { document.documentElement.classList.toggle("has-tabs", shown); }, [shown]);
  if (!shown) return null;
  return (
    <nav aria-label="Main pages" className="fixed inset-x-0 bottom-0 z-10 grid h-(--tabs) grid-cols-4 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]">
      {TABS.map(([to, label, icon, pages]) => {
        const here = pages.some((page) => path.startsWith(page));
        return (
          <Link key={to} href={to} aria-current={here ? "page" : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 text-xs ${here ? "font-semibold text-leaf" : "text-soft"}`}>
            <Icon name={icon} className="size-6" />{label}
          </Link>
        );
      })}
    </nav>
  );
}
