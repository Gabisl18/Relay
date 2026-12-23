// Runs the bridge on this computer with a pretend Twilio, Google and Relay server: npm test
// Nothing leaves this computer, and nobody is called.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { WebSocket, WebSocketServer } from "ws";

const PORT = { bridge: 8791, relay: 8792, google: 8793 };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(check, what, ms = 4_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (check()) return;
  assert.fail(`Waited too long: ${what}`);
}

// Relay's server. Each call has its own notes.
const calls = new Map();
const relay = createServer(async (request, response) => {
  let text = "";
  for await (const part of request) text += part;
  const { callId, key, action, lines } = JSON.parse(text);
  const call = calls.get(callId);
  const answer = (status, body) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(body)); };
  if (request.url !== "/call-live" || key !== "right") return answer(403, { error: "That isn't this call's key." });
  if (action === "start") { call.keys++; return answer(200, { token: callId, seconds: call.seconds }); }
  call.lines.push(...lines);
  answer(200, { finished: lines.some(({ words }) => words.includes("no notes")) });
}).listen(PORT.relay);

// Google. The token says which call it is.
const google = new WebSocketServer({ port: PORT.google });
google.on("connection", (socket, request) => {
  const call = calls.get(request.headers.authorization.slice("Token ".length));
  call.google = socket;
  call.tell = (serverContent) => socket.send(Buffer.from(JSON.stringify({ serverContent })));
  /** Speaks a tone of this many milliseconds, with words. */
  call.speak = (words, ms = 200) => {
    const sound = Buffer.alloc(ms * 48);
    for (let i = 0; i < sound.length / 2; i++) sound.writeInt16LE(Math.round(8_000 * Math.sin((2 * Math.PI * 440 * i) / 24_000)), i * 2);
    call.tell({ modelTurn: { parts: [{ inlineData: { data: Buffer.alloc(4).toString("base64") } }] } });
    for (let at = 0; at < sound.length; at += 1_921) call.tell({ modelTurn: { parts: [{ inlineData: { data: sound.subarray(at, at + 1_921).toString("base64") } }] } });
    call.tell({ outputTranscription: { text: words } });
    call.tell({ turnComplete: true });
  };
  socket.on("message", (data) => {
    const message = JSON.parse(data);
    if (message.setup) return socket.send(JSON.stringify({ setupComplete: {} }));
    call.toGoogle.push(message);
  });
  socket.on("close", () => { call.googleClosed = true; });
});

const post = (id, action, key = "right") => fetch(`http://127.0.0.1:${PORT.bridge}/call/${id}/${action}`, { method: "POST", body: JSON.stringify({ key }) });
const newCall = (more = {}) => { const id = randomUUID(); const call = { id, seconds: 5, keys: 0, lines: [], toGoogle: [], ...more }; calls.set(id, call); return call; };

/** Twilio: plays the sound it gets in real time, and sends each mark back once the sound before it has played. */
async function phone(call, { key = "right", heard = "Yes, sure" } = {}) {
  const socket = new WebSocket(`ws://127.0.0.1:${PORT.bridge}/call/${call.id}`);
  const line = { socket, played: [], cleared: 0, closed: false, marks: [], until: 0 };
  socket.on("close", () => { line.closed = true; });
  socket.on("message", (data) => {
    const message = JSON.parse(data);
    assert.equal(message.streamSid, "MZ1");
    if (message.event === "media") {
      const sound = Buffer.from(message.media.payload, "base64");
      line.played.push(sound);
      line.until = Math.max(line.until, Date.now()) + sound.length / 8;
    }
    const back = (name) => socket.readyState === 1 && socket.send(JSON.stringify({ event: "mark", streamSid: "MZ1", mark: { name } }));
    if (message.event === "mark") {
      const mark = { name: message.mark.name, timer: setTimeout(() => { line.marks.splice(line.marks.indexOf(mark), 1); back(mark.name); }, line.until - Date.now()) };
      line.marks.push(mark);
    }
    if (message.event === "clear") {
      line.cleared++;
      line.until = 0;
      for (const mark of line.marks.splice(0)) { clearTimeout(mark.timer); back(mark.name); }
    }
  });
  await new Promise((done, fail) => { socket.on("open", done); socket.on("error", fail); });
  line.talk = (byte = 0x20, ms = 200) => { for (let i = 0; i < ms / 20; i++) socket.send(JSON.stringify({ event: "media", streamSid: "MZ1", media: { payload: Buffer.alloc(160, byte).toString("base64") } })); };
  socket.send(JSON.stringify({ event: "connected" }));
  line.talk(0xff, 40); // Sound before the start is ignored.
  socket.send(JSON.stringify({ event: "start", streamSid: "MZ1", start: { streamSid: "MZ1", customParameters: { key, heard } } }));
  return line;
}
const result = async (call) => (await post(call.id, "result")).json();
const audioTo = (call) => call.toGoogle.filter((message) => message.realtimeInput);

const tests = {
  "a whole call: sound goes both ways, words are kept in order, and it ends after the goodbye was heard": async () => {
    const call = newCall();
    assert.equal((await post(call.id, "prepare")).status, 200);
    await wait(300);
    assert.deepEqual(call.toGoogle, [], "Google heard something before the call was connected");
    const line = await phone(call);
    await until(() => call.toGoogle.length, "the first message to Google");
    assert.match(call.toGoogle[0].clientContent.turns[0].parts[0].text, /They answered: "Yes, sure"/);
    assert.equal(call.keys, 1, "one key for the call");
    call.speak("Great. Do you have a table at seven?");
    line.talk();
    await until(() => line.played.length && audioTo(call).length >= 5, "sound both ways");
    const { mimeType, data } = audioTo(call)[0].realtimeInput.audio;
    assert.equal(mimeType, "audio/pcm;rate=8000");
    assert.equal(Buffer.from(data, "base64").length, 640);
    await wait(1_300);
    call.tell({ inputTranscription: { text: "Yes, we do." } });
    call.speak("Wonderful, thank you. Goodbye.", 1_000);
    await wait(700);
    assert.equal(line.closed, false, "Relay hung up before its goodbye was heard");
    await until(() => line.closed, "the end");
    const milliseconds = line.played.reduce((sum, sound) => sum + sound.length, 0) / 8;
    assert.ok(Math.abs(milliseconds - 1_200) < 15, `1200 ms of sound became ${milliseconds} ms`);
    assert.deepEqual(call.lines.map(({ speaker, words }) => `${speaker}: ${words}`), ["Relay: Great. Do you have a table at seven?", "Business: Yes, we do.", "Relay: Wonderful, thank you. Goodbye."]);
    assert.deepEqual(await result(call), { next: "hang up" });
    await until(() => call.googleClosed, "Google's connection to close");
  },
  "someone talks over Relay, and it stops at once": async () => {
    const call = newCall();
    const line = await phone(call); // Without "prepare" it works too.
    await until(() => call.toGoogle.length, "the first message");
    call.speak("I have a very long story to tell you.", 4_000);
    await until(() => line.played.length > 5, "Relay's voice");
    await wait(1_100);
    call.tell({ inputTranscription: { text: "Sorry, who is this?" } });
    await until(() => line.cleared === 1, "Twilio to drop the sound", 500);
    line.socket.close();
  },
  "Google's connection breaks, so the call goes on the older way with the unanswered words": async () => {
    const call = newCall();
    const line = await phone(call);
    await until(() => call.toGoogle.length, "the first message");
    call.speak("Is seven OK?");
    await wait(1_300);
    call.tell({ inputTranscription: { text: "Seven is full." } });
    await wait(100);
    call.google.close(1011, "broken");
    await until(() => line.closed, "the bridge to let go");
    assert.deepEqual(await result(call), { next: "go on", unanswered: "Seven is full." });
    assert.deepEqual(call.lines, [{ speaker: "Relay", words: "Is seven OK?" }]);
  },
  "Google says nothing for 6 seconds": async () => {
    const call = newCall();
    const line = await phone(call);
    await until(() => line.closed, "the bridge to give up", 8_000);
    assert.deepEqual(await result(call), { next: "go on", unanswered: "Yes, sure" });
  },
  "a wrong secret gets no key, no result, and can't block the real call": async () => {
    const call = newCall();
    assert.equal((await post(call.id, "prepare", "wrong")).status, 502);
    const stranger = await phone(call, { key: "wrong" });
    await until(() => stranger.closed, "the stranger to be sent away");
    assert.equal(call.google, undefined);
    assert.equal((await post(call.id, "prepare")).status, 200);
    const second = await phone(call, { key: "wrong" });
    await until(() => second.closed, "the second stranger to be sent away");
    const line = await phone(call);
    await until(() => call.toGoogle.length, "the real call");
    call.speak("Thanks. Goodbye.");
    await until(() => line.closed, "the end");
    assert.equal((await post(call.id, "result", "wrong")).status, 403);
    assert.deepEqual(await result(call), { next: "hang up" });
    await assert.rejects(phone(call), /409/, "a used secret opened a second conversation");
  },
  "someone says no to notes later, so Relay stops and says its last words": async () => {
    const call = newCall();
    const line = await phone(call);
    await until(() => call.toGoogle.length, "the first message");
    call.speak("Is seven OK?");
    await wait(1_300);
    call.tell({ inputTranscription: { text: "Wait, no notes please." } });
    call.speak("Of course, and what about eight?", 3_000);
    await until(() => line.closed, "the bridge to let go", 2_000);
    assert.equal(line.cleared, 1);
    assert.deepEqual(await result(call), { next: "last words" });
  },
  "they hang up in the middle of a sentence, and the words are kept": async () => {
    const call = newCall();
    const line = await phone(call);
    await until(() => call.toGoogle.length, "the first message");
    call.tell({ outputTranscription: { text: "So I would like" } });
    await wait(200);
    line.socket.send(JSON.stringify({ event: "stop", streamSid: "MZ1" }));
    line.socket.close();
    await until(() => call.googleClosed && call.lines.length, "the last words");
    assert.deepEqual(call.lines, [{ speaker: "Relay", words: "So I would like" }]);
  },
  "a call that is almost 10 minutes old ends with a goodbye": async () => {
    const call = newCall({ seconds: 565 });
    const line = await phone(call);
    await until(() => call.toGoogle.some((message) => /almost up/.test(JSON.stringify(message))), "the reminder");
    call.speak("I have to go now. Goodbye.");
    await until(() => line.closed, "the end");
    assert.deepEqual(await result(call), { next: "hang up" });
  },
};

const server = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", String(PORT.bridge), "--ip", "127.0.0.1", "--show-interactive-dev-session=false",
  "--var", `RELAY_URL:http://127.0.0.1:${PORT.relay}`, "--var", `GOOGLE_URL:http://127.0.0.1:${PORT.google}/`],
{ env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" }, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
for (const stream of [server.stdout, server.stderr]) stream.on("data", (data) => { log += data; });
let failed = 0;
try {
  await until(() => /Ready on/.test(log) || server.exitCode !== null, "the bridge to start", 40_000);
  assert.equal((await fetch(`http://127.0.0.1:${PORT.bridge}/`)).status, 404);
  // The calls run at the same time, like on a busy day.
  await Promise.all(Object.entries(tests).map(async ([name, test]) => {
    try { await test(); console.log(`ok    ${name}`); } catch (error) { failed++; console.log(`WRONG ${name}\n      ${error.stack}`); }
  }));
} catch (error) {
  failed++;
  console.log(error.message);
}
if (failed) console.log(log.slice(-4_000));
server.kill();
relay.close();
google.close();
process.exit(failed ? 1 : 0);
