"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChatBox } from "@/components/ChatBox";
import { Notice } from "@/components/Notice";
import { ReportProblem } from "@/components/ReportProblem";
import { SignedIn } from "@/components/SignedIn";
import { usePageId } from "@/lib/page-id";
import { supabase } from "@/lib/supabase";

export function ChatPage() {
  const id = usePageId();
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  async function remove() {
    if (!window.confirm("Delete this chat? This can't be undone. Its calls stay under Calls.")) return;
    const { error } = await supabase().from("chats").delete().eq("chat_id", id);
    if (error) setFailed(true);
    else router.push("/dashboard");
  }

  return (
    <SignedIn>
      <h1 className="sr-only">Chat with Relay</h1>
      <div className="mb-6 flex flex-wrap items-center justify-end gap-x-6 gap-y-3">
        <ReportProblem chatId={id} />
        <button className="text-sm text-soft hover:text-signal hover:underline" onClick={() => void remove()}>Delete this chat</button>
      </div>
      {failed && <div className="mb-6"><Notice>Couldn&apos;t delete the chat. Try again.</Notice></div>}
      <ChatBox key={id} chatId={id} />
    </SignedIn>
  );
}
