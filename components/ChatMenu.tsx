"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { changeChat, deleteChat, downloadChat } from "@/lib/chats";
import { usePageId } from "@/lib/page-id";
import { IN_APP } from "@/lib/store-app";
import { messageOf } from "@/lib/supabase";
import type { Chat } from "@/lib/types";

/** `x` and `y` are where the user pressed. `from` is the button with the dots, which gets the keyboard back. */
export type OpenMenu = { chat: Chat; x: number; y: number; from: HTMLElement | null };

/** Where the menu opens for a press on the dots, or for a right-click. The keyboard's menu key has no place of its own. */
export function menuAt(chat: Chat, event: React.MouseEvent, from: HTMLElement | null): OpenMenu {
  const box = from?.getBoundingClientRect();
  const pointed = event.type === "contextmenu" && (event.clientX || event.clientY);
  return { chat, from, x: pointed || !box ? event.clientX : box.left, y: pointed || !box ? event.clientY : box.bottom };
}

export function MoreButton({ chat, open, onOpen, className = "" }: { chat: Chat; open: boolean; onOpen: (menu: OpenMenu | null) => void; className?: string }) {
  return (
    <button type="button" data-more={chat.chat_id} className={`grid size-11 place-items-center rounded-full ${className}`} aria-label={`More for ${chat.title}`} title="More" aria-haspopup="menu" aria-expanded={open}
      onClick={(event) => onOpen(open ? null : menuAt(chat, event, event.currentTarget))}><Icon name="more" /></button>
  );
}

/** Rename, pin, download or delete a chat. */
export function ChatMenu({ menu, onClose }: { menu: OpenMenu; onClose: () => void }) {
  const { chat, x, y, from } = menu;
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null); // Set while the user renames the chat.
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const openChat = usePageId();
  const inChat = usePathname().startsWith("/chats");
  const renaming = name !== null;

  // It goes above everything, also above the phone's menu, and never past the edge of the screen.
  useLayoutEffect(() => box.current!.showPopover?.(), []);
  useLayoutEffect(() => {
    const seen = window.visualViewport; // What a phone's keyboard leaves free.
    const place = () => {
      const { offsetWidth, offsetHeight, style } = box.current!;
      style.left = `${Math.max(8, Math.min(x, innerWidth - offsetWidth - 8))}px`;
      style.top = `${Math.max(8, Math.min(y, (seen?.height ?? innerHeight) - offsetHeight - 8))}px`;
    };
    place();
    seen?.addEventListener("resize", place);
    return () => seen?.removeEventListener("resize", place);
  }, [x, y, renaming, error]);
  useEffect(() => {
    if (renaming) field.current?.select();
    else box.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [renaming]);
  useEffect(() => {
    const outside = (event: Event) => {
      const target = event.target as Element;
      if (!box.current?.contains(target) && !from?.contains(target)) onClose(); // The dots close it by themselves.
    };
    document.addEventListener("pointerdown", outside);
    if (!renaming) window.addEventListener("scroll", onClose, true); // The chat it belongs to moves away.
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("scroll", onClose, true); };
  }, [from, onClose, renaming]);

  function leave() {
    onClose();
    from?.focus();
  }
  async function act(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      leave();
    } catch (problem) {
      setError(messageOf(problem));
      setBusy(false);
    }
  }
  const remove = () => act(async () => {
    if (!window.confirm(`Delete "${chat.title}"? This can't be undone. Its calls stay under Calls.`)) return;
    await deleteChat(chat.chat_id);
    if (inChat && openChat === chat.chat_id) router.push("/dashboard");
  });

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape" || (event.key === "Tab" && !renaming)) {
      event.preventDefault(); // Escape would also close the phone's menu.
      event.stopPropagation();
      return leave();
    }
    const step = { ArrowDown: 1, ArrowUp: -1, Home: 0, End: 0 }[event.key];
    if (renaming || step === undefined) return;
    event.preventDefault();
    const items = [...box.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const now = items.indexOf(document.activeElement as HTMLElement);
    items.at(event.key === "Home" ? 0 : event.key === "End" ? -1 : (now + step) % items.length)?.focus();
  }

  const item = (icon: React.ComponentProps<typeof Icon>["name"], words: string, work: () => void, color = "") => (
    <button type="button" role="menuitem" tabIndex={-1} aria-disabled={busy} className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-wash focus-visible:bg-wash ${color}`} onClick={() => { if (!busy) work(); }}>
      <Icon name={icon} />{words}
    </button>
  );
  const get = IN_APP ? "Share" : "Download";
  return (
    <div ref={box} popover="manual" className="fixed inset-auto z-40 m-0 w-64 rounded-2xl border border-line bg-paper p-1.5 text-base font-normal text-ink shadow-xl" onKeyDown={onKeyDown}>
      {renaming ? (
        <form className="space-y-3 p-2" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !busy) void act(() => changeChat(chat.chat_id, { title: name.trim() })); }}>
          <label className="block font-medium">Name of the chat
            <input ref={field} className="field" maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-plain" onClick={leave}>Cancel</button>
            <button className="btn" disabled={busy || !name.trim()}>Save</button>
          </div>
        </form>
      ) : (
        <div role="menu" aria-label={chat.title}>
          {item("edit", "Rename", () => setName(chat.title))}
          {item("pin", chat.pinned ? "Unpin" : "Pin", () => void act(() => changeChat(chat.chat_id, { pinned: !chat.pinned })))}
          {item("download", `${get} the chat`, () => void act(() => downloadChat(chat.chat_id, "chat")))}
          {item("list", `${get} a summary`, () => void act(() => downloadChat(chat.chat_id, "summary")))}
          <div role="separator" className="mx-3 my-1 border-t border-line" />
          {item("trash", "Delete", () => void remove(), "text-signal")}
        </div>
      )}
      {error && <p role="alert" className="px-3 py-2 text-sm font-medium text-signal">{error}</p>}
    </div>
  );
}
