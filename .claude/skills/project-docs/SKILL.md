---
name: project-docs
description: Keep Relay's documentation book (docs/, a Quarto book) up to date. Use after any change to features, code, database, services, keys, setup or deployment; before every push; when writing a spec; when making a release; and when the user asks about the docs.
---

# Relay's documentation book

The book is in `docs/` and its chapters are listed in `docs/_quarto.yml`. It is not published: no GitHub Pages, and never copy `docs/_book/` into `public/`.

| File | Holds |
|---|---|
| docs/prd.md | Problem, users, numbered requirements, out of scope, business model, future versions |
| docs/user-guide.md | How to use the app |
| docs/installation-guide.md | How to install from scratch, with and without sample data. Key names and where they come from, never values |
| docs/developer-guide.md | Architecture, code map, database and RLS, decisions, tests |
| docs/specs/NNN-name.md | One spec per change |
| docs/releases.md | Every release tag, newest first |

## Before a change

1. Copy `docs/specs/000-template.md` to the next number and add it to `docs/_quarto.yml`.
2. Show it to the user. Change code only after they approve it.

## After a change, and before every push

1. Look at `git status` and `git diff --stat main...HEAD`.
2. Update every doc the change touches:
   - a feature: user guide, PRD, and the spec's status
   - a table, column or RLS rule: developer guide
   - a service, key or setup step: installation guide, and `supabase/seed.sql` if sample data changes
   - a design choice: a dated entry under Decisions in the developer guide
3. Run `quarto render docs` and fix every warning.
4. Tell the user what you updated.

## A release

List the changes since the last tag, propose a name like `v1.1-shortDescription`, add it to `docs/releases.md`, commit, make an annotated tag, and push both.

## Rules

- Never write a key, password or token in a doc.
- Write the installation guide for someone who has none of our accounts.
