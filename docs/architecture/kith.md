# Kith

ADR-070, decided 2026-12-15 by Jrvs (the Kith.town conversion plan: "sites keep their
own domain, look and play data; Kith runs the schedule, the roster and the
Discord side"), as Duality Town's ADR-006 did for its live tables. Kith
(kith.town) is the campaign hub every Kith.town game site shares.

1. **The link.** A Game names at most one Kith campaign, by its id (`kith_links`,
`migrations/0013_kith_links.sql`). It is made on its own: a Game made here
asks Kith for its side once it is saved (`linkUp`, `worker/shared/kithLink.ts`, Kith's
`POST /v1/site-campaigns` as the Mediator), unless its Mediator picked a campaign (§12), and
Kith answers with the first copy of it (§11), or links it once the Mediator first signs in to
Kith.town. Nothing is pasted (Jrvs, Dec 16: no paste or transfer step); a Game made on kith.town
first comes here by Kith's own asking (§6). It is asked after New Game answers (`waitUntil`), and
tried twice; a Game it missed is linked by Kith's hourly run. The Mediator can't
take a Game off Kith.town (Jrvs, Dec 16: every campaign is kept there), nor hide its tab from the players
(Jrvs, Dec 24; `kith_hidden` is unused). Games taken off before that
keep their `kith_unlinked` row (`migrations/0019_kith_unlinked.sql`), which keeps Kith from
linking them again. A Game that ends drops its link.

2. **What it shows.** Everything of Kith.town's is on the Game page's last tab, Kith.town (Jrvs, Dec 23): linked, the kit's Kith section
(`<st-campaign-card variant="member">`, the same on every site): next session
and who is coming, the reader's answer, the Discord channel, what is coming up
and the last recap. A member with a seat at the Kith table answers from it
(`kith.answer`), which Kith keeps as their own answer; until they have, the tab
wears a dot. Every Game's tab says "Powered by Kith.town", linked or not.

3. **The channel.** The copy (§11) names Kith's Discord channel for the campaign, and that
channel becomes the Game's for news (`kithChannel.ts`, `channel_bindings.from_kith`), so the
Stop Sign posts there with no second step. Dice rolls never do: they go to the
channel the Mediator binds by hand, which the Game holds beside it (Jrvs, Dec 24). A copy only
fills or clears Kith's own; one bound by hand stays, whatever Kith names, and bound to Kith's
channel takes both. Each is given once (`kith_channels`), so an unbind here holds until Kith's
channel changes. Never taking one (or its category) another Game or somebody's solo play holds,
and only one the bot says the Mediator can see (`bindablePlaces`, as the picker asks). One that
could not be bound is tried again an hour later, as the Mediator opens the Game's page.
An unlinked Game binds by hand.

4. **The pilot.** A member with a player's seat at the Kith table gets their
pilot on it (Jrvs, for Duality: "name auto, sheet link if shared"): its
callsign or name, and its `/p/pilot/` address only while they share it. It is
written only when the seat Kith holds says otherwise, and a description
written there is kept. Their first living pilot with a name is the one shown.
Kith asks for it each time it shows it (`KithSite.characters`, `shared/kithPlayed.ts`; Jrvs,
Dec 25: "rather than a sync, a live read"); never answered with an empty list for "can't say".
Until that is live in production the Game's room also says it as it changes there (`worker/pilotsOnKith.ts`):
brought, renamed, shared or not, and off again once they play none. What Kith did
not take the room keeps and says again from its alarm, and so does opening the Game's page. Of several Games
linked to the one table, only the one Kith seats its players in speaks.

5. **Play never waits on Kith.** The crew's sheets, Downtime and play stay this site's, and the
Stop Sign works without it (§10). Only starting a Game (§12) and changing who is in one or what
it is called (§11) need it. Unbound, unreachable or answering nothing, the
section says Kith can't be reached and the Game plays on.

6. **Made on Kith.** A Mediator who makes a table on Kith and picks Salvage
Union may have it made here too: Kith calls the `KithSite` entrypoint
(`apps/web/src/worker/kithSite.ts`) by a service binding, which only a Worker
on this Cloudflare account can make; its props name it `{ caller: "kith" }`.
It finds or makes their account by Discord id, makes a Game named for the Kith
table with them as its Mediator, links it, and answers the Game's
address, binding the table's channel as a link by hand does. The Game's id is
chosen once (`kith_provisions`), so asking again, or twice at once, answers the
same Game, as it stands (a later unlink holds). One they left is replaced by a
new one; the one they left stays linked for those still in it. What is "made"
and whose is read from the shared rows, so for the moment a Game takes to
publish its end it can still be answered, as the Games list shows it. A Game they linked to that table themselves, as its Mediator,
is answered as it is. A Mediator can still make a Game here alone.

7. **Brought onto Kith.** Kith keeps a table for every Game made here before it
(its back-port), in the Mediator's own circle, and links nothing until they
first sign in to Kith. Then it calls `KithSite.adopt` with the Game: if they
still run it (its Mediator), the Game is
linked to that table (the channel bound into a gap as above) and its address
answered; a Game already linked to another table keeps that link, and Kith is
told why. It is done once (`kith_adoptions`, one per Game and per table), so
an unlink since holds; a Game taken off Kith (`kith_unlinked`) is refused. Only its Mediator links it (a Game whose Organiser
stood in for a missing Mediator made them its Mediator when the role was
retired, ADR-030 §3).

8. **Who is in it.** Kith's copy says (§11), so a seat taken or given up on Kith.town, on
another site or here is the same seat. A player on the copy with an account here has a place in the Game,
one who isn't on it comes off, their units home as when they leave. No account is made for a player: one who
has never signed in here is `waiting`, listed on the Game's page as not signed in yet, and comes in
with their first sign-in (`comeIn`). A GM is made an account, since a Game always has its
Mediator. Somebody Kith can't name (a site account with no Kith.town or Discord
identity) can't be on a copy: they join and leave by the room's own code, and a copy leaves them
in. A removal made here is noted (`kith_seat_removals`) before Kith is asked, so the table is told
of it and coming back returns what went home; it ends once Kith seats them again.
A Game linked before copies, with none yet, still takes `KithSite.seat`, `unseat` and `seated`.

9. **Hidden with Kith's.** Deleting a Kith.town account switches it off, and
the campaigns only that person runs are hidden there until they sign in to
Kith.town again (Jrvs, 2026-12-22: "The game sites lose their campaigns, but
none of the individual accounts"). Kith tells this site (`KithSite.shown`,
asked again until it answers) and the Games linked to that campaign are hidden
here too (`kith_away`, `migrations/0023_kith_away.sql`;
`worker/shared/kithAway.ts`): no list, page, invite, socket or bot answer
shows them, and each player's own pilots and mechs go to their Builder,
by the handoff every move makes. Nothing is erased: the crawler, NPCs, a
template's own units, the log and the roster wait in the room, exports and backups still hold
them, and when the campaign shows again the units still in the Builder go
back, linked and seated as they were, without a line in the feed; one that can't come
just then keeps the Game hidden until Kith asks again. What a player wrote
offline follows its unit to the Builder and back, or waits until it is
known where that is. Its Mediator is told on Campaigns how many are hidden, and
where to sign in, and may still delete one.
And the other way: a linked Game its Mediator deletes is let go on Kith first (§11), which removes
its campaign if it never met and otherwise asks its GM whether to conclude it (Jrvs, 2026-12-22).

10. **The Stop Sign.** Kith runs it for every site (Jrvs, 2026-12-22), on the
kit's pieces (`kithtown/kith/worker`). A press or a lift here changes the room
at once (`rooms/game/safety.ts`), then goes to Kith (`tableDiscord.ts`), which
tells the campaign's Discord without a name and every other site it is played
on. One shown or lifted there reaches the room through `KithSite.stopped`
(`worker/shared/stopSign.ts`), numbered, so an old word never undoes a newer
one; what was lifted here meanwhile is answered as lifted. Kith away, or the
Game unlinked, the room's sign stands and the bot posts. Only the Mediator at
the time of the press is ever told who pressed.
11. **Kith keeps the campaign; this site keeps a copy.** The name, the GM, the players, the
invite and Kith's channel are Kith.town's (Jrvs, 2026-12-22 and 24). Each linked Game holds one
numbered copy of them, whole (`kith_copies`, `migrations/0031_kith_copies.sql`,
`worker/shared/kithCopy.ts`).
    - **One way in.** `takeCopy`: a copy with a higher number replaces the one held, any other is
      let go, so copies may come twice or out of order. It is stored, then settled into the
      Game's room (`GameRoom.keep`, `rooms/game/copied.ts`). Kith sends each change
      (`KithSite.campaign`) until it is answered with the number, so one cut off part way is done again.
    - **Changes go to Kith first** (`worker/shared/kithChange.ts`, the kit's `askKithChange`):
      joining, leaving, removing, renaming, handing over, a new invite and deleting. The Game
      changes by the copy Kith answers with. **While Kith is away they wait**: nothing changes, and whoever
      asked is told so (Jrvs, 2026-12-24, removals and deletions too). Kith's no is said in its
      own words. What the room would refuse is never sent.
    - **An unlinked Game is this site's own** and changes here without asking Kith. One linked
      before copies asks for its first as it is changed (`linkUp`), or gets it with Kith's hourly run.
    - **Let go.** Unlinked on Kith, or deleted here, the Game drops its link and Kith's channel and
      stands as it is; `let_go` keeps a late copy of that link from linking it again.
    - **Deleting an account** hands each linked Game it mediates, on Kith, to the longest-standing
      member Kith takes, or lets it go there; while Kith is away the deletion is refused and
      nothing of it has gone.
    - **Ended there**, a campaign's roster on Kith is its record: a player leaves the Game here
      alone (`kith_seat_removals`), and no later copy has them back.
    - **Nightly** (`worker/shared/kithNight.ts`) each copy is held against Kith's own. What
      differs is put right and reported as an error, since there should be nothing to find.
    - `renamed`, `adopt` and `provision` stay for a Kith that still asks them
      (`worker/shared/kithSay.ts` tells it what changed before a link).
12. **Starting one needs Kith.** Whoever starts a Campaign links their account
to Kith.town first, once (Jrvs, 2026-12-22: "require for new campaigns, backfill
for existing ones"), and none starts while Kith is away ("ask them to wait").
"+ New Campaign" asks `kith.start` before its dialog opens
(`build/games/useLinkToKith.ts`), and shows the kit's `<st-link-dialog>` when
they aren't linked, when Kith is away, or when they run campaigns on Kith that no
game site has: they may pick one, whose name the Game takes. Their press is
kept in `kith_linked` (`migrations/0026_kith_linked.sql`). `games.create` and
`templates.createGame` check it all again (`startOnKith`,
`worker/shared/kithStart.ts`). Kith notes a pick under the Game's id before the
Game is made, so one it won't take, or twice never answers about, makes nothing;
`adopt` has Kith ask again while the Game is being made, and a start that failed
is offered and tried again under the same id (`kith_picks`). A Game Kith asked for passes. Games from before stand as they are. A
test build (`TEST_AUTH`) has no Kith and asks nothing.
13. **Safety.** The Safety tab (`GameSafety`, the kit's `<st-safety>`) shows
every member the Game's lines and veils, the codes of conduct and, for a
player, a suggestion box. Kith.town keeps them all and this site keeps nothing:
`kith.safety` (`worker/shared/kithSafety.ts`) passes on who asks. Never log one:
nobody, the Mediator included, is told who added a line. Codes of conduct are
written on Kith.town.
14. **Wiki.** The Wiki tab (`GameWiki`, the kit's `<st-wiki>`) shows and edits the
campaign's wiki. Kith.town keeps it and says who may write, hide and delete;
this site keeps nothing. `POST /__rooms/games/:id/wiki` (`worker/gameWiki.ts`)
checks who asks and that they are in the Game, then passes it on. Prep's "Add to
wiki" (`npcOnWiki`) begins a hidden page from an NPC, which stays the site's own.
