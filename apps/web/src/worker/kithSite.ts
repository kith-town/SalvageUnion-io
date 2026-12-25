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
  AdoptCall,
  KithSiteAnswer as Answer,
  CharactersInput,
  KithPersonInput,
  KithSite as KithSiteContract,
  PlayedCharacter,
  ProvisionCall,
  RenamedInput,
  Seated,
  SeatedInput,
  ShownInput,
  SiteAccount,
  StoppedAnswer,
  StoppedInput,
  UnseatInput
} from 'kithtown/kith/worker'
import { kithNames, kithSiteAnswer } from 'kithtown/kith/worker'
import { d1Sql } from 'kithtown/worker/d1'
import { SITE_URL } from '../lib/siteUrl'
import type { KithEnv } from './kithDeps'
import { kithDepsOf } from './kithDeps'
import type { closeIfAway } from './shared/kithAway'
import { closeAllAway, shown } from './shared/kithAway'
import { renamed } from './shared/kithChange'
import { takeCopy } from './shared/kithCopy'
import { unseat } from './shared/kithLeaves'
import { link } from './shared/kithLink'
import { characters } from './shared/kithPlayed'
import type { Provisioned, SeatInput } from './shared/kithSite'
import { adopt, personHere, provision, seat, seated } from './shared/kithSite'
import { stopHeard, stopLinked } from './shared/stopSign'

/** What Kith gets back: the Game, or why not in words for the Mediator. */
export type KithSiteAnswer = Answer<Provisioned>

/** Where a player downloads or deletes their account here (`/account/`). */
const ACCOUNT_PAGE = `${SITE_URL}/account/`

/** @public Loaded by workerd: Kith's binding names it as its `entrypoint`. */
export class KithSite
  extends WorkerEntrypoint<KithEnv, { caller?: string }>
  implements KithSiteContract<Provisioned>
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
   * Make the Mediator's account, Game and its Kith link here for a Kith table,
   * or find them. A refusal comes back as words for the Mediator; anything else
   * is logged here and reaches Kith as a bare failure, its text kept back.
   */
  provision(input: ProvisionCall): Promise<KithSiteAnswer> {
    return kithSiteAnswer(this.ctx.props, 'provision', async () => {
      const deps = depsOf(this.env)
      return linkedNow(deps, input.kithCampaignId, provision(input, deps))
    })
  }

  /**
   * Link a Game made here alone to the Kith table Kith made for it (Kith's
   * back-port), once its Mediator has signed in to Kith. Answered as `provision` is.
   */
  adopt(input: AdoptCall): Promise<KithSiteAnswer> {
    return kithSiteAnswer(this.ctx.props, 'adopt', async () => {
      const deps = depsOf(this.env)
      return linkedNow(deps, input.kithCampaignId, adopt(input, deps))
    })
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

  /**
   * Seat a player who joined the Kith table in the Game here linked to it, as
   * its own invite link seats them. Answered as `provision` is.
   */
  seat(input: SeatInput): Promise<KithSiteAnswer> {
    return kithSiteAnswer(this.ctx.props, 'seat', () =>
      seat(input, { ...depsOf(this.env), waitUntil: work => this.ctx.waitUntil(work) })
    )
  }

  /** Take a player who came off the Kith table off the Game here linked to it (`shared/kithLeaves.ts`). */
  unseat(input: UnseatInput): Promise<Answer<object>> {
    return kithSiteAnswer(this.ctx.props, 'unseat', () => unseat(input, depsOf(this.env)))
  }

  /**
   * Whether somebody plays here in the Game linked to a Kith table, and its
   * Mediator's Discord id: Kith's check before it seats them there for joining here.
   */
  seated(input: SeatedInput): Promise<Seated> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    // Somebody seated on Kith who played here already: `seat` isn't asked then, and their pilot,
    // said while they had no seat there, went nowhere.
    const plays = (gameId: string, person: string) =>
      this.ctx.waitUntil(
        depsOf(this.env)
          .game(gameId)
          .tellKith(person)
          .catch(error => console.warn('[kith] a pilot was not told to Kith.town', error))
      )
    return seated(this.env.SHARED, d1Sql(this.env.SHARED), input, plays)
  }

  /** Hide the Games linked to a Kith campaign, or show them again, as Kith does (`shared/kithAway.ts`). */
  async shown(input: ShownInput): Promise<{ ok: true }> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return shown(input, depsOf(this.env))
  }

  /** Who plays which pilot in a linked Campaign now, asked each time Kith.town shows it (`shared/kithPlayed.ts`). */
  characters(input: CharactersInput): Promise<Answer<{ characters: PlayedCharacter[] }>> {
    return kithSiteAnswer(this.ctx.props, 'characters', () => characters(depsOf(this.env), input))
  }

  /** Whether a Kith campaign is played here, asked before Kith says who pressed its Stop Sign. */
  async linked(input: { kithCampaignId: string }): Promise<boolean> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return stopLinked(this.env.SHARED, input)
  }

  /** A Kith campaign's Stop Sign, as it stands there (`shared/stopSign.ts`). */
  async stopped(input: StoppedInput): Promise<StoppedAnswer> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    const { db, sql, game } = depsOf(this.env)
    return stopHeard(input, { db, game, person: names => personHere({ sql }, names) })
  }

  /** A Kith campaign's new name, on the Games linked to it (`shared/kithChange.ts`). */
  async renamed(input: RenamedInput): Promise<{ ok: true }> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return renamed(depsOf(this.env), input)
  }
}

/** A Game just linked to a campaign Kith hid meanwhile is hidden with it, `made` whole or cut off. */
async function linkedNow(
  deps: Parameters<typeof closeIfAway>[0],
  kithCampaignId: string,
  made: Promise<Provisioned>
) {
  try {
    return await made
  } finally {
    await closeAllAway(deps, kithCampaignId)
  }
}

/** What provisioning reaches here. Outside the class: RPC answers every method on it. */
const depsOf = (env: KithEnv) => ({ ...kithDepsOf(env), sql: d1Sql(env.SHARED as never) })
