"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CallView } from "@/components/CallView";
import { Notice } from "@/components/Notice";
import { callFunction, messageOf, supabase } from "@/lib/supabase";
import type { Message, Template } from "@/lib/types";

function Bubble({ sender, children }: { sender: Message["sender"]; children: React.ReactNode }) {
  const relay = sender === "relay";
  return (
    <p className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 ${relay ? "rounded-bl-sm bg-pine text-white" : "ml-auto rounded-br-sm bg-wash"}`}>
      <span className="sr-only">{relay ? "Relay: " : "You: "}</span>{children}
    </p>
  );
}

/** The conversation with Relay. Without a chatId it starts a new chat. */
export function ChatBox({ chatId }: { chatId?: string }) {
  const router = useRouter();
  const [messages, setMessages] = useState<Message[] | null>(chatId ? null : []);
  const [examples, setExamples] = useState<Template[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    if (!chatId) return;
    const { data, error: problem } = await supabase().from("messages").select("message_id, sender, body, call_id")
      .eq("chat_id", chatId).order("message_id", { ascending: false }).limit(200);
    if (problem) setError("Couldn't load this chat. Reload the page to try again.");
    else setMessages((data as Message[]).reverse());
  }, [chatId]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    // The examples are optional, so a failure here just hides them.
    if (!chatId) void supabase().from("call_templates").select("*").order("template_id").then(({ data }) => setExamples(data ?? []));
  }, [chatId]);

  const count = messages?.length ?? 0;
  const showLatest = useCallback(() => window.scrollTo(0, document.body.scrollHeight), []);
  useEffect(() => {
    if (chatId && (count || sending)) showLatest();
  }, [chatId, count, sending, showLatest]);

  async function send() {
    const message = draft.trim();
    if (!message || sending) return;
    setSending(message);
    setDraft("");
    setError(null);
    try {
      const reply = await callFunction<{ chatId: string }>("chat", { chatId, message });
      if (chatId) await load();
      else return router.push(`/chats/${reply.chatId}`);
    } catch (problem) {
      // Give the words back, so nothing has to be typed again.
      setDraft(message);
      setError(messageOf(problem));
    }
    setSending(null);
    input.current?.focus();
  }

  if (!messages) return error ? <Notice>{error}</Notice> : <p className="text-soft" role="status">Loading…</p>;
  if (chatId && !messages.length) return <Notice>This chat doesn&apos;t exist, or it belongs to another account.</Notice>;
  const lastPlan = messages.findLast((item) => item.call_id)?.message_id;

  return (
    <section>
      {!chatId && <h1 className="mb-6">What call can I make for you?</h1>}
      <div className="space-y-4" role="log" aria-label="Chat with Relay">
        {!chatId && (
          <Bubble sender="relay">
            Hi, I&apos;m Relay, an AI assistant. Tell me who to call and what you need, for you or someone you look after. I&apos;ll show you a plan before anything is dialed.
          </Bubble>
        )}
        {messages.map((item) => (
          <div key={item.message_id} className="space-y-4">
            <Bubble sender={item.sender}>{item.body}</Bubble>
            {item.call_id && <CallView id={item.call_id} inChat replaced={item.message_id !== lastPlan} onLoaded={showLatest} />}
          </div>
        ))}
        {sending && <Bubble sender="user">{sending}</Bubble>}
        {sending && <p role="status" className="text-sm text-soft">Relay is writing…</p>}
      </div>
      {!chatId && !sending && examples.length > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4" role="group" aria-label="Try an example">
          {examples.map((item) => (
            <button key={item.template_id} type="button" className="rounded-2xl border border-line p-3.5 text-left transition-colors hover:bg-wash"
              onClick={() => { setDraft(`Call ${item.business_name}. ${item.task}`); input.current?.focus(); }}>
              <span className="block text-[0.9375rem] font-semibold leading-snug">{item.title}</span>
              <span className="mt-0.5 block text-soft">{item.business_name}</span>
            </button>
          ))}
        </div>
      )}
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      <div className="sticky bottom-0 mt-6 bg-white pb-4 pt-2">
        <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void send(); }}>
          <textarea ref={input} aria-label="Message" className="field !mt-0 flex-1 resize-none" rows={2} maxLength={1000} value={draft}
            placeholder={chatId ? "Reply to Relay" : "Book a dentist cleaning for my mom, mornings are best"} onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
            }} />
          <button className="btn" disabled={!!sending || !draft.trim()}>Send</button>
        </form>
        <p className="mt-2 text-sm text-soft">Leave out card numbers, Social Security numbers and private health details.</p>
      </div>
    </section>
  );
}
