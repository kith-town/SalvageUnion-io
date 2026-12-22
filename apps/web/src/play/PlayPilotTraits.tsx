/**
 * PlayPilotTraits: a pilot's Motto, Keepsake and Background in its Play box,
 * each with the Used mark the sheet gives it, where the dice are rolled. Each
 * is one re-roll until Downtime (Core Book p.18-19): the Keepsake and the
 * Background re-roll the pilot's own dice, the Motto another pilot's. The
 * re-roll itself stays the player's press. One left blank is not listed.
 */

import type { Pilot } from 'game-domain/schemas/pilot'
import type { UsedTraitKey } from '../build/sheet/UsedChip'
import { UsedChip } from '../build/sheet/UsedChip'
import { Text } from '../components/index'
import { runWrite } from '../lib/runWrite'
import { pilotTurn, writeInTurn } from '../lib/writeInTurn'
import { buildSheetCopy } from '../messages/build-sheet'
import { playDowntimeCopy } from '../messages/play-downtime'
import { PLAY_TXN } from '../replica/provenance'
import type { UnitsStore } from '../replica/units'
import { useUnits } from '../replica/units'
import { rerollTraits } from './unitStats.model'

const TRAITS: Record<UsedTraitKey, { label: string; does: string }> = {
  motto: { label: buildSheetCopy('motto'), does: playDowntimeCopy('mottoRerolls') },
  keepsake: { label: buildSheetCopy('keepsake'), does: playDowntimeCopy('youReroll') },
  background: { label: buildSheetCopy('background'), does: playDowntimeCopy('youReroll') }
}

export function PlayPilotTraits({
  pilot,
  live,
  store = useUnits
}: {
  pilot: Pilot
  live: boolean
  store?: UnitsStore
}) {
  const written = rerollTraits(pilot).map(key => ({ key, ...TRAITS[key] }))
  if (written.length === 0) return null
  const mark = (key: UsedTraitKey, next: boolean) => {
    runWrite(() =>
      writeInTurn(pilotTurn(pilot.id), () => {
        const marks = (store.getState().get('pilot', pilot.id) ?? pilot).usedToggles ?? {}
        return store
          .getState()
          .update('pilot', pilot.id, { usedToggles: { ...marks, [key]: next } }, PLAY_TXN)
      })
    )
  }
  return (
    <ul className="su-play-unit__traits" aria-label={playDowntimeCopy('rerollTraits')}>
      {written.map(({ key, label, does }) => (
        <li key={key}>
          <span className="su-play-unit__trait-head">
            <b>{label}</b>
            <UsedChip
              label={label.toLowerCase()}
              used={pilot.usedToggles?.[key] ?? false}
              onToggle={live ? next => mark(key, next) : undefined}
            />
            <Text variant="note">{does}</Text>
          </span>
          <span className="su-play-unit__trait-words">{pilot[key]}</span>
        </li>
      ))}
    </ul>
  )
}
