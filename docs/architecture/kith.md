# Kith

ADR-070, decided 2026-12-15 by Jrvs (the Kith.town conversion plan: "sites keep their
own domain, look and play data; Kith runs the schedule, the roster and the
Discord side"), as Duality Town's ADR-006 did for its live tables. Kith
(kith.town) is the campaign hub every Kith.town game site shares.

1. **The link.** A Game names at most one Kith table, by its campaign id (`kith_links`,
`migrations/0013_kith_links.sql`). It is made on its own: a Game made here
asks Kith for its side once it is saved, unless its Mediator picked a campaign (§12) (`setUpAfter` in `serveGameCall`, then `setUpNewGame`, Kith's
`POST /v1/site-campaigns` as the Mediator), and Kith links it back
(`KithSite.adopt`) at once, or when the Mediator first signs in to Kith.town.
Nothing is pasted (Jrvs, Dec 16: no paste or transfer step); a Game made on kith.town first comes here
by Kith's own provisioning (§6). A Game Kith itself asked for (`kith_provisions`) is
not asked back. It is asked after New Game answers (`waitUntil`), and
tried twice; a Game it missed stays
off Kith until a later back-port run picks it up (Kith's `backport.py`). The Mediator can't
take a Game off Kith.town (Jrvs, Dec 16: every campaign is kept there); they can only hide
its section from the Game's page, for everyone, and show it again (`kith.hide`, a
`kith_hidden` row, `migrations/0021_kith_hidden.sql`). Games taken off before that
(`kith.link` with no link and `off`, now refused) keep their
`kith_unlinked` row (`migrations/0019_kith_unlinked.sql`), which keeps Kith from
linking them again. A Game that ends drops its link.

2. **What it shows.** Everything of Kith.town's is on the Game page's last tab, Kith.town (Jrvs, Dec 23): linked, the kit's Kith section
(`<st-campaign-card variant="member">`, the same on every site): next session
and who is coming, the reader's answer, the Discord channel, what is coming up
and the last recap. A member with a seat at the Kith table answers from it
(`kith.answer`), which Kith keeps as their own answer; until they have, the tab
wears a dot. Every Game's tab says "Powered by Kith.town", linked or not. Hidden by
the Mediator, players have no such tab, and the Mediator's offers to show it again.

3. **The channel.** When the Mediator links a Kith table they run and Kith
names its Discord channel, that channel becomes the Game's for news
(`kithChannel.ts`, `channel_bindings.from_kith`), so the
Stop Sign posts there with no second step. Dice rolls never do: they go to the
channel the Mediator binds by hand, which the Game holds beside it (Jrvs, Dec 24). One picked or changed on Kith later
follows as the Mediator opens the Game's page. Each is given once
(`kith_channels`), so an unbind here holds until Kith's channel changes. One bound by
hand stays, whatever Kith names; bound to Kith's own channel, it takes both. Never taking one
(or its category) another Game or somebody's solo play holds, and only one the bot says the
Mediator can see (`bindablePlaces`, as the picker asks). Relinking or unlinking
leaves the channel as it is (as Duality Town's does): `/su unbind` or the
picker changes it. One that could not be bound is tried again an hour later. An unlinked Game binds by hand.

4. **The pilot.** A member with a player's seat at the Kith table gets their
pilot on it (Jrvs, for Duality: "name auto, sheet link if shared"): its
callsign or name, and its `/p/pilot/` address only while they share it. It is
written only when the seat Kith holds says otherwise, and a description
written there is kept. Their first living pilot with a name is the one shown.
The Game's room says it as it changes there (`worker/pilotsOnKith.ts`):
brought, renamed, shared or not, and off again once they play none. What Kith did
not take the room keeps and says again from its alarm, and so does opening the Game's page. Of several Games
linked to the one table, only the one Kith seats its players in speaks.

5. **Play never waits on Kith.** Only starting a Game needs it (§12). The crew, seats, Downtime and play stay this site's, and the Stop Sign works without it (§10); Kith never
writes a Game. Unbound, unreachable or answering nothing, the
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

8. **Seated from Kith.** A player who joins the Kith table (its invite link,
or the Mediator seating them there) is seated here too: Kith calls
`KithSite.seat`, which finds or makes their account and joins them through
the Game's own invite link, as `invites.redeem` does (minting it as its
Mediator would, if the Game has none yet). A member is left as they are;
nothing linked, or more than one Game linked to the table, is refused in
words. The Game's roster stays the one written here, and a removal made here
holds: a player the Mediator removed (`kith_seat_removals`) is refused until
the Game's own invite brings them back, and deleting their account here does
not clear it (the row is the Game's, dropped when the Game ends). Kith seats only into the Game whose
Mediator it checked runs the table (`gm`). `KithSite.seated` tells
Kith whether someone plays in the linked Game, and who mediates it, so Kith
checks this site's word before seating on Kith a player who joined here.
The other way round, a player who follows the Game's own invite is seated at
the linked Kith table too (`seatOnKith`, `worker/shared/kithLeaves.ts`: `client.seat`, kept alive past the
answer by the request's `waitUntil`; best effort, only from the Game Kith
reads, never for an account with no Discord). Kith is told they followed the
Mediator's invite (`invited`; `kith_joins.invited_at`), for a day at most and until they
have the seat, so it also takes back one who had left there. A player Kith.town still hides
the table from is seated as they open the Game (`kith.table`), when Kith answered "no such
table" rather than not at all; that is no invite, so Kith puts back nobody
who left there or whom its GM took off. Kith's answer is kept per Kith
table for an hour (`kith_seat_asks`), so opening the Game doesn't ask on every
view, and its words for a no (`refusal`) are what that player's page shows.
A player who leaves the Game, or whom its Mediator removes, comes off
the Kith table, and so off every other site it is on (`client.leave`). It is written
down before the room lets them go (`kith_leaves`, `migrations/0027_kith_leaves.sql`),
told after the answer, and again hourly until Kith answers (whether they are still in is the
room's word, `membership`, which the shared rows trail); while it waits, Kith
seating them is refused unless they followed an invite since. It outlives a Game
that ends. Kith is told when they left (`leftAt`), so a leaving told late leaves alone a place
taken there since. Coming off the Kith table takes them off the Game
(`KithSite.unseat`), their units home as when they leave, unless they joined here
since; that keeps no removal, so either site's invite brings them back.

9. **Hidden with Kith's.** Deleting a Kith.town account switches it off, and
the campaigns only that person runs are hidden there until they sign in to
Kith.town again (Jrvs, 2026-12-22: "The game sites lose their campaigns, but
none of the individual accounts"). Kith tells this site (`KithSite.shown`,
asked again until it answers) and the Games linked to that campaign are hidden
here too (`kith_away`, `migrations/0023_kith_away.sql`;
`worker/shared/kithAway.ts`): no list, page, invite, socket or bot answer
shows them, and each player's own pilots and mechs go to their Training Bay,
by the handoff every move makes. Nothing is erased: the crawler, NPCs, a
template's own units, the log and the roster wait in the room, exports and backups still hold
them, and when the campaign shows again the units still in the Training Bay go
back, linked and seated as they were, without a line in the feed; one that can't come
just then keeps the Game hidden until Kith asks again. What a player wrote
offline follows its unit to the Training Bay and back, or waits until it is
known where that is. Its Mediator is told on Campaigns how many are hidden, and
where to sign in, and may still delete one.
And the other way: a Game its Mediator deletes here is told to Kith
(`tellKithGone`, `siteCampaignGone`), which removes its campaign if it never
met and otherwise asks its GM whether to conclude it (Jrvs, 2026-12-22). It is
tried twice; a miss leaves Kith's campaign, to conclude there.

10. **The Stop Sign.** Kith runs it for every site (Jrvs, 2026-12-22), on the
kit's pieces (`kithtown/kith/worker`). A press or a lift here changes the room
at once (`rooms/game/safety.ts`), then goes to Kith (`tableDiscord.ts`), which
tells the campaign's Discord without a name and every other site it is played
on. One shown or lifted there reaches the room through `KithSite.stopped`
(`worker/shared/stopSign.ts`), numbered, so an old word never undoes a newer
one; what was lifted here meanwhile is answered as lifted. Kith away, or the
Game unlinked, the room's sign stands and the bot posts. Only the Mediator at
the time of the press is ever told who pressed.
11. **The name and the GM are Kith's.** Kith.town holds what is the
campaign's, this site what is the game's (Jrvs, 2026-12-22), so a Game keeps a
copy of both. The Mediator still changes them here: `games.update` with a name
and `games.setMediator` ask Kith first (`throughKith`,
`worker/shared/kithChange.ts`; `client.siteCampaignChanged`), and the room
changes once Kith has taken it. Kith away, or saying no (it can't name the new
Mediator, or the campaign is on another game site too), changes nothing and
says why. A Game Kith has no campaign for, or one taken off it for good,
changes alone, once Kith has said so: unanswered, it waits, linked or not,
since Kith may have a campaign for it still to be linked (Jrvs, 2026-12-22:
while Kith.town is down, ask them to wait); one somebody
else runs on Kith.town is theirs to change there. When that GM isn't in the Game
(their account here went, and its Mediator stepped in), the Mediator can still
hand it over here, not rename it. A campaign neither they nor the new GM can see
is taken for one that is gone. What the room would refuse is never sent. A Mediator with two
Games linked to one Kith campaign can't hand either over, since the other would
still name them; `KithSite.seated` answers `several` for such a pair. Renamed on
Kith.town, every Game linked to the campaign is told (`KithSite.renamed`, again
until it answers), the name cut to a Game's 80 characters; one
linked by hand takes its campaign's name as it is linked. Changed before
the two were linked, Kith is told what the Game is now once the room has changed
and once Kith has made its campaign (`worker/shared/kithSay.ts`); one handed over
is told again when Kith asks to link it (`adopt`), which then waits for Kith to
ask as the new GM; linked so, it takes Kith's name,
unless it was renamed while Kith had no campaign for it (`kith_names_owed`). Every hand-over is written down before
Kith is asked (`kith_hand_backs`, `worker/shared/kithHandBack.ts`), so one the
room then refuses, or cut off halfway, is handed back on Kith: at once, hourly,
and before the next change made here, which waits for it; of several Mediators, to the one who asked. A Game Kith asked for whose link was never finished
(`kith_provisions`) is linked first.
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
