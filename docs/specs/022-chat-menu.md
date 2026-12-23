# 022: A menu for every chat

**Status:** built, not online yet

## Goal

Do something with a past chat without opening it, the way other AI chatbots work.

## What the user sees

- Three dots next to every past chat, and at the top of an open chat. A right-click on a past chat opens the same menu. On Android, so does a long press.
- **Rename**, **Pin** (or **Unpin**), **Download the chat**, **Download a summary** and **Delete**. Pinned chats stay at the top.
- In the phone apps, the downloads say **Share** and open the phone's share sheet.
- Deleting asks first. The calls of a deleted chat stay under **Calls**, as before.

## How it works

- The files are plain text, which opens on every device. The browser makes them, so nothing new is sent anywhere.
- **The chat** has every message, and each plan where it came up.
- **The summary** has each call: what the user wanted, what happened, the details and what's left to do. It comes from the results that Relay already saved, so it costs nothing and an AI can't add mistakes. Without a call, it says what Relay understood so far. Plans that were replaced are left out.
- Neither file has the transcript of a call, because that has the other person's words. The transcript stays in the call's own report.
- `91_chat_menu.sql` adds `chats.pinned`, and lets users change only the title and the pin of their own chats.

## How to check it

- Browser tests: both ways to open the menu, the keyboard, a phone's size, and each action.
- Database test: nobody can change someone else's chat, or anything but the title and the pin.
- Unit tests: what is in both files.
