/**
 * PilotLiveSheet — the pilot branch of the live sheet (`Sheet` dispatches to
 * it), in the poster layout.
 *
 * The body owns the identity band (Workshop-Manual layout): `PilotSheet`
 * draws the `Strip` on the side half. This
 * component's remaining job is the condensed strip and the Related units
 * (`assignedUnitsFor`), handed to `PilotSheet` as `linkedUnits`.
 */

import { resolveEffectiveCrawlerLevel } from 'game-domain/crawlerLevel'
import { callsignPatch, pilotLabel } from 'game-domain/pilotLabel'
import type { Pilot } from 'game-domain/schemas/pilot'
import { isPilotDead, pilotMaxAP, pilotMaxHP, resolvePool } from 'salvageunion-reference/rules'
import { Stat, Text } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import { assignedRail } from './assignedRail'
import { pilotStamp } from './bandStamps.model'
import { ChangeClass } from './ChangeClass'
import { CrewParty } from './CrewParty'
import type { LiveSheetStripItem } from './LiveSheet'
import { LiveSheet } from './LiveSheet'
import { PilotDowntime } from './PilotDowntime'
import { PilotNextStep } from './PilotNextStep'
import { PilotSheet } from './PilotSheet'
import { usePilotSheetActions } from './pilotSheetActions.model'
import type { SheetViewCommonProps } from './sheetViewProps.model'
import { useShownSheet } from './useShownSheet'

const PILOT_PAGES = ['sheet', 'related', 'story', 'log', 'party'] as const

type PilotLiveSheetProps = SheetViewCommonProps & { pilot: Pilot }

export function PilotLiveSheet({
  pilot,
  composition,
  actions,
  segments,
  linkedSheets,
  band,
  editable,
  readOnly,
  crawlerReadOnly,
  ownerOf,
  store,
  storeState,
  holds,
  hrefFor,
  withheld,
  patch,
  liveInRead = false,
  wires
}: PilotLiveSheetProps) {
  // Stat Training follows the pilot's crawler tier (linked crawler, else the
  // manual `crawlerLevel`) — the same level the body sheet derives from.
  const statInput = {
    ...pilot,
    crawlerTechLevel: resolveEffectiveCrawlerLevel(pilot, composition.crawler)
  }
  const maxHP = Math.max(0, pilotMaxHP(statInput))
  const maxAP = Math.max(0, pilotMaxAP(statInput))
  const hp = resolvePool(pilot.currentHP, maxHP)
  const ap = resolvePool(pilot.currentAP, maxAP)

  const strip: LiveSheetStripItem[] = [
    { key: 'hp', label: buildSheetCopy('hp'), value: hp, max: maxHP },
    { key: 'ap', label: buildSheetCopy('ap'), value: ap, max: maxAP }
  ]

  // Related units: the mech it flies and the crawler it crews; an empty
  // crawler place stands in the hand-set crawler level until one is assigned.
  const rail = assignedRail(
    { kind: 'pilot', entity: pilot },
    { composition, withheld, storeState, holds, hrefFor, ownerOf, editable, liveInRead, wires },
    {
      crawler: (
        // With no crawler assigned, its Tech Level is set by hand, and says why.
        <span>
          <Stat
            label={buildSheetCopy('crawlerTechLevel')}
            value={pilot.crawlerLevel ?? 1}
            max={6}
            mode="edit"
            onChange={v => patch({ crawlerLevel: Math.max(1, v) })}
          />
          <Text variant="hint">{buildSheetCopy('noCrawlerItsTechLevel')}</Text>
        </span>
      )
    },
    linkedSheets?.map(each => each.tab)
  )

  // In a Game, the Party: everyone else at the table, their pilot and Mechs, on a tab
  // of its own. The only thing the sheet adds in a Game, wherever it is opened; a
  // public copy names no table.
  const isPublic = useShownSheet()
  const party =
    typeof pilot.gameId === 'string' && !isPublic ? (
      <CrewParty gameId={pilot.gameId} pilotId={pilot.id} hrefFor={hrefFor} />
    ) : undefined

  // Their own, finished and alive, in no Campaign: where it may go from here.
  const asksNextStep =
    !isPublic &&
    liveInRead &&
    typeof pilot.gameId !== 'string' &&
    Boolean(pilot.classRef) &&
    !isPilotDead(statInput)

  // The band's title is the callsign; a real name that differs follows it as
  // plain words.
  const callsign = pilotLabel(pilot)
  const givenName = pilot.name.trim()
  const realName =
    givenName !== '' && givenName.toLowerCase() !== callsign.toLowerCase() ? givenName : undefined

  return (
    <LiveSheet
      variant="pilot"
      pages={PILOT_PAGES}
      related={rail}
      party={party}
      lead={
        typeof pilot.gameId === 'string' && !isPublic ? (
          <PilotDowntime pilot={pilot} gameId={pilot.gameId} />
        ) : asksNextStep ? (
          <PilotNextStep />
        ) : undefined
      }
      name={callsign}
      nameAside={realName}
      strip={strip}
      segments={segments}
      linkedSheets={linkedSheets}
      band={band}
      source={pilot.seedRef ? 'starter' : undefined}
      kindDetail={pilotStamp(pilot.classRef)}
      // Change Class sits where the class is named (R57).
      kindAction={
        editable && !readOnly ? (
          <PilotClassChange
            pilot={pilot}
            store={store}
            storeState={storeState}
            crawlerTechLevel={statInput.crawlerTechLevel}
          />
        ) : undefined
      }
      rename={
        editable && !readOnly
          ? { id: pilot.id, value: callsign, onSave: next => patch(callsignPatch(pilot, next)) }
          : undefined
      }
      out={
        isPilotDead(statInput)
          ? {
              stamp: buildSheetCopy('killedInAction'),
              note: buildSheetCopy('injuriesHaveReducedThisPilots')
            }
          : undefined
      }
      actions={actions}
      renderBody={() => (
        <PilotSheet
          pilot={pilot}
          store={store}
          readOnly={readOnly}
          // Read keeps HP, AP and TP live for whoever may write the sheet (R11).
          live={liveInRead}
          gmEdit={wires === false}
          crawlerReadOnly={crawlerReadOnly}
          linkedUnits={rail.section}
        />
      )}
    />
  )
}

/** A class change is a build edit: it goes the way that says which rule it breaks, with Undo. */
function PilotClassChange(options: Parameters<typeof usePilotSheetActions>[0]) {
  const { patchPilot } = usePilotSheetActions(options)
  return <ChangeClass pilot={options.pilot} patch={patchPilot} />
}
