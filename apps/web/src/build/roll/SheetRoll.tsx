/**
 * SheetRoll — every roll a sheet makes, in one place: the floating Roll, the
 * shortcuts on its rows (`useRollShortcut`) and the three steps they open
 * (`RollPanel`).
 *
 *   pick    what is being rolled;
 *   check   what it does and what it spends, shown whenever it spends
 *           something, so no press on a row spends by accident;
 *   result  the die, what it means, a Push for a mech, Undo for the spend.
 *
 * The rules are shared (`payActivation`, `actionDie`, `pushMech`); the writes
 * are this sheet's, named for the action in the Change Log. What a result
 * does is the table's to play (ADR-007): only the cost and a Push are written.
 * A roll in a Campaign also posts to the Discord channel its Mediator bound (`postRoll`).
 *
 * On the unit's own page, for whoever may write it.
 */

import { pushHeatAt } from 'game-domain/rules/sceneConditions'
import type { ReactNode } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SalvageUnionReference } from 'salvageunion-reference'
import {
  canPush,
  mechMaxHeat,
  overloadTableName,
  overloadTableOf,
  performHeatCheck,
  resolveChassisRef,
  resolveGauge
} from 'salvageunion-reference/rules'
import {
  digestRollTable,
  rollForTable,
  rollRangeLabel,
  toast,
  withNothingHappens
} from '../../components/index'
import type { PlayAction } from '../../lib/rules/actionList'
import { ownRollTable } from '../../lib/rules/actionList'
import { buildRollCopy } from '../../messages/build-roll'
import type { ActivationUnits } from '../../play/deckActivation.model'
import { payActivation } from '../../play/deckActivation.model'
import { actionDie } from '../../play/deckRoll.model'
import type { Pushed } from '../../play/reactorWrites.model'
import { confirmMeltdown, pushMech } from '../../play/reactorWrites.model'
import { CORE_MECHANIC_TABLE } from '../../play/tables.model'
import { mechCanAct } from '../../play/zeroVital.model'
import { loggedAs } from '../../replica/madeHere'
import { liveSheetFor } from '../../replica/provenance'
import type { UnitsState } from '../../replica/units'
import { unitsSettled } from '../../replica/unitTurns'
import type { SheetFloatsProps } from '../sheet/SheetFloats'
import { SheetFloats } from '../sheet/SheetFloats'
import { postRoll } from './postRoll.model'
import { RollPanel } from './RollPanel'
import { SheetRollContext } from './rollContext.model'
import type { Result, RollStep } from './rollSteps.model'
import {
  changed,
  holdsRoll,
  isLast,
  NOTHING_WRITTEN,
  onShow,
  standing,
  useSheetOps,
  withRollsLeft
} from './rollSteps.model'
import type { RollChoices, RollCost, RollPicks, RollUnit } from './sheetRoll.model'
import {
  asks,
  crewedBy,
  leastOf,
  otherTables,
  ownUnits,
  rollChoices,
  rollCost,
  rollEconomy,
  rolled,
  rollsLeft,
  tableOf,
  tablesReached,
  techLevelOf,
  zeroTable
} from './sheetRoll.model'

/** What the panel draws and calls. */
export type SheetRollView = {
  kind: RollUnit['kind']
  choices: RollChoices
  tables: readonly string[]
  /** "HP" or "SP": what stands at 0. */
  vital: string
  techLevel: number | undefined
  costOf: (action: PlayAction, picks?: RollPicks) => RollCost
  rowOf: (table: string, die: number) => { range: string; says: string } | undefined
  push: { heat: number; refused: boolean } | null
  pick: (action: PlayAction) => void
  showTables: () => void
  setPick: (of: keyof RollPicks, value: number) => void
  roll: () => void
  rollTable: (table: string) => void
  pushIt: () => void
  /** The next target's roll, paid for already. */
  again: (() => void) | null
  markDestroyed: () => void
  undo: (() => void) | null
  back: () => void
  done: () => void
  /** Whether Done goes back to a payment's other rolls. */
  goesBack: boolean
  /** What was pressed for the step on show. */
  asker: { readonly current: Element | null }
  close: () => void
}

/** The row a die lands on, by its range ("6–10"), and what it says. */
function rowOf(name: string, die: number): ReturnType<SheetRollView['rowOf']> {
  const table = SalvageUnionReference.RollTables.getByName(name)?.table
  if (!table) return undefined
  const row = digestRollTable(withNothingHappens(table)).find(({ key }) => {
    const [from = 0, to = from] = key.split('-').map(Number)
    return die >= from && die <= to
  })
  return row && { range: rollRangeLabel(row.key), says: row.value }
}

type SheetRollProps = SheetFloatsProps & {
  /** The unit shown; null on a sheet only read, which rolls nothing here. */
  unit: RollUnit | null
  /** A linked unit's sheet is on show, with its own Roll and Undo: this one's stand aside. */
  away?: boolean
  /** Whether a change to it can be written now, or waits on the device to go up. */
  canWrite: boolean
  store: UnitsState
  children: ReactNode
  /** The dice; a test gives its own. */
  rollFor?: typeof rollForTable
  /** Sends a roll to the Campaign's Discord channel; a test hears it instead. */
  post?: typeof postRoll
}

export function SheetRoll({ unit, ...props }: SheetRollProps) {
  // Where no change can be written, no roll can be paid. Nor has a sheet only
  // read, on a tab of one that rolls, that one's shortcuts.
  if (unit === null)
    return <SheetRollContext.Provider value={null}>{props.children}</SheetRollContext.Provider>
  return <OwnSheetRoll unit={unit} {...props} />
}

function OwnSheetRoll({
  unit,
  canWrite,
  store,
  undo,
  away = false,
  children,
  rollFor = rollForTable,
  post = postRoll
}: SheetRollProps & { unit: RollUnit }) {
  // Set at the press, so a second one before the first has landed does nothing.
  const pressed = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  // Which step is on show, by number: a roll whose dice load after it is left is dropped.
  const turn = useRef(0)
  const gone = useRef(false)

  const { id } =
    unit.kind === 'crawler' ? unit.crawler : unit.kind === 'mech' ? unit.mech : unit.pilot
  // As it stands, whatever Undo and Redo have done since.
  const { sheetOps, making } = useSheetOps(id)
  const [kept, setStep] = useState<RollStep | null>(null)
  const step = standing(kept, sheetOps)

  // Scenes were set on the Mediator's desk, which is away: one left on scales nothing.
  const heatScale = 1

  const mech = unit.kind === 'mech' ? unit.mech : null
  const choices = rollChoices(unit)
  const actions = [...choices.attacks, ...choices.uses]
  const units = (did?: PlayAction): ActivationUnits => ({
    store,
    ...ownUnits(unit),
    ...(unit.kind === 'mech' ? { crawler: crewedBy(store, unit.pilot) } : {}),
    ...(did ? { as: liveSheetFor } : {})
  })
  const costOf = (action: PlayAction, picks = leastOf(action)): RollCost => {
    const cost = rollCost(units(), action, picks, heatScale)
    // The sheet behind the panel can break or remove what the panel is about.
    if (!actions.some(({ key }) => key === action.key))
      return { ...cost, refused: buildRollCopy('gone') }
    return canWrite || cost.parts.length === 0
      ? cost
      : { ...cost, refused: buildRollCopy('notSaving') }
  }

  /** The step a result was opened over, where its payment still has a roll. Steps are kept whole: a Redo reads them again. */
  const owed = (steps: RollStep | null, ops: typeof sheetOps): RollStep | null => {
    const under = withRollsLeft(onShow(steps, ops)?.from ?? null)
    const stands = standing(under, ops)
    return stands?.at === 'result' && hasNext(stands) ? under : null
  }
  const open = (next: RollStep) => {
    const shown = latest.current.step
    if (shown === null && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement
    turn.current += 1
    setStep('from' in next ? next : { ...next, from: withRollsLeft(latest.current.kept) })
  }
  const close = () => {
    turn.current += 1
    setStep(null)
  }
  /** Done with what is on show: back to a payment's rolls where it was made among them. */
  const leave = () => {
    const back = owed(latest.current.kept, latest.current.sheetOps)
    if (back) open(back)
    else close()
  }
  // What the player last pressed for a roll: the panel takes the keyboard from there, and from nothing since.
  const asker = useRef<Element | null>(null)
  const shut = step === null
  // Once the panel is gone: the floating Roll is hidden while it stands, and cannot take the focus.
  // One that leaves by itself, its payment taken back, leaves the focus where the player has it.
  useEffect(() => {
    if (!shut || document.activeElement !== document.body) return
    opener.current?.focus()
    // A Redo can open the panel again from here.
    asker.current = opener.current
  }, [shut])

  /** One press at a time; the dice load on the first roll, and say so if they cannot. */
  const once = async (run: () => Promise<void>) => {
    if (pressed.current) return
    pressed.current = true
    asker.current = document.activeElement
    try {
      await run()
    } catch {
      toast.error(buildRollCopy('rollFailed'))
    } finally {
      pressed.current = false
      making.current = null
    }
  }

  /** A roll's write, named so its ops are known; null where it was refused. */
  const writing = async (source: string, write: () => Promise<boolean>) => {
    // Those made offline go up as one change with whatever else was, so Undo takes none back alone.
    const { logs } = latest.current
    const own = { source, ops: [] as string[] }
    making.current = own
    const landed = await write()
    return landed ? { ops: own.ops, alone: logs && own.ops.length === 1 } : null
  }

  const rollTable = (table: string) =>
    void once(async () => {
      const began = turn.current
      const die = await actionDie(rollFor, table === CORE_MECHANIC_TABLE ? null : table)
      if (turn.current !== began) return
      const roll = die()
      void post(unit, { table, roll: roll.roll })
      open({
        at: 'result',
        action: null,
        table,
        roll,
        spent: null,
        paid: NOTHING_WRITTEN,
        picks: null,
        more: 0,
        push: null,
        meltdown: false,
        marked: null
      })
    })

  /**
   * A Heat Check at the Heat the Mech stands at: what an overload does is on its
   * table, rolled next. It posts nowhere, being on no table; that one does.
   */
  const rollHeat = () =>
    void once(async () => {
      if (mech === null) return
      const began = turn.current
      const table = overloadTableOf(resolveChassisRef(mech.chassisRef))
      const [dice] = await Promise.all([
        rollFor(overloadTableName(table), { plainD20s: 1 }),
        unitsSettled([id])
      ])
      if (turn.current !== began) return
      const now = store.get('mech', mech.id) ?? mech
      const { heatCheckRoll, heatAtCheck, overloaded } = performHeatCheck({
        heat: resolveGauge(now.currentHeat),
        currentSP: 0,
        roll: dice,
        table
      }).result
      open({
        at: 'heat',
        roll: heatCheckRoll,
        heat: heatAtCheck,
        table: overloaded ? overloadTableName(table) : null
      })
    })

  const rollAction = (action: PlayAction) =>
    void once(async () => {
      const began = turn.current
      // The dice first: a roll that cannot be made spends nothing. Some actions have none.
      const die = rolled(action) ? await actionDie(rollFor, ownRollTable(action.action)) : null
      // It pays from what the sheet holds once the steps on their way have landed.
      await unitsSettled([id])
      if (turn.current !== began) return
      // Asked of the sheet as it is now: the dice take a moment to load.
      const now = latest.current.step
      const picks = now?.at === 'check' ? now.picks : leastOf(action)
      const cost = latest.current.costOf(action, picks)
      if (cost.refused !== null) return
      const pay = () =>
        new Promise<boolean>(resolve =>
          payActivation(
            units(action),
            action,
            action.currency,
            rollEconomy(action, picks, latest.current.heatScale),
            () => resolve(true),
            () => resolve(false)
          )
        )
      // One that spends nothing has nobody to pay it: a crawler's weapon.
      const free = cost.parts.length === 0
      const paid = free ? NOTHING_WRITTEN : await writing(liveSheetFor(action.name).source, pay)
      if (paid === null) return
      // Paid from a sheet since left for another unit's: its Change Log has it.
      if (latest.current.id !== id) return
      const table = tableOf(action)
      const roll = die?.() ?? null
      if (roll) void post(unit, { table, roll: roll.roll, label: action.name })
      open({
        at: 'result',
        action,
        table,
        roll,
        spent: free ? null : cost,
        paid,
        picks: now?.at === 'check' ? picks : null,
        more: roll ? rollsLeft(action, picks) : 0,
        push: null,
        meltdown: false,
        marked: null
      })
    })

  /** Whether a result's payment has another roll: none for a mech a Push has since stopped. */
  const hasNext = ({ action, more, meltdown }: Result): boolean =>
    action !== null &&
    more > 0 &&
    !meltdown &&
    (mech === null ||
      action.companion !== undefined ||
      action.variantOf !== undefined ||
      mechCanAct(mech))

  /** The next of a payment's rolls: its Undo still takes back the payment. */
  const rollNext = (result: Result) =>
    void once(async () => {
      const began = turn.current
      const { table, more } = result
      const die = await actionDie(rollFor, table === CORE_MECHANIC_TABLE ? null : table)
      // Its payment may have been taken back meanwhile.
      if (turn.current !== began || !holdsRoll(latest.current.step, result)) return
      const { kept: steps, sheetOps: ops } = latest.current
      const from = onShow(steps, ops)?.from ?? null
      const roll = die()
      void post(unit, { table, roll: roll.roll, label: result.action?.name })
      open({ ...result, from, roll, more: more - 1, push: null })
    })

  /** Step two where the roll spends something, asks something or is refused; else the roll. */
  const pick = (action: PlayAction) => {
    const asked = asks(action)
    const cost = costOf(action)
    const stopped = cost.refused !== null || cost.down !== null
    if (cost.parts.length === 0 && !stopped && !asked.heat && !asked.cost) {
      rollAction(action)
      return
    }
    open({ at: 'check', action, picks: leastOf(action), from: kept })
  }

  const start = (from: readonly PlayAction[]) => {
    asker.current = document.activeElement
    const [first] = from
    if (from.length === 1 && first) pick(first)
    else if (from.length > 1) open({ at: 'pick', only: from })
  }

  const push = ((): SheetRollView['push'] => {
    if (step?.at !== 'result' || !step.roll || step.push !== null || mech === null) return null
    const { action } = step
    // A plain check on a mech's sheet is Pushed too; a table alone, and a companion's or a turret's roll, are not.
    if (action?.variantOf !== undefined) return null
    if (action ? action.companion !== undefined : step.table !== CORE_MECHANIC_TABLE) return null
    if (!mechCanAct(mech)) return null
    const cap = mechMaxHeat(mech, resolveChassisRef(mech.chassisRef))
    const heat = pushHeatAt(heatScale)
    return { heat, refused: !canPush(resolveGauge(mech.currentHeat), cap, heat) }
  })()

  /**
   * What a Push made of `was`, a result: on show or gone on from (Back returns
   * to it), else opened again. Off this sheet, it is said.
   */
  const onPushed = (was: Result, now: Partial<Result> & { push: NonNullable<Result['push']> }) => {
    if (gone.current || latest.current.id !== id) toast(now.push.text)
    else if (holdsRoll(latest.current.step, was)) setStep(changed(latest.current.kept, was, now))
    else open({ ...was, ...now })
  }

  const pushIt = () =>
    void once(async () => {
      if (step?.at !== 'result' || unit.kind !== 'mech') return
      const began = turn.current
      const table = overloadTableOf(resolveChassisRef(unit.mech.chassisRef))
      const [heatRoll, die] = await Promise.all([
        rollFor(overloadTableName(table), { plainD20s: 1 }),
        actionDie(rollFor, step.table === CORE_MECHANIC_TABLE ? null : step.table),
        unitsSettled([id])
      ])
      if (turn.current !== began) return
      if (!holdsRoll(latest.current.step, step)) return
      // Nor for a Mech that a change still on its way has stopped.
      if (!mechCanAct(store.get('mech', unit.mech.id) ?? unit.mech)) return
      const { pilot, pilotIsTheirs } = unit
      const as = liveSheetFor(step.action?.name ?? buildRollCopy('roll'))
      let pushed: Pushed | null = null
      // Held until it lands: the store shows the old Heat till then, and a second press would Push again.
      const push = () =>
        new Promise<boolean>(resolve => {
          const made = pushMech(
            {
              store,
              mech: unit.mech,
              pilot,
              crawler: crewedBy(store, pilot),
              roll: heatRoll,
              heatScale: latest.current.heatScale,
              as,
              pilotIsTheirs
            },
            done => {
              pushed = done
              resolve(true)
            },
            () => resolve(false)
          )
          if (made === null) resolve(false)
        })
      const wrote = await writing(as.source, push)
      if (wrote === null || pushed === null) return
      const { effect, text, meltdown, overloadRoll } = pushed as Pushed
      // A Bio-Chassis's harm to its pilot is a change of the pilot's, which an Undo here leaves.
      const harm = effect.pilotDamage !== undefined || effect.pilotInjury !== undefined
      const hurt = harm && pilotIsTheirs && pilot !== null
      const again = die()
      const name = step.action?.name ?? step.table
      void post(unit, {
        table: step.table,
        roll: again.roll,
        label: buildRollCopy('pushed', { name })
      })
      if (overloadRoll !== undefined)
        void post(unit, { table: overloadTableName(table), roll: overloadRoll })
      onPushed(step, {
        push: {
          text: harm && !hurt ? `${text} ${buildRollCopy('markPilotHarm')}` : text,
          wrote: { ...wrote, alone: wrote.alone && !hurt },
          before: step
        },
        roll: again,
        meltdown
      })
    })

  const view: SheetRollView = {
    kind: unit.kind,
    choices,
    tables: otherTables(),
    vital: unit.kind === 'pilot' ? buildRollCopy('hp') : buildRollCopy('sp'),
    techLevel: techLevelOf(unit),
    costOf,
    rowOf,
    push,
    pick,
    showTables: () => open({ at: 'tables', from: kept }),
    setPick: (of, value) => {
      if (kept?.at === 'check') setStep({ ...kept, picks: { ...kept.picks, [of]: value } })
    },
    roll: () => {
      if (step?.at === 'check') rollAction(step.action)
    },
    rollTable,
    pushIt,
    again: step?.at === 'result' && hasNext(step) ? () => rollNext(step) : null,
    markDestroyed: () =>
      void once(async () => {
        if (step?.at !== 'result' || mech === null) return
        const as = liveSheetFor(buildRollCopy('roll'))
        const mark = () =>
          new Promise<boolean>(resolve =>
            confirmMeltdown(
              store,
              mech.id,
              () => resolve(true),
              as,
              () => resolve(false)
            )
          )
        const marked = await writing(as.source, mark)
        if (marked) setStep(changed(latest.current.kept, step, { meltdown: false, marked }))
      }),
    // What it takes back leaves the panel once it has (`standing`): a failed one leaves all as it is.
    undo:
      undo !== null && step?.at === 'result' && isLast(step, sheetOps)
        ? () => void undo.undoLast(loggedAs((step.push?.wrote ?? step.paid).ops.at(-1) ?? ''))
        : null,
    back: () => {
      const from = onShow(kept, sheetOps)?.from ?? null
      open(from && standing(from, sheetOps) ? from : { at: 'pick' })
    },
    done: leave,
    asker,
    goesBack: owed(kept, sheetOps) !== null,
    close
  }

  // The roll follows its unit: another unit's sheet starts with none.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the unit changes
  useEffect(close, [id, away])
  // Left for another page: a roll whose dice still load is dropped, and a Push that lands is said.
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      turn.current += 1
    }
  }, [])
  // Whether a write now is a change of its own in the Change Log: those made offline go up as one.
  const logs = undo !== null
  const now = {
    id,
    step,
    kept,
    sheetOps,
    heatScale,
    start,
    rollTable,
    rollHeat,
    costOf,
    logs
  }
  const latest = useRef(now)
  latest.current = now
  const keys = actions.map(action => action.key).join()
  // biome-ignore lint/correctness/useExhaustiveDependencies: the actions are these while their keys are
  const host = useMemo(
    () => ({
      actions,
      start: (from: readonly PlayAction[]) => latest.current.start(from),
      usesLeft: (action: PlayAction) => latest.current.costOf(action).usesLeft,
      startTable: (table: string) => latest.current.rollTable(table),
      tables: tablesReached(unit),
      atZero: zeroTable(unit),
      startHeatCheck: unit.kind === 'mech' ? () => latest.current.rollHeat() : null
    }),
    [keys, unit]
  )
  return (
    <SheetRollContext.Provider value={host}>
      {children}
      {!away && (
        <SheetFloats
          undo={undo}
          onRoll={() => {
            asker.current = document.activeElement
            open({ at: 'pick' })
          }}
        />
      )}
      {step && !away && <RollPanel step={step} view={view} />}
    </SheetRollContext.Provider>
  )
}
