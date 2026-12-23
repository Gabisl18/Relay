"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Brief } from "@/components/Brief";
import { CallView } from "@/components/CallView";
import { Icon } from "@/components/Icon";
import { Notice } from "@/components/Notice";
import { askForContacts, callTo, clean, findPerson, nameIn, type Person, pickPerson, withPerson } from "@/lib/contacts";
import { chatPath, IN_APP } from "@/lib/store-app";
import { callFunction, messageOf, supabase } from "@/lib/supabase";
import type { Brief as Known, Message, Template } from "@/lib/types";
import { type Phase, useTalking } from "@/lib/use-talking";

const DOING: Record<Exclude<Phase, "off">, string> = { listening: "Relay is listening…", thinking: "Relay is thinking…", speaking: "Relay is talking…" };
let goesOn: string | null = null; // A chat that started by talking. Its own page goes on talking.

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
  const [brief, setBrief] = useState<Known | null>(null);
  const [examples, setExamples] = useState<Template[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  /** A message that waits for the user: whether Relay may look in the contacts, or whom they meant. */
  const [asking, setAsking] = useState<{ message: string; name: string; spoken: boolean; choices: Person[] | null } | null>(null);
  const question = useRef<HTMLDivElement>(null);
  useEffect(() => { if (asking) question.current?.scrollIntoView({ block: "nearest" }); }, [asking]);
  const typed = useRef(""); // What was in the box before the user started to talk.
  const together = (words: string) => `${typed.current} ${words}`.trim().slice(0, 1000);
  const talking = useTalking({ words: (words) => setDraft(together(words)), said: (words) => void send(together(words)) });

  const load = useCallback(async () => {
    if (!chatId) return;
    const [{ data, error: problem }, chat] = await Promise.all([
      supabase().from("messages").select("message_id, sender, body, call_id")
        .eq("chat_id", chatId).order("message_id", { ascending: false }).limit(200),
      supabase().from("chats").select("brief").eq("chat_id", chatId).maybeSingle(),
    ]);
    if (problem) return setError("Couldn't load this chat. Reload the page to try again.");
    setBrief(chat.data?.brief ?? null); // Optional, so a failure here just hides it.
    const all = (data as Message[]).reverse();
    setMessages(all);
    return all;
  }, [chatId]);
  const { answer } = talking;
  /** Says Relay's last message. A plan is read out loud, and then the user has to press something. */
  const speak = useCallback(async (message: Message | undefined) => {
    if (!message || message.sender !== "relay") return;
    if (!message.call_id) return answer(message.body, true);
    const { data } = await supabase().from("calls").select("business_name, task").eq("call_id", message.call_id).maybeSingle();
    answer(data ? `Here's the plan for ${data.business_name}. ${data.task} Check it on the screen, then choose a button to start.` : message.body, false);
  }, [answer]);
  useEffect(() => {
    void load().then((all) => {
      if (!chatId || goesOn !== chatId) return;
      goesOn = null;
      void speak(all?.at(-1));
    });
  }, [load, chatId, speak]);

  useEffect(() => {
    // The examples are optional, so a failure here just hides them.
    if (!chatId) void supabase().from("call_templates").select("*").order("template_id").then(({ data }) => setExamples(data ?? []));
  }, [chatId]);

  const count = messages?.length ?? 0;
  const showLatest = useCallback(() => window.scrollTo(0, document.body.scrollHeight), []);
  useEffect(() => {
    if (chatId && (count || sending)) showLatest();
  }, [chatId, count, sending, showLatest]);

  /** In the apps, a name that the user asked to call is looked up on the phone first. */
  async function send(words = draft, mayAsk = true, spoken = talking.isOn()) {
    const message = words.trim();
    if (!message || sending) return;
    setSending(message);
    setDraft("");
    typed.current = "";
    setError(null);
    setAsking(null);
    if (spoken) talking.wait();
    const name = IN_APP ? nameIn(message) : null;
    if (!name) return deliver(message, spoken);
    const found = await findPerson(name).catch(() => null); // Relay then asks for the number.
    if (found && found !== "ask" && found.sure) return deliver(withPerson(message, found.sure), spoken);
    const choices = found === "ask" ? null : found?.choices ?? [];
    if (choices ? !choices.length : !mayAsk) return deliver(message, spoken);
    setSending(null);
    setAsking({ message, name, spoken, choices });
    if (spoken) talking.answer(choices ? `Who do you mean by ${name}? Choose on the screen.` : "Relay needs your contacts for that. Look at the screen.", false);
  }

  async function deliver(message: string, spoken: boolean) {
    setSending(message);
    setAsking(null);
    if (spoken) talking.wait();
    try {
      const reply = await callFunction<{ chatId: string }>("chat", { chatId, message });
      if (!chatId) {
        if (spoken && talking.isOn()) goesOn = reply.chatId;
        return router.push(chatPath(reply.chatId));
      }
      const all = await load();
      if (spoken && talking.isOn()) void speak(all?.at(-1));
    } catch (problem) {
      // Give the words back, so nothing has to be typed again.
      setDraft(message);
      setError(messageOf(problem));
      talking.stop();
    }
    setSending(null);
    if (!spoken) input.current?.focus(); // While talking, a phone's keyboard would only be in the way.
  }

  async function allowContacts() {
    const { message, spoken } = asking!;
    await askForContacts().catch(() => {});
    await send(message, false, spoken);
  }

  async function choosePerson() {
    talking.stop();
    const person = await pickPerson().catch(() => null);
    if (!person) return;
    setDraft((words) => (words.trim() || chatId ? withPerson(words.trim(), person) : callTo(person)));
    input.current?.focus();
  }

  if (!messages) return error ? <Notice>{error}</Notice> : <p className="text-soft" role="status">Loading…</p>;
  if (chatId && !messages.length) return <Notice>This chat doesn&apos;t exist, or it belongs to another account.</Notice>;
  // While Relay is still asking, show what it knows. After that, the plan shows it.
  const knows = brief?.purpose && messages.length > 0 && !messages.at(-1)!.call_id && !messages.some((item) => item.call_id) ? brief : null;
  const lastPlan = messages.findLast((item) => item.call_id)?.message_id;

  const composer = (
    <>
      {talking.phase !== "off" && (
        <div className="mb-2 flex min-h-11 items-center gap-3">
          <span className={`wave !h-6 ${talking.phase === "thinking" ? "" : "on"} ${chatId ? "text-leaf" : "text-sun"}`} aria-hidden="true"><i /><i /><i /><i /><i /></span>
          <p role="status">{DOING[talking.phase]}</p>
          {talking.phase === "speaking" && <button type="button" className={`ml-auto ${chatId ? "btn-plain" : "btn-dark"}`} onClick={talking.hear}>Answer now</button>}
        </div>
      )}
      <form className={`flex items-end justify-end gap-2 ${IN_APP ? "flex-wrap sm:flex-nowrap" : ""}`} onSubmit={(event) => { event.preventDefault(); void send(); }}>
        <textarea ref={input} aria-label="Message" className={`field !mt-0 flex-1 resize-none text-ink ${IN_APP ? "basis-full sm:basis-0" : ""}`} rows={chatId ? 2 : 3} maxLength={1000} value={draft}
          placeholder={chatId ? "Reply to Relay" : "Book a dentist cleaning for my mom, mornings are best"} onChange={(event) => { talking.stop(); setDraft(event.target.value); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
          }} />
        {IN_APP && <button type="button" className="btn-icon" aria-label="Choose from my contacts" title="Choose from my contacts" disabled={!!sending} onClick={() => void choosePerson()}><Icon name="person" /></button>}
        {talking.able && (talking.phase === "off"
          ? <button type="button" className="btn-icon" aria-label="Talk instead of typing" title="Talk instead of typing" disabled={!!sending} onClick={() => { typed.current = draft.trim(); talking.hear(); }}><Icon name="mic" /></button>
          : <button type="button" className="btn-icon" aria-label="Stop talking" title="Stop talking" onClick={talking.stop}><Icon name="stop" /></button>)}
        <button className={chatId ? "btn" : "btn-white"} disabled={!!sending || !draft.trim()}>Send</button>
      </form>
      <p className={`mt-2 text-sm ${chatId ? "text-soft" : "text-white/80"}`}>{talking.hint && <span role="alert" className="mb-1 block font-medium">{talking.hint}</span>}Leave out card numbers, Social Security numbers and private health details.{talking.phase === "listening" && ` Your ${IN_APP ? "phone" : "browser"} turns your voice into text, and may send the sound to its maker for that.`}</p>
    </>
  );
  const writing = sending ? (
    <>
      <Bubble sender="user">{sending}</Bubble>
      <p role="status" className="text-sm text-soft">Relay is writing…</p>
    </>
  ) : asking && (
    <>
      <Bubble sender="user">{asking.message}</Bubble>
      <div ref={question} className="scroll-mb-[calc(var(--tabs)+1rem)] rounded-2xl border border-line p-5" role="group" aria-label={asking.choices ? "Who do you mean?" : "Relay and your contacts"}>
        {asking.choices ? (
          <>
            <h2>Who do you mean?</h2>
            <div className="mt-3 space-y-2">
              {asking.choices.map((person) => (
                <button key={person.name + person.number} type="button" className="btn-plain w-full flex-wrap !justify-between gap-x-4 text-left" onClick={() => void deliver(withPerson(asking.message, person), asking.spoken)}>
                  <span>{person.name}</span><span className="text-sm text-soft">{person.label && `${person.label}, `}{clean(person.number)}</span>
                </button>
              ))}
              <button type="button" className="px-4 py-2 font-medium text-leaf hover:underline" onClick={() => void deliver(asking.message, asking.spoken)}>None of these</button>
            </div>
          </>
        ) : (
          <>
            <h2>Let Relay find {asking.name} in your contacts</h2>
            <p className="mt-2">Your phone looks up the name you say. Your contact list stays on this phone. Relay, Google&apos;s AI and the phone company only get the name and number of the person you want to call.</p>
            <button type="button" className="btn mt-4" onClick={() => void allowContacts()}>Continue</button>
          </>
        )}
      </div>
    </>
  );

  if (!chatId) {
    return (
      <section>
        <div className="band on-dark -mt-[41px] bg-pine-dark pb-10 pt-9 text-white md:pb-14 md:pt-12">
          <h1 className="text-4xl md:text-5xl">What call don&apos;t you want to make?</h1>
          <p className="mb-6 mt-3 text-lg text-white/85">Tell Relay who to call and what to say. You&apos;ll check the plan before Relay does anything.</p>
          {composer}
        </div>
        {error && <div className="mt-6"><Notice>{error}</Notice></div>}
        {writing ? <div className="mt-8 space-y-4">{writing}</div> : examples.length > 0 && (
          <div className="mt-8">
            <h2 className="text-2xl tracking-tight">Or start with an example</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {examples.map((item) => (
                <button key={item.template_id} type="button" className="flex flex-col items-start rounded-xl bg-wash p-4 text-left transition-colors hover:bg-line/70"
                  onClick={() => { setDraft(`Call ${item.business_name}. ${item.task}`); input.current?.focus(); }}>
                  <span className="block font-semibold text-leaf">{item.title}</span>
                  <span className="mt-1 block text-sm text-soft">{item.task}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section>
      <div className="space-y-4" role="log" aria-label="Chat with Relay">
        {messages.map((item) => (
          <div key={item.message_id} className="space-y-4">
            <Bubble sender={item.sender}>{item.body}</Bubble>
            {item.call_id && <CallView id={item.call_id} inChat replaced={item.message_id !== lastPlan} onLoaded={showLatest} />}
          </div>
        ))}
        {writing}
      </div>
      {!sending && !asking && knows && (
        <div className="mt-4 space-y-4">
          {knows.suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {knows.suggestions.map((words) => <button key={words} type="button" className="btn-plain" onClick={() => void send(words)}>{words}</button>)}
            </div>
          )}
          <Brief brief={knows} />
        </div>
      )}
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      <div className="sticky bottom-(--tabs) mt-6 bg-paper pb-4 pt-2">{composer}</div>
    </section>
  );
}
