# Rooms, ops and the device copy

How a player's things are stored, changed and kept ([rooms](../ARCHITECTURE.md#rooms), [device copy](../ARCHITECTURE.md#device-copy)). Who may write what is [games.md](games.md). A code comment's `ADR-063 §7` is the entry below that names it.

1. **§1 The rooms** (ADR-064 §1, ADR-064 §2) — One SQLite Durable Object per container, so a unit is in exactly one room.
   - An **account room**, named by the account, holds the Shelf: units with their op logs, patterns, the NPC tray, encounters and solo seats. All the player's devices hold a socket to it. It keeps no summary of units they hold in Games: those reach the Training Bay from each Game's socket.
   - A **Game room**, named by the Game, holds members and roles, the invite, units with their op logs, links, seats, the feed, Downtime, proposals, the plan and the Opposition (the Mediator's alone). Presence is who holds a socket, in memory, never stored (ADR-064 decision 2).
2. **§2 What crosses rooms** — D1 holds accounts, memberships, invites, public sheets, Homebrew, usage counts and feedback. A room writes these rows when the fact changes. D1 is an index, never a second home for a unit, and no query spans rooms: a new cross-player read needs a row written by the room that owns the fact.
   - R2 holds photos, artwork and a nightly dump of every room (ADR-064 decision 4): [room backups](../ops/room-backups.md).
3. **§3 One door** (ADR-064 §5) — The site Worker signs players in, checks the session and forwards to the room by name. The room trusts the identity it is handed and enforces roles itself. The bot reaches rooms over a service binding with the player's identity. A Preview never reaches production's rooms or D1.
   - Room logic is plain TypeScript over a small SQL interface, tested with `bun:sqlite`; the Durable Object is a thin wrapper with its own workerd suite. Each room migrates its schema in its constructor, before it serves.
   - A move between rooms is a two-step handoff under a lease (`src/rooms/handoff.ts`), so a unit is never in two homes or none.
4. **§4 An op is the write** (ADR-063, ADR-063 §3, ADR-008) — A unit (pilot, mech, crawler or NPC) changes only through an op, and its body is the applied ops folded, cached at `headSeq`. Never write a body another way.
   - An op carries `id` (minted by its author, so sending it twice is a no-op), `unitId`, `seq` (given when applied), `baseSeq` (the `headSeq` it was made against), `author`, `at`, `kind`, `source`, `state` (`applied`, `proposed` or `declined`), `patch` (top-level body fields), `before` (written when applied) and an optional `reason`.
   - `applyOp(unit, op)` in `game-domain` is pure and answers the next unit or a refusal; client and room both run it and the room's answer wins. It parses the result with the unit's schema and refuses a field some op after `baseSeq` already changed; other fields merge.
   - The room checks who may write, applies, and stores the op with the new body in one transaction; a refusal writes nothing. A transfer is one batch, all or none.
   - Rules are the surface's: it checks a lifecycle transaction before it authors the op, and Free Edit authors overrides ([surfaces](surfaces.md)). A destructive change is only ever an op its player authors (ADR-007).
   - A proposal is an op in `proposed` state on the target's unit (ADR-063 §5); only that unit's writer applies it.
   - Bodies are stored opaquely and Zod-parsed on every write (`packages/game-domain/src/schemas/`); never mirror their fields into columns.
5. **§5 Offline** (ADR-034 decision 2, ADR-058, ADR-063 decision 9) — Every held row is kept in IndexedDB, stamped with its account. A copy stamped for another account is never read, and signing out drops it; if anything on the device is not yet saved, the player is asked first. An offline boot shows it.
   - An op on the player's own pilot, mech or NPC waits in the outbox, shown at once and surviving a reload. Edits to one unit fold into one waiting op. Back live they are sent in the order made; one no longer legal is kept `declined` with why, and the sheet says so. One writer per unit is why this needs no merge engine.
   - A crawler, a roll, a seat, a proposal, Downtime, a move or a transfer needs the connection.
   - Installing the app is what buys the whole reference offline (ADR-034 decision 3).
6. **§6 Downtime steps** (ADR-063 §6) — A step is an op with a stable id per run, pilot and step (`downtimeStepOpId`), so it applies once. Tally Salvage moves a pilot's and their mech's carried Scrap to the crawler in one act (`downtime.moveScrap`): the room builds every patch itself, since a player may not write the crawler (`DOWNTIME_RULINGS.scrapMove` says who presses).
7. **§7 What is not an op** (ADR-063 §7) — Rolls, alerts and table events are a Game's feed. Container moves, assignment and links have their own acts and log rows.
   - A table event (`src/rooms/game/events.ts`) is one line per member act, written after it: a record for readers, never state. The Feed, the notices and the bound channel read the one stream. Repeats within ten seconds merge, and the newest 600 are kept.
   - A `private` line is the Mediator's alone and never posted. An assignment's line may name who it was taken from (`about`). A proposal's line may carry `answer`: `accepted`, or `undone` when the player's own Undo wrote the old value back (a heal that reaches it does not count).
8. **§8 The Change Log** (ADR-022) — A unit's history is its ops, of kind `transaction`, `override` or `manual`. A cap override is an absolute pin; a zero-delta pin is none. Undo is a new op.
9. **§9 Adding a field** — A stored field is additive and optional: a row without it reads as before. Never drop a room's table or column.
