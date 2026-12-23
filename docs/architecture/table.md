# At the table

The rules Play's screens follow, for a player's seat and the Mediator's table ([Play](../ARCHITECTURE.md#play)). Which component draws each is [play.md](play.md). A code comment's `ADR-051 §9b` is the entry below that names it.

1. **§1 Play is a mode of a pilot's page** (ADR-038 §1, ADR-051 §1, ADR-051 §4) — It opens for any pilot its owner holds, solo or in a Game, with or without a Mediator. A pilot on a Shelf has a solo seat with its own Downtime. Loadouts are edited on the sheet; Play reads and writes the same records through the same store and rules.
2. **§2 One layout, phone first** (ADR-051 §2, ADR-051 §10) — It fills the window and never scrolls as a page; a pane scrolls inside itself. From `lg` three columns, below it the same panes as tabs, closed ones still mounted. Container queries arrange them, never a second component tree. Text is drawn at its own size, every control is at least 44px, and each calls the same handler at every width.
3. **§3 The Situation** (ADR-051 §3) — On foot, Boarded or Downtime. The first two are the seat's mount; Downtime is the Game's, which only the Mediator starts, advances and ends, or the solo player's own. It changes what the panes hold, never the frame.
4. **§4 The seat** (ADR-038 §2) — One per pilot, so a member may cover two: mount, range band, activated effects, the action being resolved, and whether the pilot ejected. A reload mid-roll keeps it.
   - Only someone who may write the pilot writes the seat, and boarding also needs the mech. Every member reads every seat.
   - The mount is never a field on a pilot or mech, so it cannot leak into a sheet.
   - Only a screen's arrangement (tab, filters, open menus) stays on the device.
5. **§5 Boarding** (ADR-038 §3, ADR-038 §5) — The main button boards the pilot's assigned mech; the menu lists every mech on their crawler. Boarding never assigns: it changes the seat, never the link. A Game's crawler is the Mediator's to change, in Downtime and out; players see it read-only.
6. **§6 Live and reference units** (ADR-051 §5) — A live unit shows − / + on every vital. A reference unit is read-only and dashed, with the one control that makes it live. The pilot is always live, the mech while Boarded, the crawler in solo Downtime and for the Mediator.
7. **§7 One Actions list** (ADR-051 §6) — Every action from pilot, mech and crawler in one list, filtered by type: On hand, then Not on hand with what each needs. Boarded keeps the pilot's own abilities on hand.
8. **§8 One Moment** (ADR-068) — The head of the Act pane holds one beat at a time: the Stop Sign over everything, then the beat you are in, then what the rules say you owe (a Heat Check at the Heat Capacity), then the list. Only your own tap and the Stop Sign replace a beat.
   - A beat is a card in the colour of who acts, its steps across the top and its verbs in one place at its foot.
   - Nothing is locked: the list stays one tap away, or beside it where there is room. An owed beat offers Not now. Destructive results stay the player's (ADR-007).
9. **§9 The table's beats** (ADR-068 §3) — With no beat of your own, another seat's shows read-only above the list, never in its place. Again heads the list with the action you last finished. The strip carries what waits on you, each with its button.
10. **§10 Crew** (ADR-038 §4) — Each seat's presence, mount and the vital that needs looking at, derived by the room from stored records. Presence is an open socket. Tapping opens the sheet read-only.
11. **§11 Rolls and Discord** — `/su bind` or the Game's page binds a channel; Play's rolls post there as the bot's card. Offline and outdated screens are read-only.
12. **§12 The Mediator's rolls** (ADR-051 §9a) — They are on the Game's log as a player's are. With Private rolls on (off by default, remembered per Game in the browser), a roll is served only to Mediators and its roller, and never posted.
13. **§13 Veiled rolls** (ADR-051 §9b) — A roll from the Opposition reaches players without its names ("Mediator rolled · 9 · Tough Choice"). The room serves a player only that line, so the names never leave it; the Discord card names the table, never the NPC. Table rolls and the Core Mechanic are public.
    - Reveal (`changeLog.reveal`) shows a veiled or private roll whole to everyone and posts it once.
    - After a hand over the new Mediator reads the earlier private and veiled rolls, and the dialog says so. A former Mediator's rolls are signed with their name.
14. **§14 The turn** — The Mediator's Give the turn marks one seat up now; its player ends their own turn. A marker only: it orders and gates nothing.
15. **§15 Initiative** — A tracker that keeps itself (Core Book p.235–236): the Pilots and one Opposition, from which a group may be split off. A mark fills when a turn ends or an NPC's action is rolled, each step with Undo; New round asks who goes first. Nothing is refused, so it is not a turn system. Rulings: `TURNS_RUN_THEMSELVES`, `ONE_OPPOSITION`.
16. **§16 Alerts, wrecks and forgotten sessions** — Withdrawing an alert takes it off every strip and Feed, and says so; a Discord post stays. A wreck keeps its salvage roll until it is taken. A group session with no play for twelve hours (`SESSION_ENDS_IDLE_MS`) ends on the room's next touch, dated when the twelve hours ran out.
17. **§17 On the table** (ADR-068 §4) — The Mediator shows every seat one thing: a tray NPC, as its name and kind alone, or a roll table. Hold is a word on every strip and blocks nothing. The Mediator may ask one seat for a roll, one ask at a time, answered by that seat's one press.
18. **§18 The Docket** (ADR-068 §5) — What the table waits on, heading the Opposition, taken in any order: Morale due, To act, proposals unanswered, Heat Checks owed, rolls asked. Empty, it takes no room.
19. **§19 From Discord** (ADR-068 §6) — A Campaign is bound to one Discord channel, where its rolls post. The Discord Activity is off for now.
    - Only a Game's Mediator binds its channel, by `/su bind` or the Game's page; Discord's Manage Channels does not bind, but may unbind. A category holds one Game.
    - Binding needs the bot installed, and only a channel the bot lists as one the binder can see.
20. **§20 How it looks** (ADR-038 §8, ADR-051 §11) — Entities are drawn by the reference's own cards and roll tables; only the instruments are Play's. Hue says what a thing is, never whose it is; state is a treatment (hatch, strike, redline), never a second hue. Nesting follows N1–N8, with the canvas, a dialog or an overlay as level 0 ([play.md](play.md) §12).
