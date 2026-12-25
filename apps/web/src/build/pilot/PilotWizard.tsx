import { PilotSchema } from 'game-domain/schemas/pilot'
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import type { ChoiceSelections, RefAbility, RefClass, RefEquipment } from 'salvageunion-reference'
import { bookQuote, nameToSlug, SalvageUnionReference } from 'salvageunion-reference'
import {
  isLegalCreationAbility,
  PILOT_CREATION_ABILITY_PICKS,
  PILOT_CREATION_EQUIPMENT_PICKS
} from 'salvageunion-reference/rules'
import { toast } from '../../components/index'
import type { PilotWizardStepId } from '../../lib/rules/creation'
import { clampPilotCreationDraft, pilotCreationStepGate } from '../../lib/rules/creation'
import { pilotInventoryCapacity, pilotInventoryUsed } from '../../lib/rules/pilotInventory'
import { artUrlFor } from '../../lib/sourceCovers'
import { withItemChoice } from '../../lib/wizard/itemChoices'
import type { PilotWizardFormState } from '../../lib/wizard/pilotFormState'
import { EMPTY_PILOT_FORM_STATE, pilotFormToCreateInput } from '../../lib/wizard/pilotFormState'
import { withPreselection } from '../../lib/wizard/preselect'
import { pilotCopy } from '../../messages/build-pilot'
import { RULE_TOPIC } from '../../messages/build-wizard'
import { routesCopy } from '../../messages/routes'
import { BackgroundStep } from '../wizard/BackgroundStep'
import { CallsignStep } from '../wizard/CallsignStep'
import { ClassAbilityStep } from '../wizard/ClassAbilityStep'
import { EquipmentStep } from '../wizard/EquipmentStep'
import { FlavorStep } from '../wizard/FlavorStep'
import { pickNames, pickWords } from '../wizard/pickNames.model'
import { RollTheRest } from '../wizard/RollTheRest'
import type { StepRule } from '../wizard/RuleBrief'
import { RuleBrief } from '../wizard/RuleBrief'
import type { RollTableDeps } from '../wizard/rollTableHelpers.model'
import { SkipToNext } from '../wizard/SkipToNext'
import { useWizardDraft } from '../wizard/useWizardDraft'
import { useWizardFlow } from '../wizard/useWizardFlow'
import { WizTracker } from '../wizard/WizBudget'
import { WizBuild } from '../wizard/WizBuild'
import { WizShell } from '../wizard/WizShell'
import { FIRST_ABILITY_ID } from '../wizard/wizPrompt.model'
import { PilotStats } from './PilotStats'
import { ReviewStep } from './ReviewStep'

/**
 * The book's eight steps (pp.18–19) as four, each one a decision (N6: a step
 * asks for something). Class and first Ability share a step; Equipment is its
 * own; Callsign, Background, Motto, Keepsake and Appearance, a field each in
 * the book, are one step of parts, each field over the book's words for it;
 * Review is the build as it will read on the sheet. The book's own words stay
 * in the rule briefs.
 */
type PilotStep = 'classAbility' | 'equipment' | 'identity' | 'review'

const STEPS: readonly PilotStep[] = ['classAbility', 'equipment', 'identity', 'review']

/** Stepper-rail labels (also the Next button's: it names the step it opens). */
const STEP_LABELS: Record<PilotStep, string> = {
  classAbility: pilotCopy('classAbility'),
  equipment: pilotCopy('equipment'),
  identity: pilotCopy('whoTheyAre'),
  review: pilotCopy('review')
}

/** Step headings. */
const STEP_TITLES: Record<PilotStep, string> = {
  classAbility: pilotCopy('chooseYourPilotAnd'),
  equipment: pilotCopy('chooseYourEquipment'),
  identity: pilotCopy('sayWhoYourPilot'),
  review: pilotCopy('reviewYourPilot')
}

/**
 * Injectable SalvageUnionReference surface for testing without module-level mocks.
 * Matches the subset of SUR used by child steps.
 */
type SURDeps = {
  Classes: {
    all: () => RefClass[]
    find: (fn: (x: RefClass) => boolean) => RefClass | undefined
  }
  Abilities: { findAll: (fn: (x: RefAbility) => boolean) => RefAbility[] }
  Equipment: { findAll: (fn: (x: RefEquipment) => boolean) => RefEquipment[] }
}

type PilotWizardProps = {
  /** Called on successful create with the pilot's id. */
  onComplete: (pilotId: string) => void
  /** Called when the user cancels. */
  onCancel: () => void
  /** Leaves the guided flow for the blank Free-Edit path (P3.3). */
  onOffRules?: () => void
  /** The Game the new unit lands in (`?game=<id>`, ADR-052 §3); unset, the store decides. */
  gameId?: string | undefined
  /** A class id to start on (`?class=` slug, resolved by `preselectedClassId`). */
  preselectClassId?: string
  /**
   * Injectable roll table deps for testing — omit in production.
   * Used to stub the SalvageUnionReference.RollTables accessor in tests.
   */
  _rollDeps?: RollTableDeps
  /**
   * Injectable SalvageUnionReference mock for testing class/ability/equipment data.
   * Omit in production — uses the real SalvageUnionReference module.
   */
  _sur?: SURDeps
}

/**
 * The pilot wizard on the shared WizShell skeleton: the Pilot Bay's book
 * steps as four (above), with HARD creation enforcement (§5):
 *
 *   - illegal options are FILTERED OUT (core classes only, legal Level-1
 *     abilities only, Tech 1 equipment only) — never rendered;
 *   - exactly 1 ability (radio) and exactly 2 equipment picks (Qty stepper,
 *     duplicates allowed) — Next is gated by `pilotCreationStepGate` and the
 *     unmet requirement shows on the step (`footerNote`);
 *   - cross-step invalidation (class change clears a now-illegal ability) and
 *     draft-restore clamping are deterministic and always announced by toast;
 *   - there is no warnings Banner — nothing can be in violation.
 */
export function PilotWizard({
  onComplete,
  onCancel,
  onOffRules,
  gameId,
  preselectClassId,
  _rollDeps,
  _sur
}: PilotWizardProps) {
  // Use injected SUR or the real module (for testing without module mocking)
  const sur: SURDeps = _sur ?? {
    Classes: SalvageUnionReference.Classes,
    Abilities: SalvageUnionReference.Abilities,
    Equipment: SalvageUnionReference.Equipment
  }

  // The session draft (`useWizardDraft`): a pre-enforcement draft's
  // violations resolve oldest-first to the 1/2 budgets (§5.3), and a
  // deep-linked `?class=` is the baseline.
  const baseline = useMemo(
    () => withPreselection(EMPTY_PILOT_FORM_STATE, 'classId', preselectClassId),
    [preselectClassId]
  )
  const { form, setForm, formDirty, draftKey } = useWizardDraft<PilotWizardFormState>('pilot', {
    baseline,
    clamp: clampPilotCreationDraft,
    reapply: restored => withPreselection(restored, 'classId', preselectClassId)
  })

  // The step machine + the create submit, shared with the mech, crawler and
  // NPC wizards (`useWizardFlow`); the pilot's create input is a plain projection
  // of the form.
  const { step, gate, submitError, shell } = useWizardFlow({
    entityType: 'pilot',
    noun: 'pilot',
    steps: STEPS,
    stepLabels: STEP_LABELS,
    // The merged step answers to the book step that gates it (name and callsign).
    gateFor: s => pilotCreationStepGate(s === 'identity' ? 'callsign' : s, form),
    initialStep: 'classAbility',
    submitStep: 'review',
    form,
    draftKey,
    formDirty,
    schema: PilotSchema,
    toCreateInput: pilotFormToCreateInput,
    failureMessage: pilotCopy('thePilotCouldNotBe'),
    onComplete,
    onCancel,
    onOffRules,
    gameId
  })

  /** An option chosen on a piece of equipment (`Pilot.equipmentChoices`), saved with the pilot. */
  const setEquipmentChoice = (slug: string, next: ChoiceSelections) =>
    setForm(prev => ({
      ...prev,
      equipmentChoices: withItemChoice(prev.equipmentChoices, slug, next)
    }))

  function updateForm(patch: Partial<PilotWizardFormState>) {
    setForm(prev => ({ ...prev, ...patch }))
  }

  /**
   * Class pick (radio). Clears a now-illegal ability with a toast (§5.3
   * cross-step invalidation — never a silent mutation); a still-legal pick
   * survives (e.g. Salvager → Engineer keeping a shared core tree).
   */
  function handleSelectClass(classId: string) {
    if (classId === form.classId) return
    const cls = sur.Classes.find(c => (c as { id: string }).id === classId) as
      | { coreTrees?: string[] }
      | undefined
    const coreTrees = cls?.coreTrees
    const abilityOf = (slug: string) =>
      sur.Abilities.findAll(a => nameToSlug((a as { name: string }).name) === slug)[0] as
        | { name: string; level: number | string; tree: string }
        | undefined
    const kept = form.abilities.filter(slug => {
      const ability = abilityOf(slug)
      return ability !== undefined && isLegalCreationAbility(ability, coreTrees)
    })
    const dropped = form.abilities.filter(slug => !kept.includes(slug))
    if (dropped.length > 0) {
      const names = dropped.map(slug => abilityOf(slug)?.name ?? slug)
      toast.info(pilotCopy('clearedNotALevel1', { join: names.join(', ') }))
    }
    updateForm({ classId, abilities: kept })
  }

  /** Ability pick is a RADIO: the pick replaces; re-picking it clears. */
  function handleSelectAbility(slug: string) {
    updateForm({ abilities: form.abilities.includes(slug) ? [] : [slug] })
  }

  /**
   * Equipment Qty stepper write: duplicates allowed, the total
   * clamped at the 2-pick budget; decrements drop the OLDEST copies first
   * (the same determinism as the draft clamp).
   */
  function handleEquipmentCount(slug: string, next: number) {
    setForm(prev => {
      const current = prev.equipment.filter(e => e === slug).length
      const target = Math.max(0, next)
      if (target === current) return prev
      if (target > current) {
        const room = PILOT_CREATION_EQUIPMENT_PICKS - prev.equipment.length
        const add = Math.min(target - current, Math.max(0, room))
        if (add <= 0) return prev
        return {
          ...prev,
          equipment: [...prev.equipment, ...new Array<string>(add).fill(slug)]
        }
      }
      let toRemove = current - target
      const equipment: string[] = []
      for (const e of prev.equipment) {
        if (e === slug && toRemove > 0) {
          toRemove--
          continue
        }
        equipment.push(e)
      }
      return { ...prev, equipment }
    })
  }

  // Per-step RuleBrief: the Core Book's own creation copy, pp.18–19,
  // each quote a `bookQuote` so the rules-fidelity lock holds it to the book.
  // Kept by the book step each part of a step answers to.
  type BookStep = Exclude<PilotWizardStepId, 'review'>
  const ruleFor = (bookStep: BookStep): StepRule => {
    switch (bookStep) {
      case 'classAbility':
        return {
          rule: bookQuote(
            { source: 'Salvage Union Workshop Manual', page: 18 },
            'There are six core Pilot classes; Engineer, Hacker, Hauler, Salvager, Scout, and Soldier. Each is differentiated by the different Ability trees they can pick from. Abilities are the unique actions a pilot can make in the game. Your Pilot starts with 1 Ability of your choice. The Salvager is an exception. As a ‘jack of all trades’ Class, they can pick from any of the Core Ability trees. However, they can never advance beyond them.'
          ),
          cite: {
            source: 'Salvage Union Workshop Manual',
            page: 18,
            see: [{ label: pilotCopy('pilotClasses'), page: [26, 77] }]
          }
        }
      case 'equipment':
        return {
          rule: bookQuote(
            { source: 'Salvage Union Workshop Manual', page: 19 },
            'You may choose two pieces of Tech 1 Pilot Equipment from the list. Note these in your inventory.'
          ),
          cite: {
            source: 'Salvage Union Workshop Manual',
            page: 19,
            see: [{ label: pilotCopy('pilotEquipment'), page: [78, 87] }]
          }
        }
      case 'callsign':
        return {
          rule: bookQuote(
            { source: 'Salvage Union Workshop Manual', page: 19 },
            'Your Pilot’s Callsign is the name everyone on the Union Crawler refers to them as. It is typically a nickname, but can be their actual name. Pick or roll on the Callsign Table, or have everyone else at the table choose one for your Pilot based on their impression of them. Callsigns may also change in play in this manner.'
          ),
          cite: {
            source: 'Salvage Union Workshop Manual',
            page: 19,
            see: [{ label: pilotCopy('callsignTable'), page: 88 }]
          }
        }
      case 'background':
        return {
          rule: bookQuote(
            { source: 'Salvage Union Workshop Manual', page: 19 },
            'Your Pilot’s Background is where they came from before they joined the Union Crawler. They may have been a wastelander, a member of the corpos, a wanderer, or even a born salvager. If a Pilot takes an action that aligns with their Background they may re-roll the dice on the action, accepting the second result. This Ability can be used once, a Pilot regains the use of this Ability following Downtime.'
          ),
          cite: {
            source: 'Salvage Union Workshop Manual',
            page: 19,
            see: [{ label: pilotCopy('backgroundTable'), page: 89 }]
          }
        }
      case 'motto':
        return {
          rule: bookQuote(
            { source: 'Salvage Union Workshop Manual', page: 19 },
            'Your Pilot’s Motto is a phrase they happen to be fond of using. They may say this phrase, as a Free Action or Reaction, at a time during the game that feels appropriate, and another Pilot may re-roll the dice, accepting the second result. This Ability can be used once, a Pilot regains the use of this Ability following Downtime.'
          ),
          cite: {
            source: 'Salvage Union Workshop Manual',
            page: 19,
            see: [{ label: pilotCopy('mottoTable'), page: 90 }]
          }
        }
      case 'keepsake':
        return {
          rule: bookQuote(
            { source: 'Salvage Union Workshop Manual', page: 18 },
            'Your Pilot’s Keepsake is an item that is personal and important to them. It could be an old photograph, a childhood bobblehead toy, or a music mixtape from an old sweetheart. Consider why this Keepsake is important and what it means to your Pilot. If a Pilot takes an action that aligns with why their Keepsake is important to them, they may re-roll the dice on the action, accepting the second result. This Ability can be used once, a Pilot regains the use of this Ability following Downtime.'
          ),
          cite: {
            source: 'Salvage Union Workshop Manual',
            page: 18,
            see: [{ label: pilotCopy('keepsakeTable'), page: 90 }]
          }
        }
      case 'appearance':
        return {
          rule: bookQuote(
            { source: 'Salvage Union Workshop Manual', page: 18 },
            'Briefly describe the appearance of your Pilot, and consider their gender and pronouns. Are they alluring, fancy, glamorous, tall, stocky, sloppy, or intimidating? Do they have any iconic features such as scars, wildly spiked hair, a mischievous grin, or crooked teeth? What type of clothing do they wear? Do they go by she, he, they, or something else?'
          ),
          cite: {
            source: 'Salvage Union Workshop Manual',
            page: 18,
            see: [{ label: pilotCopy('appearanceTable'), page: 91 }]
          }
        }
    }
  }
  const brief = (bookStep: BookStep) => {
    const { rule, cite } = ruleFor(bookStep)
    return (
      <RuleBrief
        rule={rule}
        cite={cite}
        about={RULE_TOPIC[bookStep]}
        className="su-wiz-rule-brief"
        fold
      />
    )
  }
  /** A part of a step: its field in the brief's frame, over the book's words for it. */
  const part = (bookStep: BookStep, field: ReactNode) => {
    const { rule, cite } = ruleFor(bookStep)
    return (
      <RuleBrief
        rule={rule}
        cite={cite}
        about={RULE_TOPIC[bookStep]}
        className="su-wiz-rule-brief"
        fold
      >
        {field}
      </RuleBrief>
    )
  }

  // The budgets: both down the side half, on a phone's action bar the step's
  // own. What is carried reads on the build's Inventory (Heavy and Portable
  // take 2 slots: the live truth, never the pick count).
  const abilityPicks = (
    <WizTracker
      label={pilotCopy('ability')}
      value={form.abilities.length}
      max={PILOT_CREATION_ABILITY_PICKS}
      testId="ability-count"
    />
  )
  const equipmentPicks = (
    <WizTracker
      label={pilotCopy('picks')}
      value={form.equipment.length}
      max={PILOT_CREATION_EQUIPMENT_PICKS}
      testId="equipment-count"
    />
  )
  const inventoryUsed = pilotInventoryUsed({ ...form, genericInventory: [] })
  const trackers =
    step === 'classAbility' ? (
      abilityPicks
    ) : step === 'equipment' ? (
      <>
        {equipmentPicks}
        <WizTracker
          label={pilotCopy('slots')}
          value={inventoryUsed}
          max={pilotInventoryCapacity()}
          testId="slot-preview"
        />
      </>
    ) : undefined

  const pilotClass = form.classId ? sur.Classes.find(c => c.id === form.classId) : undefined
  const abilityBySlug = (slug: string) => sur.Abilities.findAll(a => nameToSlug(a.name) === slug)[0]
  const equipmentBySlug = (slug: string) =>
    sur.Equipment.findAll(e => nameToSlug(e.name) === slug)[0]
  const picks = [
    pickNames([pilotClass?.name, ...form.abilities.map(slug => abilityBySlug(slug)?.name)]),
    pickNames(form.equipment.map(slug => equipmentBySlug(slug)?.name)),
    pickWords([form.callsign, form.name])
  ]

  return (
    <WizShell
      gameId={gameId}
      kind="pilot"
      eyebrow={routesCopy('newPilot')}
      {...shell}
      title={STEP_TITLES[step]}
      trackers={trackers}
      budget={
        <>
          {abilityPicks}
          {equipmentPicks}
        </>
      }
      picks={picks}
      // Every pilot's starting stats (p.18) are fixed: they stand here, never a step.
      build={
        <WizBuild name={pilotClass?.name} art={pilotClass && artUrlFor(pilotClass)}>
          <PilotStats inventoryUsed={inventoryUsed} />
        </WizBuild>
      }
      footerNote={gate.ok ? undefined : gate.reason}
      // The reason's press lands on the table it asks from, once a class opens it.
      noteTargetId={step === 'classAbility' && form.classId ? FIRST_ABILITY_ID : undefined}
      submitLabel={pilotCopy('createPilot')}
    >
      {step === 'classAbility' && (
        <>
          {brief('classAbility')}
          <ClassAbilityStep
            classId={form.classId}
            selectedAbilities={form.abilities}
            onSelectClass={handleSelectClass}
            onSelectAbility={handleSelectAbility}
            _sur={_sur ? { Classes: sur.Classes, Abilities: sur.Abilities } : undefined}
          />
        </>
      )}
      {step === 'equipment' && (
        <>
          {brief('equipment')}
          <EquipmentStep
            abilities={form.abilities}
            selectedEquipment={form.equipment}
            onCountChange={handleEquipmentCount}
            budget={PILOT_CREATION_EQUIPMENT_PICKS}
            choices={form.equipmentChoices}
            onChoices={setEquipmentChoice}
            cite={ruleFor('equipment').cite}
            _sur={{ Equipment: sur.Equipment }}
          />
        </>
      )}
      {step === 'identity' && (
        // Five book steps, a part each: the field over the book's words for
        // it, in two columns where there is room. Only the Callsign is
        // required (r7 F7); Roll the rest fills every empty field at once.
        <>
          <RollTheRest values={form} onRolled={updateForm} _rollDeps={_rollDeps} />
          {/* Past the six fields and their Rolls to Next, as steps 1 and 2 (r8 F4). */}
          <SkipToNext />
          <div className="su-wiz-parts">
            <div className="su-wiz-parts__col">
              {part(
                'callsign',
                <CallsignStep
                  name={form.name}
                  callsign={form.callsign}
                  onChange={(field, value) => updateForm({ [field]: value })}
                  _rollDeps={_rollDeps}
                />
              )}
              {part(
                'motto',
                <FlavorStep
                  field="motto"
                  label={pilotCopy('motto')}
                  value={form.motto}
                  onChange={v => updateForm({ motto: v })}
                  placeholder={pilotCopy('aPhraseYourPilotLives')}
                  _rollDeps={_rollDeps}
                />
              )}
              {part(
                'keepsake',
                <FlavorStep
                  field="keepsake"
                  label={pilotCopy('keepsake')}
                  value={form.keepsake}
                  onChange={v => updateForm({ keepsake: v })}
                  placeholder={pilotCopy('somethingPreciousFromYourPast')}
                  _rollDeps={_rollDeps}
                />
              )}
            </div>
            <div className="su-wiz-parts__col">
              {part(
                'background',
                <BackgroundStep
                  background={form.background}
                  onChange={v => updateForm({ background: v })}
                  description={form.description}
                  onDescriptionChange={v => updateForm({ description: v })}
                  _rollDeps={_rollDeps}
                />
              )}
              {part(
                'appearance',
                <FlavorStep
                  field="appearance"
                  label={pilotCopy('appearance')}
                  value={form.appearance}
                  onChange={v => updateForm({ appearance: v })}
                  placeholder={pilotCopy('howDoesYourPilotLook')}
                  multiline
                  _rollDeps={_rollDeps}
                />
              )}
            </div>
          </div>
        </>
      )}
      {step === 'review' && (
        <ReviewStep
          form={form}
          submitError={submitError}
          onEdit={step => shell.onStepClick(STEPS.indexOf(step))}
          _sur={
            _sur
              ? {
                  Classes: sur.Classes,
                  Abilities: sur.Abilities,
                  Equipment: sur.Equipment
                }
              : undefined
          }
        />
      )}
    </WizShell>
  )
}
