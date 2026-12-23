"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CallGuide } from "@/components/CallGuide";
import { ChatBox } from "@/components/ChatBox";
import { Notice } from "@/components/Notice";
import { SignedIn } from "@/components/SignedIn";
import { chatPath } from "@/lib/store-app";
import { supabase } from "@/lib/supabase";
import type { Chat } from "@/lib/types";

function PastChats() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    void supabase().from("chats").select("chat_id, title, created_at").order("created_at", { ascending: false }).limit(30)
      .then(({ data, error: problem }) => (problem ? setError(true) : setChats(data as Chat[])));
  }, []);

  if (error) return <div className="mt-10"><Notice>Couldn&apos;t load your past chats. Reload the page to try again.</Notice></div>;
  if (!chats.length) return null;
  return (
    <section className="mt-10">
      <h2 className="text-2xl tracking-tight">Past chats</h2>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {chats.map((chat) => (
          <li key={chat.chat_id}>
            <Link href={chatPath(chat.chat_id)} className="flex justify-between gap-4 px-2 py-3 hover:bg-wash">
              <span className="truncate">{chat.title}</span>
              <span className="shrink-0 text-sm text-soft">{new Date(chat.created_at).toLocaleDateString()}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Dashboard() {
  return <SignedIn><ChatBox /><PastChats /><CallGuide /></SignedIn>;
}
