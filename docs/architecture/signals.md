# Usage signals and feedback

What the site counts, and how a player reaches us ([signals](../ARCHITECTURE.md#signals): ADR-057).

1. **§1 Counts, never people** (ADR-057 §1) — Totals (accounts, sheets by kind, patterns, Games, shared Games, Discord servers) are summed from the rooms' own rows on every read (`readMetrics`), so no history is kept. Weekly tallies are bumped by the write that is the signal: a Downtime begun, a bot command answered. A bot server is kept as its id, never a member's. An outage loses a count, never a reply.
2. **§2 Readers** — `/build/admin/metrics`, today's totals and eight weeks of tallies. An admin is a Discord id in the Worker's `ADMIN_DISCORD_IDS`: no column or call grants it. Anyone else reads null and is refused writes.
3. **§3 Feedback** — "Suggest or report" (`/feedback/`, in every page's footer; sending needs sign-in) and `/su feedback` (anyone on Discord) become labelled issues on the public repository. The form says so before anyone types. The issue carries the note and where it was sent from, never a name; mentions and issue links in it are neutralised.
   - A note is stored first and filed by the hourly cron (`GITHUB_FEEDBACK_TOKEN`), so an outage loses nothing; unfiled after a week, it is dropped. Once filed its text goes; the row stays a day for the limit of five a day. Deleting an account deletes its notes.
