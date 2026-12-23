# 015: Light and dark

**Status:** online since December 23, 2026

## Goal

People choose how Relay looks: light, dark, or the same as their device.

## What the user sees

- At the bottom of every page: **Light**, **Dark**, **Auto**.
- The choice stays on that device. It starts as Auto.

## How it works

- `app/globals.css` gives every color a name, with a light and a dark value. Components use only the names, so a new page follows by itself. White is written only on areas that are green in both looks.
- `pine` is for green areas with white words. `leaf` is for green words and lines, because dark green words can't be read on a dark page. `menu-button` is for **New chat** and the logo in the menu: white in the light look, and the color of the page in the dark look, with `on-menu-button` on top.
- A small script in `app/layout.tsx` sets the look before the page shows, so a dark page doesn't flash white.

## Changes

- Database: none.
- Code: `lib/theme.ts` and `components/ThemeChoice.tsx` (new), `app/globals.css`, and color names in the components.

## How to check it

- The accessibility test opens every page in both looks, on a computer's and a phone's width.
- `theme.spec.ts` checks that the choice stays after a reload, and that Auto follows the device.
