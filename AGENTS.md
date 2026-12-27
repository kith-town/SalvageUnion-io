# AGENTS.md

For every coding agent. Instructions only: history is in git.

## Where things are

- **Find a doc:** [`docs/README.md`](docs/README.md) maps a task to its doc. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) is what is true now (Areas by slug, `#rooms`); a cited `ADR-NNN §N` is the section of a spec in `docs/architecture/` that names it (grep it).
- **Before rules work:** [surfaces](docs/architecture/surfaces.md) (which surface enforces a rule, and never destroy without the player). Accounts and Games: [games](docs/architecture/games.md).
- **Path rules:** the [`.claude/rules/`](.claude/rules/) whose `paths:` match your files, and the workspace's `CLAUDE.md`.
- **Rules text:** gitignored here; the private `kith-town/su-rules` is the source. In the cloud add it as a second repo, then `bun run rules:find <term>`.
- **Artwork** never lives in git: R2 `su-lp-assets` serves it.

## Critical Rules

- Do NOT add features, schema changes or UI that were not requested; suggest them instead.
- Asked to 'plan' or 'prepare', write only the plan; implement only when asked.

## UI Development

- **No needless scrolling** (Jrvs): short pages fit one screen; the footer sits in flow, never fixed.
- Reuse `apps/web/src/components` (`ReferenceEntityCard` for every SRD entity, `Box` for everything else) before building one-off UI.
- Reason about the rendering context. Verify a visual change: `bun run shot </route|app:/route> --width phone|column|page [--signed-in]` prints PNGs to read.
- Entity lists are compact, header-only, clickable; nested entities render inside the parent's expanded view, never as separate grids. Ask if unsure how much detail to show.
- Styling is tokens, style objects and one stylesheet ([`.claude/rules/styling.md`](.claude/rules/styling.md)); never a utility class.
- Links, texture and page openers come from `EntitySurfaceProvider`; pass other props nested entity cards need explicitly; typecheck.

## Build & Validation

After any cross-package change, run typecheck, the tests of the packages it touches and lint, and check every consuming app (stylesheet imports, package `exports`).

```bash
bun install                        # also builds reference schemas, git hooks
bun run dev                        # the site (app at /build) on a local Worker
bun run dev:backend                # agents: no login, seeded sign-in (docs/agents)
bun run check:fast                 # inner loop: all gates but suite, network, regeneration
bun run check <id> …               # just those gates; `--list` names each with its fix
bun --filter <workspace> test      # one workspace's tests
bun run check | test               # every gate | the full suite: CI's job, not a local step
bun run lint | format | typecheck  # Biome is the only formatter (not .md/.yml)
bun run build                      # reference generation, the app
```

- A failed gate prints its fix. A new gate goes in `gates.config.ts`, which `check`, pre-push and CI all read.
- Pre-commit runs `biome check --write` on staged files; pre-push runs the gates but no tests. Raise a test's timeout only for a measured intrinsic cost, never for contention.
- Git from your cwd: `cd … &&`, `git -c`, shell variables around git prompt.

## Code Conventions

- Biome is the authority on imports, types and exports (`bun run lint`). **Bun** only, never npm/yarn.
- Game-data types come from `salvageunion-reference` as `Ref*`. Generated files are never hand-edited.
- People in D1: `person_id` is an account id; `accounts.discord_id` a real Discord id; `kith_seat_removals.discord_id` the name Kith.town has for them.
- Entity links use slugs, never UUIDs: `/chassis/mule/`.
- Game data: edit as text, no reflowing formatter (`json.dump`). A rules-value change is the owner's: one in the reference's `lib/dataRulings.ts` is ruled.
- Styling bug: check the stylesheet wiring (`entry.css`'s layers, the app's import of it) before component or data logic.

## Before you push

1. Run the tests your change touches. The push itself runs the fast gates; CI runs the full suite and the browser specs, so don't run those here except one spec you are fixing.
2. Once, when the change is finished: `/code-review low` for a small change, `/code-review medium` for the rest, never higher unless Jrvs asks. Fix what it finds.
3. `bun review-stamp stamp pass`. CI's Review check fails any commit without a passing stamp for its exact diff, so a later edit needs a new review and stamp. Never stamp without the review. The stamp refuses merge commits: rebase onto `main`, never merge it in.

## Merging

One pull request per ask, related changes together, never a stack unless Jrvs asks for one. Open it ready for review, not as a draft, turn on auto-merge (squash; [how](docs/agents/open-pr.md#opening-it)) and stop: come back only for a failed check or a conflict. Leave auto-merge off only when Jrvs says to hold it or a finding is unfixed.

The PR body becomes the squash commit's. Merging into `main` releases it (`tools/release.ts` numbers it from the PR's title: never bump a version by hand) and ships it to staging; production ships by hand ([deploy](docs/ARCHITECTURE.md#deploy)).
