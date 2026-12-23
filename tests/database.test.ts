import { readFileSync } from "node:fs";
import { beforeAll, expect, test } from "vitest";
import { openDatabase } from "./database";

let as: Awaited<ReturnType<typeof openDatabase>>["as"];
let dana: string;
let sam: string;
let addUser: Awaited<ReturnType<typeof openDatabase>>["addUser"];
let db: Awaited<ReturnType<typeof openDatabase>>["db"];

async function newCall(user: string) {
  const [row] = await as("service_role", null,
    "insert into calls (user_id, business_name, task, opening_line, instructions) values ($1, 'Luna', 'Book a table', 'Hi', 'x') returning call_id", [user]);
  return row.call_id as string;
}
const minutes = async (user: string) => server("select minutes_left($1)", [user]);
/** A call through Relay's number that lasted this long. */
async function bill(user: string, used: number) {
  const id = await newCall(user);
  expect(await server("select start_call($1, $2, 'real', true)", [user, id])).toBe("ok");
  await db.query("update calls set status = 'completed', minutes = $2 where call_id = $1", [id, used]);
  return id;
}
const server = async (sql: string, params: unknown[]) => Object.values((await as("service_role", null, sql, params))[0])[0];

beforeAll(async () => {
  const opened = await openDatabase();
  ({ as, db, addUser } = opened);
  dana = await opened.addUser("Dana");
  sam = await opened.addUser("Sam");
});

test("a new user gets a profile with their name and 10 minutes", async () => {
  expect(await as("authenticated", dana, "select full_name, minutes from profiles")).toEqual([{ full_name: "Dana", minutes: 10 }]);
});

test("Sam can't see or delete Dana's calls, and a visitor sees nothing", async () => {
  const id = await newCall(dana);
  expect(await as("authenticated", dana, "select call_id from calls where call_id = $1", [id])).toHaveLength(1);
  expect(await as("authenticated", sam, "select * from calls")).toEqual([]);
  expect(await as("authenticated", sam, "delete from calls where call_id = $1 returning call_id", [id])).toEqual([]);
  await expect(as("anon", null, "select * from calls")).rejects.toThrow("permission denied");
});

test("the browser can't give itself minutes, change calls, or run the server's functions", async () => {
  const id = await newCall(dana);
  for (const sql of [
    "update profiles set minutes = 999",
    "update calls set status = 'completed'",
    `insert into payments (stripe_session_id, user_id, minutes, amount_cents) values ('fake', '${dana}', 10, 500)`,
    "select * from ai_usage",
    `select start_call('${dana}', '${id}', 'practice')`,
    `select add_paid_minutes('fake', '${dana}', 10, 500)`,
    `select renew_plan('fake', 'sub', '${dana}', 100, 0, now())`,
    "select minutes_left(user_id) from profiles",
    "select subscription_id from plans",
    "update plans set minutes = 999",
    `select claim_plan('${dana}', 99)`,
    `select claim_voice('${dana}', 99)`,
    `select claim_own_voice('${dana}', 'amber', 99)`,
    "select * from own_voices",
    "update calls set own_voice = true",
    `select claim_phone_call('${dana}', '+12125550123', 9, 9, 9)`,
    `select * from phone_call_log`,
    `select fail_call('${id}', 'x')`,
  ]) await expect(as("authenticated", dana, sql), sql).rejects.toThrow("permission denied");
});

test("users can rename and pin only their own chats, and change nothing else", async () => {
  const [{ chat_id: id }] = await as("service_role", null, "insert into chats (user_id, title) values ($1, 'Dinner') returning chat_id", [dana]);
  expect(await as("authenticated", sam, "update chats set title = 'Mine' where chat_id = $1 returning chat_id", [id])).toEqual([]);
  expect(await as("authenticated", dana, "update chats set title = 'Friday', pinned = true where chat_id = $1 returning title, pinned", [id])).toEqual([{ title: "Friday", pinned: true }]);
  await expect(as("authenticated", dana, "update chats set user_id = $2 where chat_id = $1", [id, sam])).rejects.toThrow("permission denied");
  await expect(as("authenticated", dana, "update chats set brief = '{}' where chat_id = $1", [id])).rejects.toThrow("permission denied");
  await expect(as("authenticated", dana, "update chats set title = '' where chat_id = $1", [id])).rejects.toThrow("check constraint");
});

test("a practice call is free, can't start twice, and stops at the daily limit", async () => {
  const id = await newCall(dana);
  const before = await minutes(dana);
  expect(await server("select start_call($1, $2, 'practice')", [sam, id])).toBe("not_ready");
  expect(await server("select start_call($1, $2, 'practice')", [dana, id])).toBe("ok");
  expect(await server("select start_call($1, $2, 'practice')", [dana, id])).toBe("not_ready");
  expect(await as("authenticated", dana, "delete from calls where call_id = $1 returning call_id", [id])).toEqual([]);
  await server("select fail_call($1, 'No answer')", [id]);
  expect(await minutes(dana)).toBe(before);
  expect(await server("select start_call($1, $2, 'practice', false, 2)", [dana, await newCall(dana)])).toBe("ok");
  const third = await newCall(dana);
  expect(await server("select start_call($1, $2, 'practice', false, 2)", [dana, third])).toBe("too_many");
  expect(await server("select status from calls where call_id = $1", [third])).toBe("planned");
});

test("a real call uses its minutes once, and a failed one uses none", async () => {
  const ann = await addUser("Ann");
  const id = await bill(ann, 3);
  expect(await minutes(ann)).toBe(7);
  await db.query("update calls set status = 'completed', minutes = 3 where call_id = $1", [id]);
  expect(await minutes(ann)).toBe(7);
  const failed = await newCall(ann);
  await server("select start_call($1, $2, 'real', true)", [ann, failed]);
  await server("select fail_call($1, 'Busy')", [failed]);
  expect(await minutes(ann)).toBe(7);
  await bill(ann, 10); // It was going on when the minutes ran out.
  expect(await minutes(ann)).toBe(0);
  const next = await newCall(ann);
  expect(await server("select start_call($1, $2, 'real', true)", [ann, next])).toBe("no_minutes");
  expect(await as("authenticated", ann, "select status from calls where call_id = $1", [next])).toEqual([{ status: "planned" }]);
  expect(await server("select start_call($1, $2, 'practice')", [ann, next])).toBe("ok");
});

test("two calls at once can't use the same last minute", async () => {
  const bo = await addUser("Bo");
  await db.query("update profiles set minutes = 1 where user_id = $1", [bo]);
  expect(await server("select start_call($1, $2, 'real', true)", [bo, await newCall(bo)])).toBe("ok");
  expect(await server("select start_call($1, $2, 'real', true)", [bo, await newCall(bo)])).toBe("no_minutes");
});

test("a monthly plan adds 100 minutes for each invoice, and what is left stays for one more month", async () => {
  const cy = await addUser("Cy");
  const pay = (invoice: string, sub = "sub_1", end = "30 days") => server("select renew_plan($1, $2, $3, 100, 999, now() + $4::interval)", [invoice, sub, cy, end]);
  expect(await pay("in_1")).toBe("ok");
  expect(await pay("in_1")).toBe("done");
  expect(await minutes(cy)).toBe(110);
  expect(await as("authenticated", cy, "select minutes, carried, ended from plans")).toEqual([{ minutes: 100, carried: 0, ended: false }]);
  expect(await as("authenticated", sam, "select minutes from plans")).toEqual([]);
  await bill(cy, 10);
  expect(await pay("in_2")).toBe("ok");
  expect(await minutes(cy)).toBe(200); // 90 from last month, 100 new ones and the 10 free ones.
  await bill(cy, 8);
  expect(await as("authenticated", cy, "select minutes, carried from plans")).toEqual([{ minutes: 100, carried: 82 }]);
  await pay("in_3"); // The 82 are gone now.
  expect(await minutes(cy)).toBe(210);
  await db.query("update plans set carried = 2, minutes = 3 where user_id = $1", [cy]);
  await bill(cy, 9);
  expect(await as("authenticated", cy, "select p.minutes, p.carried, u.minutes as extra from plans p join profiles u using (user_id)")).toEqual([{ minutes: 0, carried: 0, extra: 6 }]);

  // One plan at a time. After it ends, its minutes are gone and the extra ones stay.
  expect(await pay("in_4", "sub_2")).toBe("other");
  await pay("in_5");
  await db.query("update plans set cancels = true, period_end = now() - interval '1 minute' where user_id = $1", [cy]);
  expect(await minutes(cy)).toBe(6);
  await db.query("update plans set ended = true where user_id = $1", [cy]);
  expect(await pay("in_6", "sub_2")).toBe("ok");
  expect(await minutes(cy)).toBe(106);
  expect(await server("select renew_plan('in_7', 'sub_3', gen_random_uuid(), 100, 999, now())", [])).toBe("gone");
});

test("a payment adds minutes once, even if Stripe sends it twice", async () => {
  const before = await minutes(sam) as number;
  expect(await server("select add_paid_minutes('cs_1', $1, 30, 500)", [sam])).toBe(true);
  expect(await server("select add_paid_minutes('cs_1', $1, 30, 500)", [sam])).toBe(false);
  expect(await minutes(sam)).toBe(before + 30);
  expect(await as("authenticated", dana, "select * from payments")).toEqual([]);
});

test("the daily AI limit stops at the limit", async () => {
  const results = [];
  for (let i = 0; i < 3; i++) results.push(await server("select claim_plan($1, 2)", [dana]));
  expect(results).toEqual([true, true, false]);
});

test("each user can read only their own report files, and can't upload any", async () => {
  await as("service_role", null, "insert into storage.objects (bucket_id, name) values ('call-reports', $1)", [`${dana}/a.pdf`]);
  expect(await as("authenticated", dana, "select name from storage.objects")).toHaveLength(1);
  expect(await as("authenticated", sam, "select name from storage.objects")).toEqual([]);
  await expect(as("authenticated", sam, "insert into storage.objects (bucket_id, name) values ('call-reports', 'x/a.pdf')")).rejects.toThrow("row-level security");
});

test("every table has Row Level Security on, and the sample data loads", async () => {
  const { rows } = await db.query("select relname from pg_class c join pg_namespace n on n.oid = relnamespace where nspname = 'public' and relkind = 'r' and not relrowsecurity");
  expect(rows).toEqual([]);
  expect(await as("authenticated", dana, "select * from call_templates")).toHaveLength(6);
});

test("the optional sample calls load for the chosen account only", async () => {
  const sql = readFileSync(new URL("../supabase/sample-calls.sql", import.meta.url), "utf8");
  await db.exec(sql.replace("you@example.com", "Sam@example.com"));
  expect(await as("authenticated", sam, "select outcome from calls where instructions = 'Sample call.'")).toHaveLength(2);
  expect(await as("authenticated", dana, "select outcome from calls where instructions = 'Sample call.'")).toEqual([]);
});

test("chats are private, and only the server writes messages", async () => {
  const call = await newCall(dana);
  const chat = await server("insert into chats (user_id, title) values ($1, 'Dentist') returning chat_id", [dana]);
  await server("insert into messages (chat_id, user_id, sender, body, call_id) values ($1, $2, 'relay', 'Ready.', $3) returning message_id", [chat, dana, call]);
  expect(await as("authenticated", dana, "select body from messages")).toHaveLength(1);
  expect(await as("authenticated", sam, "select * from messages")).toEqual([]);
  expect(await as("authenticated", sam, "select * from chats")).toEqual([]);
  await expect(as("anon", null, "select * from messages")).rejects.toThrow("permission denied");
  for (const sql of [
    `insert into messages (chat_id, user_id, sender, body) values ('${chat}', '${dana}', 'relay', 'fake')`,
    "update messages set body = 'fake'",
    `insert into chats (user_id, title) values ('${dana}', 'x')`,
  ]) await expect(as("authenticated", dana, sql), sql).rejects.toThrow("permission denied");
});

test("natural voices stop at the daily limit and don't use up messages", async () => {
  const lee = await addUser("Lee");
  expect(await server("select claim_voice($1, 2)", [lee])).toBe(true);
  expect(await server("select claim_voice($1, 2)", [lee])).toBe(true);
  expect(await server("select claim_voice($1, 2)", [lee])).toBe(false);
  expect(await server("select claim_plan($1, 1)", [lee])).toBe(true);
});

test("one payment gives one Relay number, within the limits, and only its owner sees it", async () => {
  const [ann, ben, cat] = [await addUser("Ann"), await addUser("Ben"), await addUser("Cat")];
  const claim = (id: string, user: string) => server("select claim_relay_number($1, $2, 2)", [id, user]);
  expect(await claim("sub_1", ann)).toBe("ok");
  expect(await claim("sub_1", ann)).toBe("busy"); // Stripe sent the message twice.
  await db.exec("update relay_numbers set claimed_at = now() - interval '3 minutes'");
  expect(await claim("sub_1", ann)).toBe("ok"); // The first try stopped halfway.
  expect(await claim("sub_2", ann)).toBe("extra");
  expect(await claim("sub_3", ben)).toBe("ok");
  expect(await claim("sub_4", cat)).toBe("full");
  await db.exec("update relay_numbers set status = 'active', phone_number = '+12125550199', number_id = 'PN1' where subscription_id = 'sub_1'");
  expect(await claim("sub_1", ann)).toBe("done");
  expect(await as("authenticated", ann, "select phone_number, status from relay_numbers")).toEqual([{ phone_number: "+12125550199", status: "active" }]);
  expect(await as("authenticated", ben, "select phone_number from relay_numbers where status = 'active'")).toEqual([]);
  await expect(as("authenticated", ann, "select subscription_id from relay_numbers")).rejects.toThrow("permission denied");
  await expect(as("authenticated", ann, "update relay_numbers set status = 'active'")).rejects.toThrow("permission denied");
  await expect(as("authenticated", ann, "select claim_relay_number('sub_9', $1, 9)", [ann])).rejects.toThrow("permission denied");
  await db.exec("update relay_numbers set status = 'ended'");
  expect(await claim("sub_5", ann)).toBe("ok"); // They can come back later.
});

test("calls Relay pays for stop at each limit, and start again a day later", async () => {
  const [kim, max] = [await addUser("Kim"), await addUser("Max")];
  const claim = (user: string, number: string) => server("select claim_phone_call($1, $2, 2, 1, 3)", [user, number]);
  expect(await claim(kim, "+12125550001")).toBe("ok");
  expect(await claim(max, "+12125550001")).toBe("number");
  expect(await claim(kim, "+12125550002")).toBe("ok");
  expect(await claim(kim, "+12125550003")).toBe("user");
  expect(await claim(max, "+12125550003")).toBe("ok");
  expect(await claim(max, "+12125550004")).toBe("site");
  await db.exec("update phone_call_log set created_at = now() - interval '25 hours'");
  expect(await claim(kim, "+12125550001")).toBe("ok");
});

test("only the server sets a call's number and Google's matches, and only its owner can read them", async () => {
  const id = await newCall(dana);
  const matches = JSON.stringify([{ name: "Luna", address: "1 Main St", number: "+12125550123", maps_url: "" }]);
  await server("update calls set number_choices = $2::jsonb where call_id = $1 returning call_id", [id, matches]);
  expect((await as("authenticated", dana, "select number_choices from calls where call_id = $1", [id]))[0].number_choices[0].name).toBe("Luna");
  expect(await as("authenticated", sam, "select number_choices from calls where call_id = $1", [id])).toEqual([]);
  for (const sql of [
    `update calls set phone_number = '+12125550199' where call_id = '${id}'`,
    `update calls set number_choices = '[]' where call_id = '${id}'`,
    `update calls set number_source = 'lookup' where call_id = '${id}'`,
  ]) await expect(as("authenticated", dana, sql), sql).rejects.toThrow("permission denied");
  await expect(server("update calls set number_source = 'guess' where call_id = $1 returning call_id", [id])).rejects.toThrow("check");
  await expect(server("update calls set number_choices = '{}' where call_id = $1 returning call_id", [id])).rejects.toThrow("check");
});

test("only the server saves a user's voice, and only its owner can read it", async () => {
  await server("update profiles set voice = 'Zoey' where user_id = $1 returning user_id", [dana]);
  expect(await as("authenticated", dana, "select voice from profiles")).toEqual([{ voice: "Zoey" }]);
  expect(await as("authenticated", sam, "select voice from profiles where user_id = $1", [dana])).toEqual([]);
  await expect(as("authenticated", dana, "update profiles set voice = 'Miles'")).rejects.toThrow("permission denied");
});

test("new words for a recording stop at the daily limit, and an account can't go while its voice is still at ElevenLabs", async () => {
  const kim = await addUser("Kim");
  const claim = (words: string) => server("select claim_own_voice($1, $2, 2)", [kim, words]);
  expect(await claim("amber bridge")).toBe(true);
  expect(await claim("candle dragon")).toBe(true);
  expect(await claim("eagle forest")).toBe(false);
  expect(await server("select words from own_voices where user_id = $1", [kim])).toBe("candle dragon");
  await db.query("update own_voices set tries_day = current_date - 1, voice_id = 'v1' where user_id = $1", [kim]);
  expect(await claim("garden hammer")).toBe(true);
  await expect(server("select delete_account($1)", [kim])).rejects.toThrow("own_voices");
  await db.query("delete from own_voices where user_id = $1", [kim]);
  expect(await server("select delete_account($1)", [kim])).toBe("ok");
});

test("a scheduled call starts once, only from Relay's number, and not when it's late or canceled", async () => {
  const at = (id: string, minutes: number, way: string) =>
    server(`update calls set scheduled_at = now() + $2 * interval '1 minute', scheduled_way = $3 where call_id = $1 returning call_id`, [id, minutes, way]);
  const [due, early, phone, late, started, canceled] = await Promise.all(Array.from({ length: 6 }, () => newCall(dana)));
  await at(due, -1, "relay"); await at(early, 5, "relay"); await at(phone, -1, "phone"); await at(late, -31, "phone"); await at(started, -1, "relay"); await at(canceled, -1, "relay");
  await db.query("update calls set status = 'calling' where call_id = $1", [started]);
  await db.query("update calls set scheduled_at = null, scheduled_way = null where call_id = $1", [canceled]);
  const claim = async () => (await db.query("select * from claim_due_calls()")).rows;
  expect(await claim()).toEqual([{ call_id: due, user_id: dana }]);
  expect(await claim()).toEqual([]);
  const state = async (id: string) => (await db.query<any>("select scheduled_way, error from calls where call_id = $1", [id])).rows[0];
  expect((await state(late)).error).toContain("Your phone didn't start this call");
  expect((await state(late)).scheduled_way).toBeNull();
  expect(await state(phone)).toEqual({ scheduled_way: "phone", error: null });
  expect(await state(early)).toEqual({ scheduled_way: "relay", error: null });
  await expect(as("authenticated", dana, "select * from claim_due_calls()")).rejects.toThrow("permission denied");
  await expect(as("authenticated", dana, "update calls set scheduled_at = now()")).rejects.toThrow("permission denied");
  await expect(server("update calls set scheduled_at = now() where call_id = $1 returning call_id", [canceled])).rejects.toThrow("check");
});

test("the list of people who asked for no more calls is only for the server", async () => {
  await db.query("insert into blocked_numbers (phone_number) values ('+12125550166')");
  expect(await as("service_role", null, "select phone_number from blocked_numbers")).toEqual([{ phone_number: "+12125550166" }]);
  for (const role of ["anon", "authenticated"] as const) for (const sql of ["select * from blocked_numbers", "delete from blocked_numbers", "insert into blocked_numbers values ('+12125550167')"]) {
    await expect(as(role, role === "anon" ? null : dana, sql), `${role}: ${sql}`).rejects.toThrow("permission denied");
  }
});

test("only the server sets a call's calendar event", async () => {
  const id = await newCall(dana);
  await server("update calls set event = $2::jsonb where call_id = $1 returning call_id", [id, '{"title": "Dinner", "start": "2026-12-25T19:00"}']);
  expect((await as("authenticated", dana, "select event from calls where call_id = $1", [id]))[0].event.title).toBe("Dinner");
  await expect(as("authenticated", dana, "update calls set event = null")).rejects.toThrow("permission denied");
  await expect(server("update calls set event = '[]' where call_id = $1 returning call_id", [id])).rejects.toThrow("check");
});

test("deleting an account removes everything, and coming back brings the old minutes, not new ones", async () => {
  const kim = await addUser("Kim");
  await bill(kim, 4);
  const id = await newCall(kim);
  await as("service_role", null, "insert into reports (user_id, call_id, words) values ($1, $2, 'It was rude')", [kim, id]);
  await expect(as("authenticated", kim, "select * from reports")).rejects.toThrow("permission denied");
  await expect(as("authenticated", kim, "select * from former_users")).rejects.toThrow("permission denied");
  await expect(as("authenticated", kim, `select delete_account('${kim}')`)).rejects.toThrow("permission denied");
  expect(await server("select claim_phone_call($1, '+12125550188', 9, 1, 99)", [kim])).toBe("ok");

  // Not while a call is going. A call that never closed doesn't count.
  await server("select start_call($1, $2, 'practice')", [kim, id]);
  expect(await server("select delete_account($1)", [kim])).toBe("calling");
  await db.query("update calls set started_at = now() - interval '1 hour' where call_id = $1", [id]);
  expect(await server("select delete_account($1)", [kim])).toBe("ok");
  expect(await server("select delete_account($1)", [kim])).toBe("gone");
  for (const table of ["profiles", "calls", "reports"]) expect(await as("service_role", null, `select * from ${table} where user_id = $1`, [kim]), table).toEqual([]);

  const again = await addUser("KIM"); // The same address, written differently.
  expect(await minutes(again)).toBe(6);
  expect(await server("select claim_phone_call($1, '+12125550188', 9, 1, 99)", [again])).toBe("number"); // The limits remember.
  expect(JSON.stringify(await as("service_role", null, "select * from former_users"))).not.toContain("@");
});
