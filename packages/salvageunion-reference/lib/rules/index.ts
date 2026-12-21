/**
 * Rule-enforcement utilities barrel (ADR-006 — pure rules logic lives here).
 *
 * Pure TypeScript — no React, no IndexedDB, no app dependency.
 * All functions are synchronous; same input always yields same output. There
 * is no randomness here: every die arrives as an injected `Roll`, which
 * production callers back with Randsum (the UI library's `rollDie`).
 *
 * Prerequisites: the salvageunion-reference schemas used by these utilities
 * must be preloaded before the first call:
 *   SalvageUnionReference.preload(['chassis', 'systems', 'modules', 'equipment', 'crawler-tech-levels'])
 *
 * Every name is re-exported explicitly, and only names with a consumer outside
 * the package are listed; add a name when something imports it.
 */

export type { AdvancementOption } from './advancement'
export { advancementOptionsFor, originsForHybrid, resolveAdvancementTrees } from './advancement'
export { liveAdvancementDataset, offeredAbilityTrees } from './advancementDataset'
export { computeMechCapacity, installedSlots } from './capacity'
export { isSchemaOnlyCatalogChoice, resolveCatalogChoiceEntities } from './choiceCatalog'
export { abilityContributions, installedContributions, sumContributions } from './contributions'
export type { CoreRollBand, CoreRollResult } from './coreMechanic'
export {
  CORE_ROLL_BANDS,
  coreRollBand,
  coreRollBandLabel,
  describeOverloadOutcome,
  describePushOutcome,
  performCoreRoll
} from './coreMechanic'
export { isWeaponSystem } from './crawlerSystems'
export type { CrawlerMutationInput, MechCreationBudget } from './creation'
export {
  crawlerMaxSpBonus,
  crawlerWeaponSlots,
  isCrawlerWeaponPickComplete,
  isLegalCreationAbility,
  isLegalCreationChassis,
  isLegalCreationClass,
  isLegalCreationCrawlerWeapon,
  isLegalCreationEquipment,
  isLegalCreationModule,
  isLegalCreationSystem,
  isLegalStartingPattern,
  isPilotAbilityPickComplete,
  isPilotEquipmentPickComplete,
  legalCreationAbilities,
  legalStartingPatterns,
  MECH_CREATION_SCRAP_CAP,
  mechCreationBudget,
  PILOT_CREATION_ABILITY_PICKS,
  PILOT_CREATION_EQUIPMENT_PICKS,
  pilotEquipmentPicksRemaining
} from './creation'
export type { StatBreakdown } from './derivedStats'
export {
  breakdownOf,
  crawlerMaxSP,
  crawlerMaxSPParts,
  isPilotDead,
  mechMaxCargo,
  mechMaxEP,
  mechMaxEPParts,
  mechMaxHeat,
  mechMaxHeatParts,
  mechMaxSP,
  mechMaxSPParts,
  PILOT_BASE_AP,
  PILOT_BASE_HP,
  PILOT_BASE_INVENTORY_SLOTS,
  parseCrawlerTechLevel,
  pilotMaxAP,
  pilotMaxAPParts,
  pilotMaxHP,
  pilotMaxHPParts,
  pilotMaxInventorySlots,
  pinFor,
  resolveGauge,
  resolvePool,
  resolvePoolStart
} from './derivedStats'
export { grantorsOf, isGrantedOnly } from './grantedOnly'
export {
  canActivateAction,
  canPush,
  clampHeat,
  damageTableName,
  overloadTableName,
  overloadTableOf,
  PUSH_HEAT,
  performHeatCheck,
  performPush
} from './heatCheck'
export { enrichPilotSnapshot } from './pilotSnapshot'
export {
  resolveChassisRef,
  resolveCrawlerBayRef,
  resolveCrawlerRef,
  resolveInstalledRef,
  resolveModuleRef,
  resolveSystemRef
} from './resolveRefs'
export { statesMechanicalChange } from './rulesBearing'
export type {
  AreaSalvageResult,
  MechSalvageBand,
  MechSalvageResult
} from './salvage'
export {
  AREA_SALVAGE_TABLE,
  areaSalvageResult,
  halfSalvageValue,
  MECH_SALVAGE_TABLE,
  mechSalvageAllows,
  mechSalvageResult
} from './salvage'
export {
  crawlerTypeDowntimeUpgradeBonus,
  crawlerUpkeepCost,
  nextTierUpgradeCost
} from './scrap'
export { evaluateSoftWarnings } from './softWarnings'
export type {
  HeatCheckEffect,
  MechSnapshot,
  OverloadTable,
  PilotSnapshot,
  Roll,
  SoftWarning,
  SoftWarningContext
} from './types'
export { isNumericTechLevel, NUMERIC_TECH_LEVELS, TECH_LEVEL_MAX } from './types'
