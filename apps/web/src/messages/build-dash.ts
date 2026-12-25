/**
 * The words of apps/web/src/build/dash's item rows (`itemRows`): the message
 * catalogue (ADR-054). Their own, apart from the sheet's: a reference page
 * draws a pattern's loadout with them, and must not download the sheet's.
 */

import { messages } from './define'

export const buildDashCopy = messages({
  stacked: '{name} ×{count}',
  tl: 'TL',
  techLevel: 'Tech Level',
  uses: 'Uses',
  cost: 'Cost',
  activationCost: 'Activation cost',
  spendEpFor: 'Spend {ep} EP for {name}',
  action: 'Action',
  rng: 'RNG',
  range: 'Range',
  actions: 'Actions',
  ability: 'Ability',
  chassisAbility: 'Chassis ability',
  reaction: 'reaction',
  passive: 'passive',
  actionOf: '{type} action',
  noRules: 'The book gives no rules for this.',
  usesOf: '{left} of {max} left',
  pay: 'Pay',
  upkeepOf: '{scrap} Scrap, Tech {tl} or better',
  bankedOf: '{value} of {max} Scrap banked',
  nothingBanked: 'Nothing banked',
  slotsLabel: 'Slots',
  systems: 'Systems',
  modules: 'Modules',
  slotsOf: '{label} {used}/{max}',
  dmg: 'DMG',
  damage: 'Damage'
})
