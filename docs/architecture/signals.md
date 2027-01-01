# Usage signals and feedback

What the site counts, and how a player reaches us ([signals](../ARCHITECTURE.md#signals): ADR-057).

1. **§1 Counts, never people** (ADR-057 §1) — Totals (accounts, sheets by kind, patterns, Games, shared Games, Discord servers) are summed from the rooms' own rows on every read (`readMetrics`), so no history is kept. Weekly tallies count bot commands, by name: the one record of their use. The rows Downtime and group sessions left in `usage_counts` are kept, and shown nowhere. A bot server is kept as its id, never a member's. An outage loses a count, never a reply.
2. **§2 Readers** — `/build/admin/metrics`, today's totals and eight weeks of tallies. An admin is a Discord id in the Worker's `ADMIN_DISCORD_IDS`: no column or call grants it. Anyone else reads null and is refused writes.
3. **§3 Feedback** — "Suggest or report" (`/feedback/`, in every page's footer; sending needs sign-in) and `/su feedback` (anyone on Discord) are emailed to feedback@salvageunion.io. The form says so before anyone types. The email carries the note and where it was sent from, never a name; staging's subject says so. "Report a correction" and a crash's "Report it" open the reader's own mail app, addressed there (`lib/reportMail.ts`).
   - A note is stored first and emailed by the hourly cron (the `EMAIL` binding), so an outage loses nothing; unsent after a week, it is dropped. Once sent its text goes; the row stays a day for the limit of five a day. Deleting an account deletes its notes.
