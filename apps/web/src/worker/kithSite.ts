/**
 * Kith's door in (ADR-070, [kith.md §6](../../../../docs/architecture/kith.md)), by
 * service binding: Kith's `cloudflare.config.ts` names this entrypoint, which is the kit's whole.
 * Only a Worker on this Cloudflare account can bind it; that is the access control. The
 * `caller` prop is a label, so a binding made for something else (a preview, a
 * test) is refused rather than trusted.
 */
import { WorkerEntrypoint } from 'cloudflare:workers'
import type { KithSiteProps } from 'kithtown/kith/worker'
import { kithEntrypoint } from 'kithtown/kith/worker'
import { SITE_URL } from '../lib/siteUrl'
import type { KithEnv } from './kithDeps'
import { kithDepsOf } from './kithDeps'
import { kithOf } from './shared/kithGames'

/** @public Loaded by workerd: Kith's binding names it as its `entrypoint`. */
export class KithSite extends kithEntrypoint(
  WorkerEntrypoint<KithEnv, KithSiteProps>,
  (env: KithEnv, ctx) => ({
    campaigns: kithOf({ ...kithDepsOf(env), waitUntil: work => ctx.waitUntil(work) }),
    // Where a player downloads or deletes their account here.
    accountPage: `${SITE_URL}/account/`
  })
) {}
