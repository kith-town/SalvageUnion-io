/**
 * PlayActionEntry — one line of the Actions list, whatever it is (play.md
 * §5): a unit's action (`PlayActionRow`), the Reactor (`PlayReactorRow`),
 * Mount (`PlayMountRow`) or a Downtime action (`PlayDowntimeActionRow`).
 * Each is a Mini, one `<li>` a line in the column's list (ruleset §1.3,
 * play.md §12).
 */

import { mechHasCondition } from 'game-domain/rules/crewStatus'
import { mechMaxHeat, resolveChassisRef, resolveGauge } from 'salvageunion-reference/rules'
import { itemWorks } from '../lib/rules/actionList'
import { hasCurrencyChoice } from '../lib/rules/actionPatches'
import { playCopy } from '../messages/play'
import { actionUsesLeft, activationShort, chargedCurrency } from './deckActivation.model'
import { PlayActionRow } from './PlayActionRow'
import { PlayDowntimeActionRow } from './PlayDowntimeActionRow'
import { PlayMountRow } from './PlayMountRow'
import { PlayReactorRow } from './PlayReactorRow'
import type { ListEntry } from './playActions.model'
import { lockReason, NEED_TEXT } from './playActions.model'
import type { Play } from './situation.model'
import type { PlayActions } from './usePlayActions'
import { isDown, mechCanAct } from './zeroVital.model'

/** Pilots carry no Heat: an AP action never meets a cap. */
const NO_HEAT = { current: 0, cap: Number.MAX_SAFE_INTEGER }

export function PlayActionEntry({
  entry,
  play,
  actions,
  moment
}: {
  entry: ListEntry
  play: Play
  actions: PlayActions
  /** It is the Main display's beat (ADR-068): an action draws as the Moment. */
  moment?: { onList?: (() => void) | undefined } | undefined
}) {
  const need = entry.need === null ? null : NEED_TEXT[entry.need]
  switch (entry.kind) {
    case 'action': {
      const { resolve } = actions
      const open =
        resolve.kind === 'resolve' && actions.resolvingKey === entry.key && entry.need === null
      const mech = actions.mech
      const heat =
        entry.action.currency === 'EP' && mech !== null
          ? (() => {
              const fresh = actions.store.get('mech', mech.id) ?? mech
              const cap = mechMaxHeat(fresh, resolveChassisRef(fresh.chassisRef))
              return {
                current: resolveGauge(fresh.currentHeat, cap),
                cap,
                scale: actions.heatScale
              }
            })()
          : NO_HEAT
      // Down or Shut down, the pilot may still try to get out: "in the event it
      // is destroyed or put in significant danger" (the Escape Trait).
      const escapes = (entry.action.action.traits ?? []).some(trait => trait.type === 'Escape')
      // A Down Mech's own actions are not offered (r6 A7): Down, and the way back.
      const mechDestroyed =
        entry.source === 'mech' &&
        !escapes &&
        mech !== null &&
        mechHasCondition(actions.store.get('mech', mech.id) ?? mech, 'Destroyed')
      const mechDown =
        mechDestroyed ||
        (entry.source === 'mech' &&
          !escapes &&
          mech !== null &&
          isDown((actions.store.get('mech', mech.id) ?? mech).currentSP))
      // A Shut down Mech's own actions need the power it has not (r7 B2).
      const mechShut =
        entry.source === 'mech' &&
        !escapes &&
        mech !== null &&
        mechHasCondition(actions.store.get('mech', mech.id) ?? mech, 'Shutdown')
      const units = {
        store: actions.store,
        pilot: actions.pilot,
        mech: actions.mech,
        crawler: actions.crawler
      }
      const aboard =
        play.situation !== 'onFoot' &&
        mech !== null &&
        mechCanAct(actions.store.get('mech', mech.id) ?? mech)
      // Its cost, where the pool or its Uses cannot pay it; one that may be
      // paid in EP or AP says so only once open, by the pool picked there.
      const short =
        open || entry.need !== null || hasCurrencyChoice(entry.action.action)
          ? null
          : activationShort(units, entry.action, chargedCurrency(entry.action, aboard))
      return (
        <PlayActionRow
          entry={entry}
          short={short !== null}
          unpowered={mechShut ? playCopy('shutDown') : null}
          resolve={open && resolve.kind === 'resolve' ? resolve : null}
          done={actions.doneKey === entry.key}
          doneSays={actions.doneSays}
          onUse={() => actions.open(entry.key)}
          canWrite={play.canWrite}
          techLevel={actions.crawlerTechLevel}
          uses={actionUsesLeft(units, entry.action)}
          locked={
            mechDown
              ? playCopy(mechDestroyed ? 'destroyed' : 'mechDownLock')
              : entry.need === null
                ? (short ?? lockReason(entry.action, play.seat.seat.range, heat, actions.closeOnly))
                : null
          }
          unavailable={mechDown || !itemWorks(entry.action)}
          moment={moment}
        />
      )
    }
    case 'reactor':
      return actions.mech === null ? null : (
        <PlayReactorRow
          mech={actions.mech}
          pilot={actions.pilot}
          crawler={actions.crawler}
          store={actions.store}
          rollFor={actions.rollFor}
          need={need}
          canWrite={play.canWrite}
          heatScale={actions.heatScale}
        />
      )
    case 'mount':
      return <PlayMountRow play={play} need={need} />
    case 'downtime':
      return (
        <PlayDowntimeActionRow
          id={entry.id}
          name={entry.name}
          pilot={actions.pilot}
          crawler={actions.crawler}
          mech={actions.mech}
          store={actions.store}
          downtime={play.downtime}
          rollFor={actions.rollFor}
          need={need}
          canWrite={play.canWrite}
          solo={play.target.gameId === null}
        />
      )
  }
}
