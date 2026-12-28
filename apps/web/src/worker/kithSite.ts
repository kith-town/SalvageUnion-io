/**
 * Kith's door in (ADR-070, [kith.md §6](../../../../docs/architecture/kith.md)), by
 * service binding: Kith's `cloudflare.config.ts` names this entrypoint. Only a Worker
 * on this Cloudflare account can bind it; that is the access control. The
 * `caller` prop is a label, so a binding made for something else (a preview, a
 * test) is refused rather than trusted.
 */
import { WorkerEntrypoint } from 'cloudflare:workers'
import type { CampaignCopy, CopyAnswer, SiteLinkAnswer } from 'kithtown/client'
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
import { accountsOfKith, fromKith } from 'kithtown/kith/worker'
import { d1Sql } from 'kithtown/worker/d1'
import { SITE_URL } from '../lib/siteUrl'
import { HAND_OFF } from './auth'
import type { KithEnv } from './kithDeps'
import { kithDepsOf } from './kithDeps'
import { kithOf } from './shared/kithGames'
import { stopHeard } from './shared/stopSign'

/** Where a player downloads or deletes their account here (`/account/`). */
const ACCOUNT_PAGE = `${SITE_URL}/account/`

/** @public Loaded by workerd: Kith's binding names it as its `entrypoint`. */
export class KithSite
  extends WorkerEntrypoint<KithEnv, { caller?: string }>
  implements KithSiteContract
{
  /**
   * A linked campaign as Kith.town has it now, whole and numbered: sent after each change until
   * this answers with the number, or that there is no such Campaign here.
   */
  campaign(copy: CampaignCopy): Promise<CopyAnswer> {
    return this.#calls().campaign(copy)
  }

  /** Link a Campaign here to Kith.town's, made if need be, and say what is here. */
  link(ask: Parameters<KithSiteContract['link']>[0]): Promise<SiteLinkAnswer> {
    return this.#calls().link(ask)
  }

  /**
   * Whether the person Kith names has an account here, for Kith's Account page, which
   * lists the person's site accounts and links each to its own page. Reads
   * only: nothing is made, and nothing of the account crosses but `held`.
   */
  account(input: KithPersonInput): Promise<SiteAccount> {
    return this.#calls().account(input)
  }

  /** Who plays which pilot in a linked Campaign now, asked each time Kith.town shows it. */
  characters(input: CharactersInput): Promise<Answer<{ characters: PlayedCharacter[] }>> {
    return this.#calls().characters(input)
  }

  /** A Kith campaign's Stop Sign, as it stands there (`shared/stopSign.ts`). */
  async stopped(input: StoppedInput): Promise<StoppedAnswer> {
    fromKith(this.ctx.props)
    const { db, game } = kithDepsOf(this.env)
    const sql = d1Sql(db as never)
    const person = async (names: readonly string[]) => {
      const [found] = await accountsOfKith(sql, names, HAND_OFF)
      return found === undefined ? null : { person: found }
    }
    return stopHeard(input, { db, game, person })
  }

  /** The kit's own answers. Private, as RPC answers every method on the class. */
  #calls() {
    const waitUntil = (work: Promise<unknown>) => this.ctx.waitUntil(work)
    return kithOf({ ...kithDepsOf(this.env), waitUntil }).calls(this.ctx.props, ACCOUNT_PAGE)
  }
}
