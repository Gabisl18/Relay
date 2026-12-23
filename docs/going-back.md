# Going back to an earlier version

Before big changes, the version that works gets a Git tag. Going back never removes anyone's calls, chats or minutes. Versions before December 23, 2026 counted credits, and don't fit the database anymore.

| Tag | What it is |
|---|---|
| `v1.0-finalProjectSubmission` | The version for the course |
| `before-night-2026-12-23` | The website before light and dark colors, settings, the privacy pages and the store apps |

## The fast way: only the website

1. Open [Vercel](https://vercel.com), the project **relay**, and **Deployments**.
2. Find the deployment from before the change. The one for `before-night-2026-12-23` says commit `fe5dbab`.
3. Open its menu and choose **Instant Rollback**.

The website is back in about a minute. The code on GitHub doesn't change. New pushes to `main` don't go online until you press **Undo Rollback** in Vercel.

## The full way: the code too

This makes a new commit with the old files, so nothing is lost and you can change your mind.

```bash
git checkout main
git pull
git read-tree -u --reset before-night-2026-12-23
git commit -m "Go back to before-night-2026-12-23"
git push
```

To go back on only one thing, such as the colors, use `git revert` with that change's commit instead.

## What stays

- **The database.** Its changes only add tables, columns and rules, and the older website works with them. Don't undo them by hand.
- **Edge Functions.** The older website works with the newer ones. To put an older one back, check out the tag and run `npx supabase functions deploy <name> --use-api`.
- **The store apps.** People keep the version they have until you send a new one to the stores.
