import type { TrayNpc } from './opposition.model'

/**
 * What an NPC is, as its chip says it: NPC, Mech, Squad, Bio-Titan, …
 * One of the Mediator's own designs is the kind it was built from.
 */
export function npcKind(
  npc: Pick<TrayNpc, 'refSchema'> & Partial<Pick<TrayNpc, 'builtKind'>>
): string {
  switch (npc.builtKind ?? npc.refSchema) {
    case 'chassis':
      return 'Mech'
    case 'squads':
      return 'Squad'
    case 'creatures':
      return 'Creature'
    case 'vehicles':
      return 'Vehicle'
    case 'drones':
      return 'Drone'
    case 'bio-titans':
      return 'Bio-Titan'
    case 'meld':
      return 'Meld'
    default:
      return 'NPC'
  }
}
