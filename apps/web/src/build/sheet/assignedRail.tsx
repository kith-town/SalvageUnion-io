import { containerOf } from 'game-domain/container'
import type { SheetKind } from 'game-domain/entityKinds'
import type { ReactNode } from 'react'
import { runWrite } from '../../lib/runWrite'
import { AssignPicker } from '../wiring/AssignPicker'
import type { AssignedSubject } from './assignedUnits.model'
import { assignedUnitsFor } from './assignedUnits.model'
import { RelatedUnits } from './RelatedUnits'
import type { SheetViewCommonProps } from './sheetViewProps.model'

/** Where a sheet's Related units stand. */
export type AssignedRail = {
  /** The whole section: its page's, and a printed or a linked sheet's. */
  section: ReactNode
  /** Something linked has no tab of its own, so the section has one. */
  hasTab: boolean
  /** With no tab: the section at the Sheet page's foot, for whoever may fill or change it. */
  foot: ReactNode
}

/**
 * A kind sheet's Related units section (`assignedUnitsFor`, R70), each link
 * unassigned through the store and assigned through `AssignPicker`. It draws
 * in Read too: each empty place offers Assign and + Create to a viewer who may
 * write the sheet (`liveInRead`). A unit on a tab of its own (`onTabs`, a
 * pilot's Mech) is not told a second time on a tab of links: with nothing else
 * linked the places to fill close the Sheet page, and Edit's Change and
 * Unassign with them.
 */
export function assignedRail(
  subject: AssignedSubject,
  {
    composition,
    withheld,
    storeState,
    holds,
    hrefFor,
    ownerOf,
    editable: edits,
    liveInRead = false,
    wires = true
  }: Pick<
    SheetViewCommonProps,
    | 'composition'
    | 'withheld'
    | 'storeState'
    | 'holds'
    | 'hrefFor'
    | 'ownerOf'
    | 'editable'
    | 'liveInRead'
    | 'wires'
  >,
  /** What stands in for an empty place of one kind (a pilot's mock crawler level). */
  extra?: Partial<Record<SheetKind, ReactNode>>,
  /** The linked units that have a tab of their own, by its key (`linkedTabs.model.ts`). */
  onTabs: readonly string[] = []
): AssignedRail {
  const editable = edits && wires
  const self = { type: subject.kind, id: subject.entity.id }
  const container = containerOf(subject.entity)
  const assigned = assignedUnitsFor({
    subject,
    composition,
    withheld,
    softLinks: storeState.softLinks,
    holds,
    hrefFor,
    ownerOf,
    editable,
    unassign: linkId => runWrite(() => storeState.delete('softLink', linkId)),
    picker: (pick, options) => (
      <AssignPicker subject={self} container={container} pick={pick} {...options} />
    ),
    ...(extra ? { extra } : {})
  })
  const writes = editable || (liveInRead && wires)
  const hasTab = assigned.units.some(unit => !onTabs.includes(unit.key))
  const section = (units: typeof assigned.units) => (
    <RelatedUnits
      {...assigned}
      units={units}
      editable={editable}
      writes={writes}
      companionsOnPaper={subject.kind === 'mech'}
    />
  )
  // Read has its tabs for what is linked; what is left is to fill the rest.
  const atFoot = editable ? assigned.units : []
  return {
    section: section(assigned.units),
    hasTab,
    foot:
      !hasTab && writes && (atFoot.length > 0 || assigned.slots.length > 0)
        ? section(atFoot)
        : undefined
  }
}
