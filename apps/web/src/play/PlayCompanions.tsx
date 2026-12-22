/**
 * PlayCompanions — a unit's companions in the Units column (play.md §4,
 * §18): a pilot's ability-granted partners, a mech's chassis drones, each a
 * Mini under its own name at its Tech Level, as the sheet's Companion section
 * lists them, its SP, EP and Heat under it: with − / + while its host is live
 * ("uses the same rules as Mechs", Core Book p.68), else a read-out. Tapping
 * the Mini puts its card on the screen (`useOpenSheet`).
 *
 * Its loadout and hold are its sheet's, edited in Build like every other
 * unit's (Play only plays).
 */

import type { PartnerInstance } from 'game-domain/schemas/partner'
import type { CSSProperties } from 'react'
import { resolveGauge, resolvePoolStart } from 'salvageunion-reference/rules'
import { partnerDisplayName } from '../build/sheet/partnerDisplay.model'
import { heatDangerFrom } from '../components/app'
import { Entity, MiniGrid, tokens } from '../components/index'
import {
  partnerDerivedStats,
  partnerTechLevel,
  resolvePartnerStatBlock
} from '../lib/rules/partnerStats'
import { playCopy } from '../messages/play'
import type { UnitsStore } from '../replica/units'
import { useUnits } from '../replica/units'
import type { CompanionVital } from './companionWrites.model'
import { companionVital } from './companionWrites.model'
import { PlayVital } from './PlayVital'
import { useOpenSheet } from './useOpenSheet'

const VITALS = { display: 'grid', gap: tokens.space[6] } satisfies CSSProperties

type PlayCompanionsProps = {
  host: { kind: 'pilot' | 'mech'; id: string; name: string }
  partners: readonly PartnerInstance[] | undefined
  /** The host pilot's crawler Tech Level: a pilot's companion scales with it. */
  crawlerTechLevel?: number
  /** The host may be written now: − / + on SP, EP and Heat. */
  live: boolean
  store?: UnitsStore
}

export function PlayCompanions({
  host,
  partners,
  crawlerTechLevel,
  live,
  store = useUnits
}: PlayCompanionsProps) {
  const openSheet = useOpenSheet()
  const listed = (partners ?? []).flatMap(partner => {
    const statBlock = resolvePartnerStatBlock(partner)
    return statBlock ? [{ partner, statBlock }] : []
  })
  if (listed.length === 0) return null
  return (
    <MiniGrid label={playCopy('companionsOf', { name: host.name })} play>
      {listed.map(({ partner, statBlock }) => {
        const name = partnerDisplayName(partner)
        const techLevel = partnerTechLevel(partner, crawlerTechLevel)
        const max = partnerDerivedStats(partner, techLevel)
        const vital = (field: CompanionVital, label: string, value: number, top: number) => (
          <PlayVital
            label={label}
            value={value}
            max={top}
            tone="mech"
            {...(field === 'currentHeat' && top > 0 ? { danger: heatDangerFrom(top) } : {})}
            onChange={
              live
                ? companionVital(store.getState, { id: partner.id, host }, field, {
                    shown: value,
                    max: top,
                    label: `${name} ${label}`
                  })
                : undefined
            }
          />
        )
        return (
          <li key={partner.id}>
            <Entity
              size="mini"
              context="play"
              entity={{ ...statBlock, techLevel }}
              instance={{ title: name, techLevel }}
              mode={{
                kind: 'link',
                onOpen: () =>
                  openSheet({
                    kind: 'partner',
                    id: partner.id,
                    name,
                    host: { kind: host.kind, id: host.id }
                  }),
                attrs: { 'aria-label': playCopy('openSSheet', { name }) }
              }}
            />
            <section style={VITALS} aria-label={playCopy('unitVitals', { name })}>
              {vital(
                'currentSP',
                playCopy('sp'),
                resolvePoolStart(partner.currentSP, max.structurePoints),
                max.structurePoints
              )}
              {vital(
                'currentEP',
                playCopy('ep2'),
                resolvePoolStart(partner.currentEP, max.energyPoints),
                max.energyPoints
              )}
              {vital(
                'currentHeat',
                playCopy('heat'),
                resolveGauge(partner.currentHeat),
                max.heatCapacity
              )}
            </section>
          </li>
        )
      })}
    </MiniGrid>
  )
}
