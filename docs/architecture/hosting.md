# Hosting and deploys

What runs where, and how it ships ([Cloudflare](../ARCHITECTURE.md#cloudflare), [deploy](../ARCHITECTURE.md#deploy)). Procedures: [site operations](../agents/site-ops.md).

1. **§1 Everything is Cloudflare** (ADR-033 §1) — The site is one Worker with Static Assets, rooms and D1; the bot a Worker answering HTTP interactions.
   - Artwork is R2 `su-lp-assets` on `assets.salvageunion.io`. Its `*-{440,880,1760}q80.webp` derivatives are baked into the bucket (`tools/bake-lp-derivatives.ts`, and on ingest `tools/upload-lp-assets.ts`), never resized on request: the zone blocks `/cdn-cgi/` there.
   - The account is shared with RANDSUM's Workers, on one Workers Paid plan and the `alxjrvs.workers.dev` subdomain; renaming that moves theirs too.
2. **§2 One deploy path** (ADR-033 §4) — `deploy.yml` calls the shared Deploy once `CI` is green on `main`'s head, and `tools/workers-builds.ts` holds what each step does. Both Workers' Workers Builds stay disconnected, or a push would deploy twice. Only `CI` gates it: Review and Audit already passed on the PR.
   - A failed gate halts the deploy. Never work around, relax or retry one with other parameters to get a pass.
   - The site and the bot deploy one after the other, so a change across both is live only once both finish.
   - There is no automatic rollback: roll back in the Cloudflare dashboard, or merge a revert.
   - Never roll back past, or plainly revert, a release that added a step to `apps/web/src/rooms/schemas.ts`. A room opened since then is on the new schema, and an older build refuses to open it ("room schema 9 is newer than this build's 8"): every shelf and Game used since the release stops loading, its data intact. Ship a revert that keeps the step and undoes the rest. If it was rolled back already, deploy a build that has the step.
3. **§3 Credentials** — They come from the kith-town-ci 1Password Environment. GitHub holds only its service account token, and `RETIRED_SECRETS` keeps any other copy red. Workers cannot be scoped per script, so the deploy token can edit any Worker on the account: never call it contained.
   - `deploy-bot` refuses to ship without the bot's Discord token, which registers its slash commands.
4. **§4 The runtime's limits** — Workers module scope forbids timers, async I/O and randomness. Zod's `jitless` (`packages/salvageunion-reference/lib/zod.ts`) is load-bearing, because workerd bans `new Function`.
   - The bot always shows offline, since presence needs a gateway; its liveness is `/health`, checked by `tools/smoke-production.sh` after each deploy and nightly. Its endpoint is application-wide, so there is no canary: the signed replay harness is the check before a deploy.
5. **§5 The release** (ADR-041) — The deployed commit is the release. `/changelog` is `main`'s first-parent history, by scope.
6. **§6 Open tabs** (ADR-042) — A deploy is a soft update for an open tab. Raise `apps/web/src/lib/connection/buildFloorStamp.ts` by hand only for a change that breaks one.
7. **§7 Set in the dashboard, invisible to grep** — Always Use HTTPS (both zones), Minimum TLS 1.2, Smart Tiered Cache, Block AI bots, and Web Analytics (the edge injects its beacon; each `_headers` CSP allows it; never add it by hand). The "artwork" rules on `assets.salvageunion.io` set its headers and cache.
   - Redirects: `www.salvageunion.io` → `https://salvageunion.io`; `www.intheunionnow.com` → `https://intheunionnow.com` → `https://salvageunion.io/build`; path and query kept. `_redirects` cannot do this. Build one from the "Redirect from WWW to root" template, tick Preserve query string, and decline its proxied `www` record, which wrangler creates itself.
