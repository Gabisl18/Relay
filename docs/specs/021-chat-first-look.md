# 021: A chat-first look, one for computers and one for phones

**Status:** approved December 23, 2026. All three steps are built. The last check, with two people who never saw Relay, is still open.

## Goal

Relay should look and work like the AI chats people already know, such as Gemini, but for phone calls. A new user should know what to do in five seconds.

Today the same page is stretched for every screen. On a wide computer window everything sits in a narrow column in the middle, and the first page goes on for several screens: examples, past chats, then the guide.

## On a computer

- **The whole window is used.** A side menu on the left has New chat, Calls, Relay's voice and past chats, with credits and settings at the bottom. It keeps Relay's dark green.
- **The first page fits on one screen,** with nothing to scroll: a greeting, one large message box and four short ideas.
- **The call plan opens on the right,** next to the chat, so both can be seen at once. Calls work the same way: the list, and the chosen call next to it.
- In a smaller window the plan moves back into the chat, and the menu closes to a button.

## On a phone

- **A design of its own,** for the apps and for the website on a phone: the message box is always at the bottom, where a thumb reaches, and the menu slides in from the left. It replaces the four buttons at the bottom.
- **A talking screen:** pressing the microphone shows a large moving wave, the words as they are heard, and two buttons, to stop and to type.
- The plan is a card in the chat, with one main button.

## On both

- **Relay's voice is one press away,** in the menu and in the message box. It was hidden inside Settings.
- The microphone and Send are inside the message box. In the apps, contacts are there too.
- Relay's answers are plain text, and only the user's messages have a bubble.
- The main button of a plan is **Call now**. Practice and scheduling are next to it, quieter. The rules for the call stay visible, in one line that opens.
- Past chats leave the first page, and the guide moves to a Help page.

## What doesn't change

- Relay prepares a call, and a person presses the button that starts it.
- Every warning, rule and agreement stays. A shorter page may not hide what the law or the stores need people to see.
- Light and dark colors, the name and the logo. We don't copy Google's logo, colors or animations.

## Changes

- Database, server, services and keys: none.
- Code: a `Shell` with the side menu replaces `Header` and `TabBar`. `ChatBox`, `CallView`, the first page and `globals.css` change their look. Every address stays the same.

## Steps, each its own pull request

1. The side menu, the first page and the message box, on both.
2. The chat with the plan on the right, the plan card and the call pages.
3. The talking screen, and the page for visitors.

## How to check it

- All tests pass. Tests that look for the old menu change with it, and nothing else in them does.
- The first page needs no scrolling at 1366 by 768 and at 375 by 667.
- Every page at 375, 768, 1280 and 1920 pixels wide, light and dark, with no sideways scrolling.
- Everything works with a keyboard and a screen reader, and the axe tests find nothing.
- Two people who never saw Relay plan a practice call without help.
