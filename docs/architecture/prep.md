# The Mediator's prep

Encounters, designed NPCs and a Game's plan ([prep](../ARCHITECTURE.md#prep)). Running them was the Mediator's desk, away for now ([play.md](play.md) §1); the record of a designed NPC is [npc-builder.md](npc-builder.md). A code comment's `ADR-059 §5` is the entry below that names it.

1. **§1 An encounter is its maker's** (ADR-059) — A name, an opposition (up to 40), up to 12 roll tables by name, and private notes, at `/build/encounters/:id`. It is never shared: no player, Game or other Mediator reads it. The export takes it and account deletion deletes it. Its page is a sheet like a built NPC's (R11); a new one opens in Edit.
   - Its Mediator counts each opponent's HP or SP down on its row, in Read too (`currentHp`, absent at full); at 0 it says Down, and All to full starts it over. A copy starts full, and so does one run into a Game.
   - It may belong to a Game and hold a place in its order (`gameId`, `order`): the owner's label on their own record, not a grant.
   - Offline it is read-only.
2. **§2 Groups, waves and a briefing** (ADR-059 §5), behind the `encounterSheet` flag:
   - **Groups** — up to 12 named ones; an opponent is in one or fights alone, and removing a group keeps its opponents.
   - **Waves** — a group arrives with the encounter or is held back to wave 2 or 3 until Bring in. Nothing arrives on its own.
   - **On the tray** — a fielded group stays together after End too, with one Reaction and one Morale roll, kept on each member still standing. A unit alone has both in its ⋯.
   - **Morale due** — a chip where the book calls for a check (Core Book p.268): a Mech or Creature at half, or a group half down, with no Morale roll since. Never rolled for the Mediator (ADR-007).
   - **Briefing** — up to 1,000 characters of what the Pilots see. It reaches them only by Tell the table.
   - **Threat read** — the inputs p.255 eyeballs a fight by, against a crew size and Tech Level the Mediator steps. No difficulty score: the book says fights are not balanced.
   - **Spoils** — what the reference data says could be salvaged. Read-only; nothing pays out from it.
3. **§3 Running one** (ADR-059 §4) — No screen offers it for now; the room still holds it (`runEncounter`). From Run an encounter, this Game's first and the first not yet run there leading. It is copied onto the tray at full HP or SP, named apart, after a choice to add to the tray or clear it. Running it never changes the saved encounter. One runs at a time; End leaves the Opposition where it is. The running row, its notes and its tables are the Mediator's alone.
4. **§4 Designed NPCs** (ADR-067 §1, ADR-067 §2) — The Opposition picker's Yours tab lists the NPCs the Mediator designed. Any denizen is a template, from its reference page too (`/npcs/new?from=<schema>:<slug>`, `/encounters/add?from=…`).
   - Fielding one stores a snapshot (`built`, with its kind), a copy as a book draw is.
   - A redesign (`/npcs/:id/design`, every step reached) rewrites the snapshot in every encounter of its maker's, and the name where the opponent still wore the design's. Deleting one names those encounters and takes it out of them. A fight already on the field keeps its copy.
   - A copy of an NPC kept in a Game stays in that Game.
   - An encounter is fielded in its page's order: those alone, then each group by wave.
5. **§5 A Game's Prep** (ADR-067 §3) — the Prep tab of the Game's page (`/campaigns/:id?tab=prep`; `…/:id/prep` opens it), its Mediator's alone: the Game's encounters in order, the NPCs moved to it, and the plan.
6. **§6 The plan** (ADR-067 §4) — One row per Game room (`GamePlan`: `notes`, and `sessions` of `{ id, date?, title?, note, scenes?, played? }`), saved whole. A save names the versions it may replace (`planVersion`, a hash of what was written), and one made over a newer plan is refused: the typed draft stays on screen and the Mediator keeps one of the two. A kept save tells its author's other screens. The page calls the list Session plans; starting a group session never adds one. `scenes` is in the schema and has no editor.
   - **Sessions are the Game's; notes are their author's.** A hand over passes the days and titles, never `notes` or a session's `note`, and no client receives another author's. A former Mediator reads theirs back on the Game's page (`plan.mine`).
   - Members are told the coming days (`sessionDays`) and nothing else of the plan.
   - Ending the group session marks the plan it played: the latest unplayed one whose day has come, else the first with no day.
7. **§7 NPCs & Encounters** (ADR-067 §5) — A section of the Games hub (`/campaigns/#mediators-kit`) listing every encounter and NPC across Games. Their sheets sit under Campaigns and lead back to the Game's Prep, or to the Kit.
