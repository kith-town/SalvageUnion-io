/**
 * PlayResolveSteps — an action's resolve, opened in place as its Mini's
 * contentful body (play.md §5): Activate, then the Core Mechanic table, then
 * Apply. Roll pays the cost where Activate has not, and a line says what it
 * will spend (r4 A1); an action with no cost has no Activate (r4 A2), nor
 * an attack, whose Roll the die is its one main button (r5 A16): every
 * action that rolls is so, and one that rolls nothing has Use alone, no
 * table (r8 A6), closing itself once used.
 * Only an Area Salvage has an Apply: any other roll writes nothing (r6 A5), so
 * the row's own Done finishes it, a Failure's too; the keyboard goes to that Done.
 * After a roll the keyboard is on Apply (r4 A3), and the rolled row is clear
 * of the sticky Apply bar (r4 A4).
 * Presentational:
 * `useActionsDeck` builds the `ResolveModel` from the seat's `resolving` and
 * owns every write; this draws its steps and calls back.
 *
 * The roll is the table's (`PlayRollInstrument`, R8): its ROLL THE DIE stamp
 * is the one roll control, and the result is its marked row. Once a mech's
 * action has rolled, the same stamp reads Push (reroll, +2 Heat and a Heat
 * Check, Core Book p.233) while a Push is open to it, saying the Heat it
 * adds. After a Success it is not the stamp (r7 B1): a quiet text button
 * under the table, so the next press cannot throw the Success away.
 *
 * Inside a Mini, which nests nothing (E6), so the steps are plain buttons and
 * plain content (the Nested Frames Audit, play.md §12): no box, card, entity
 * or titled head of their own.
 * A note (the Cascade Failure hand-off) is an unlabelled Callout.
 *
 * Offline the resolve goes on (r6 A14): the die rolls on the device and its
 * steps are held, "Not sent yet", until the connection returns (`useSeatAt`).
 * A Push and an Area Salvage, which write the table, wait for it.
 *
 * An action with a table of its own (an Escape Hatch, a hacking Module) rolls
 * on that instead (`view.table`), and a mech's still Pushes.
 *
 * An Area Salvage reads its own table (Core Book p.248): the area it spends
 * Supply from is a line above the roll, the roll is refused while there is
 * none or it is picked clean, and once applied a line says what was carried.
 * A solo screen names the area here (`SalvageAreaDialog`); in a Game the
 * Mediator does.
 */

import type { CSSProperties } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Button, Callout, tokens } from '../components/index'
import { useStanding } from '../lib/useStanding'
import { playCopy } from '../messages/play'
import { playActionsCopy } from '../messages/play-actions'
import { useSync } from '../replica/syncContext'
import type { ResolveModel } from './actionsDeck.model'
import { clearOfBar } from './clearOfBar.model'
import { ResolveCost, ResolveSpend } from './PlayResolveCost'
import { PlayRollInstrument } from './PlayRollInstrument'
import { SalvageAreaDialog } from './SalvageAreaDialog'

type Resolving = Extract<ResolveModel, { kind: 'resolve' }>

const AREA = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8]
} satisfies CSSProperties

const GROW = { flex: '1 1 0', minWidth: 0 } satisfies CSSProperties

const NOTE = {
  margin: 0,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.caption,
  color: tokens.themed.ink
} satisfies CSSProperties

const HELD = { ...NOTE, visibility: 'hidden' } satisfies CSSProperties

export function PlayResolveSteps({ view, canWrite }: { view: Resolving; canWrite: boolean }) {
  const { controls, roll, salvage } = view
  // Rolled, a mech's action Pushes from the same stamp while it may.
  const push = roll && controls.push && !controls.push.disabled ? controls.push : null
  // A Success (or Nailed It) is not thrown away by the next press (r7 B1).
  const quietPush = push !== null && (roll?.band === 'success' || roll?.band === 'nailed')
  const stampPush = quietPush ? null : push
  const [settingArea, setSettingArea] = useState(false)
  // After a roll the keyboard is on Apply, never left on the stamp, which now
  // reads Push: a second Enter there would reroll and add Heat (r4 A3).
  const applyRef = useRef<HTMLButtonElement>(null)
  const rolling = useRef(false)
  const rolls = (run: (still: () => boolean) => void, need: 'writes' | 'sends') => () =>
    run(() => {
      // From here the next roll drawn is this press's; until its dice land, the last one's.
      rolling.current = standing.current?.[need] !== false
      return rolling.current
    })
  const hostRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!rolling.current || !canWrite) return
    // Paid and not yet landed: the die is still to be read.
    if (view.rollLeads && roll === null && salvage?.roll == null) return
    // Nothing to apply: the row's own Done finishes it (r6 A5), on the Moment's dock.
    const host = hostRef.current
    const done = view.nothingToApply
      ? (
          host?.closest('[data-play-moment]') ?? host?.closest('.su-play-act')
        )?.querySelector<HTMLElement>('.su-play-act__use')
      : null
    if (!view.nothingToApply && controls.applyDisabled) return
    rolling.current = false
    // The bar is on screen already: the focus never moves the pane.
    ;(done ?? applyRef.current)?.focus({ preventScroll: true })
    clearOfBar(hostRef.current)
  })
  // An Area Salvage rolls only while its area has Supply to spend.
  // Why Area Salvage has nothing to roll on: said in its note, and on the roll, which stands off.
  const salvageShut =
    salvage === undefined
      ? undefined
      : salvage.area === null
        ? playCopy(salvage.onSetArea ? 'salvageNoAreaSolo' : 'salvageNoArea')
        : salvage.area.supply <= 0
          ? playCopy('salvagePickedClean')
          : undefined
  const salvageOpen = salvageShut === undefined
  const offline = useSync().status === 'offline'
  // Offline the steps are held (r6 A14); a Push and an Area Salvage wait.
  const holds = offline && salvage === undefined
  const writes = canWrite || holds
  const waits = offline && (!holds || stampPush !== null)
  // As it stands when the dice land: the connection may have dropped while they were in the air.
  const standing = useStanding({ writes, sends: canWrite && !offline && salvageOpen })
  return (
    <div ref={hostRef} className="su-play-resolve">
      {/* Mounted before the first roll, so the d20, its band and Apply are
          spoken as they land; each line is one text node, read whole. */}
      <div aria-live="polite" className="su-sr-only">
        {roll && (
          <p>
            {roll.bandLabel === ''
              ? playActionsCopy('rolledOwn', { roll: roll.roll, text: roll.bandSummary })
              : playCopy('rolled', {
                  roll: roll.roll,
                  bandLabel: roll.bandLabel,
                  bandSummary: roll.bandSummary
                })}
          </p>
        )}
        {salvage?.rolled && salvage.roll !== null && (
          <p>
            {playCopy('rolled', {
              roll: salvage.roll,
              bandLabel: salvage.rolled.label,
              bandSummary: salvage.rolled.text
            })}
          </p>
        )}
        {view.pushLog && <p>{view.pushLog}</p>}
        {view.applied && <p>{playCopy('resultApplied')}</p>}
      </div>

      <div className="su-play-resolve__spend">
        <ResolveSpend cost={view.cost} currency={view.currency} />
      </div>
      <ResolveCost currencyChoice={view.currencyChoice} variableHot={view.variableHot} />

      {/* An action with no cost has nothing to activate: Roll alone (r4 A2);
          an attack's roll pays it, so Roll the die leads alone (r5 A16). */}
      {(view.noRoll || (!view.free && !view.rollLeads)) && (
        <div className="su-play-resolve__steps">
          <Button
            variant={controls.activated ? 'default' : 'primary'}
            size="compact"
            style={GROW}
            onClick={controls.onActivate}
            disabled={!writes || controls.activateDisabled}
            title={controls.activateTitle}
          >
            {controls.activated
              ? playCopy('activated')
              : view.noRoll
                ? playCopy('use')
                : playCopy('activate')}
          </Button>
        </div>
      )}
      {view.noRoll ? null : (
        <>
          {/* Roll pays what Activate has not (r4 A1): said before it is pressed. Paid,
              its line keeps its place, unseen, so the table never moves under the press. */}
          {view.rollSpends && !controls.rollLockedReason && (
            <p style={controls.activated ? HELD : NOTE}>{view.rollSpends}</p>
          )}
          {controls.rollLockedReason && <p style={NOTE}>{controls.rollLockedReason}</p>}

          {salvage && (
            <div style={AREA}>
              <p style={NOTE}>
                {salvageShut ??
                  (salvage.area === null
                    ? ''
                    : playCopy('salvageArea', {
                        name: salvage.area.name === '' ? '' : `${salvage.area.name} · `,
                        tl: salvage.area.techLevel,
                        supply: salvage.area.supply
                      }))}
              </p>
              {salvage.onSetArea && (
                <Button
                  variant="ghost"
                  size="mini"
                  disabled={!canWrite}
                  onClick={() => setSettingArea(true)}
                >
                  {playCopy(salvage.area === null ? 'setTheArea' : 'changeTheArea')}
                </Button>
              )}
            </div>
          )}

          <PlayRollInstrument
            table={view.table}
            roll={salvage ? salvage.roll : (roll?.roll ?? null)}
            stamp={stampPush ? playCopy('pushHeatStamp', { gain: stampPush.heat }) : undefined}
            pressAs={stampPush ? 'push' : 'roll'}
            onRoll={
              writes && !waits && !quietPush && salvageOpen && !controls.rollLockedReason
                ? rolls(
                    stampPush ? stampPush.onPush : controls.onRoll,
                    stampPush || salvage ? 'sends' : 'writes'
                  )
                : undefined
            }
            // What waits for the connection says where a die still rolls (r6 A14).
            off={salvageShut ?? (waits ? playCopy('rollWaitsOffline') : undefined)}
          />
          {quietPush && push && (
            <Button
              variant="ghost"
              size="mini"
              onClick={rolls(push.onPush, 'sends')}
              disabled={!canWrite}
              title={canWrite ? undefined : playCopy('rollWaitsOffline')}
            >
              {playCopy('pushHeat', { gain: push.heat })}
            </Button>
          )}
          {view.held && <p style={NOTE}>{playCopy('notSentYet')}</p>}
          {controls.push?.lockedReason && <p style={NOTE}>{controls.push.lockedReason}</p>}

          {/* The ways forward stay on screen under the table, however long it is (r2 I3). */}
          <div className="su-play-resolve__steps su-play-resolve__forward">
            {/* Only while there is something to apply (r6 A5). */}
            {!view.nothingToApply && (
              <Button
                ref={applyRef}
                data-play-key="apply"
                size="compact"
                style={GROW}
                onClick={controls.onApply}
                disabled={!writes || controls.applyDisabled}
                title={playCopy('commitThisResult')}
              >
                {controls.applyLabel}
              </Button>
            )}
            <Button
              variant="ghost"
              size="compact"
              onClick={() => {
                rolling.current = false
                controls.onClear()
              }}
              disabled={!writes}
            >
              {playCopy('startOver')}
            </Button>
          </div>
          {/* Said only while there is something to apply (r6 A5). */}
          {!view.applied && !view.nothingToApply && (
            <p style={NOTE}>{playCopy('resolveStepsHint')}</p>
          )}

          {view.pushLog && <p style={NOTE}>{view.pushLog}</p>}
          {view.meltdown && (
            <Button variant="primary" size="compact" onClick={view.meltdown.onConfirm}>
              {playCopy('confirmMeltdownMarkMechDestroyed')}
            </Button>
          )}
          {view.applied && <p style={NOTE}>{playCopy('resultApplied2')}</p>}
        </>
      )}
      {salvage?.onSetArea && (
        <SalvageAreaDialog
          key={settingArea ? 'open' : 'closed'}
          open={settingArea}
          area={salvage.area}
          onClose={() => setSettingArea(false)}
          onSave={salvage.onSetArea}
        />
      )}
      {view.byHand ? <Callout>{view.byHand}</Callout> : null}
      {view.applyRouted && <Callout>{playCopy('cascadeFailureASevereConsequence')}</Callout>}
    </div>
  )
}
