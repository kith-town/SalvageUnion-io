import { useEffect, useRef } from 'react'
import type { RefAbility, RefClass } from 'salvageunion-reference'
import { getEntitySlug, SalvageUnionReference } from 'salvageunion-reference'
import { isLegalCreationClass, legalCreationAbilities } from 'salvageunion-reference/rules'
import { EmptyState, ReferenceEntityCard } from '../../components/index'
import { widthAtLeast } from '../../design/breakpoint'
import { buildWizardCopy } from '../../messages/build-wizard'
import type { SelectableBaseClass } from './classOptions.model'
import { selectableClasses } from './classOptions.model'
import { PickList } from './PickList'
import { abilityColumns, modelOf } from './pickColumns'
import type { PickColumn } from './pickLedger.model'
import { SkipToNext } from './SkipToNext'
import { bringsAbilitiesIntoView, FIRST_ABILITY_ID, scrollToAsked } from './wizPrompt.model'

type SURClassesAccessor = {
  all: () => unknown[]
  find: (fn: (x: unknown) => boolean) => unknown
}
type SURAbilitiesAccessor = {
  findAll: (fn: (x: unknown) => boolean) => unknown[]
}

/**
 * What tells the six classes apart is their trees, so that is the picker's
 * column, as plain text in the book's order, and then the first abilities
 * they open (r8 F3), so a class is chosen seeing them. The Salvager's says
 * what the book says of it (p.18).
 */
// A phone says both under the name (`phoneUnder`, `.su-wiz-classes`): two columns overrun it.
function classColumns(
  firstLine: (c: SelectableBaseClass) => string
): readonly PickColumn<SelectableBaseClass>[] {
  return [
    {
      key: 'core',
      label: buildWizardCopy('coreTrees'),
      kind: 'line',
      phone: true,
      value: coreLine
    },
    { key: 'first', label: buildWizardCopy('firstAbilities'), kind: 'line', value: firstLine }
  ]
}

/** The Salvager's trees: any Core Tree (p.18). */
const anyCore = (c: SelectableBaseClass) => c.coreTrees.length > 3

const coreLine = (c: SelectableBaseClass) =>
  anyCore(c) ? buildWizardCopy('anyCoreTree') : c.coreTrees.join(' · ')

/** What tells the Level-1 abilities apart, a line each. */
const ABILITY_COLUMNS = abilityColumns<RefAbility>()

type ClassAbilityStepProps = {
  classId: string
  selectedAbilities: string[]
  /** Radio semantics — a new class replaces the old. */
  onSelectClass: (classId: string) => void
  /** Radio semantics — the pick REPLACES the current ability. Emits its slug. */
  onSelectAbility: (slug: string) => void
  /** Injectable SUR for testing. */
  _sur?: { Classes: SURClassesAccessor; Abilities: SURAbilitiesAccessor }
}

/**
 * Step 1 · Class and first Ability (Workshop Manual p.18), both pickers in the
 * Ledger form (`PickList`, ledger.md L7). The six core classes are one list,
 * their trees the column that tells them apart; the pick's Level-1 abilities
 * are the second, a line each: its tree, its timing, its range, what it does
 * and its AP, exactly one picked (radio). The picked class stands beside the
 * lists as its contentful card, and the picked ability over it there (under
 * its line on a phone) as its own: its rules only, no lead and no flavour. An
 * option an ability asks (Bionic Senses' optics) is made on the pilot's
 * sheet: a pilot keeps no choice of an ability's yet, so the step asks none.
 * Only LEGAL abilities render (`legalCreationAbilities`). The book's page is
 * printed once, in the step's rule box (r7 F5), never again on the lists.
 */
export function ClassAbilityStep({
  classId,
  selectedAbilities,
  onSelectClass,
  onSelectAbility,
  _sur
}: ClassAbilityStepProps) {
  const surClasses: SURClassesAccessor = _sur?.Classes ?? SalvageUnionReference.Classes
  const surAbilities: SURAbilitiesAccessor = _sur?.Abilities ?? SalvageUnionReference.Abilities

  const { base } = selectableClasses(surClasses, false)
  const legalClasses = base.filter(c => isLegalCreationClass(c.coreTrees))
  const selectedClass = base.find(c => c.id === classId)

  // The injectable accessor is `unknown`-typed for test seams (the app's
  // PilotWizard passes the same shape), so the ONE cast lives here at the
  // seam: the production accessor really returns `RefAbility[]`.
  const allAbilities = surAbilities.findAll(() => true) as RefAbility[]

  // The class's legal Level-1 pool, by tree.
  const legalPool = legalCreationAbilities(allAbilities, selectedClass?.coreTrees).sort((a, b) =>
    a.tree.localeCompare(b.tree)
  )
  const pickedAbility = legalPool.find(a => selectedAbilities.includes(getEntitySlug(a)))
  const firstLine = (c: SelectableBaseClass) =>
    anyCore(c)
      ? buildWizardCopy('level1OfAnyCoreTree')
      : legalCreationAbilities(allAbilities, c.coreTrees)
          .sort((a, b) => a.tree.localeCompare(b.tree))
          .map(a => a.name)
          .join(' · ')

  // A class picked below lg opens its first abilities under the list, often
  // past the screen: the pick brings them up (r8 F3, SB8-17).
  const picked = useRef(false)
  useEffect(() => {
    if (!picked.current || classId === '') return
    picked.current = false
    const target = document.getElementById(FIRST_ABILITY_ID)
    if (!target) return
    const wide = window.matchMedia?.(widthAtLeast('lg')).matches ?? false
    const { top } = target.getBoundingClientRect()
    if (bringsAbilitiesIntoView({ top, viewportHeight: window.innerHeight, wide }))
      scrollToAsked(target)
  }, [classId])

  const abilityCard = (ability: RefAbility) => (
    <ReferenceEntityCard
      data={ability}
      size="compact"
      readable
      selected
      hide={{ lead: true, flavor: true, choices: true }}
    />
  )

  return (
    <div className="su-wiz-compare-layout su-wiz-compare-layout--under">
      <div className="su-wiz-compare-main">
        <div className="su-wiz-classes">
          <PickList
            title={buildWizardCopy('pilotClass')}
            note={buildWizardCopy('choose1')}
            rows={legalClasses}
            rowKey={c => c.id}
            rowName={c => c.name}
            columns={classColumns(firstLine)}
            phoneUnder={c => (
              <>
                <span className="su-wiz-phone-under__label">{buildWizardCopy('coreTrees')}</span>
                {coreLine(c)}
                <span className="su-wiz-phone-under__label">
                  {buildWizardCopy('firstAbilities')}
                </span>
                {firstLine(c)}
              </>
            )}
            selected={classId || undefined}
            onSelect={id => {
              picked.current = true
              onSelectClass(id)
            }}
          />
        </div>
        {selectedClass !== undefined && (
          <div id={FIRST_ABILITY_ID}>
            <PickList
              title={buildWizardCopy('firstAbility')}
              note={buildWizardCopy('choose1')}
              rows={legalPool}
              rowKey={getEntitySlug}
              rowName={a => a.name}
              columns={ABILITY_COLUMNS}
              // The phone drops "What it does": its words stand under the name (r7 F6).
              phoneUnder={a => modelOf(a).lead}
              selected={pickedAbility ? getEntitySlug(pickedAbility) : undefined}
              onSelect={onSelectAbility}
              detail={abilityCard}
              detailAt="always"
              foot={{
                meta: { label: selectedClass.name, value: buildWizardCopy('level1OfItsCore') }
              }}
            />
            {legalPool.length === 0 && (
              <EmptyState
                headline={buildWizardCopy('noAbilities')}
                body={buildWizardCopy('noLevel1AbilitiesFound')}
              />
            )}
          </div>
        )}
      </div>
      {/* In the page's flow, never a column that scrolls in itself: with the
          picked ability over the class its foot sat under the fold of its own
          scroller, where no page scroll reached it (K14). */}
      {/* Past the card's links to Next (r5 C6). */}
      <SkipToNext />
      <div className="su-wiz-compare-detail">
        {selectedClass === undefined ? (
          <EmptyState variant="inline" body={buildWizardCopy('pickAClassToReveal')} />
        ) : (
          <ReferenceEntityCard
            data={selectedClass as RefClass}
            size="compact"
            readable
            hide={{ actions: true, choices: true }}
          />
        )}
      </div>
    </div>
  )
}
