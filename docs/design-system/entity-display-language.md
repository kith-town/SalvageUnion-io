# Entity Display Language

The law for **how an entity is drawn**, SRD and app alike; [ruleset.md](ruleset.md) governs primitives and contexts (amend one first on a conflict).
Code: `apps/web/src/components/entity/`.

## Pipeline

1. **Entity** — a `salvageunion-reference` record plus an optional instance.
2. **Model** — `toEntityModel(entity, instance?)` (`salvageunion-reference/lib/view/`): pure, shared by every surface and the bot.
3. **Form** — which parts to draw. **Mode** — what fills its slots. Only these two are React.

## Forms

Each is a Size (ruleset §4.7) and an extent: **header-only** (overflow ends in +MORE, C5) or **contentful** (overflow opens the content, C2b).

1. **Mention** — an entity named in prose, in its type; links where a route exists, Peeks on hover or long-press.
2. **Mini** (`<Entity size="mini">`) — `name [chips] [actions]`, one row filling its line, name cut out on its foot; links and Peeks as a Mention. Contentful (N3): then its text in its band's frame (R38).
3. **Compact** (`<Entity size="compact">`) — every list: head (art window at the band's left, ≥ 18rem with art; tier, name cut out, chips beside it, mode slot), a body only for a lead, stamp or linked units.
   In a `data-entity-grid` every Compact is one height and each name line reserves two.
   **Index layout** (`layout="index"`) — an SRD index's Catalog: square art, whole, if any, name notched in the band, its facts as one quiet line of words under it ("Tech 1 · Close Range", `tileFacts` in `FactLine`), lead; no chips; link only.
4. **Compact contentful** (`ReferenceEntityCard`, `size="compact"`) — the whole entity: head, prose, actions and children as Minis (E6), table as a roll bar, cite; an open Compact (N8). **Full contentful** (`size="full"`): the same, ≥ 30rem.
5. **Page** (`presentation="page"`) — the detail view, a Full contentful. From 64rem its side track holds the art or, on a sparse Page, info boxes (Used by, Related rules; none empty, none scrolls: a long Used by shows its first rows, then Show all); trees, pattern Ledgers and an ability's neighbour cut-outs run full width.
6. **Peek** — E23, level 1 on its plate; one `PeekHost`.

## Modes

1. **read** — no affordance; all forms. 2. **link** — the whole surface, contentful its head, no chevron.
3. **select** — ink ring and "Selected" seal; Compact or contentful (N7); one choice is a radio. An in-card choice is a toggle Mini: ring on its pill, unchosen dimmed (`selectable`), no seal. A table to choose (`RollMini` `toggle`) is a paper row, the open one the solid ink bar, none dimmed.

## Hard rules

- **E1** The form follows the job and room, never the app.
- **E2** Every list of entities is Compacts, but one compared or picked from, a Ledger ([ledger.md](ledger.md)); abilities keep a Tree.
- **E3** A Mini at level 2 (E6) or where a Compact will not fit: a long list, one a line (N4; a drone's parts two), a slot under 12rem.
- **E4** An entity named in prose is a Mention, never a chip, Stat or raw markup.
- **E5** The detail view is a Page, never a new tab.
- **E6** Three levels: 0 the page box (Page, dialog, wizard step, Peek plate); 1 Compacts; 2 Minis only. Nested contentful and Peek heads link.
  **N1** nothing titled at level 2 or deeper; **N2** nested, only a Mini is a head alone (a header-only Compact is a list item); **N3** a Mini nests nothing (deeper: its link or Peek); **N4** a Mini fills its line; **N5**, **N6**: ruleset §5;
  **N7** select is level 1's, bar the in-card toggle; **N8** one level deep on a Page is an open Compact, bar a loadout or ability tree (R39).
- **E7** Modes fill slots, never change anatomy (C9).
- **E9** Facts and traits are chips (traits link; an index tile's are E17's line), sections Slabs. Citations: ruleset Source 2.
- **E10** Art appears by room, not prop; no art, no place, in an art catalog too: its Compact there is its words.
- **E11** A lead appears only on an SRD index, or as a Ledger's quiet line (L5).
- **E12** Fill follows kind: "have" entities wear their tone, "do" entities the ink banner contentful or on a Page, and as a Compact but for an ability.
  An ability's Compact and track wear its tier (its Page its section's orange, R44): Core `pilot`, Advanced and Hybrid `tier-hybrid`, Legendary `crawler`.
- **E13** Links, texture and user-made come from the surface and instance, once. **E16** A Peek is terminal (ruleset §1.6): no button, link, input, tab stop or Peek on its plate; its one link is its name, but Open page (**E27**: a press follows a link, on touch a row's; hover, focus, a term's tap Peek) no tab stop.
- **E23** A Peek is one form below its trigger's, to a Mini (an ability's: the Compact and its roll table); no native tooltip.
- **E17** No "//" line: a head's chips are one group, as [chips-and-actions.md](chips-and-actions.md) lays it; on ink each chip has a paper rule. What an ability does is a quiet line of words under its name ("**Damage 3 SP** · Close Range · Long action · Explosive 1": damage in bold, range, action, traits, dots between, `FactLine`), its cost the one mark on the head: on an SRD page, a class's trees and a pilot's sheet. On a Page an action reads at body size, in the main column whatever its count, its damage first and bold ("**Damage 3 HP** · Close Range · Turn action"). A range reads "Close Range" (`rangeWords`), never "Range Close".
- **E19** A chassis ability shows only on its chassis and pattern pages, mech hero and Discord card; nested (wizard, Peek) a contentful Mini.
- **E20** On a show page's plate: only the trail (app sheet: `corner`); stamps, chips, controls fill as E17 (`asideAt="notch"`), then Share (phone: glyph), Report a correction (glyph) and Build With This last (phone: chip size); a Page's stats lead its body as the stat column, all, four a row
- **E22** A name and its cut-out start at their head's left; only the art or tier stands before them.
- **E24** A title's size is its form's: a Page band's the chapter rung (phone: display; a word too long for the side half, the rung that fits it), a Compact's, Full's, index's or Peek's the readout, a Page's own block the title, a Mini's name body; a Slab's stamp body, a Mini Slab's chip.
- **E25** Headings follow levels: h1 the band's title, h2 a level-0 section, h3 a level-1 title or sub-section, h4 level 2; none skipped, none at or above its section's.
- **E26** A cross-reference goes both ways: a Page linking another (a part, level, book) is listed on it.

## Which form, where

SRD index: List (Ledger) or Catalog, link. SRD page: Page, read. A pick dialog: Compact, select. Live sheet, Resolve, opposition tray: Compact. Dense slots, deck: Mini.
