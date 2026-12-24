"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { Brief } from "@/components/Brief";
import { CallView } from "@/components/CallView";
import { ContactsCard } from "@/components/ContactsCard";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { Notice } from "@/components/Notice";
import { DOING, LISTENS, TalkingScreen } from "@/components/TalkingScreen";
import { askForContacts, callTo, clean, findPerson, nameIn, type Person, pickPerson, toldIn, withPerson } from "@/lib/contacts";
import { takeFirstWords } from "@/lib/first-words";
import { chatPath, IN_APP } from "@/lib/store-app";
import { callFunction, messageOf, supabase } from "@/lib/supabase";
import type { Brief as Known, Message, Template } from "@/lib/types";
import { useTalking } from "@/lib/use-talking";

let goesOn: string | null = null; // A chat that started by talking. Its own page goes on talking.
const drafts = new Map<string, string>(); // What isn't sent yet, for someone who looks at another page and comes back.

/** What the user said is in a bubble. Relay's answers are plain text, because they can be long. */
function Words({ sender, children }: { sender: Message["sender"]; children: React.ReactNode }) {
  if (sender === "user") return (
    <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-3xl rounded-br-md bg-wash px-4 py-2.5"><span className="sr-only">You: </span>{children}</p>
  );
  return (
    <div className="flex gap-3">
      <Logo on="page" className="size-6 shrink-0" />
      <p className="min-w-0 whitespace-pre-wrap break-words"><span className="sr-only">Relay: </span>{children}</p>
    </div>
  );
}

/** The conversation with Relay. Without a chatId it starts a new chat. */
export function ChatBox({ chatId }: { chatId?: string }) {
  const router = useRouter();
  const { session, profile } = useAccount();
  const mine = `${session?.user.id} ${chatId}`;
  const [messages, setMessages] = useState<Message[] | null>(chatId ? null : []);
  const [brief, setBrief] = useState<Known | null>(null);
  const [examples, setExamples] = useState<Template[]>([]);
  const [draft, setDraft] = useState(() => drafts.get(mine) ?? "");
  useEffect(() => { drafts.set(mine, draft); }, [mine, draft]);
  useEffect(() => { const words = chatId ? null : takeFirstWords(); if (words) setDraft(words); }, [chatId]);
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
  const [goingOn, setGoingOn] = useState(() => !!chatId && goesOn === chatId); // Until Relay's first answer is here.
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
      void speak(all?.at(-1)).then(() => setGoingOn(false));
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
    const called = IN_APP ? nameIn(message) : null;
    const name = called ?? (IN_APP && !chatId ? toldIn(message) : null); // Later in a chat, "tell her" is about someone Relay already knows.
    if (!name) return deliver(message, spoken);
    const found = await findPerson(name, !called).catch(() => null); // Relay then asks for the number.
    if (found && found !== "ask" && found.sure) return deliver(withPerson(message, found.sure), spoken);
    const choices = found === "ask" ? null : found?.choices ?? [];
    if (choices ? !choices.length : !mayAsk || !called) return deliver(message, spoken);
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

  const last = messages?.at(-1);
  const phase = goingOn && talking.phase === "off" ? "thinking" : talking.phase;
  // It steps aside when there's something to look at: a plan that is read out loud, or a question with buttons.
  const covered = phase !== "off" && !asking && !error && !(phase === "speaking" && last?.call_id);
  const endTalk = () => { goesOn = null; setGoingOn(false); talking.stop(); };
  const screen = covered && (
    <TalkingScreen phase={phase} words={sending ?? draft} question={last?.sender === "relay" && !last.call_id ? last.body : ""}
      onAnswer={talking.hear} onStop={endTalk} onType={() => { endTalk(); setTimeout(() => input.current?.focus()); }} />
  );
  if (!messages) return error ? <Notice>{error}</Notice> : <><p className="text-soft" role="status">Loading…</p>{screen}</>;
  if (chatId && !messages.length) return <Notice>This chat doesn&apos;t exist, or it belongs to another account.</Notice>;
  // While Relay is still asking, show what it knows. After that, the plan shows it.
  const knows = brief?.purpose && messages.length > 0 && !messages.at(-1)!.call_id && !messages.some((item) => item.call_id) ? brief : null;
  const lastPlan = messages.findLast((item) => item.call_id)?.message_id;

  const roomy = !chatId || IN_APP; // Its buttons get a line of their own.
  const composer = (
    <form className={`composer green ${roomy ? "p-2 pt-3" : "p-1.5"}`} onSubmit={(event) => { event.preventDefault(); void send(); }}>
      {talking.phase !== "off" && !covered && (
        <div className="mb-2 flex min-h-11 items-center gap-3 px-3">
          <span className={`wave !h-6 text-leaf ${talking.phase === "thinking" ? "" : "on"}`} aria-hidden="true"><i /><i /><i /><i /><i /></span>
          <div>
            <p role="status">{DOING[talking.phase]}</p>
            {talking.phase === "listening" && <p className="text-sm text-soft">{LISTENS}</p>}
          </div>
          {talking.phase === "speaking" && <button type="button" className="chip ml-auto shrink-0" onClick={talking.hear}>Answer now</button>}
        </div>
      )}
      {talking.hint && <p role="alert" className="mb-2 px-3 text-sm font-medium">{talking.hint}</p>}
      <div className={`flex flex-wrap items-end gap-1 ${roomy ? "" : "pl-3"}`}>
        <textarea ref={input} aria-label="Message" className={`max-h-52 resize-none bg-transparent text-[1.0625rem] outline-none placeholder:text-soft ${roomy ? `basis-full px-3 ${chatId ? "min-h-10" : "min-h-14"}` : "min-h-11 min-w-0 flex-1 py-2"}`} rows={roomy ? 2 : 1} maxLength={1000} value={draft}
          placeholder={chatId ? "Reply to Relay" : "Book a dentist cleaning for my mom, mornings are best"} onChange={(event) => { talking.stop(); setDraft(event.target.value); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
          }} />
        {roomy && <Link href="/voice" className="chip mb-0.5 ml-1" aria-label={`Relay's voice: ${profile?.voice ?? "the usual one"}. Change it`} title="Relay's voice"><Icon name="voice" />{profile?.voice ?? "Voice"}</Link>}
        {IN_APP && <button type="button" className="btn-round" aria-label="Choose from my contacts" title="Choose from my contacts" disabled={!!sending} onClick={() => void choosePerson()}><Icon name="person" /></button>}
        <span className="ml-auto flex gap-1">
          {talking.able && (talking.phase === "off" || covered // The talking screen has its own button to stop.
            ? <button type="button" className="btn-round" aria-label="Talk instead of typing" title="Talk instead of typing" disabled={!!sending} onClick={() => { setError(null); typed.current = draft.trim(); talking.hear(); }}><Icon name="mic" /></button>
            : <button type="button" className="btn-round" aria-label="Stop talking" title="Stop talking" onClick={talking.stop}><Icon name="stop" /></button>)}
          <button className="btn-round bg-pine text-white hover:bg-pine-dark" aria-label="Send" title="Send" disabled={!!sending || !draft.trim()}><Icon name="send" /></button>
        </span>
      </div>
    </form>
  );
  const fine = <p className="pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 text-center text-sm text-balance text-soft">{!chatId && "You'll check the plan before Relay calls anyone. "}Leave out card numbers, Social Security numbers and private health details.</p>;
  const writing = sending ? (
    <>
      <Words sender="user">{sending}</Words>
      <div className="flex gap-3 text-soft"><Logo on="page" className="size-6 shrink-0 motion-safe:animate-pulse" /><p role="status">Relay is writing…</p></div>
    </>
  ) : asking && (
    <>
      <Words sender="user">{asking.message}</Words>
      <div ref={question} className="scroll-mb-48 rounded-2xl border border-line p-5" role="group" aria-label={asking.choices ? "Who do you mean?" : "Relay and your contacts"}>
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
    const name = profile?.full_name?.trim().split(/\s+/)[0];
    // On a phone the message box is at the bottom, where a thumb reaches. On a computer it's in the middle.
    return (
      <section className="flex flex-1 flex-col">
        {!writing && <ContactsCard />}
        {writing ? <div className="mb-auto space-y-4 pb-6"><h1 className="sr-only">Chat with Relay</h1>{writing}</div> : (
          <h1 className="mt-auto pb-5 text-[2rem] leading-[1.1] lg:pb-7 lg:text-5xl lg:leading-[1.1]">
            {name && <span className="block text-soft">Hi {name}.</span>} What call don&apos;t you want to make?
          </h1>
        )}
        {error && <div className="order-1 pb-4"><Notice>{error}</Notice></div>}
        <div className="sticky bottom-0 order-3 bg-paper pt-2 lg:order-1">{composer}</div>
        {!writing && (
          <div className="order-2 mb-auto flex min-h-10 flex-wrap gap-2 pb-4 lg:pt-5" role="group" aria-label="Ideas">
            {examples.filter(({ title }) => !title.startsWith("Practice")).map((item) => (
              <button key={item.template_id} type="button" className="chip" onClick={() => { setDraft(`Call ${item.business_name}. ${item.task}`); input.current?.focus(); }}>{item.title}</button>
            ))}
          </div>
        )}
        <div className="order-4">{fine}</div>
        {screen}
      </section>
    );
  }

  return (
    <section className="flex flex-1 flex-col">
      <div className="space-y-6" role="log" aria-label="Chat with Relay">
        {messages.map((item) => (
          <div key={item.message_id} className="space-y-4">
            {/* On a wide screen the plan isn't below the message, but next to it. */}
            <Words sender={item.sender}>{item.call_id ? item.body.replace("the plan below", "the plan") : item.body}</Words>
            {item.call_id && <div className={item.message_id === lastPlan ? "beside" : ""}><CallView id={item.call_id} inChat replaced={item.message_id !== lastPlan} onLoaded={showLatest} /></div>}
          </div>
        ))}
        {writing}
      </div>
      {!asking && knows && (
        <div className="mt-4 space-y-4">
          {!sending && knows.suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2 sm:pl-9">
              {knows.suggestions.map((words) => <button key={words} type="button" className="chip" onClick={() => void send(words)}>{words}</button>)}
            </div>
          )}
          <div className="beside"><Brief brief={knows} /></div>
        </div>
      )}
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      <div className="sticky bottom-0 mt-auto bg-paper pt-6">{composer}{fine}</div>
      {screen}
    </section>
  );
}
