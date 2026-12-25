/** The words of apps/web/src/components/entity: the message catalogue (ADR-054). */

import { messages } from './define'

export const entityCopy = messages({
  rowRules: '{name} rules',
  techLevelN: 'Tech Level {level}',
  notShown: 'Not shown',
  openPage: 'Open page',
  close: 'Close',
  thisCardCouldNotBe: 'This card could not be drawn here.',
  rollTable: '(roll table)',
  rollTheDie: 'Roll the Die:',
  sortBy: 'Sort by {column}',
  sortByTitled: 'Sort by {column} ({title})',
  rowActions: 'Actions',
  termMeans: '{term}: what it means',
  termValueMeans: '{term}: {value}, what it means',
  termCargoCapacity: 'Cargo Capacity',
  termSlotsRequired: 'Slots Required',
  termSlotsRequiredIs: 'The System or Module Slots this takes up.',
  termDamage: 'Damage',
  termInventory: 'Inventory',
  termTrainingPoints: 'Training Points'
})

export const factCopy = messages({
  rangeNamed: '{range} Range',
  rangeOr: '{first} or {last}',
  damageLed: 'Damage {damage}',
  tech: 'Tech {level}',
  slot: '1 slot',
  slots: '{count} slots'
})
