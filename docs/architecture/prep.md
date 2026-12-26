# The Mediator's prep

Encounters, designed NPCs and a Game's plan ([prep](../ARCHITECTURE.md#prep)). Running them was the Mediator's desk, away for now with its room acts ([play.md](play.md) §1); the record of a designed NPC is [npc-builder.md](npc-builder.md). A code comment's `ADR-059 §5` is the entry below that names it.

1. **§1 An encounter is its maker's** (ADR-059) — A name, an opposition (up to 40), up to 12 roll tables by name, and private notes, at `/build/encounters/:id`. It is never shared: no player, Game or other Mediator reads it. The export takes it and account deletion deletes it. Its page is a sheet like a built NPC's (R11); a new one opens in Edit.
   - Its Mediator counts each opponent's HP or SP down on its row, in Read too (`currentHp`, absent at full); at 0 it says Down, and All to full starts it over. A copy starts full.
   - It may belong to a Game and hold a place in its order (`gameId`, `order`): the owner's label on their own record, not a grant.
   - Offline it is read-only.
2. **§2 Groups, waves and a briefing** (ADR-059 §5) — Away with the desk (Jrvs 2026-12-26): they never left their flag. The schema still reads `groups`, `groupId` and `briefing`, so an encounter that has them keeps them; the page draws every opponent in its own order.
3. **§3 Running one** (ADR-059 §4) — Away with the desk. What was fielded stays in the room's rows; the running encounter's private notes still go when the table changes hands.
4. **§4 Designed NPCs** (ADR-067 §1, ADR-067 §2) — The encounter picker's Yours tab lists the NPCs the Mediator designed. Any denizen is a template, from its reference page too (`/npcs/new?from=<schema>:<slug>`, `/encounters/add?from=…`).
   - Adding one stores a snapshot (`built`, with its kind), a copy as a book draw is.
   - A redesign (`/npcs/:id/design`, every step reached) rewrites the snapshot in every encounter of its maker's, and the name where the opponent still wore the design's. Deleting one names those encounters and takes it out of them.
   - A copy of an NPC kept in a Game stays in that Game.
5. **§5 A Game's Prep** (ADR-067 §3) — the Prep tab of the Game's page (`/campaigns/:id?tab=prep`; `…/:id/prep` opens it), its Mediator's alone: the Game's encounters in order, the NPCs moved to it, and the plan.
6. **§6 The plan** (ADR-067 §4) — One row per Game room (`GamePlan`: `notes`, and `sessions` of `{ id, date?, title?, note, scenes?, played? }`), saved whole. A save names the versions it may replace (`planVersion`, a hash of what was written), and one made over a newer plan is refused: the typed draft stays on screen and the Mediator keeps one of the two. A kept save tells its author's other screens. The page calls the list Session plans. `scenes` is in the schema and has no editor.
   - **Sessions are the Game's; notes are their author's.** A hand over passes the days and titles, never `notes` or a session's `note`, and no client receives another author's. A former Mediator reads theirs back on the Game's page (`plan.mine`).
   - Members are told the coming days (`sessionDays`) and nothing else of the plan.
7. **§7 NPCs & Encounters** (ADR-067 §5) — A section of the Games hub (`/campaigns/#mediators-kit`) listing every encounter and NPC across Games. Their sheets sit under Campaigns and lead back to the Game's Prep, or to the Kit.
