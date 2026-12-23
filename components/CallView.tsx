"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { AppCall } from "@/components/AppCall";
import { CALLS_CHANGED } from "@/components/CallList";
import { Icon } from "@/components/Icon";
import { Notice } from "@/components/Notice";
import { NumberChoices } from "@/components/NumberChoices";
import { ReportProblem } from "@/components/ReportProblem";
import { ScheduleCall, ScheduledCall } from "@/components/ScheduleCall";
import { StatusLabel } from "@/components/StatusLabel";
import { startOnPhone, startTalking, TalkCall } from "@/components/TalkCall";
import { Transcript } from "@/components/Transcript";
import { calendarFile, eventDay } from "@/lib/calendar";
import { askToNotify, canNotify, noticeEnded, willNotify } from "@/lib/call-ended";
import { inMinutes, minutesLeft } from "@/lib/minutes";
import { appLink, hasPhoneApp, onAndroid, rememberPhoneApp, saveKey } from "@/lib/phone-app";
import { readable } from "@/lib/phone-number";
import { callPath, canShare, IN_APP, openOver, saveFile, shareText } from "@/lib/store-app";
import { callFunction, messageOf, supabase } from "@/lib/supabase";
import type { Call } from "@/lib/types";
import { OWN_VOICE, withCopiedVoice } from "@/lib/voices";
import { rulesFor, type Rules } from "@/supabase/functions/_shared/calling-rules";

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h2>{title}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
    </div>
  );
}

/** What Relay may do on this call. The server follows the same rules. */
function Allowed({ rules, hasNumber }: { rules: Rules; hasNumber: boolean }) {
  const rows = [
    ["Purpose", rules.purpose],
    ["Likely state", rules.state ? `${rules.state}, ${rules.areaCode ? `from area code ${rules.areaCode}` : "from what you said"}` : hasNumber ? "Not clear from this number" : "Unknown, because there's no phone number"],
    ["Says it's an AI", "Always, in the first sentence"],
    ["Written notes", rules.askFirst ? "Asks first, and keeps nothing without a yes" : "Tells them at the start, and erases everything if they object"],
    ["Audio recording", "Off on every call"],
    ...(rules.realCall && rules.needsYes ? [["Real call", "Only if this person agreed to a call from an AI"]] : []),
    ...(rules.realCall ? [] : [["Real call", "Not allowed for this purpose. Practice only."]]),
  ];
  return (
    <details className="group py-3">
      <summary className="flex cursor-pointer list-none gap-3 [&::-webkit-details-marker]:hidden">
        <Icon name="check" className="mt-0.5 size-5 shrink-0 text-leaf" />
        <span>
          Relay says it&apos;s an AI first, and {rules.askFirst ? "asks before it takes notes" : "says that it takes notes"}. {rules.state ? `Likely ${rules.state}.` : "State unknown."}
          {!rules.realCall && <strong className="block font-semibold">Practice only. A real call isn&apos;t allowed for this purpose.</strong>}
          <span className="block text-sm font-medium text-leaf group-open:hidden">See what&apos;s allowed on this call</span>
        </span>
      </summary>
      <h3 className="mt-4 font-semibold">What&apos;s allowed on this call</h3>
      <dl className="mt-1 divide-y divide-line">
        {rows.map(([name, value]) => (
          <div key={name} className="py-2">
            <dt className="text-sm text-soft">{name}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-sm text-soft">People keep their number when they move, so the state is a guess. This isn&apos;t legal advice.</p>
    </details>
  );
}

function Choice({ icon, title, children, main = false, disabled, onClick }: {
  icon: React.ComponentProps<typeof Icon>["name"]; title: string; children: React.ReactNode; main?: boolean; disabled: boolean; onClick: () => void;
}) {
  return (
    <button disabled={disabled} onClick={onClick}
      className={`flex w-full items-center gap-4 rounded-xl p-4 text-left transition-colors disabled:opacity-60 ${main ? "bg-pine text-white hover:bg-pine-dark" : "bg-wash hover:bg-line/70"}`}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-paper text-leaf"><Icon name={icon} /></span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className={`block text-sm ${main ? "text-white/85" : "text-soft"}`}>{children}</span>
      </span>
    </button>
  );
}

/** The result as a message to someone else. It leaves out the transcript, which has the other person's words. */
const shareable = (call: Call) => [
  `${call.mode === "practice" ? "Practice call" : "Call"} to ${call.business_name}: ${call.summary}`,
  ...call.details.map((detail) => `- ${detail}`),
  ...(call.next_steps.length ? ["To do:", ...call.next_steps.map((step) => `- ${step}`)] : []),
].join("\n");

/** Offers a notice for when the call ends, so nobody has to watch the page. */
function TellMe() {
  const [state, setState] = useState<"ask" | "on" | null>(null);
  useEffect(() => setState(willNotify() ? "on" : canNotify() ? "ask" : null), []);
  if (!state) return null;
  if (state === "on") return <span className="mt-1 block text-sm text-soft">You can look at something else. We&apos;ll tell you when it ends, as long as this page stays open.</span>;
  return <button className="mt-2 block font-medium text-leaf hover:underline" onClick={() => void askToNotify().then((yes) => setState(yes ? "on" : null))}>Tell me when it ends</button>;
}

/** A call: its plan, its progress and its result. In a chat it is a card; on its own page it shows everything. */
export function CallView({ id, inChat = false, replaced = false, onLoaded }: {
  id: string; inChat?: boolean; replaced?: boolean; onLoaded?: () => void;
}) {
  const router = useRouter();
  const about = useId();
  const { profile, refreshProfile } = useAccount();
  const [call, setCall] = useState<Call | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [placing, setPlacing] = useState<"practice" | "real" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refused = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) refused.current?.scrollIntoView({ block: "nearest" }); }, [error]); // It may be below the screen.
  const [agreed, setAgreed] = useState(false);
  const [more, setMore] = useState<"practice" | "schedule" | null>(null); // What is open under the main button.
  const [hangUp, setHangUp] = useState(false);
  const [ownNumber, setOwnNumber] = useState<string | null>(null); // A Relay number that the user pays for.
  const [app, setApp] = useState(false); // The Relay Phone app is on this phone.
  const [android, setAndroid] = useState(false);
  const [sharing, setSharing] = useState(false);
  useEffect(() => { setApp(!IN_APP && hasPhoneApp()); setAndroid(onAndroid()); setSharing(canShare()); }, []);

  const load = useCallback(async () => {
    const { data, error: problem } = await supabase().from("calls").select("*").eq("call_id", id).maybeSingle();
    if (problem || !data) setMissing(true);
    else setCall(data as Call);
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const planned = call?.status === "planned" && !!call.phone_number;
  useEffect(() => {
    if (!planned) return;
    void supabase().from("relay_numbers").select("phone_number").eq("status", "active").limit(1)
      .then(({ data }) => setOwnNumber((data?.[0]?.phone_number as string | undefined) ?? null));
  }, [planned]);

  // The card appears after the messages, so tell the chat to scroll down to it.
  const loaded = call !== null;
  useEffect(() => { if (loaded) onLoaded?.(); }, [loaded, onLoaded]);

  // While a call is going, ask every 5 seconds whether it has ended.
  const calling = call?.status === "calling";
  // This browser does the talking when there's a transcript already and Twilio didn't make the call.
  const talking = calling && !!call.transcript && !call.phone_call_id;
  useEffect(() => {
    if (!calling || talking || busy) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        await callFunction("check-call", { callId: id });
        if (!stopped) setError(null);
      } catch (problem) {
        if (!stopped) setError(messageOf(problem));
      }
      if (stopped) return;
      await load();
      if (!stopped) timer = setTimeout(ask, 5000);
    };
    timer = setTimeout(ask, 5000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [calling, talking, busy, id, load]);

  useEffect(() => {
    if (call?.status === "completed" || call?.status === "failed") void refreshProfile();
  }, [call?.status, refreshProfile]);

  const status = call?.status;
  const before = useRef(status);
  useEffect(() => {
    if (before.current === "calling" && (status === "completed" || status === "failed")) noticeEnded(id, status === "failed");
    if (before.current && before.current !== status) window.dispatchEvent(new Event(CALLS_CHANGED));
    before.current = status;
  }, [status, id]);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  }

  const place = (mode: "practice" | "real") => act(async () => {
    setPlacing(mode);
    try {
      await callFunction("place-call", { callId: id, mode, personAgreed: agreed });
    } finally {
      await Promise.all([load(), refreshProfile()]);
      setPlacing(null);
    }
  });

  const again = () => act(async () => {
    const { callId } = await callFunction<{ callId: string }>("repeat-call", { callId: id });
    router.push(callPath(callId));
  });

  const choose = (choice: number) => act(async () => {
    try {
      await callFunction("choose-number", { callId: id, choice });
    } finally {
      await load();
    }
  });

  const talk = (onPhone = false) => act(async () => {
    try {
      await (onPhone ? startOnPhone(id, agreed) : startTalking(id));
    } finally {
      await Promise.all([load(), refreshProfile()]);
    }
    if (inChat) router.push(callPath(id)); // The chat's own message box would be confusing during a call.
  });

  /** One press: the app opens and calls right away. */
  const callInApp = () => act(async () => {
    try {
      const { appKey } = await startOnPhone(id, agreed);
      saveKey(id, appKey);
      rememberPhoneApp();
      window.location.href = appLink(id, appKey, window.location.origin);
    } finally {
      await Promise.all([load(), refreshProfile()]);
    }
  });

  const download = () => act(async () => {
    const { data, error: problem } = await supabase().storage.from("call-reports")
      .createSignedUrl(call!.report_path!, 60, { download: `relay-${call!.business_name.replace(/[^a-z0-9]+/gi, "-")}.pdf` });
    if (problem) throw new Error("Couldn't get the report. Try again.");
    if (IN_APP) await openOver(data.signedUrl);
    else window.location.href = data.signedUrl;
  });

  const addToCalendar = () => void saveFile("relay-event.ics", calendarFile(call!.event!, id, call!.summary ?? ""), "text/calendar");

  const remove = () => act(async () => {
    if (!window.confirm("Delete this call and its report? This can't be undone.")) return;
    if (call?.report_path) {
      const { error: problem } = await supabase().storage.from("call-reports").remove([call.report_path]);
      if (problem) throw new Error("Couldn't delete the report. Try again.");
    }
    const { error: problem } = await supabase().from("calls").delete().eq("call_id", id);
    if (problem) throw new Error("Couldn't delete the call. Try again.");
    router.push("/calls");
  });

  if (missing) return <Notice>This call doesn&apos;t exist, or it belongs to another account.</Notice>;
  if (!call) return <p className="text-soft" role="status">Loading…</p>;
  const noMinutes = !!profile && minutesLeft(profile) <= 0;
  const rules = rulesFor(call);
  const real = !!call.phone_number && rules.realCall;
  const waiting = rules.needsYes && !agreed;
  const cantPay = real && !app && noMinutes; // Calls from the user's own phone are free.
  const otherWays = [
    ...(app && ownNumber ? [<Choice key="number" icon="phone" title="Call from my Relay number" disabled={busy || waiting || noMinutes} onClick={() => void place("real")}>
      {noMinutes ? "You're out of minutes." : waiting ? "Check the box above first." : `They see ${readable(ownNumber)}, and your phone isn't used.`}
    </Choice>] : []),
    ...(!app && android ? [<Choice key="app" icon="phone" title="Call with the Relay Phone app" disabled={busy || waiting} onClick={() => void callInApp()}>
      {waiting ? "Check the box above first." : "They see your number, and Relay does all the talking. The app has to be on this phone."}
    </Choice>] : []),
    ...(!app && !android ? [<Choice key="phone" icon="phone" title="Call from my phone" disabled={busy || waiting} onClick={() => void talk(true)}>
      {waiting ? "Check the box above first." : "They see your number. You start the call yourself, on a phone connected to this computer. It uses no minutes. Still being tested."}
    </Choice>] : []),
  ];

  const listens = IN_APP ? "When Relay listens to you, your phone may send the sound to Google or Apple to turn it into text. Relay saves only the text."
    : "When Relay listens through this computer, your browser may send the sound to Google or Microsoft to turn it into text. Relay saves only the text.";
  const practice = (
    <div className="space-y-2">
      <Choice main={!real} icon="mic" title="Talk to Relay yourself" disabled={busy} onClick={() => void talk()}>You play the person who answers, out loud or by typing. Nobody&apos;s phone rings.</Choice>
      <Choice icon="play" title="Run a practice call" disabled={busy} onClick={() => void place("practice")}>The AI plays both sides, and you listen to it afterwards. Nobody&apos;s phone rings.</Choice>
      <p className="text-sm text-soft">Free, up to 10 a day. {listens}</p>
    </div>
  );

  return (
    <article className={inChat ? "flex flex-col gap-5 rounded-2xl border border-line p-5" : "space-y-8"}>
      <div>
        {!inChat && <Link href="/calls" className="text-sm text-soft hover:underline xl:hidden">← All calls</Link>}
        <div className={`flex flex-wrap items-baseline justify-between gap-3 ${inChat ? "" : "mt-3 xl:mt-0"}`}>
          {inChat ? <h2 className="text-xl leading-tight">{call.business_name}</h2> : <h1>{call.business_name}</h1>}
          <StatusLabel call={call} />
        </div>
        {call.phone_number && <p className="text-soft">{readable(call.phone_number)}</p>}
        <p className="mt-2 max-w-2xl">{call.task}</p>
      </div>

      {error && error !== call.error && call.status !== "planned" && <Notice>{error}</Notice>}

      {call.status === "planned" && replaced && <p className="text-sm text-soft">There&apos;s a newer plan below.</p>}

      {call.status === "planned" && (call.scheduled_at ? <ScheduledCall call={call} reload={load} /> : call.error && <Notice>{call.error}</Notice>)}

      {call.status === "planned" && !replaced && (
        <section className={`flex flex-1 flex-col gap-5 ${inChat ? "" : "max-w-2xl"}`}>
          <div>
            <h2 className="text-sm font-normal text-soft">Relay&apos;s first words</h2>
            <p>“{profile?.voice === OWN_VOICE ? withCopiedVoice(call.opening_line) : call.opening_line}”</p>
          </div>
          <div className="divide-y divide-line border-y border-line">
            <Allowed rules={rules} hasNumber={!!call.phone_number} />
            <details className="py-3">
              <summary className="cursor-pointer font-medium">Everything Relay will be told</summary>
              <p className="mt-3 whitespace-pre-wrap text-sm">{call.instructions}</p>
            </details>
          </div>
          {rules.realCall && <NumberChoices call={call} busy={busy} onChoose={(choice) => void choose(choice)} />}
          <div className="mt-auto space-y-3">
            {call.scheduled_at && <h2>Or run it now</h2>}
            {!call.phone_number && !call.number_choices && rules.realCall && (
              <p className="rounded-lg bg-sun/30 px-4 py-3">This plan has no phone number, so Relay can&apos;t make a real call. {inChat ? "Send the full number in the chat, like 212 555 0123." : "Go back to the chat and send the full number, like 212 555 0123."}</p>
            )}
            {real && rules.needsYes && (
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 size-5 shrink-0 accent-leaf" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
                <span>This person told me it&apos;s OK for an AI to call them. <span className="text-soft">US rules generally require that before an AI calls a cell phone.</span></span>
              </label>
            )}
            {cantPay && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sun/30 px-4 py-3">
                <p>You&apos;re out of minutes for real calls. Practice calls are still free.</p>
                {!IN_APP && <Link href="/plan" className="btn">Get more minutes</Link>}
              </div>
            )}
            {real ? (
              <>
                <button className="btn min-h-12 w-full gap-2.5 !rounded-full text-lg" aria-describedby={about} disabled={busy || waiting || cantPay} onClick={() => void (app ? callInApp() : place("real"))}><Icon name="phone" />Call now</button>
                <p id={about} className="text-sm text-soft">
                  {waiting ? "Check the box above first." : `Rings ${readable(call.phone_number!)} right away${app ? " from your own number. Relay does all the talking."
                    : `. Relay does all the talking, and your phone isn't used. They see ${ownNumber && ownNumber !== call.phone_number ? `your Relay number, ${readable(ownNumber)}` : "Relay's number"}.`}`} {app ? "It uses no minutes" : "It uses minutes only if they talk with Relay"}, and Relay saves only text.
                </p>
                {error && <div ref={refused} className="scroll-mb-40"><Notice>{error}</Notice></div>}
                <div className="flex flex-wrap gap-2">
                  <button className={`chip flex-1 justify-center whitespace-nowrap !px-3 text-[0.9375rem] ${more === "practice" ? "bg-wash" : ""}`} aria-expanded={more === "practice"} onClick={() => setMore(more === "practice" ? null : "practice")}>Practice first</button>
                  {!call.scheduled_at && !cantPay && <button className={`chip flex-1 justify-center whitespace-nowrap !px-3 text-[0.9375rem] ${more === "schedule" ? "bg-wash" : ""}`} aria-expanded={more === "schedule"} onClick={() => setMore(more === "schedule" ? null : "schedule")}>Schedule it for later</button>}
                </div>
                {more === "practice" && practice}
                {more === "schedule" && !call.scheduled_at && !cantPay && <ScheduleCall call={call} app={app} personAgreed={agreed} disabled={busy || waiting} reload={load} />}
              </>
            ) : (
              <>
                <h2>Practice this call</h2>
                {practice}
                {error && <div ref={refused} className="scroll-mb-40"><Notice>{error}</Notice></div>}
              </>
            )}
            {placing && (
              <p role="status" className="rounded-lg bg-sun/30 px-4 py-3">
                {placing === "practice" ? "The practice call is running. You'll be able to listen to it when it ends." : "Relay is dialing…"}
              </p>
            )}
            {real && !IN_APP && otherWays.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-leaf">Other ways to call</summary>
                <div className="mt-2 space-y-2">{otherWays}{!app && !android && <p className="text-sm text-soft">{listens}</p>}</div>
              </details>
            )}
            {real && !IN_APP && !ownNumber && <p className="text-sm">{app ? <>Don&apos;t want to use your phone&apos;s number?</> : <>Want people to see the same number every time?</>} <Link href="/plan#number" className="font-medium text-leaf underline">Get your own Relay number</Link></p>}
          </div>
        </section>
      )}

      {talking && (app && call.mode === "real"
        ? <AppCall callId={id} name={call.business_name} text={call.transcript!} reload={load} />
        : inChat
        ? <Link href={callPath(id)} className="btn">Go to the call</Link>
        : <TalkCall callId={id} saved={call.transcript!} phone={call.mode === "real" ? call.phone_number! : undefined}
            onEnded={() => { setHangUp(call.mode === "real"); return load(); }} />)}
      {hangUp && !calling && <p role="status" className="rounded-lg bg-sun/30 px-4 py-3">Relay is done. Make sure the call is hung up on your phone.</p>}

      {calling && !talking && (
        <p role="status" className="rounded-lg bg-wash px-4 py-4">
          {call.mode === "real" ? "Relay is on the phone. This page updates when the call ends." : "The practice call is running. This page updates when it ends."}
        </p>
      )}
      {calling && !talking && call.mode === "real" && <TellMe />}
      {calling && !talking && call.transcript && <Transcript callId={id} text={call.transcript} live />}

      {call.status === "failed" && (
        <div className="space-y-4">
          <Notice>{call.error ?? "The call didn't go through. No minutes were used."}</Notice>
          <button className="btn" disabled={busy} onClick={() => void again()}>Try again</button>
        </div>
      )}

      {call.status === "completed" && (
        <>
          <section className="space-y-6">
            <div>
              <h2>What happened</h2>
              <p className="mt-2 max-w-2xl text-xl leading-snug">{call.summary}</p>
              {call.mode === "practice" && <p className="mt-2 text-sm text-soft">This was a practice call, so nothing was really booked or changed.</p>}
              {call.minutes && <p className="mt-2 text-sm text-soft">This call used {inMinutes(call.minutes)}.{profile && ` You have ${minutesLeft(profile)} left.`}</p>}
            </div>
            {call.event && call.mode === "real" && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-wash p-4">
                <p><span className="block font-semibold">{call.event.title}</span><span className="text-soft">{eventDay(call.event)}</span></p>
                <button className="btn" onClick={addToCalendar}>Add to my calendar</button>
              </div>
            )}
            {call.transcript && inChat && <Transcript callId={id} text={call.transcript} compact />}
            <div className="grid gap-6 sm:grid-cols-2">
              <List title="Details" items={call.details} />
              <List title="What's left for you" items={call.next_steps} />
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              {call.report_path && <button className="btn-plain" disabled={busy} onClick={() => void download()}>{IN_APP ? "Open" : "Download"} the PDF report</button>}
              <button className="btn-plain" disabled={busy} onClick={() => void again()}>{call.mode === "practice" && real ? "Plan the real call" : "Call again"}</button>
              {sharing && <button className="btn-plain" onClick={() => void shareText(call.business_name, shareable(call))}>Share</button>}
              {inChat && <Link href={callPath(id)} className="font-medium text-leaf hover:underline">Read the transcript</Link>}
            </div>
          </section>
          {call.transcript && !inChat && <section className="space-y-4"><h2>Transcript</h2><Transcript callId={id} text={call.transcript} /></section>}
        </>
      )}

      {!calling && !inChat && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <button className="text-sm text-soft hover:text-signal hover:underline" disabled={busy} onClick={() => void remove()}>Delete this call</button>
          <ReportProblem callId={id} />
        </div>
      )}
    </article>
  );
}
