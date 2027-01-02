# Accounts, Games and the Builder

Who a player is, what they own, who may write it, and where each thing lives ([Games](../ARCHITECTURE.md#games)). Words: [glossary](glossary.md). Storage: [rooms](rooms.md). A code comment's `ADR-030 §2` is the entry below that names it.

1. **§1 Accounts** (ADR-030 §1, ADR-034 decision 1) — A player signs in with Kith.town (Discord, Google or email) or with Discord. An account is one person, and rooms and D1 name them by one id (`identityOf`). The app holds personal data, so account deletion, data export and the privacy page are requirements.
   - Signed out, nothing is saved and the app is read-only ([data flow](../ARCHITECTURE.md#data-flow)). Offline, only the player's own pilot, mech and NPC edits wait in an outbox ([rooms](rooms.md) §5); every Game-wide write is blocked, not queued. Every surface must be legible in each sync status.
   - Deleting an account removes the units it holds, and takes its pilots off the player's Kith.town seats (refused while Kith.town is away); it touches no other site; a Game it mediated passes the role to the longest-standing member (one on Kith.town through it, [kith](kith.md) §11), and the Game and its crawler survive. A Game left with nobody ends.
2. **§2 Containers** (ADR-030 §2) — A **Game** is the shared container. A **Shelf** is one account's own: no Mediator, invites or crew, synced across devices. A unit is in exactly one:

   | `gameId` | `ownerId` | State |
   | --- | --- | --- |
   | set | set | assigned to that member, in play |
   | set | null | unassigned; communal for a crawler |
   | null | set | on the owner's Shelf |
   | null | null | invalid, unreachable |

   - **Move** is the same unit: same id, body and history, another container. **Copy** is a new unit on the copier's Shelf with a numbered name and no tie to its source; only a copy of an NPC kept in a Game stays in that Game ([prep](prep.md) §4). There is no fork.
   - There is no active container: a unit's Game comes from the unit, or from a wizard's `?game=<id>`.
   - Ask whose unit this is before asking what its surface's mode enforces.
3. **§3 Roles** (ADR-030 §3) — A Game has one Mediator (its GM) and players, nothing between. The Mediator owns the world (NPCs, encounters) and the Game (invites, members, settings, name, deletion), and may also play a pilot. "Table runner" in code is the Mediator.
   - A Game's creator is its Mediator. Hand over (`games.setMediator`, Mediator only) appoints the next and stands the last down. A Game always keeps one: the last Mediator is never stood down and cannot leave.
   - The stored `organizer` columns are never read.
4. **§4 Another person's sheet: the Mediator edits it** (Jrvs 2027-01-01, in place of ADR-030 §4's proposals) — A Mediator edits any member's pilot and mech directly, whether or not the player is there. The crewmate's sheet has **Mediator edit** in its banner (`CrewSheetBanner`), which opens its fields; the player's Change Log marks each change Mediator edit.
   - The room decides (`isGmEdit`, `assertMayPlay`) and stores the op with the Mediator as author and its source after `gm-edit:` (`asGmEdit`); no client may send that source itself. The Game's own log says for whom ("· Sam for Alex", `GmEditEvents`).
   - A player who was away is told over their own sheet what the Mediator changed on it, once (`GmNews`, the kit's `<st-gm-edits>`), with the way to the Change Log. What they have seen is kept in the browser (`su:gm-edits-seen`), so another device says it again. One made while they look on is a toast.
   - Only the fields: sharing, moving, copying, deleting, links and rolls stay the holder's (`assertMayWrite`), and a Mediator's edit never waits offline. The player takes any of it back from their Change Log.
   - Old proposals and their accepted ops (`mediator-proposal`) stay in the logs and still read there.
5. **§5 Assignment** (ADR-030 §4, ADR-055) — In a Game, `ownerId` names who a pilot or mech is **assigned** to: they edit it and the rest of the crew reads it. The words are Assign to me, Assign to and Unassign, never claim or pick up.
   - Any member may assign a free one to themselves, and may hold several. No player takes what a crewmate holds.
   - The Mediator may assign any pilot or mech to any member (`ownership.assign`). Its holder or the Mediator may unassign it (`ownership.unassign`).
   - A pilot's mech goes with them where it was held as the pilot was (both free, or both one member's). The Game's page lists such a mech on its pilot's line.
6. **§6 Links between units** (ADR-037) — One-hop links: `mech-to-pilot`, `pilot-to-crawler`, `mech-to-crawler` and [`npc-to-crawler`](npc-builder.md). A new link replaces what it conflicts with, and both ends are in one container. Code: `packages/game-domain/src/links/linkRules.ts`.
7. **§7 Who sees what** (ADR-030 §5) — Every member sees every crewmate's vitals live and opens their sheets read-only (the Mediator may edit them, §4). The Opposition stays hidden from players. The **crawler is communal**: every member reads it, only the Mediator edits it (ADR-038 §5), and writes merge by field. A [public sheet](sharing.md) is the one way in from outside.
   - A Game changing under an open page is not an error: a read answers empty to someone who is no longer a member, and a Mediator's read to one who no longer mediates. Writes still refuse.
8. **§8 Setting the table up** — Any member may bring their pilots and mechs into their Game. Raising, scrapping, filling or moving a crawler is the Mediator's. The first crawler is the primary and takes aboard everyone present, and later arrivals are assigned to it; a Game may hold several. `src/lib/games/gameRoster.ts` mirrors the room's answer and never re-decides it.
9. **§9 Invites** — One URL per Game, `/campaigns/invite/:token`: whoever opens it signed in joins as a player and lands on the Game's page. No expiry, limit or approval. The Mediator copies it (`invites.link`) or resets it (`invites.reset`: a new code, nobody removed). A Game on Kith.town has Kith.town's code, and joining it waits while Kith.town is away ([kith](kith.md) §11). Signed out, it previews the Game: its name, its Mediator, and the callsign and Class of the Pilots its members play (`party`, at most 12, published with the roster), never an account's name but the Mediator's.
10. **§10 Leaving and being removed** (ADR-067 §3) — A member leaves, or the Mediator removes them; in a Game on Kith.town, there first ([kith](kith.md) §11). What they brought goes home to their Builder. A pilot or mech a template Game came with is the Game's: it is unassigned and stays, with every change made to it (`templateUnitIds`), and the dialog lists which is which. Nothing is deleted.
    - The Mediator may take an unassigned template unit, with its mech, to their own Builder (`games.takeOffRoster`, undone by `games.putBack`).
    - A removed member who rejoins gets back what went home, if it is still there, and each of their template units still unassigned (`src/rooms/game/rejoin.ts`). Leaving of one's own accord keeps no such note.
11. **§11 Deleting a Game** — The Mediator's. Nothing anybody built is destroyed: an assigned pilot or mech goes to its holder's Shelf, and unassigned ones and every crawler to the Mediator's, all unwired. The memberships, invites, links and the Opposition on the field end with the room.
    - A template Game's dialog offers to delete the units it came with that nobody changed or was handed (`dropTemplateUnits`), ticked when that is all of them.
12. **§12 The Builder** (ADR-052 §1, ADR-052 §2, ADR-066 §4) — `/build/` lists everything the player owns, in a Game or not, and nothing else: no Game list, no filter by Game, no crewmate's, unassigned or communal unit (`ownRows`). A unit's Game is a chip linking to the Game's page.
    - Patterns come first in the right column. Every pilot line carries its mech or "+ Add a mech"; the Mechs ledger holds only mechs no pilot flies. A mech's band names its chassis and the pattern it came from.
13. **§13 Making and moving units** (ADR-052 §3) — Units are made only in the wizards. One started from a Game's page carries `?game=<id>`, lands the unit there and returns there; so does Create on the sheet of a unit in a Game, since links never cross containers. Anything else lands on the Shelf. Move, copy, export and import are the Builder's; a Game's page makes and edits nothing.
14. **§14 The Games hub** (ADR-052 §4, ADR-066) — `/campaigns/` lists your Games with their doors, New Game and Join, and NPCs & Encounters ([prep](prep.md) §7). Your Games are listed only here.
15. **§15 A Game's page** (ADR-030 §6, ADR-052 §5) — `/campaigns/:id`: the party, the Mediator's Prep, the invite, settings and safety. It manages the table and writes no sheet: each of the crew links to its own. A shared roster marks each row's holder, or UNASSIGNED. What it shows: [play.md](play.md) §3.
    - Settings (ADR-067 §3): the Mediator renames the Game and writes its description (280 characters), which the invite shows before anyone joins.
    - It, the hub, the Builder and the invite are Manage pages (ADR-052 §7): paper under the area's band ([ruleset](../design-system/ruleset.md) §1.9).
16. **§16 One page per unit** (ADR-066) — A unit has one page, its sheet, wherever it is opened from, and it is read and edited there. Play was a pilot's third mode; it is away for now ([play.md](play.md) §1).
17. **§17 The header** (ADR-066 §7) — Three links named for the pages they open, Reference, Build and Campaigns, the current one marked; the logo opens `/`. One name for each place. [Addresses](addresses.md) has every path.
