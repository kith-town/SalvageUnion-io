/**
 * RollPanel — the three steps of a sheet's Roll, one at a time: what is being
 * rolled, what the roll spends, what it came to. It floats at the window's
 * foot (the bottom right from `md`) and the sheet stays readable and pressable
 * behind it, so it is a dialog that is not modal. Presentational: `SheetRoll`
 * owns the state, the dice and every write.
 */

import { say } from 'kithtown/ui/say'
import type { ReactNode } from 'react'
import { useEffect, useId, useRef } from 'react'
import { toEntityModel } from 'salvageunion-reference'
import type { CoreRollResult } from 'salvageunion-reference/rules'
import { Facts, FieldError, ListPick } from '../../components/app'
import { Button, CloseButton, capsLabel, InlineRef, Stat, TraitProse } from '../../components/index'
import { cn } from '../../lib/cn'
import { damageLed, FACT_DOT, rangeWords } from '../../lib/factWords'
import type { PlayAction } from '../../lib/rules/actionList'
import { onAHitTable, ownRollTable } from '../../lib/rules/actionList'
import { actionRow } from '../../lib/rules/actionRow'
import { stripHostParenthetical } from '../../lib/stripHostParenthetical'
import { buildRollCopy } from '../../messages/build-roll'
import { deckRollView } from '../../play/deckRoll.model'
import { CORE_MECHANIC_TABLE } from '../../play/tables.model'
import { Cost } from '../dash/Cost'
import { stated } from '../dash/itemFact.model'
import type { Result, RollStep } from './rollSteps.model'
import type { SheetRollView } from './SheetRoll'
import {
  asks,
  atTwentyTable,
  attacks,
  heatIsCost,
  leastOf,
  mostCost,
  rolled,
  rolledHot,
  spendLine
} from './sheetRoll.model'

const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

/** One thing to roll: its name, a quiet line, and its cost at the end. */
function Pick({
  name,
  note,
  cost,
  onPick
}: {
  name: string
  note?: string
  cost?: ReactNode
  onPick: () => void
}) {
  return (
    <li>
      <ListPick className="su-steps__pick" onClick={onPick}>
        <span className="su-steps__pick-name">
          {name}
          {note && <small>{note}</small>}
        </span>
        {cost && <span className={cn('su-steps__cost', CAPS)}>{cost}</span>}
      </ListPick>
    </li>
  )
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="su-steps__group">
      {title && <h3 className={cn('su-steps__label', CAPS)}>{title}</h3>}
      <ul className="su-steps__list">{children}</ul>
    </div>
  )
}

/** An action's Damage and Range, with the player's picks applied. */
function factsOf(action: PlayAction, techLevel: number | undefined) {
  const { model } = actionRow(action, { techLevel })
  return (['damage', 'range'] as const).flatMap(key => {
    const value = model.facts.find(fact => fact.key === key)?.value ?? stated(model, key)
    return value === ''
      ? []
      : [{ key, label: buildRollCopy(key === 'range' ? 'range' : 'damage'), value }]
  })
}

function PickStep({
  step,
  view
}: {
  step: Extract<RollStep, { at: 'pick' }>
  view: SheetRollView
}) {
  const { choices, costOf, pick, techLevel } = view
  const only = step.only
  const row = (action: PlayAction) => {
    const facts = factsOf(action, techLevel).map(fact =>
      (fact.key === 'range' ? rangeWords : damageLed)(String(fact.value))
    )
    // An action that is not named as its item says whose it is.
    const whose = action.companion?.name ?? action.ownerName
    const does = attacks(action)
      ? facts.join(FACT_DOT)
      : !rolled(action)
        ? ''
        : buildRollCopy(ownRollTable(action.action) === null ? 'coreMechanic' : 'ownTable')
    const { heat, usesLeft } = costOf(action)
    const printed =
      (heatIsCost(action.action) ? undefined : toEntityModel(action.action).cost) ??
      (asks(action).cost ? buildRollCopy('ep', { count: 'X' }) : undefined)
    const rest = [
      ...(asks(action).heat
        ? [buildRollCopy('plusHeat', { heat: rolledHot(action.action) ?? 'X' })]
        : heat > 0
          ? [buildRollCopy('plusHeat', { heat })]
          : []),
      ...(usesLeft === null ? [] : [buildRollCopy('usesLeft', { left: usesLeft })])
    ]
    return (
      <Pick
        key={action.key}
        name={stripHostParenthetical(action.name, whose)}
        note={
          whose === action.name || does === ''
            ? does || (whose === action.name ? undefined : whose)
            : buildRollCopy('of', { name: whose, note: does })
        }
        cost={
          <>
            <Cost cost={printed} />
            {rest.length > 0 && <span>{rest.join(', ')}</span>}
            {!printed && rest.length === 0 && buildRollCopy('free')}
          </>
        }
        onPick={() => pick(action)}
      />
    )
  }
  if (only) return <Group>{only.map(row)}</Group>
  const [first = '', second = ''] = view.tables
  return (
    <>
      {choices.due && (
        <Group title={buildRollCopy('atZero', { vital: view.vital })}>
          <Pick name={choices.due} onPick={() => view.rollTable(choices.due ?? '')} />
        </Group>
      )}
      {choices.attacks.length > 0 && (
        <Group title={buildRollCopy('attack')}>{choices.attacks.map(row)}</Group>
      )}
      {choices.uses.length + choices.bays.length > 0 && (
        <Group title={buildRollCopy('use')}>
          {choices.uses.map(row)}
          {choices.bays.map(bay => (
            <Pick
              key={bay.name}
              name={bay.name}
              note={buildRollCopy('ownTable')}
              onPick={() => view.rollTable(bay.table)}
            />
          ))}
        </Group>
      )}
      <Group title={buildRollCopy('anythingElse')}>
        <Pick
          name={buildRollCopy('justTheDie')}
          note={buildRollCopy('justTheDieNote')}
          onPick={() => view.rollTable(CORE_MECHANIC_TABLE)}
        />
        <Pick
          name={buildRollCopy('anotherTable')}
          {...(second ? { note: buildRollCopy('anotherTableNote', { first, second }) } : {})}
          onPick={view.showTables}
        />
      </Group>
    </>
  )
}

function CheckStep({
  step,
  view
}: {
  step: Extract<RollStep, { at: 'check' }>
  view: SheetRollView
}) {
  const { action, picks } = step
  const cost = view.costOf(action, picks)
  const asked = asks(action)
  const least = leastOf(action)
  const hot = rolledHot(action.action)
  const own = ownRollTable(action.action)
  const rolls = rolled(action)
  const facts = factsOf(action, view.techLevel)
  // Its Uses are what it spends, said below; a Range or Damage stated as a keyword is said above.
  const traits = actionRow(action, { techLevel: view.techLevel }).model.traits.filter(
    trait => !['uses', 'range', 'damage'].includes(trait.name.toLowerCase())
  )
  return (
    <>
      <Facts
        className="su-steps__facts"
        itemClassName="su-steps__fact"
        facts={[
          ...facts,
          traits.length > 0 && {
            key: 'traits',
            label: buildRollCopy(traits.length === 1 ? 'trait' : 'traits'),
            value: traits
              .map(trait => (trait.param ? `${trait.name} ${trait.param}` : trait.name))
              .join(', ')
          }
        ]}
      />
      {rolls && (
        <p>
          {own !== null
            ? buildRollCopy('rollsOwn', { table: own })
            : buildRollCopy(attacks(action) ? 'rollsCoreAttack' : 'rollsCore')}
        </p>
      )}
      {asked.cost && (
        <Stat
          label={buildRollCopy(action.currency === 'AP' ? 'apToSpend' : 'epToSpend')}
          value={picks.cost}
          size="compact"
          min={least.cost}
          step={least.cost}
          ceiling={mostCost(action)}
          mode="edit"
          onChange={next => view.setPick('cost', next)}
        />
      )}
      {asked.heat && (
        <Stat
          label={hot ? buildRollCopy('heatRolled', { dice: hot }) : buildRollCopy('heatToMake')}
          value={picks.heat}
          size="compact"
          min={least.heat}
          mode="edit"
          onChange={next => view.setPick('heat', next)}
        />
      )}
      {cost.down && <p>{cost.down}</p>}
      <div className="su-steps__go">
        {cost.refused !== null ? (
          <FieldError>{cost.refused}</FieldError>
        ) : (
          cost.parts.length > 0 && <span>{spendLine(cost)}</span>
        )}
        <Button
          variant="primary"
          size="full"
          data-roll-lead=""
          disabled={cost.refused !== null}
          onClick={view.roll}
        >
          {buildRollCopy(rolls ? 'roll' : 'use')}
        </Button>
      </div>
    </>
  )
}

/** A Heat Check as it fell; an overload's own roll is the next press. */
function HeatStep({
  step: { roll, heat, table },
  view
}: {
  step: Extract<RollStep, { at: 'heat' }>
  view: SheetRollView
}) {
  const cameTo = useId()
  const words = buildRollCopy(table === null ? 'heatHeld' : 'heatFailed')
  // One line, once: the die and what it means (WCAG 4.1.3). The kit's "Rolling…" was said before it.
  useEffect(() => say(`${roll}, ${words}`), [roll, words])
  return (
    <>
      <div id={cameTo} className="su-steps__result">
        <span className="su-steps__die">{roll}</span>
        <div>
          <p className={cn('su-steps__band', CAPS)}>{words}</p>
          <p className="su-steps__quiet">{buildRollCopy('heatAgainst', { roll, heat })}</p>
        </div>
      </div>
      <div className="su-steps__go">
        <Button
          variant="primary"
          size="full"
          data-roll-lead=""
          aria-describedby={cameTo}
          onClick={table === null ? view.done : () => view.rollTable(table)}
        >
          {table === null ? buildRollCopy('done') : buildRollCopy('rollOnHit', { table })}
        </Button>
      </div>
    </>
  )
}

/** What a payment took, and its Undo while it is still the sheet's last change. */
function SpentLine({ step, view }: { step: Result; view: SheetRollView }) {
  if (!step.spent && !step.push) return null
  return (
    <p className="su-steps__quiet">
      {step.spent && spendLine(step.spent, true)}{' '}
      {view.undo && (
        <InlineRef onOpen={view.undo}>{buildRollCopy(step.push ? 'undoPush' : 'undo')}</InlineRef>
      )}
    </p>
  )
}

/** An action used and paid for, with nothing to roll. */
function UsedStep({ step, view }: { step: Result; view: SheetRollView }) {
  const spent = step.spent ? spendLine(step.spent, true) : ''
  useEffect(() => {
    if (spent !== '') say(spent)
  }, [spent])
  return (
    <>
      <SpentLine step={step} view={view} />
      <div className="su-steps__go">
        <Button variant="primary" size="full" data-roll-lead="" onClick={view.done}>
          {buildRollCopy(view.goesBack ? 'backToRolls' : 'done')}
        </Button>
      </div>
    </>
  )
}

function ResultStep({
  step,
  roll,
  view
}: {
  step: Result
  roll: CoreRollResult
  view: SheetRollView
}) {
  const { action, table } = step
  const hot = action && rolledHot(action.action)
  const own = table === CORE_MECHANIC_TABLE ? null : table
  const said = deckRollView(roll, own).view
  const row = own === null ? undefined : view.rowOf(own, roll.roll)
  const range = own === null ? said.bandRange : row?.range
  const atTwenty = action && own === null ? atTwentyTable(action.action) : null
  const onHit =
    action && roll.roll >= 6 && own === null && !atTwenty ? onAHitTable(action.action) : null
  const extra = atTwenty && roll.roll === 20 ? view.rowOf(atTwenty, 20)?.says : undefined
  const damage =
    action && attacks(action) && own === null && roll.roll >= 6
      ? factsOf(action, view.techLevel).find(fact => fact.key === 'damage')
      : undefined
  // A Scene scales the Heat spent, never the X its damage is.
  const x = action && step.picks && asks(action).heat && !hot ? step.picks.heat : null
  const { push } = view
  const cameTo = useId()
  // One line, once: the die and its band (WCAG 4.1.3); a Push or the next target's roll is said again.
  const line = [roll.roll, said.bandLabel || range].filter(Boolean).join(', ')
  // biome-ignore lint/correctness/useExhaustiveDependencies: a second roll can fall the same
  useEffect(() => say(line), [line, step.push?.text, step.more])
  return (
    <>
      <div id={cameTo} className="su-steps__result">
        <span className="su-steps__die">{roll.roll}</span>
        <div>
          {said.bandLabel && <p className={cn('su-steps__band', CAPS)}>{said.bandLabel}</p>}
          <p className="su-steps__quiet">
            {range
              ? buildRollCopy(own === null ? 'rangeOnCore' : 'rangeOnTable', { range, table })
              : table}
          </p>
        </div>
        <div className="su-steps__says">
          <p>
            <TraitProse text={said.bandSummary || (row?.says ?? '')} />
          </p>
          {extra && (
            <p>
              <TraitProse text={extra} />
            </p>
          )}
          {damage && (
            <p className={cn('su-steps__damage', CAPS)}>
              {damage.label} {x === null ? damage.value : damage.value.replace(/\bX\b/, String(x))}
            </p>
          )}
          {x !== null && <p>{buildRollCopy('xIs', { x })}</p>}
          {step.push && <p>{step.push.text}</p>}
        </div>
      </div>
      {step.meltdown && (
        <div className="su-steps__go">
          <FieldError>{buildRollCopy('meltdown')}</FieldError>
          <Button size="full" onClick={view.markDestroyed}>
            {buildRollCopy('markDestroyed')}
          </Button>
        </div>
      )}
      <SpentLine step={step} view={view} />
      {push?.refused && (
        <p className="su-steps__quiet">{buildRollCopy('noPush', { heat: push.heat })}</p>
      )}
      <div className="su-steps__go">
        {push && !push.refused && (
          <Button size="full" onClick={view.pushIt}>
            {buildRollCopy('push', { heat: push.heat })}
          </Button>
        )}
        {view.again && (
          <Button size="full" data-roll-lead="" aria-describedby={cameTo} onClick={view.again}>
            {buildRollCopy('rollNext')}
          </Button>
        )}
        {onHit && (
          <Button size="full" onClick={() => view.rollTable(onHit)}>
            {buildRollCopy('rollOnHit', { table: onHit })}
          </Button>
        )}
        <Button
          variant="primary"
          size="full"
          data-roll-lead={view.again ? undefined : ''}
          aria-describedby={cameTo}
          onClick={view.done}
        >
          {buildRollCopy(view.goesBack ? 'backToRolls' : 'done')}
        </Button>
      </div>
    </>
  )
}

const titleOf = (step: RollStep): string => {
  if (step.at === 'tables') return buildRollCopy('whichTable')
  if (step.at === 'check') return step.action.name
  if (step.at === 'heat') return buildRollCopy('heatCheck')
  if (step.at === 'result') return step.action?.name ?? step.table
  return step.only?.[0]?.ownerName ?? buildRollCopy('whatAreYouRolling')
}

export function RollPanel({ step, view }: { step: RollStep; view: SheetRollView }) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const title = titleOf(step)
  const { push, meltdown, more } =
    step.at === 'result' ? step : { push: null, meltdown: false, more: 0 }
  // Each step takes the keyboard: its lead button, or its title where it is a list. So does a
  // result once Pushed or marked Destroyed, whose pressed button is gone.
  // Not from a field the player has gone to since they pressed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a step is new by its kind, its title and what it came to
  useEffect(() => {
    const at = document.activeElement
    const free = at === null || at === document.body || at === view.asker.current
    if (!free && !panel.current?.contains(at)) return
    const lead = panel.current?.querySelector<HTMLElement>('[data-roll-lead]:not(:disabled)')
    ;(lead ?? panel.current?.querySelector<HTMLElement>('h2'))?.focus()
  }, [step.at, title, push?.text, meltdown, more])
  return (
    <div
      ref={panel}
      role="dialog"
      aria-labelledby={titleId}
      className="su-steps"
      data-kind={view.kind}
      data-print="hide"
      onKeyDown={event => {
        // Enter still held from the press that opened this step presses nothing in it.
        if (event.repeat && event.key === 'Enter') event.preventDefault()
        if (event.key !== 'Escape') return
        event.stopPropagation()
        view.close()
      }}
    >
      <div className="su-steps__head">
        <h2 id={titleId} tabIndex={-1} className={cn('su-steps__title', CAPS)}>
          {title}
        </h2>
        <span className="su-steps__acts">
          {(step.at === 'check' ||
            step.at === 'tables' ||
            (step.at === 'pick' && view.goesBack)) && (
            <Button size="compact" onClick={view.back}>
              {buildRollCopy('back')}
            </Button>
          )}
          <CloseButton onClick={view.close} />
        </span>
      </div>
      <div className="su-steps__body">
        {step.at === 'pick' ? (
          <PickStep step={step} view={view} />
        ) : step.at === 'tables' ? (
          <Group>
            {view.tables.map(name => (
              <Pick key={name} name={name} onPick={() => view.rollTable(name)} />
            ))}
          </Group>
        ) : step.at === 'check' ? (
          <CheckStep step={step} view={view} />
        ) : step.at === 'heat' ? (
          <HeatStep step={step} view={view} />
        ) : step.roll ? (
          <ResultStep step={step} roll={step.roll} view={view} />
        ) : (
          <UsedStep step={step} view={view} />
        )}
      </div>
    </div>
  )
}
