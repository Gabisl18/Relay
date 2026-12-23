// What the menu of a chat can do.
import { chatFile, type ChatLine, fileName, summaryFile } from "@/lib/chat-files";
import { saveFile } from "@/lib/store-app";
import { supabase } from "@/lib/supabase";

export const CHATS_CHANGED = "relay-chats-changed";
const changed = () => window.dispatchEvent(new Event(CHATS_CHANGED));

export async function changeChat(id: string, change: { title: string } | { pinned: boolean }) {
  // A change that reaches no chat isn't an error for the database.
  const { data, error } = await supabase().from("chats").update(change).eq("chat_id", id).select("chat_id");
  if (error || !data?.length) throw new Error("Couldn't save that. Try again.");
  changed();
}

export async function deleteChat(id: string) {
  const { error } = await supabase().from("chats").delete().eq("chat_id", id);
  if (error) throw new Error("Couldn't delete the chat. Try again.");
  changed();
}

const PAGE = 1000; // The most rows that Supabase gives at once.
export async function downloadChat(id: string, kind: "chat" | "summary") {
  const problem = new Error("Couldn't get the chat. Try again.");
  const { data: chat, error } = await supabase().from("chats").select("title, created_at, brief").eq("chat_id", id).maybeSingle();
  if (error || !chat) throw problem;
  const lines: ChatLine[] = [];
  for (let more = true; more;) {
    const { data, error: failed } = await supabase().from("messages")
      .select("sender, body, calls(call_id, business_name, phone_number, task, status, mode, outcome, scheduled_at, summary, details, next_steps, error)")
      .eq("chat_id", id).order("message_id").range(lines.length, lines.length + PAGE - 1);
    if (failed) throw problem;
    lines.push(...(data as unknown as ChatLine[]));
    more = data.length === PAGE;
  }
  await saveFile(fileName(chat.title, kind), kind === "chat" ? chatFile(chat, lines) : summaryFile(chat, lines), "text/plain");
}
