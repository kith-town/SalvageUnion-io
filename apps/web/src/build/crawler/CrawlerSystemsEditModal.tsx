/**
 * CrawlerSystemsEditModal — the live sheet's inline weapons-systems editor
 * (build-edit mode). Drives the shared EntitySearcher, scoped to WEAPON systems
 * at the crawler's tech level and below. Per ADR-021 the live sheet is the
 * free/override surface, so the one/two-per-crawler cap (Core Book p. 213 /
 * p. 216) shows as a SOFT budget track (honest over-capacity), not a hard block —
 * matching how mech System/Module slots already behave. Selections write through
 * immediately via the sheet's `patch({ systems })`.
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import { useMemo } from 'react'
import type { RefSystem } from 'salvageunion-reference'
import { nameToSlug } from 'salvageunion-reference'
import { isWeaponSystem, resolveSystemRef } from 'salvageunion-reference/rules'
import { EntitySearcher, ModalShell } from '../../components/index'
import { craftableAtTl } from '../../lib/rules/crafting'
import { crawlerWeaponSlotsFor } from '../../lib/rules/creation'
import { crawlerCopy } from '../../messages/build-crawler'

type CrawlerSystemsEditModalProps = {
  open: boolean
  onClose: () => void
  crawler: Crawler
  /**
   * Persist a partial patch on the crawler. Supports the fresh-read updater
   * form `(current) => fields` so rapid weapon toggles don't race the write.
   */
  patch: (input: Partial<Crawler> | ((current: Crawler) => Partial<Crawler>)) => void
}

export function CrawlerSystemsEditModal({
  open,
  onClose,
  crawler,
  patch
}: CrawlerSystemsEditModalProps) {
  const tl = crawler.techLevel
  // The type's weapon_slots mutations set the cap, as in the wizard.
  const weaponSystemsMax = crawlerWeaponSlotsFor(crawler.type ?? null)
  const weaponSystemsUsed = useMemo(
    () =>
      crawler.systems.filter(slug => {
        const system = resolveSystemRef(slug)
        return system ? isWeaponSystem(system) : false
      }).length,
    [crawler.systems]
  )

  return (
    <ModalShell
      open={open}
      onOpenChange={next => {
        if (!next) onClose()
      }}
      title={crawlerCopy('editWeaponsSystems')}
      width="page"
      bare
    >
      <EntitySearcher
        schema="systems"
        selected={crawler.systems}
        filter={item => {
          const s = item as RefSystem
          const installed = crawler.systems.includes(nameToSlug(s.name))
          // Keep installed weapons visible/removable even above the current TL.
          if (installed) return isWeaponSystem(s)
          if (typeof s.techLevel !== 'number' || !craftableAtTl(s.techLevel, tl)) return false
          return isWeaponSystem(s)
        }}
        idOf={item => nameToSlug(item.name)}
        onToggle={ref =>
          // Toggle exactly one weapon on the FRESHEST systems array so a rapid
          // second toggle can't overwrite the first. Weapons are unique.
          patch(current => ({
            systems: current.systems.includes(ref)
              ? current.systems.filter(s => s !== ref)
              : [...current.systems, ref]
          }))
        }
        railName={crawler.name}
        chosenLabel={crawlerCopy('armed')}
        emptyMessage={crawlerCopy('noWeaponsSystemsAtThis')}
        budget={{
          label: crawlerCopy('weaponsSystems'),
          used: weaponSystemsUsed,
          max: weaponSystemsMax
        }}
        title={crawlerCopy('editWeaponsSystemsTechAnd', { value: tl })}
        onClose={onClose}
      />
    </ModalShell>
  )
}
