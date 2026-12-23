/**
 * A pattern Page's loadout at a glance: one Ledger, a line the chassis and a
 * line each System and Module (copies counted), their slots and Scrap in
 * columns, what each weapon reaches and deals (RR7-11: in columns, on a phone
 * under its name), and the sums on the last line: slots filled of the
 * chassis's and what the build costs. The parts in full follow it on the Page. A saved
 * pattern's page shows the same Ledger (`PublicPattern`), where a count over
 * its chassis wears the rule-breaking mark.
 */

import type { RefChassis, RefEntity } from 'salvageunion-reference'
import { nameToSlug, SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { computeMechCapacity } from 'salvageunion-reference/rules'
import { mechScrap, scrapSplit } from '../lib/rules/mechScrap'
import { referenceEntityCopy } from '../messages/components-reference-entity'
import { RuleBreakMark } from './atoms/RuleBreakMark'
import type { LedgerColumn, LedgerRow } from './index'
import { Ledger, Stat } from './index'

type PatternPart = { name: string; count?: number | undefined }
type MechPatternLike = {
  name: string
  systems: readonly PatternPart[]
  modules: readonly PatternPart[]
}

const COLUMNS: LedgerColumn[] = [
  {
    key: 'rng',
    label: referenceEntityCopy('rng'),
    title: referenceEntityCopy('range'),
    kind: 'text'
  },
  {
    key: 'dmg',
    label: referenceEntityCopy('dmg'),
    title: referenceEntityCopy('damage'),
    kind: 'text'
  },
  {
    key: 'sys',
    label: referenceEntityCopy('sys'),
    title: referenceEntityCopy('systemSlots'),
    kind: 'figure',
    phone: true
  },
  {
    key: 'mod',
    label: referenceEntityCopy('mod'),
    title: referenceEntityCopy('moduleSlots'),
    kind: 'figure',
    phone: true
  },
  {
    key: 'scrap',
    label: referenceEntityCopy('scrap'),
    title: referenceEntityCopy('salvageValue'),
    kind: 'figure',
    phone: true
  }
]

const copies = (parts: readonly PatternPart[]) =>
  parts.flatMap(part => new Array<string>(part.count ?? 1).fill(nameToSlug(part.name)))

function partRow(
  part: PatternPart,
  entity: (RefEntity & { slotsRequired?: number; salvageValue?: number }) | undefined,
  column: 'sys' | 'mod'
): LedgerRow {
  const count = part.count ?? 1
  const slots = entity?.slotsRequired === undefined ? '' : entity.slotsRequired * count
  const scrap = entity?.salvageValue === undefined ? '' : entity.salvageValue * count
  const model = entity ? toEntityModel(entity) : undefined
  const fact = (key: string) => {
    const found = model?.facts.find(entry => entry.key === key)
    return found ? String(found.shortValue ?? found.value) : ''
  }
  const range = fact('range')
  const damage = fact('damage')
  return {
    id: `${column}-${part.name}`,
    name: count > 1 ? `${part.name} ×${count}` : part.name,
    entityRef: model?.ref,
    // On a phone, where the columns give way, the reach sits under the name.
    under:
      range || damage ? (
        <span className="su-loadout-reach">
          {range && <Stat label={referenceEntityCopy('rng')} value={range} size="mini" />}
          {damage && <Stat label={referenceEntityCopy('dmg')} value={damage} size="mini" />}
        </span>
      ) : undefined,
    cells: [range, damage, column === 'sys' ? slots : '', column === 'mod' ? slots : '', scrap]
  }
}

export function LoadoutLedger({
  chassis,
  pattern
}: {
  chassis: RefChassis
  pattern: MechPatternLike
}) {
  const build = {
    chassisRef: nameToSlug(chassis.name),
    systems: copies(pattern.systems),
    modules: copies(pattern.modules)
  }
  const capacity = computeMechCapacity({
    chassisRef: build.chassisRef,
    systems: build.systems.map(ref => ({ ref })),
    modules: build.modules.map(ref => ({ ref }))
  })
  // A count over its chassis wears the one mark (R71); a loadout the book prints over wears none.
  const slots = (used: number, max: number) =>
    !capacity.asPrinted && used > max ? (
      // On a phone the mark sits under the figure (`.su-ledger__over`), so Scrap stays on screen.
      <span className="su-ledger__over">
        {used}/{max} <RuleBreakMark />
      </span>
    ) : (
      `${used}/${max}`
    )
  const rows: LedgerRow[] = [
    {
      id: 'chassis',
      name: chassis.name,
      entityRef: toEntityModel(chassis).ref,
      cells: ['', '', '', '', chassis.salvageValue]
    },
    ...pattern.systems.map(part =>
      partRow(part, SalvageUnionReference.Systems.getByName(part.name), 'sys')
    ),
    ...pattern.modules.map(part =>
      partRow(part, SalvageUnionReference.Modules.getByName(part.name), 'mod')
    )
  ]
  return (
    <Ledger
      label={referenceEntityCopy('loadoutOf', { name: pattern.name })}
      tone="mech"
      nameLabel={referenceEntityCopy('loadout')}
      columns={COLUMNS}
      dense
      rows={rows}
      total={{
        // A printed total over its limit is the book's own, and says so.
        label:
          capacity.asPrinted &&
          (capacity.systemSlotsUsed > capacity.systemSlotsMax ||
            capacity.moduleSlotsUsed > capacity.moduleSlotsMax)
            ? referenceEntityCopy('totalAsPrinted')
            : referenceEntityCopy('total'),
        cells: [
          '',
          '',
          slots(capacity.systemSlotsUsed, capacity.systemSlotsMax),
          slots(capacity.moduleSlotsUsed, capacity.moduleSlotsMax),
          // By Tech Level, as it is paid (r4 E11), and labelled so (r5 E13).
          <span key="scrap" title={referenceEntityCopy('scrapByTechLevel')}>
            <span className="su-sr-only">{referenceEntityCopy('scrapByTechLevel')}: </span>
            {scrapSplit(mechScrap(build))}
          </span>
        ]
      }}
    />
  )
}
