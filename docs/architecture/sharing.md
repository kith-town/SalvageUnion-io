# Sharing and Homebrew

What someone outside a Game may read ([sharing](../ARCHITECTURE.md#sharing)).

1. **§1 Public sheets** (ADR-032, ADR-036) — `/p/:kind/:appId` is a read-only, always current rendering of a live sheet that needs no account. It is the only account-free share; there are no snapshots. Every shared kind (pilot, mech, crawler, NPC, pattern) sets it from one "Who can see it" control: Only me, My Game's crew, Anyone with the link.
2. **§2 Who decides** — Opt-in per unit (`publicRead`), since a sheet's free text goes with it. Turning it **on** is the owner's, with no Mediator override; a Game's crawler is the Mediator's. Turning it **off** is its writer's, or any member's for an unassigned unit, so nothing is stuck public; it revokes the link everywhere at once.
3. **§3 What it shows** — A row in D1 the unit's room writes, and drops when sharing ends. A private sheet and a missing one give the same answer. A linked unit that is not shared itself is named by its kind alone. A shared mech carries the abilities of an unassigned pilot flying it, never an assigned crewmate's. It is drawn by the live `<Sheet readOnly>` over a store whose every write throws.
4. **§4 Address** — The link's last segment is the name as a slug, then the app id's first 12 hex digits (`shareSegment`). Only the digits are read, so a rename breaks nothing; a full app id still resolves. The URL is not a secret: `publicRead` is the control.
5. **§5 Search and unfurls** — A public sheet is crawlable and names its canonical URL; a missing or private one answers `noindex`, and the sitemap never lists `/p/`. Links unfurl from the same public answer (`src/worker/linkPreview.ts`); a private one as the Private card.
6. **§6 Patterns** (ADR-032 §7) — A saved pattern may also be shared with one Game's crew: `gameId` is then a read scope, never a container. Only its maker sets it (`shelf.setPatternVisibility`). Deleting the Game returns it to Only me.
7. **§7 Homebrew** (ADR-061) — A pattern shared by link may also be listed on the reference, a second opt-in (`homebrew.setShared`). Withdrawing the link clears both, and sharing the link again does not bring the listing back. Patterns only.
   - It shows at `/homebrew/` and, behind a chassis page's "Show Homebrew" switch (the reader's, off by default, kept in their browser), under the book's patterns: always stamped HOMEBREW, never mixed into the book's data.
   - The static pages read `GET /homebrew/patterns.json` (`?chassis=`), unauthenticated and cached a minute.
   - A signed-in reader reports one once, with a reason. A site admin (`ADMIN_DISCORD_IDS`) hides it at `/build/admin/homebrew`, which re-sharing does not undo. Account deletion removes a player's reports; the export includes them.
   - The reference data holds only what the books print. The `homebrew`, `author` and `origin` pattern fields stay in the schema, set by no record, because the dataset API only adds.
