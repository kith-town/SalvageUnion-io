/** The sheets that share `LiveSheet`, and what each is called and wears. */

import type { SheetKind } from 'game-domain/entityKinds'
import { buildSheetCopy } from '../../messages/build-sheet'

/** The sheets that share this shell (hard rule R11): a unit's, a companion's, a built NPC's and an encounter's. */
export type SheetVariant = SheetKind | 'companion' | 'npc' | 'encounter'

/** Each sheet's kind, for its h1's screen-reader text (never a stamp, EDL E9). */
export const KIND_LABEL: Record<SheetVariant, string> = {
  pilot: buildSheetCopy('kindPilotLabel'),
  mech: buildSheetCopy('kindMechLabel'),
  crawler: buildSheetCopy('kindCrawlerLabel'),
  companion: buildSheetCopy('kindCompanionLabel'),
  npc: buildSheetCopy('kindNpcLabel'),
  encounter: buildSheetCopy('kindEncounterLabel')
}

/** The chapter band each sheet wears: its own tone, the adversary brown for an NPC and an encounter. */
export const BAND_TONE = {
  pilot: 'pilot',
  mech: 'mech',
  crawler: 'crawler',
  companion: 'mech',
  npc: 'adversary',
  encounter: 'adversary'
} as const satisfies Record<SheetVariant, string>
