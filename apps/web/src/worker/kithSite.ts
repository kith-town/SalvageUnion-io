/**
 * Kith's door in (ADR-070, [kith.md §6](../../../../docs/architecture/kith.md)), by
 * service binding: Kith's `cloudflare.config.ts` names this entrypoint. Only a Worker
 * on this Cloudflare account can bind it; that is the access control. The
 * `caller` prop is a label, so a binding made for something else (a preview, a
 * test) is refused rather than trusted.
 */
import { WorkerEntrypoint } from 'cloudflare:workers'
import type { CopyAnswer, SiteLinkAnswer } from 'kithtown/client'
import type {
  KithSiteAnswer as Answer,
  CharactersInput,
  KithPersonInput,
  KithSite as KithSiteContract,
  PlayedCharacter,
  SiteAccount,
  StoppedAnswer,
  StoppedInput
} from 'kithtown/kith/worker'
import { kithNames, kithSiteAnswer } from 'kithtown/kith/worker'
import { d1Sql } from 'kithtown/worker/d1'
import { SITE_URL } from '../lib/siteUrl'
import type { KithEnv } from './kithDeps'
import { kithDepsOf } from './kithDeps'
import { takeCopy } from './shared/kithCopy'
import { link } from './shared/kithLink'
import { characters } from './shared/kithPlayed'
import { personHere } from './shared/kithSite'
import { stopHeard } from './shared/stopSign'

/** Where a player downloads or deletes their account here (`/account/`). */
const ACCOUNT_PAGE = `${SITE_URL}/account/`

/** @public Loaded by workerd: Kith's binding names it as its `entrypoint`. */
export class KithSite
  extends WorkerEntrypoint<KithEnv, { caller?: string }>
  implements KithSiteContract
{
  /**
   * A linked campaign as Kith.town has it now, whole and numbered (`shared/kithCopy.ts`): sent
   * after each change until this answers with the number, or that there is no such Campaign here.
   */
  async campaign(copy: unknown): Promise<CopyAnswer> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return takeCopy({ ...depsOf(this.env), waitUntil: work => this.ctx.waitUntil(work) }, copy)
  }

  /** Link a Campaign here to Kith.town's, made if need be, and say what is here (`shared/kithLink.ts`). */
  link(ask: unknown): Promise<SiteLinkAnswer> {
    return kithSiteAnswer(this.ctx.props, 'link', () => link(depsOf(this.env), ask))
  }

  /**
   * Whether the person Kith names has an account here, for Kith's Account page, which
   * lists the person's site accounts and links each to its own page. Reads
   * only: nothing is made, and nothing of the account crosses but `held`.
   */
  async account(input: KithPersonInput): Promise<SiteAccount> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    // By any name Kith gives them: their Discord id, or their Kith account without Discord.
    const found = await personHere({ sql: d1Sql(this.env.SHARED) }, kithNames(input))
    return { held: found !== null, url: ACCOUNT_PAGE }
  }

  /** Who plays which pilot in a linked Campaign now, asked each time Kith.town shows it (`shared/kithPlayed.ts`). */
  characters(input: CharactersInput): Promise<Answer<{ characters: PlayedCharacter[] }>> {
    return kithSiteAnswer(this.ctx.props, 'characters', () => characters(depsOf(this.env), input))
  }

  /** A Kith campaign's Stop Sign, as it stands there (`shared/stopSign.ts`). */
  async stopped(input: StoppedInput): Promise<StoppedAnswer> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    const { db, sql, game } = depsOf(this.env)
    return stopHeard(input, { db, game, person: names => personHere({ sql }, names) })
  }
}

/** What linking reaches here. Outside the class: RPC answers every method on it. */
const depsOf = (env: KithEnv) => ({ ...kithDepsOf(env), sql: d1Sql(env.SHARED as never) })
