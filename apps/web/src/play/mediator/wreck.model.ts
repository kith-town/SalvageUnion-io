/**
 * What a downed Opposition leaves to salvage (`game-domain/rules/wreck`), as
 * the Mediator's Salvage control on its box reads it: the tray NPC's entity
 * and the Systems and Modules its pattern mounts, read from the reference.
 */

import type { Wreck } from 'game-domain/rules/wreck'
import { wreckOf as wreckFrom } from 'game-domain/rules/wreck'
import { installed, patternItem } from './npcActions.model'
import type { TrayNpc } from './opposition.model'

/** The salvage a tray NPC leaves once down, or null when it leaves none. */
export function wreckOf(
  npc: Pick<TrayNpc, 'refSchema' | 'entity' | 'pattern' | 'builtKind' | 'maxHp' | 'statKind'>
): Wreck | null {
  if (npc.entity === null) return null
  const mounted = (
    [
      ['systems', 'system'],
      ['modules', 'module']
    ] as const
  ).flatMap(([schema, kind]) =>
    installed(npc.pattern, schema).map(name => ({
      kind,
      name,
      item: { ...(patternItem(schema, name) ?? {}) } as Record<string, unknown>
    }))
  )
  // A design is salvaged as the kind it was made from; a Meld by its Max SP as it stands.
  const kind = npc.builtKind ?? npc.refSchema
  // A Meld designed before its salvage was kept: how much it drops is not known.
  if (npc.builtKind === 'meld' && !('salvageValue' in npc.entity)) return null
  const entity = {
    ...npc.entity,
    ...(kind === 'meld' && npc.statKind === 'sp' ? { structurePoints: npc.maxHp } : {})
  }
  return wreckFrom(kind, entity, mounted)
}
