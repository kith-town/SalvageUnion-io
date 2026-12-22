# Site operations

The SalvageUnion.io specifics for the kithtown plugin's `site-ops` skill: setting up and checking the site Worker's sign-in, the Discord bot's wiring, rotations, and signing an agent in. The skill reads this page first and lets it win where they differ.

Every failure on this path is **silent, and misattributes**. A missing service
binding answers every Game command `unavailable`, which reads as an outage
rather than a config gap. The commands are trivial; the traps are not.

## Local and agent backends

`bun run dev` runs the site Worker inside `astro dev`
(`apps/web/astro/build/devWorker.ts`), rooms, shared database and the test
sign-in included. There is no setup. To sign in, run
`await __appTestSignIn('<any email>', '<8+ char password>')` in the browser
console on `http://localhost:4321/build/`.

An agent (a cloud container, a Remote Control sandbox) runs
`bun run dev:backend` (`tools/dev-backend.ts`) in the background instead: the
same server on the checkout's port, its state in the gitignored
`.dev-backend/`, and on first start the seeded account in
`.dev-backend/seed.json`. `--fresh` wipes it. Its dev server takes the
checkout's port, so stop a `bun run dev` there (or use a worktree).

```bash
bun run dev:backend &
bun run shot :game --signed-in --width phone # also :pilot, :mech, :crawler, app:/route
```

## Secrets never touch argv or stdout

- **Pipe a secret in on stdin; never pass it as an argument.** Node's
  `execFileSync` embeds the whole command line in its error message, so a
  failure prints the secret even with output suppressed.
- **Check presence by name, never by value**: `bunx cf workers secrets list
  --worker su-srd` prints names only.
- **Sign in first** with `bunx cf auth login`: `cf` doesn't use wrangler's
  sign-in, and stores any stray space or line end piped to it.

## 1. Set up sign-in

Sign-in runs on the su-srd Worker (`apps/web/src/worker/auth/`): Discord OAuth,
accounts and sessions in D1 (`SHARED`: `su-shared`). Two Worker secrets:

```bash
bunx cf workers secrets update DISCORD_CLIENT_ID --worker su-srd --type secret_text       # op://Kith/susrd-discord-bot,
bunx cf workers secrets update DISCORD_CLIENT_SECRET --worker su-srd --type secret_text   # the OAuth client, on stdin
```

The Discord application lists `<origin>/auth/callback` as a redirect for every
origin that signs in with Discord itself. Without the pair `/auth/sign-in`
answers 503. Staging has no pair: it signs in through staging.kith.town.

## 2. Wire the Discord bot

The bot and the site reach each other by service binding, with no shared
secret: the bot's `SITE` binding calls the site's `BotGateway` for every Game
command, and the site's `BOT` binding calls the bot's `Relay` to post a Play
roll or a Stop Sign to a bound channel. The bot posts with its own
`DISCORD_TOKEN` (required: its `/health` answers 503 until it is set).

**Deploy order:** the bot ships its `Relay` before the site's `BOT` binding
deploys, or the site's deploy fails on a missing entrypoint.

Staging's bot holds no `DISCORD_TOKEN`. Its one secret is the webhook of the
Kith.town server's Staging channel ("Staging sites"), so nothing on staging can
post anywhere else. With the URL on the clipboard:

```bash
pbpaste | bunx cf workers secrets update DISCORD_WEBHOOK_URL --worker su-discord-bot-staging --type secret_text
```

## 3. Verify sign-in without signing in

```bash
curl -s -D - -o /dev/null https://salvageunion.io/auth/sign-in | grep -iE '^(HTTP|location)'
curl -s -o /dev/null -w '%{http_code}\n' https://salvageunion.io/auth/session
```

A **302** to `discord.com/oauth2/authorize` with this origin's
`/auth/callback` means the Discord pair is set; **503** means it is not. The
session endpoint answers **401** signed out. Only a real sign-in proves the
whole round trip.

## Rotating `DISCORD_CLIENT_SECRET`

Resetting it in the Discord portal invalidates the old value **immediately**, so
sign-in is broken until the Worker is updated. Have the command ready, then
reset, copy, and run it back to back:

```bash
pbpaste | tr -d '[:space:]' | bunx cf workers secrets update DISCORD_CLIENT_SECRET --worker su-srd --type secret_text
```

Guard on **length 32** before writing: if the copy silently failed, refusing
beats writing garbage into production auth. Only a real sign-in proves it.

## The nightly settings check's token

The nightly `environments` job (`e2e-nightly.yml`) runs
`bun tools/environments.ts --require-all` only when `SETTINGS_READ_TOKEN` is in
the kith-town-ci 1Password Environment (loaded with the repository secret
`OP_SERVICE_ACCOUNT_TOKEN`); without it, the checks GITHUB_TOKEN cannot make
(secret names, the ruleset's bypass actors) print `not run`. The owner creates
it as a fine-grained token on kith-town/SalvageUnion-io only, every permission
**read-only**: Metadata, Actions, Administration, Environments, Secrets. The
header of `tools/environments.ts` says what each one reads. Add it to the
kith-town-ci Environment in the 1Password desktop app and dispatch the workflow
to check it.

## Convex, deleted

The Convex project was deleted on 2026-10-27 (ADR-064). Its code is at the
`convex-last` tag, and its last export (data and photo files) is in the private
R2 bucket `su-archive` under `convex/`.

## Report

State which Worker you touched, which secrets you set (**names only, never
values**), and the literal status each probe returned. "Sign-in works" without
the probe output is not a verification.
