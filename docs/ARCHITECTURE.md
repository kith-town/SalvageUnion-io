# Architecture

The living spec: what is true now, one Area per subject; cite an Area by its anchor (`#ci`).
An Area's headline names the ADRs folded into it; its detail is the spec doc it links, whose sections name the ADR section a code comment cites (grep `ADR-030 §2`); a spec folded from one ADR keeps its section numbers.
**Names:** one app, `apps/web` ([one app](architecture/one-app.md)); areas `src/reference/`, `src/build/` (**Builder**), `src/play/` (**The Cantina**).

## Areas

1. **Packages** <a id="packages"></a>
   `salvageunion-reference` → every app; `game-domain` → `apps/web` (app, Worker, rooms) / bot / `gates`; `gates` → `tools/`, app e2e.
   Packages never import an app (`noRestrictedImports`); deps use `workspace:*`.
2. **salvageunion-reference** · ADR-005, ADR-006, ADR-013 <a id="reference"></a>
   Private, no build, no version. Zod in `lib/schemas/` is the one source of types, JSON Schema and validation: every schema imports `z` from `lib/zod.ts` (`jitless`, for the CSP), never `zod`; `Ref*` types and JSON Schema are gitignored, rebuilt on install, typecheck, build and test (`ref-generate`).
   Rules in `lib/rules` are pure (state in, result out, callers persist; Randsum the one dice source, no RNG bound). Exports `.`, `./rules`, `./zod`, `./testing`, `./proseDeviations`, `./assetDerivatives`, `./data/*`, `./schemas/*` from the explicit barrel `lib/index.ts`; refs `schemaId::entityId`.
3. **Lazy loading** <a id="lazy-loading"></a>
   Call `preload()` before any accessor; a module-scope ORM call fails Biome (`noModuleScopeReferenceCall.grit`).
   Tests preload `salvageunion-reference/tools/testPreload.ts` from each `bunfig.toml`, never `preload('all')` per file.
4. **UI library** · ADR-011 <a id="ui-library"></a>
   `apps/web/src/components/index.ts` barrel, TypeScript source with no build; data-source agnostic, behaviour injected through slot props. Only the areas and `shared/` wire stores or the Worker; the library imports no area.
   Unused exports: [knip](#dead-code).
5. **Styling** · ADR-046 <a id="stylesheets"></a>
   Tokens in `apps/web/src/styles/theme.css`, mirrored as style objects by `apps/web/src/design/tokens.ts`; classes in one stylesheet, also for styles repeated per page; `no-tailwind` bars Tailwind. Rules: `.claude/rules/styling.md`.
   One entry, `apps/web/src/styles/entry.css` (tokens, `layer(su-reset)`, `layer(su-base)`), imported by both render modes; app stylesheets stay unlayered, so they win.
6. **One app, static pages (Astro)** · ADR-050, ADR-065 · [spec](architecture/one-app.md) <a id="ssg"></a>
   One app, one build, Worker, head, install and checks; Astro 7, its islands React (`@astrojs/react`, [DESIGN.md](../apps/web/astro/DESIGN.md)); `apps/web/astro/pages/` lists every page and endpoint, each a shell over a `.tsx` module.
   Pages link one stylesheet of their own (`astro/layouts/Page.astro`); no auth, router or store.
7. **Dataset API** · ADR-014, ADR-040, ADR-043, ADR-056 · [spec](architecture/dataset-api.md) <a id="dataset-api"></a>
   The dataset's public interface: static files at `/api/v1/` from the committed data, additive only, a break is `/api/v2/`; never an npm package, no release stream.
   `/schema/*` serves the same files byte for byte, the unversioned alias; each schema's `$id` is the URL it is served at; CORS on.
8. **discord-bot** <a id="discord-bot"></a>
   A Worker answering HTTP interactions (no gateway, no `discord.js`); conventions in [its CLAUDE.md](../apps/discord-bot/CLAUDE.md).
   Imports `game-domain` types, values only from leaf modules (botWire, product, appAddress, entityKinds, mechConditions, pilotLabel, itemCopies; `noRestrictedImports`; entityKinds loads `kithtown` for share links); changes are cross-package. Lookup = embed: `discordEntryCard`.
9. **game-domain** <a id="game-domain"></a>
   Zod schemas, roles, link/crew/downtime rules and bot wire types for the app, the rooms and the bot; import by subpath.
   Rules: pure → reference `lib/rules`; shared → here; client → `src/lib/rules`; `check rules-home` bars a rule in a product folder.
10. **Data flow and the sync status** · ADR-034 <a id="data-flow"></a>
    Records store slug refs, resolved at render; the app preloads once in `GameDataReady.tsx`.
    One status, `useSync()` (`src/replica/sync.ts`): `signedOut` (read-only), `syncing`, `live`, `offline` (what is held; own pilot, mech and NPC edits wait in the outbox, the rest is blocked), plus `outdated`.
11. **The rooms, the server of record** · ADR-063, ADR-064 · [spec](architecture/rooms.md) <a id="rooms"></a>
    A SQLite Durable Object per account (`AccountRoom`, the Shelf) and per Game (`GameRoom`), wired in `src/worker/rooms.ts`, logic in `src/rooms/`; D1 `SHARED` for accounts and cross-room reads. An entity is [in a Game or on a Shelf](architecture/glossary.md); a unit's body changes only by an op, parsed by `applyOp`.
    Every client write goes through `src/replica/outbox.ts`, as ops or an act on the unit's room; each replica table has a `RECORD_KINDS` entry.
12. **Device copy** · ADR-058 · [spec](architecture/rooms.md) <a id="device-copy"></a>
    `src/replica/persist.ts` keeps every held row in IndexedDB, stamped with the session's account, so an offline boot shows what the last load held, and beside them the outbox: one op per own unit made offline, replayed to its room once `live`, and kept if refused until the player answers (`replica/refusedEdits.ts`).
    Another account's copy is dropped unread; signing out drops it, asking first when work is unsaved (`build/account/keptHere.model.ts` lists what goes, the kit's `signOutHere` does it); `e2e/app-offline.e2e.ts` pins the shell, the copy and the outbox.
13. **The replica** <a id="stores"></a>
    `src/replica/` is the one holder of server rows, filled by the room sockets (`RoomFeed`) as scope snapshots; newer wins by `headSeq`. A Game's rows, crewmates' included, are held and kept on the device with their owner beside the body (`gameListing.ts`). `update()` diffs into an op at its `headSeq` and holds the room's answer; a refused op changes nothing.
    No TanStack Query; reads: `useUnits` and kin, `src/lib/entities/`, the Games calls (`src/replica/roomCalls.ts`). `src/stores/` is UI state only.
14. **Sharing and Homebrew** · ADR-032, ADR-036, ADR-061 · [spec](architecture/sharing.md) <a id="sharing"></a>
    The one account-free share is the public sheet `/p/:kind/:appId`, opt-in via the `publicRead` column.
    A pattern shared by link may also be listed at `/homebrew/`, never mixed into the book's data.
15. **Deployments** <a id="deployments"></a>
    Production is the su-srd Worker with D1 `su-shared`; staging has its own rooms and the D1 `su-shared-staging`. Retired Convex: its last export in private R2 `su-archive`, its code at tag `convex-last`.
    `bun run dev` runs the Worker beside the dev server with test auth; setup and rotations are [site operations](agents/site-ops.md).
16. **Worker environment** <a id="worker-env"></a>
    Sign-in is the site Worker's (`src/worker/auth/`, D1 `SHARED`): `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`; the bot is reached by service binding (`BOT`), with no shared secret.
    `TEST_AUTH` never in production; `cf workers secrets list --worker su-srd` prints names only.
17. **Room conventions** <a id="room-conventions"></a>
    A room reads and writes through `RoomSql`; an act is named (`src/rooms/game/acts.ts`, `src/rooms/account/acts.ts`) and the Games calls go through `/__rooms/call`.
    A refusal the player reads is a `RoomRefusal` (`src/rooms/refusal.ts`), a `RoomDeclined` in the app; anything else a room throws is a defect, answered without its message.
18. **Surfaces and enforcement** · ADR-007, ADR-009, ADR-021, ADR-069 · [spec](architecture/surfaces.md) <a id="surfaces"></a>
    Enforcement follows the surface's mode: Guided Creation (Wizard), Free Edit (Live Sheet), Guided Play and Adjudicate (Play, away for now), Frozen (`/p/`). Lifecycle transactions are enforced in guided modes and bypassed in Free Edit; caps are overridable with a callout.
    The app automates bookkeeping (Heat, EP / AP, uses, SP damage) but never changes a condition or destroys without the player; the player sets Intact, Damaged or Destroyed in `ConditionMenu`.
19. **Live-Sheet transactions** <a id="live-sheet"></a>
    A closed list: crawler Upkeep / Upgrade / Trade / Craft, bay Repair, item repair and uses; advisory, never blocking.
    New ones go in Play, once it is back.
20. **Change Log** · ADR-022 <a id="change-log"></a>
    A unit's history is its applied ops (`transaction` / `override` / `manual`); `changeLog` keeps Game rows and moves.
    Read in `ChangeLogDrawer`; destruction waits for the player (ADR-007).
21. **Combat loop** · ADR-008 <a id="combat"></a>
    A shared living sheet: no combat RPCs, undo or turn system (Initiative: a self-passing tracker); math: the reference's `lib/rules/`, patches the app's.
    Activation is sequential, affordability checked first; only players change item conditions (ADR-009).
22. **Display system** · ADR-010, ADR-026, ADR-028, ADR-053 · [spec](architecture/entity-card.md) <a id="display"></a>
    Entity forms (Mention, Mini, Compact, index Compact, Peek; [EDL](design-system/entity-display-language.md)) come from `toEntityModel`; contentful forms and Page are `ReferenceEntityCard`, the only one, app UI layered on. `Box` is every other frame, never merged with it.
    App UI goes through `controls` and slot props, never schema props. The design laws are `docs/design-system/`.
23. **Discord bot as a Game client** <a id="bot-game-client"></a>
    Game commands ask the site Worker's `BotGateway` (`src/worker/botGateway.ts`) over the bot's `SITE` binding; the site posts through the bot's `Relay` (its `BOT` binding).
    Writes only channel bindings and the Stop Sign (`/su stop-sign`, the room's own `safety.showStop`); the site unreachable: every Game command answers `unavailable`. Each command adds one to its weekly tally ([signals](#signals)).
24. **SEO** <a id="seo"></a>
    One site name (`pageTitle`), one WebSite JSON-LD (`WEBSITE`), one sitemap; heads: `BaseLayout.tsx`; shared sheets: ADR-032; `/llms.txt` exact; SW: `src/pwa.ts`.
    No-JS fallback: each island's stand-in (an interactive entity card's is the static card itself), which the island swaps in over (`clientSwap`); an `<Island hydrate>` Astro renders and hydrates itself.
25. **Accessibility** <a id="a11y"></a>
    Biome's a11y rules plus axe (WCAG 2.2 AA) specs over `PAGES`, the app signed in.
    Contrast is held by `apps/web/src/design/__tests__/contrast.test.ts`; coarse-pointer touch targets are 44px.
26. **CI** <a id="ci"></a>
    `ci.yml` runs on every `pull_request` (no branch filter), path-filtered; `CI Success` must need every job.
    Static checks are `bun run check --profile=ci`; tests are `bun run test:coverage` against per-workspace `FLOORS`.
27. **Repository settings** <a id="repo-settings"></a>
    `main` ruleset (`MAIN_RULESET` in `tools/environments.ts`): no deletion or force-push, PR only, strict `CI Success` + PR-title checks, CodeQL.
    Actions are allowlisted and SHA-pinned (zizmor); ruleset and Environments drift-checked nightly; no merge queue.
28. **Deploy** · ADR-041, ADR-042 · [spec](architecture/hosting.md) <a id="deploy"></a>
    `deploy.yml`, the shared Deploy from alxjrvs/ci, to staging once CI is green on `main`, to production by hand (Run workflow), per Worker: `tools/workers-builds.ts` builds, migrates D1, deploys, smokes. Roll back in the dashboard, never past a new room step ([hosting](architecture/hosting.md) §2); the production deploy tags the release.
    D1 migrates before the Worker ships and never back, so a migration is expand-only: a drop or rename lands once no Worker in production reads it, whatever staging runs (the `migrations` gate).
29. **Staging** <a id="staging"></a>
    https://staging.salvageunion.io: `--mode staging` of both `cloudflare.config.ts` files, its own rooms, D1 and buckets, built and deployed with `TARGET=staging`. `PRODUCTION` and `STAGING` there hold what differs; a new binding takes its name from both. Flagged surfaces show there. No Previews.
    It talks to staging.kith.town alone. Every Discord post lands in one Staging channel through a webhook, its bot holds no token, and `apps/web/staging.sql` counts every Campaign as bound; slash commands stay on production.
30. **Dependencies** <a id="dependencies"></a>
    Dependabot: Actions, own libraries (no cooldown) and the core tools (TypeScript, Biome, lefthook, Wrangler, cf; 7-day cooldown); others by hand, pinned exactly, with a 3-day `bunfig.toml` cooldown.
    Declare every import; a shared runtime package is a root `catalog:` entry, a shared dev tool a root devDependency.
31. **Audit and overrides** <a id="audit"></a>
    `bun run audit` fails any advisory (PRs touching manifests, and nightly); it ignores nothing.
    `overrides`: `sharp` is a floor and `miniflare`'s `undici` and `@cloudflare/vitest-plugin`'s `zod` pins until each asks for the fix. `ws` (dev, build) likewise. `css-what` 8.1.0 and `css-select` 7.0.0 (`svgo`, build; the latter brings `domutils` 4) fix eight advisories; drop when `svgo` asks for them. `parse5` 8.1.1 (`@lit-labs/ssr`, build) likewise.
32. **Dead code** <a id="dead-code"></a>
    `bun run knip` with `includeEntryExports`, and `bun run knip:production`, which leaves the tests out: code only its own tests call fails. Delete what they flag; `@public`, `@knipignore` and `@testOnly` (a helper tests need, by name) are the only escape hatches.
33. **MCP servers** <a id="mcp"></a>
    `.mcp.json` is secret-free: `cloudflare-bindings`, `cloudflare-observability`, `context7`.
    Only `context7` is enabled; opt into the OAuth two in `.claude/settings.local.json`. `claude mcp list` proves one works.
34. **Cloud sessions** <a id="cloud"></a>
    `gh` is REST only (GraphQL gets 403): use `gh api` or `mcp__github__*`; no route means report it unread.
    Auto-merge: [open-pr.md](agents/open-pr.md#opening-it). Environment, `su-rules`: [cloud-environment.md](ops/cloud-environment.md).
35. **Cloudflare** · ADR-033 · [spec](architecture/hosting.md) <a id="cloudflare"></a>
    Workers `su-srd` (`salvageunion.io`, `www.`, `intheunionnow.com` → `/build`) and `su-discord-bot`, both on workers.dev (the bot's Discord endpoint, the smoke check); D1 `su-shared`(`-preview`); R2 `su-photos`(`-preview`), `su-archive` ([room backups](ops/room-backups.md), the Convex export), `su-rules-private`, and `su-lp-assets` on `assets.salvageunion.io` (derivatives baked into the bucket; zone rules "artwork…" cache, set headers).
    The account is shared with RANDSUM; re-derive from `apps/*/cloudflare.config.ts`, `cf workers deployments list --worker <name>`.
36. **Error tracking** · ADR-049 <a id="errors"></a>
    Workers Issues, no SDK, browser stacks minified; browsers post to `/__errors`.
    the `observability` gate guards it.
37. **Identifiers** <a id="identifiers"></a>
    The deleted Convex project was `alex-jarvis:susrd` (production `exuberant-porpoise-183`); its last export is `su-archive/convex/`.
    Repo `kith-town/SalvageUnion-io`, branch `main`; the deployed commit is the release ([deploy](#deploy)).
38. **Contributions and provenance** · ADR-029 · [spec](architecture/contributions.md) <a id="contributions"></a>
    One source / op / target model in `salvageunion-reference/lib/rules/contributions.ts`; derivations return parts, so provenance shows wherever a value does.
    Duration effects are the seat's and never persisted; every stated mechanical change is a contribution or a reasoned exemption.
39. **UI words** · ADR-054 · [spec](architecture/messages.md) <a id="messages"></a>
    Every word the app draws is a key in `apps/web/src/messages/`, values as `{name}` placeholders; English only.
    The `ui-strings` rule set allows no string typed at the call site.
40. **Addresses** · ADR-048, ADR-062 · [spec](architecture/addresses.md) <a id="addresses"></a>
    Reference `/`, Builder `/build/`, Campaigns `/campaigns/`, one app mapped by `appPath` / `routeInApp`; sheets `/build/<kind>s/:id`.
    Every retired address 301s once (`retiredTarget`).
41. **Kith** · ADR-070 · [spec](architecture/kith.md) <a id="kith"></a>
    A Game links to a table on kith.town (`KITH` binding), which keeps its schedule, answers, recaps and Discord channel; the Game keeps its crew and play.
42. **Accounts, Games and the Builder** · ADR-030, ADR-037, ADR-052, ADR-055, ADR-066 · [spec](architecture/games.md) <a id="games"></a>
    A unit is in one Game or on one Shelf; in a Game its assigned member edits it, the crew reads it, and the Mediator never writes it.
    A Game has one Mediator and players. The Builder lists what you own; Games live under `/campaigns/` and link to each character's sheet.
43. **Play** · ADR-038, ADR-051, ADR-068 · [rules](architecture/table.md), [as built](architecture/play.md) <a id="play"></a>
    Its live screens, their room acts and every online display are away for now; the rooms keep the rows they held, and a Campaign links to its characters' sheets.
    What the players may not read never leaves the room; play state is the seat's, never a sheet's.
44. **Built NPCs** · ADR-044 · [spec](architecture/npc-builder.md) <a id="npcs"></a>
    An `npcs` record like a pilot, linked to a crawler's slot (`npc-to-crawler`), authorised by the crawler's writer.
45. **The Mediator's prep** · ADR-059, ADR-067 · [spec](architecture/prep.md) <a id="prep"></a>
    Encounters and designed NPCs are their maker's, run into a Game as a copy; a Game's Prep keeps its plan, whose notes stay their author's.
46. **Usage signals and feedback** · ADR-057 · [spec](architecture/signals.md) <a id="signals"></a>
    Aggregate counts only, never a log of people; feedback is emailed to feedback@salvageunion.io with no name.
47. **Feature flags** · ADR-060 <a id="flags"></a>
    None now, and no flag code: a surface that must merge unfinished takes `flags.ts` back from git (`4417fe8`). It is off on production's origin and on elsewhere, build-time, never a kill switch; the PR that finishes the surface deletes it.
    The Worker and rooms are not flagged: a flagged surface's calls must be safe live, its schema changes additive.

## Decisions

ADRs are never renumbered. A new decision takes the next number as an entry here (`71. **ADR-071 Title**`) with a change to its Area; once built, it folds into that Area. None is open.
Retired (text in git): ADR-001, ADR-002, ADR-003, ADR-004, ADR-012, ADR-015, ADR-016, ADR-017, ADR-018, ADR-019, ADR-020, ADR-023, ADR-024, ADR-025, ADR-027, ADR-031, ADR-035, ADR-039, ADR-045, ADR-047.
