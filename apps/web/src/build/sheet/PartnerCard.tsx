import type { UnitsStore } from '../../replica/units'
/**
 * PartnerCard — a statted Drone / Companion rendered as the reference entity it
 * already is, decorated with its instance state.
 *
 * This is deliberately NOT a bespoke partner component. It is a plain
 * `ReferenceEntityCard` over the partner's own stat block — the `equipment`
 * record for a pilot-granted companion, the `drones` record for a
 * chassis-granted one — with the instance's mutable fields threaded through the
 * card's existing seams:
 *
 *   - `titleOverride`  the instance's name ("Custos" over "Survey Drone"),
 *                      exactly as a pattern-named drone is titled in the SRD.
 *   - `statsOverride`  the maxima, as the mech's chassis strip reads them:
 *                      tech level, SP / EP / Heat, slots used, cargo.
 *   - `afterExtraContent`  SP / EP / Heat as the mech's `SheetVitalGauge`s,
 *                      each max pinnable and revertible, then identity
 *                      fields, the Hold, and the installed Systems / Modules
 *                      with their conditions and uses.
 *
 * Everything a partner could do on its late `/sheet/partner/:id` live sheet it
 * still does here; the sheet is gone, not the capability.
 *
 * WIDTH: a partner card is always full-width and never a masonry cell. It
 * carries a nested loadout and a cargo hold, so a column would crush it — and
 * placing it beside ordinary equipment would read as one item among many rather
 * than a unit that acts on its own turn. Callers render it OUTSIDE their
 * `MasonryColumns`.
 *
 * Superseded the partner live sheet; see ADR-028.
 */

import { addCopy, copyKeys, sameCopies } from 'game-domain/itemCopies'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { ItemCondition } from 'game-domain/schemas/itemCondition'
import type { PartnerInstance } from 'game-domain/schemas/partner'
import { useRef, useState } from 'react'
import { nameToSlug } from 'salvageunion-reference'
import {
  installedSlots,
  pinFor,
  resolveGauge,
  resolvePoolStart
} from 'salvageunion-reference/rules'
import { heatDangerFrom, linesFromBreakdown, summarizeBreakdown } from '../../components/app'
import type { ReferenceEntityControl, StatItem } from '../../components/index'
import {
  Button,
  EntitySearcher,
  Field,
  MiniGrid,
  ReferenceEntityCard,
  SlabSection,
  Stack,
  toast
} from '../../components/index'
import { usePartnerCargo } from '../../lib/cargo/usePartnerCargo'
import { occurrenceKeys } from '../../lib/occurrenceKeys'
import type { PartnerWithHost } from '../../lib/partnerLookup'
import { replacePartner } from '../../lib/partnerLookup'
import { inPartnerTurn } from '../../lib/partnerTurn'
import { resolveModule, resolveSystem } from '../../lib/rules/mechItems'
import type { PartnerStatKey } from '../../lib/rules/partnerStats'
import {
  PARTNER_MAX_OVERRIDE,
  partnerCap,
  partnerDerivedStats,
  partnerDerivedStatsParts,
  partnerTechLevel,
  resolvePartnerStatBlock
} from '../../lib/rules/partnerStats'
import { askWrite } from '../../lib/runWrite'
import { buildSheetCopy } from '../../messages/build-sheet'
import { libCargoCopy } from '../../messages/lib-cargo'
import type { ChangeMeta } from '../../replica/provenance'
import { LIVE_SHEET_MANUAL, LIVE_SHEET_OVERRIDE } from '../../replica/provenance'
import { useUnits } from '../../replica/units'
import { MechItemMini } from './MechItemMini'
import { PartnerHold } from './PartnerHold'
import { partnerDisplayName } from './partnerDisplay.model'
import { removalsOut } from './removals.model'
import { SheetPickerModal } from './SheetPickerModal'
import { SheetVitalGauge } from './SheetVitalGauge'
import type { SheetVital } from './sheetVitals.model'

/** No stat-block loadout: the partner's installed items are its loadout. */
const NO_LOADOUT = { systems: [], modules: [] }

export type PartnerCardProps = {
  /**
   * The partner together with the host that owns it. Taken as the existing
   * `PartnerWithHost` union rather than three loose props so `hostKind` and
   * `host` stay correlated — a `'pilot'` kind can only ever carry a `Pilot`.
   */
  found: PartnerWithHost
  /**
   * The host pilot's crawler, when there is one. Drives a PILOT-granted
   * partner's tech level and gates the Hold's two crawler-boundary moves.
   * Always absent for a mech host: a chassis-granted drone is fixed by its stat
   * block and never tracks the Union Crawler.
   */
  crawler?: Crawler | null
  /** The owning pilot's effective crawler tech level, when linked. */
  crawlerTechLevel?: number
  /**
   * The host's ability slugs, for the advisory per-host cap only — Mecha
   * Packmaster raises Mecha Companion from one to two, so the cap is a property
   * of the ability SET and cannot be read off the stat block.
   */
  hostAbilityRefs?: readonly string[]
  /** How many of this same stat block the host fields, for the "2 of 2" note. */
  fielded?: number
  readOnly?: boolean
  /**
   * The viewer may not write `crawler` (a player in a Game, ADR-038 §5): the
   * Hold's Stow and Load close, the partner's own hold stays open.
   */
  crawlerReadOnly?: boolean
  store?: UnitsStore
  /** `page` when the card is its Page (a companion's Details dialog, `PartnerMini`). */
  presentation?: 'card' | 'page'
}

export function PartnerCard({
  found,
  crawler = null,
  crawlerTechLevel,
  hostAbilityRefs = [],
  fielded = 1,
  readOnly = false,
  crawlerReadOnly = false,
  store = useUnits,
  presentation = 'card'
}: PartnerCardProps) {
  const { partner, hostKind, host } = found
  const storeState = store()
  const editable = !readOnly
  // Which loadout picker is open: a partner installs Systems and Modules by the
  // same rules as a mech (Core Book p.68), so it gets the mech sheet's picker.
  const removals = useRef(removalsOut())
  const [picker, setPicker] = useState<'system' | 'module' | null>(null)

  const statBlock = resolvePartnerStatBlock(partner)
  const techLevel = partnerTechLevel(partner, crawlerTechLevel)
  const max = partnerDerivedStats(partner, techLevel)
  // Tech-level scaling is a partner's whole story and nothing on screen
  // explained it (ADR-029). `Stat` cells carry an editable stepper cluster, so
  // the popover panel would nest a button inside a button — these render the
  // derivation through the existing hoverText tooltip until Stat grows its own
  // non-nesting affordance.
  const maxParts = partnerDerivedStatsParts(partner, techLevel)
  const scalingHover = (key: keyof typeof maxParts): string =>
    summarizeBreakdown(maxParts[key], {
      base: 'Base',
      installed: `Tech ${techLevel} scaling`
    })

  const cargo = usePartnerCargo({
    found,
    techLevel,
    crawler,
    store,
    readOnly,
    crawlerReadOnly
  })

  // The stored value as it is: Free Edit may take a vital past its derived
  // max (surfaces.md §1), and the cell shows it over the max rather than
  // hiding it.
  const sp = resolvePoolStart(partner.currentSP, max.structurePoints)
  const ep = resolvePoolStart(partner.currentEP, max.energyPoints)
  const heat = resolveGauge(partner.currentHeat)

  /** Write through the HOST, in turn and on it as it then is: a partner has no store row of its own. */
  const patch = (
    change: Partial<PartnerInstance> | ((now: PartnerInstance) => Partial<PartnerInstance> | null),
    meta: ChangeMeta = LIVE_SHEET_MANUAL
  ): Promise<boolean> => {
    if (readOnly) return Promise.resolve(false)
    return askWrite(() =>
      inPartnerTurn(host.id, async () => {
        const now = storeState.get(hostKind, host.id) ?? host
        const mine = now.partners?.find(each => each.id === partner.id) ?? partner
        const fields = typeof change === 'function' ? change(mine) : change
        if (fields === null) {
          toast(libCargoCopy('partIsGone'))
          return false
        }
        await storeState.update(
          hostKind,
          host.id,
          { partners: replacePartner(now.partners, partner.id, fields) },
          meta
        )
        return true
      })
    )
  }

  /** No vital goes below 0; the derived max is shown, never enforced. */
  const floor = (next: number) => Math.max(0, next)

  /** Pin (or, with `undefined`, revert) a max; a write that changes nothing is skipped. */
  const overrideMax = (key: keyof typeof PARTNER_MAX_OVERRIDE, pin: number | undefined): void => {
    const field = PARTNER_MAX_OVERRIDE[key]
    if (partner[field] === pin) return
    void patch({ [field]: pin }, LIVE_SHEET_OVERRIDE)
  }

  // The mech's vitals, gauge for gauge (`mechVitalRows`): Edit pins a max with
  // its provenance and ↺ reverts it; Read draws the track alone.
  const vitals: {
    vital: SheetVital
    key: keyof typeof PARTNER_MAX_OVERRIDE & PartnerStatKey
    value: number
    write: (next: number) => Partial<PartnerInstance>
  }[] = [
    { vital: 'sp', key: 'structurePoints', value: sp, write: n => ({ currentSP: n }) },
    { vital: 'ep', key: 'energyPoints', value: ep, write: n => ({ currentEP: n }) },
    { vital: 'heat', key: 'heatCapacity', value: heat, write: n => ({ currentHeat: n }) }
  ]
  const gauges = vitals.map(({ vital, key, value, write }) => {
    const parts = maxParts[key]
    return (
      <SheetVitalGauge
        key={vital}
        vital={vital}
        value={value}
        max={parts.total}
        danger={vital === 'heat' && parts.total > 0 ? heatDangerFrom(parts.total) : undefined}
        onChange={editable ? next => void patch(write(floor(next))) : undefined}
        onMaxChange={editable ? next => overrideMax(key, pinFor(next, parts)) : undefined}
        breakdown={editable ? parts : undefined}
        provenance={
          editable
            ? linesFromBreakdown(parts, {
                base: statBlock?.name ?? buildSheetCopy('unnamed'),
                baseDetail: 'base',
                installed: `Tech ${techLevel} scaling`
              })
            : undefined
        }
        onRevertOverride={editable ? () => overrideMax(key, undefined) : undefined}
        readOnly={readOnly}
      />
    )
  })

  // Every cell is a read-only figure: SP / EP / Heat are the maxima (a pin
  // included), as on the mech's chassis strip; their gauges below are the
  // control. Tech level is never typed in — it comes from the crawler (pilot-granted) or
  // is fixed by the stat block (mech-granted). See `partnerTechLevel`.
  // The stat order every surface keeps (`STATS`, salvageunion-reference):
  // Tech Level, then SP / EP / Heat, then the slots and Cargo.
  const slotsFilled = installedSlots(partner)
  const stats: StatItem[] = [
    { key: 'tech', label: buildSheetCopy('techLevel'), value: techLevel, group: 'provenance' },
    {
      key: 'sp',
      group: 'vitals',
      label: buildSheetCopy('sp'),
      value: max.structurePoints,
      hoverText: scalingHover('structurePoints')
    },
    {
      key: 'ep',
      group: 'vitals',
      label: buildSheetCopy('ep'),
      value: max.energyPoints,
      hoverText: scalingHover('energyPoints')
    },
    {
      key: 'heat',
      group: 'vitals',
      label: buildSheetCopy('heat'),
      value: max.heatCapacity,
      hoverText: scalingHover('heatCapacity')
    },
    {
      key: 'sys',
      label: buildSheetCopy('systemSlots'),
      value: slotsFilled.systems,
      outOfMax: max.systemSlots,
      group: 'capacity'
    },
    {
      key: 'mod',
      label: buildSheetCopy('moduleSlots'),
      value: slotsFilled.modules,
      outOfMax: max.moduleSlots,
      group: 'capacity'
    },
    ...(max.cargoCapacity > 0
      ? [
          {
            key: 'cargo',
            label: buildSheetCopy('cargo'),
            value: cargo.usage.used,
            outOfMax: cargo.usage.cap,
            group: 'capacity' as const
          }
        ]
      : [])
  ]

  // Over-cap is SHOWN, never blocked (ADR-007; the sheet is a Free-Edit surface
  // per ADR-021).
  const cap = partnerCap(partner.hostRef, hostAbilityRefs)
  const controls: ReferenceEntityControl[] = []
  if (fielded > 1 || fielded > cap) {
    controls.push({ key: 'cap', badge: `${fielded} of ${cap}` })
  }
  // NO remove control, deliberately. A partner cannot outlive its grant, and it
  // cannot be dropped independently of one either: nothing would ever grant it
  // back, so a removed drone would be gone for good. Unequip the granting
  // equipment (pilot) or change the chassis/pattern (mech) — see
  // `lib/rules/partnerGrants.ts`.

  const conditionsFor = (kind: 'system' | 'module') =>
    (kind === 'system' ? partner.systemConditions : partner.moduleConditions) ?? {}

  /** A change to one installed copy, made only while its key still names it (`sameCopies`). */
  const patchPart = (itemKey: string, change: (now: PartnerInstance) => Partial<PartnerInstance>) =>
    void patch(now => (sameCopies(now, partner, itemKey) ? change(now) : null))

  const setItemCondition = (
    kind: 'system' | 'module',
    itemKey: string,
    next: (current: ItemCondition) => ItemCondition
  ): void => {
    const field = kind === 'system' ? 'systemConditions' : 'moduleConditions'
    patchPart(itemKey, now => ({
      [field]: { ...now[field], [itemKey]: next(now[field]?.[itemKey] ?? 'intact') }
    }))
  }

  /** Take one copy off, by its place among its own kind: others may have gone since. */
  const removeItem = (kind: 'system' | 'module', index: number): void => {
    void removals.current(partner, kind, index, make => patch(make))
  }

  /** The status badge CYCLES: Intact → Damaged → Destroyed → Intact. */
  const cycleItemCondition = (kind: 'system' | 'module', itemKey: string): void => {
    setItemCondition(kind, itemKey, current =>
      current === 'intact' ? 'damaged' : current === 'damaged' ? 'destroyed' : 'intact'
    )
  }

  const renderItems = (kind: 'system' | 'module') => {
    const slugs = kind === 'system' ? partner.systems : partner.modules
    // Read shows only what is installed; Edit always offers the Manage control.
    if (slugs.length === 0 && readOnly) return null
    const conditions = conditionsFor(kind)
    // Keyed by occurrence, not index — see occurrenceKeys.
    const keys = occurrenceKeys(slugs)
    const itemKeys = copyKeys(slugs)
    return (
      <SlabSection
        as="h4"
        title={kind === 'system' ? buildSheetCopy('systems') : buildSheetCopy('modules')}
        actions={
          editable ? (
            <Button size="compact" onClick={() => setPicker(kind)}>
              {kind === 'system'
                ? buildSheetCopy('manageSystems')
                : buildSheetCopy('manageModules')}
            </Button>
          ) : undefined
        }
      >
        {/* Contentful Minis in a masonry grid, each Peeking its whole card. */}
        {slugs.length > 0 && (
          <MiniGrid
            label={buildSheetCopy(
              kind === 'system' ? 'partnerSystemsInstalled' : 'partnerModulesInstalled',
              { name: partner.name ?? buildSheetCopy('partnerFallbackName') }
            )}
            edit={!readOnly}
          >
            {slugs.map((slug, index) => {
              const itemKey = itemKeys[index] ?? slug
              return (
                <li key={keys[index]}>
                  <MechItemMini
                    slug={slug}
                    entity={kind === 'system' ? resolveSystem(slug) : resolveModule(slug)}
                    condition={conditions[itemKey] ?? 'intact'}
                    usesRemaining={partner.itemUses?.[itemKey]}
                    scrapPool={null}
                    readOnly={readOnly}
                    onStatusCycle={() => cycleItemCondition(kind, itemKey)}
                    onUsesChange={next =>
                      patchPart(itemKey, now => ({
                        itemUses: { ...now.itemUses, [itemKey]: next }
                      }))
                    }
                    // Repair means REPAIR: straight to Intact, not the next step of
                    // the cycle (which would destroy a Damaged item).
                    onRepair={() => setItemCondition(kind, itemKey, () => 'intact')}
                    onRemove={editable ? () => removeItem(kind, index) : undefined}
                  />
                </li>
              )
            })}
          </MiniGrid>
        )}
      </SlabSection>
    )
  }

  /** The mech sheet's install picker, writing through the host like every edit here. */
  const renderPicker = (kind: 'system' | 'module') => {
    const isSystem = kind === 'system'
    const slugs = isSystem ? partner.systems : partner.modules
    return (
      <SheetPickerModal
        open={picker === kind}
        onClose={() => setPicker(null)}
        title={isSystem ? buildSheetCopy('manageSystems') : buildSheetCopy('manageModules')}
        floating
      >
        <EntitySearcher
          schema={isSystem ? 'systems' : 'modules'}
          mode="count"
          selected={slugs}
          idOf={item => nameToSlug(item.name)}
          onAdd={slug => void patch(now => addCopy(now, kind, slug))}
          onRemove={index => removeItem(kind, index)}
          railName={partnerDisplayName(partner)}
          chosenLabel={buildSheetCopy('installed')}
          emptyMessage={
            isSystem
              ? buildSheetCopy('noSystemsMatchThoseFilters')
              : buildSheetCopy('noModulesMatchThoseFilters')
          }
          budget={[
            {
              label: isSystem ? buildSheetCopy('systemSlots') : buildSheetCopy('moduleSlots'),
              used: isSystem ? slotsFilled.systems : slotsFilled.modules,
              max: isSystem ? max.systemSlots : max.moduleSlots
            },
            { label: buildSheetCopy('energy'), used: ep, max: max.energyPoints }
          ]}
        />
      </SheetPickerModal>
    )
  }

  return (
    <>
      <ReferenceEntityCard
        data={statBlock ?? undefined}
        size={presentation === 'page' ? 'full' : 'compact'}
        presentation={presentation}
        titleOverride={partnerDisplayName(partner)}
        statsOverride={stats}
        // The installed Systems / Modules below are the loadout: the stat
        // block's own (a drone's default) would list them a second time.
        droneLoadout={NO_LOADOUT}
        controls={controls.length > 0 ? controls : undefined}
        afterExtraContent={
          <Stack gap={16}>
            <Stack gap={12}>{gauges}</Stack>
            <Stack gap={12}>
              <Field
                label={buildSheetCopy('name')}
                value={partner.name ?? ''}
                placeholder={statBlock?.name ?? buildSheetCopy('unnamed')}
                ariaLabel={buildSheetCopy('editName')}
                onSave={editable ? next => void patch({ name: next }) : undefined}
              />
              <Field
                label={buildSheetCopy('aIPersonality')}
                value={partner.aiPersonality ?? ''}
                placeholder={buildSheetCopy('rollOnTheAI')}
                ariaLabel={buildSheetCopy('editAIPersonality')}
                onSave={editable ? next => void patch({ aiPersonality: next }) : undefined}
              />
              <Field
                label={buildSheetCopy('appearance')}
                value={partner.appearance ?? ''}
                multiline
                fill
                placeholder={buildSheetCopy('howeverYouWish')}
                ariaLabel={buildSheetCopy('editAppearance')}
                onSave={editable ? next => void patch({ appearance: next }) : undefined}
              />
            </Stack>

            {/* THE HOLD — absent, not empty, when the partner cannot carry.
              Auto-Turret has cargoCapacity 0 AND the Immobile trait: it is not
              a container with nothing in it, it is not a container. */}
            {max.cargoCapacity > 0 && (
              <PartnerHold cargo={cargo} crawlerLinked={Boolean(crawler)} readOnly={readOnly} />
            )}

            {renderItems('system')}
            {renderItems('module')}
          </Stack>
        }
      />
      {/* The pickers are modals beside the card, never boxes inside it (N5). */}
      {editable && renderPicker('system')}
      {editable && renderPicker('module')}
    </>
  )
}
