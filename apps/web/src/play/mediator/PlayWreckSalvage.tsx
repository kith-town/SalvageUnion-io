/**
 * PlayWreckSalvage — what a downed Opposition leaves, salvaged from its box
 * (Core Book pp.246, 248), plain content at level 2 under its vital.
 *
 * A Mech rolls the Mech Salvage table (its stamp the roll, R8), once: the roll
 * is kept with the wreck (`salvageRoll`, r5 B1), so leaving Mediate or a
 * reload finds it as it was, and rolling again asks first and replaces its
 * Feed line. The band says what may be taken, and the Mediator picks it, part
 * by part (ADR-007: never picked for them), Damaged, or on a 2–5 half the
 * Chassis's Salvage Value in Scrap. A Vehicle is scrapped for its Salvage
 * Value in Scrap of its Tech Level; a Bio-Titan for Bio-Salvage equal to its
 * SP, into the crawler's pool (Core Book p.275, r8 B7); a Meld for its Nanite
 * Salvage, a d20 for each piece as it is taken (p.288), or a Behemoth's Inert
 * Nanites with no roll (p.290).
 *
 * The haul goes where the Mediator says (r5 B2): the crawler's hold and pool,
 * or a crew Mech's hold, as a proposal its player accepts. Under the crew's
 * ruling (`WRECK_SALVAGE`, r7 D8) a pick of parts is the Mediator's offer:
 * to the crawler it is a proposal any member of the crew accepts, changes to
 * another part the roll allows, or declines; to a Mech, its holder does. With no crawler in
 * the Game the card says so and still offers the Mechs. What was taken, and
 * where, is written on the wreck's Feed line. Taking anything, or settling a
 * wreck with nothing to take, claims it once (`salvaged`): what was left of
 * it is destroyed (`wreckOf`, `wreckSalvageOutcome`).
 */

import type { SalvageOffer } from 'game-domain/games/proposals'
import type { Wreck, WreckPart } from 'game-domain/rules/wreck'
import type { CargoLot } from 'game-domain/schemas/cargoLot'
import type { CSSProperties } from 'react'
import { useId, useState } from 'react'
import type { MechSalvageResult } from 'salvageunion-reference/rules'
import {
  halfSalvageValue,
  MECH_SALVAGE_TABLE as MECH_SALVAGE,
  mechSalvageAllows,
  mechSalvageResult
} from 'salvageunion-reference/rules'
import { ConfirmDialog } from '../../components/app'
import { Button, Field, rollForTable, Select, Text, Toggle, tokens } from '../../components/index'
import { rollD20 as plainD20 } from '../../lib/dice'
import { diceInTheAir } from '../../lib/rollSuspense'
import {
  wreckHaulLots,
  wreckSalvageOutcome,
  wreckScrapLot,
  wreckScrapOutcome
} from '../../lib/rules/downtimeEconomy'
import { activeAmong, addToExotic } from '../../lib/rules/exoticSalvage'
import { useStanding } from '../../lib/useStanding'
import { mediatorCopy } from '../../messages/play-mediator'
import { PlayRollInstrument } from '../PlayRollInstrument'
import { recordPlayRoll, reportingRoll } from '../playRolls.model'
import type { TrayNpc } from './opposition.model'
import { veiledReason } from './proposalLine.model'
import { WRECK_SALVAGE } from './salvageRuling.model'
import type { PlayMediator, WreckHaul } from './usePlayMediator'
import { NOTHING } from './usePlayMediator'

const ROW = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[4]
} satisfies CSSProperties

/** The crawler, as the destination Select names it. */
const CRAWLER = ''

/**
 * Each Meld’s Nanite Salvage dice, by unit, until its row says them
 * (`naniteRolls`): a refused write is tried again with the dice that fell.
 */
const naniteDice = new Map<string, readonly number[]>()

/** A crew Mech a haul can go to. */
export type WreckMech = { id: string; label: string }

type PlayWreckSalvageProps = {
  npc: TrayNpc
  wreck: Wreck
  canWrite: boolean
  /** Whether the Mediator holds a crawler to haul it to. */
  hasCrawler: boolean
  /** The crew's Mechs, whose holds a haul can be proposed to (r5 B2). */
  mechs?: readonly WreckMech[]
  /** Keep the wreck's dice with it (r5 B1): the Mech Salvage roll, or a Meld's nanite d20s. */
  onRoll: (npc: TrayNpc, rolled: number | readonly number[]) => Promise<unknown>
  onSettle: PlayMediator['salvageWreck']
  /** The dice (a test injects its own). */
  rollFor?: typeof rollForTable
  /** The d20 each piece of a Meld's Nanite Salvage rolls. */
  rollD20?: () => number
}

export function PlayWreckSalvage({
  npc,
  wreck,
  canWrite,
  hasCrawler,
  mechs = [],
  onRoll,
  onSettle,
  rollFor = rollForTable,
  rollD20 = plainD20
}: PlayWreckSalvageProps) {
  const id = useId()
  // This screen's roll until the wreck's kept one says the same.
  const [mine, setMine] = useState<number | null>(null)
  const [picked, setPicked] = useState<readonly string[]>([])
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [to, setTo] = useState<string>(hasCrawler ? CRAWLER : (mechs[0]?.id ?? CRAWLER))

  /** The wreck as it stands, for dice that land after another tab took it. */
  const latest = useStanding(npc)

  if (npc.salvaged) return <Text variant="note">{mediatorCopy('salvaged')}</Text>

  const die = mine ?? npc.salvageRoll
  const rolled: MechSalvageResult | null = die === null ? null : mechSalvageResult(die)
  // Bio-Salvage and Nanites have only the crawler's pool to go to, whatever `to` holds.
  const poolOnly = wreck.kind === 'bio' || wreck.kind === 'nanite'
  const mech = poolOnly ? null : (mechs.find(m => m.id === to) ?? null)
  const toCrawler = mech === null
  const where = mech?.label ?? mediatorCopy('wreckTheCrawler')
  // The crew picks a wreck's part (r7 D8): the Mediator's pick is an offer.
  const crewPicks = WRECK_SALVAGE === 'crew'
  const canHaul = toCrawler ? hasCrawler : true
  const live = canWrite && !busy
  const slot = `wreck:${npc.id}`
  const label = `${npc.name} · ${MECH_SALVAGE}`

  /** The wreck's Feed line, now saying what it yielded and where it went. */
  const tell = (
    taken: readonly string[],
    offered = false,
    dice = { tableName: MECH_SALVAGE, rolls: die === null ? [] : [die] }
  ) => {
    const said = taken.length === 0 ? mediatorCopy('wreckTookNothing') : taken.join(', ')
    const took =
      taken.length === 0
        ? said
        : offered
          ? mediatorCopy('wreckOffered', {
              what: said,
              to: toCrawler ? mediatorCopy('wreckTheCrew') : where
            })
          : mediatorCopy('wreckTook', { what: said, to: where })
    recordPlayRoll({
      ...dice,
      label: `${npc.name} · ${dice.tableName}`,
      veiled: true,
      outcome: rolled === null ? took : `${rolled.label} · ${took}`,
      slot
    })
  }

  const settle = (
    crawlerHaul: Parameters<PlayMediator['salvageWreck']>[1],
    mechLots: () => { lots: CargoLot[] },
    taken: readonly string[],
    offer?: SalvageOffer,
    dice?: { tableName: string; rolls: number[] },
    first: () => Promise<unknown> = async () => undefined
  ) => {
    let haul: WreckHaul = crawlerHaul
    // Veiled, as its roll: the table, never the wreck (r7 C7).
    const reason = veiledReason(MECH_SALVAGE)
    const offered = crewPicks && offer !== undefined && crawlerHaul !== NOTHING
    if (!toCrawler && crawlerHaul !== NOTHING && mech !== null) {
      haul = { mechId: mech.id, lots: mechLots().lots, reason, ...(offered ? { offer } : {}) }
    } else if (offered) {
      haul = { mechId: null, lots: mechLots().lots, reason, offer }
    }
    setBusy(true)
    void first()
      .then(() => onSettle(npc, haul))
      .then(() => tell(crawlerHaul === NOTHING ? [] : taken, offered, dice))
      .catch(() => undefined)
      .finally(() => setBusy(false))
  }

  const destination =
    mechs.length === 0 ? null : (
      <Field label={mediatorCopy('wreckTo')} htmlFor={`${id}-to`}>
        <Select id={`${id}-to`} value={to} disabled={!live} onChange={e => setTo(e.target.value)}>
          {hasCrawler ? <option value={CRAWLER}>{mediatorCopy('wreckToCrawler')}</option> : null}
          {mechs.map(m => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </Select>
      </Field>
    )
  const noCrawler = hasCrawler ? null : (
    <Text variant="note">
      {mediatorCopy(mechs.length === 0 ? 'wreckNoCrawler' : 'wreckNoCrawlerMechs')}
    </Text>
  )

  // A Bio-Titan's Bio-Salvage (Core Book p.275, r8 B7) is the crawler's pool's own bucket: no Mech hold takes it here.
  if (wreck.kind === 'bio') {
    const count = wreck.bioSalvage
    return hasCrawler ? (
      <Button
        size="mini"
        disabled={!live}
        onClick={() => {
          settle(
            crawler => ({ scrapPool: addToExotic(crawler.scrapPool ?? {}, 'bio', count) }),
            () => ({ lots: [] }),
            [mediatorCopy('wreckBioTaken', { count })]
          )
        }}
      >
        {mediatorCopy('wreckBio', { count })}
      </Button>
    ) : (
      <Text variant="note">{mediatorCopy('wreckBioNoCrawler', { count })}</Text>
    )
  }

  // A Meld's Nanite Salvage goes to the same pool, its dice rolled as it is taken.
  if (wreck.kind === 'nanite') {
    const { count, inert } = wreck
    return hasCrawler ? (
      <Button
        size="mini"
        disabled={!live}
        onClick={async () => {
          if (!inert && !npc.naniteRolls && !naniteDice.has(npc.id)) {
            setBusy(true)
            await diceInTheAir()
            if (!latest.current || latest.current.salvaged) return
          }
          const known = latest.current?.naniteRolls
          const kept = known ?? naniteDice.get(npc.id)
          const rolls = inert ? [] : [...(kept ?? Array.from({ length: count }, () => rollD20()))]
          const active = activeAmong(rolls)
          const taken = mediatorCopy('wreckNaniteTaken', { inert: count - active, active })
          const tableName = mediatorCopy('naniteSalvage')
          if (!inert) naniteDice.set(npc.id, rolls)
          // Its row keeps them first, so a reload or another tab takes the same
          // dice; kept, they are the table's, whatever comes of the haul.
          const keep = async () => {
            if (inert || known) return
            await onRoll(npc, rolls)
            const line = `${npc.name} · ${tableName}`
            recordPlayRoll({ tableName, rolls, label: line, veiled: true, outcome: taken, slot })
          }
          settle(
            crawler => ({
              scrapPool: addToExotic(
                addToExotic(crawler.scrapPool ?? {}, 'inertNanites', count - active),
                'activeNanites',
                active
              )
            }),
            () => ({ lots: [] }),
            [taken],
            undefined,
            { tableName, rolls },
            keep
          )
        }}
      >
        {inert ? mediatorCopy('wreckInert', { count }) : mediatorCopy('wreckNanite', { count })}
      </Button>
    ) : (
      <Text variant="note">{mediatorCopy('wreckNaniteNoCrawler', { count })}</Text>
    )
  }

  if (wreck.kind === 'scrap') {
    const scrap = { count: wreck.salvageValue, tl: wreck.techLevel, to: where }
    const lot = wreckScrapLot(wreck)
    return (
      <>
        {destination}
        <Button
          size="mini"
          disabled={!live || !canHaul}
          onClick={() =>
            settle(
              crawler => wreckScrapOutcome(crawler, wreck),
              () => ({ lots: lot === null ? [] : [lot] }),
              [mediatorCopy('wreckScrapTaken', scrap)]
            )
          }
        >
          {mediatorCopy('wreckScrap', scrap)}
        </Button>
        {noCrawler}
      </>
    )
  }

  async function roll() {
    const dice = await rollFor(MECH_SALVAGE)
    // Salvaged or rolled for in another tab while they were in the air: that one stands.
    const here = latest.current
    if (!here || here.salvaged) return
    // This screen's own last roll, read back meanwhile, is no other tab's.
    if (here.salvageRoll !== npc.salvageRoll && here.salvageRoll !== mine) return
    let said: string | undefined
    const face = reportingRoll(dice, MECH_SALVAGE, () => ({
      label,
      veiled: true as const,
      slot,
      ...(said ? { outcome: said } : {})
    }))(20)
    said = mechSalvageResult(face).label
    setPicked([])
    setMine(face)
    await onRoll(npc, face).catch(() => undefined)
  }

  const parts = wreck.parts
  const chassis = parts.find(p => p.kind === 'chassis')
  const pickOf = (keys: readonly string[]) => {
    const chosen = parts.filter(p => keys.includes(p.key))
    return {
      chassis: chosen.some(p => p.kind === 'chassis'),
      systems: chosen.filter(p => p.kind === 'system').length,
      modules: chosen.filter(p => p.kind === 'module').length
    }
  }
  const band = rolled?.band ?? null
  // The parts the band lets the salvager take at all, and of those, each one
  // that can join what is picked now; one already picked can always go.
  const takeable = (part: WreckPart) => band !== null && mechSalvageAllows(band, pickOf([part.key]))
  const addable = (part: WreckPart) =>
    band !== null &&
    (picked.includes(part.key) || mechSalvageAllows(band, pickOf([...picked, part.key])))
  const pickedNames = parts.filter(p => picked.includes(p.key)).map(p => p.name)

  return (
    <div className="su-play-resolve">
      <PlayRollInstrument
        table={MECH_SALVAGE}
        roll={rolled?.roll ?? null}
        onRoll={live && rolled === null ? () => void roll() : undefined}
      />
      {rolled !== null ? (
        <span style={ROW}>
          <Button variant="ghost" size="mini" disabled={!live} onClick={() => setAsking(true)}>
            {mediatorCopy('wreckRollAgain')}
          </Button>
        </span>
      ) : null}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={mediatorCopy('wreckRollAgainTitle')}
        body={mediatorCopy('wreckRollAgainBody', { roll: rolled?.roll ?? 0 })}
        confirmLabel={mediatorCopy('wreckRollAgain')}
        onConfirm={async () => {
          await roll()
        }}
      />
      {band === 'ashes' && (
        <Button
          size="mini"
          disabled={!live}
          onClick={() => settle(NOTHING, () => ({ lots: [] }), [])}
        >
          {mediatorCopy('wreckNothing')}
        </Button>
      )}
      {band !== null && band !== 'ashes' && destination}
      {band === 'nuts' && chassis?.techLevel !== undefined && (
        <Button
          size="mini"
          disabled={!live || !canHaul}
          onClick={() => {
            const haul = wreckHaulLots(parts, 'nuts', [])
            settle(
              crawler => wreckSalvageOutcome(crawler, parts, 'nuts', []).patch,
              () => haul,
              haul.taken
            )
          }}
        >
          {mediatorCopy('wreckTakeScrap', {
            count: halfSalvageValue(chassis.salvageValue),
            tl: chassis.techLevel,
            to: where
          })}
        </Button>
      )}
      {band !== null && band !== 'ashes' && band !== 'nuts' && (
        <>
          <Text variant="note">{mediatorCopy('wreckPickLede')}</Text>
          <div style={ROW}>
            {parts.filter(takeable).map(part => (
              <Toggle
                key={part.key}
                size="mini"
                pressed={picked.includes(part.key)}
                disabled={!live || !addable(part)}
                onClick={() =>
                  setPicked(now =>
                    now.includes(part.key) ? now.filter(k => k !== part.key) : [...now, part.key]
                  )
                }
              >
                {part.salvageValue <= 1
                  ? mediatorCopy('wreckPartOne', { name: part.name, tl: part.techLevel ?? '?' })
                  : mediatorCopy('wreckPart', {
                      name: part.name,
                      tl: part.techLevel ?? '?',
                      sv: part.salvageValue
                    })}
              </Toggle>
            ))}
          </div>
          <div style={ROW}>
            <Button
              size="mini"
              disabled={!live || !canHaul || picked.length === 0}
              onClick={() =>
                settle(
                  crawler => wreckSalvageOutcome(crawler, parts, band, picked).patch,
                  () => wreckHaulLots(parts, band, picked),
                  pickedNames,
                  { band, parts: parts.filter(takeable), picked: [...picked] }
                )
              }
            >
              {crewPicks && toCrawler
                ? mediatorCopy('wreckOffer')
                : mediatorCopy('wreckTake', { to: where })}
            </Button>
            <Button
              variant="ghost"
              size="mini"
              disabled={!live}
              onClick={() => settle(NOTHING, () => ({ lots: [] }), [])}
            >
              {mediatorCopy('wreckLeave')}
            </Button>
          </div>
        </>
      )}
      {rolled !== null && noCrawler}
    </div>
  )
}
