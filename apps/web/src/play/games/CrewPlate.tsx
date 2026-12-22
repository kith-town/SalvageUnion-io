/**
 * CrewPlate — a pilot on a Campaign's page (play.md §16): a pilot-toned box
 * holding their picture, where they are, who plays them, and the four numbers
 * the table watches, their HP and their Mech's SP, EP and Heat. Read-only: the
 * name opens the sheet, and every act is the ⋯ menu's.
 *
 * `CrewSlot` is the dashed empty place after the last pilot (ruleset §3.9),
 * holding the way to fill it.
 */

import { PhotoSchema } from 'game-domain/schemas/photo'
import type { ReactNode } from 'react'
import { heatDangerFrom } from '../../components/app'
import { UnitDown } from '../../components/entity/UnitDown'
import type { HeaderMenuItem } from '../../components/index'
import { HeaderMenu, InlineRef, Stat, TechLevel, Text, TitledBox } from '../../components/index'
import { PilotPortrait } from '../../components/shared/PilotFace'
import type { RosterRow } from '../../lib/games/gameRoster'
import { rosterSheetHref } from '../../lib/games/gameRoster'
import type { UnitReading } from '../../lib/units/unitModel'
import { playGamesCopy } from '../../messages/play-games'
import { PlayVital } from '../PlayVital'
import { OwnerSeal } from './OwnerSeal'

type CrewPlateProps = {
  row: RosterRow
  /** Their Class, then where they are: aboard, or on foot, the Mech parked. */
  wears: string
  /** The pilot's readings, then their Mech's. */
  readings: readonly UnitReading[]
  menu: HeaderMenuItem[][]
  disabled: boolean
  onAssign: () => void
}

const VITALS = [
  ['HP', 'pilot'],
  ['SP', 'mech'],
  ['EP', 'mech'],
  ['Heat', 'mech']
] as const

/** A reading's `value/max`, as numbers; null for one that is not a pool. */
function poolOf(readings: readonly UnitReading[], label: string) {
  const reading = readings.find(r => r.label === label)
  const [value, max] = String(reading?.value ?? '')
    .split('/')
    .map(Number)
  if (!Number.isFinite(value) || !Number.isFinite(max) || !max) return null
  return { value: value ?? 0, max }
}

export function CrewPlate({ row, wears, readings, menu, disabled, onAssign }: CrewPlateProps) {
  const tl = readings.find(r => r.label === 'TL')?.value
  return (
    <TitledBox
      as="section"
      title={row.name}
      titleAs="h3"
      titleContent={<InlineRef href={rosterSheetHref(row)}>{row.name}</InlineRef>}
      tone="pilot"
      className="su-crew-plate"
      body="flush"
      bodyClassName="su-crew-plate__body"
      chips={
        <>
          {/* A pilot at 0 HP, or in a Mech at 0 SP, says Down and what it needs (r6 C6). */}
          <UnitDown readings={readings} />
          {row.owner !== null && row.owner !== undefined && !row.owner.unassigned && (
            <Stat
              label={row.owner.label}
              size="mini"
              className="su-crew-plate__who"
              hoverText={row.owner.label}
            />
          )}
        </>
      }
      controls={
        <>
          {/* A free one's seal is its Assign to me button. */}
          {row.owner?.unassigned && (
            <OwnerSeal
              owner={row.owner}
              name={row.name}
              assignable={row.can.assignSelf}
              disabled={disabled}
              onAssign={onAssign}
            />
          )}
          <HeaderMenu
            variant="overflow"
            trigger={null}
            label={playGamesCopy('moreFor', { name: row.name })}
            sections={menu}
          />
        </>
      }
    >
      <PilotPortrait
        photo={PhotoSchema.safeParse(row.body.photo).data}
        classRef={typeof row.body.classRef === 'string' ? row.body.classRef : undefined}
      />
      <div className="su-crew-plate__facts">
        <div className="su-crew-plate__line">
          <Text variant="note">{wears}</Text>
          {tl !== undefined && <TechLevel level={String(tl)} />}
        </div>
        <div className="su-grid su-crew-plate__vitals">
          {VITALS.map(([label, tone]) => {
            const pool = poolOf(readings, label)
            return (
              pool !== null && (
                <PlayVital
                  key={label}
                  label={label}
                  {...pool}
                  tone={tone}
                  {...(label === 'Heat' ? { danger: heatDangerFrom(pool.max) } : {})}
                />
              )
            )
          })}
        </div>
      </div>
    </TitledBox>
  )
}

export function CrewSlot({ words, children }: { words: string; children: ReactNode }) {
  return (
    <div className="su-crew-slot">
      <Text variant="note">{words}</Text>
      {children}
    </div>
  )
}
