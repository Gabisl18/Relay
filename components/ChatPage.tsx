"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { ChatBox } from "@/components/ChatBox";
import { ChatMenu, MoreButton, type OpenMenu } from "@/components/ChatMenu";
import { ReportProblem } from "@/components/ReportProblem";
import { SignedIn } from "@/components/SignedIn";
import { CHATS_CHANGED } from "@/lib/chats";
import { usePageId } from "@/lib/page-id";
import { supabase } from "@/lib/supabase";
import type { Chat } from "@/lib/types";

export function ChatPage() {
  const id = usePageId();
  const { session } = useAccount();
  const userId = session?.user.id;
  const [chat, setChat] = useState<Chat | null>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const close = useCallback(() => setMenu(null), []);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    const load = () => void supabase().from("chats").select("chat_id, title, created_at, pinned").eq("chat_id", id).maybeSingle()
      .then(({ data }) => { if (current) setChat(data); }); // Without it there's no menu, and the chat still works.
    load();
    window.addEventListener(CHATS_CHANGED, load);
    return () => { current = false; window.removeEventListener(CHATS_CHANGED, load); };
  }, [id, userId]);

  return (
    <SignedIn>
      <h1 className="sr-only">Chat with Relay</h1>
      <div className="mb-4 flex min-h-11 flex-wrap items-center justify-end gap-x-3 gap-y-3">
        <ReportProblem chatId={id} />
        {chat?.chat_id === id && <MoreButton chat={chat} open={!!menu} onOpen={setMenu} className="text-soft hover:bg-wash hover:text-ink" />}
      </div>
      {menu && <ChatMenu menu={menu} onClose={close} />}
      <ChatBox key={id} chatId={id} />
    </SignedIn>
  );
}
