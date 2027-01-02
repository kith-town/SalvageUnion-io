/**
 * Pay Upkeep, and the Deterioration roll it owes when the pool is short (Core
 * Book pp.218-219). A short payment spends what the pool has and credits no
 * Upgrade Pool, so the roll stays the one main button until it is made.
 */

import { useReducer, useState } from 'react'
import { bookQuote } from 'salvageunion-reference'
import type { Roll } from 'salvageunion-reference/rules'
import { crawlerUpkeepCost } from 'salvageunion-reference/rules'
import { Cluster, DialogActions, FieldError } from '../../components/app'
import { Button, ModalShell } from '../../components/index'
import { resolveCrawlerBay } from '../../lib/crawlerRefs'
import { keptRoll, letDiceGo, sheetDeterioration } from '../../lib/keptDice'
import {
  crawlerUpgradeQuote,
  deteriorate,
  payUpkeepPatch,
  poolAvailableAtOrAbove,
  upkeepShortfall
} from '../../lib/rules/crawlerEconomy'
import { runWrite } from '../../lib/runWrite'
import { useScrapTurn } from '../../lib/useScrapTurn'
import { useStanding } from '../../lib/useStanding'
import { buildSheetCopy } from '../../messages/build-sheet'
import { ScrapSteppers } from '../dash/ScrapSteppers'
import { postRoll } from '../roll/postRoll.model'
import {
  describeDeterioration,
  describeUpkeepPaid,
  INITIAL_UPKEEP_STATE,
  upkeepReducer
} from './crawlerEconomyDialogState.model'
import type { EconomyDialogProps, RollFor } from './economyDialog.model'
import { BODY, MUTED, TEXT } from './economyStyles.model'
import { freshEntity } from './freshEntity.model'

const PAID_IN_FULL = bookQuote(
  { source: 'Salvage Union Workshop Manual', page: 218 },
  'If you pay the Upkeep on your Union Crawler in full, the amount of Upkeep you spend goes towards your Upgrade Pool.'
)

export function UpkeepDialog({
  crawler,
  store,
  rollFor,
  txn,
  onClose
}: EconomyDialogProps & RollFor) {
  const storeState = store()
  const { saving, press } = useScrapTurn(crawler.id)
  const [{ result, choosePrompt, done }, dispatch] = useReducer(upkeepReducer, INITIAL_UPKEEP_STATE)
  const [adjusting, setAdjusting] = useState(false)

  const tl = crawler.techLevel
  const pool = crawler.scrapPool ?? {}
  const available = poolAvailableAtOrAbove(pool, tl)
  const shortfall = upkeepShortfall(pool, tl, crawler.type)
  const upkeepCost = crawlerUpkeepCost(tl, crawler.type)
  const quote = crawlerUpgradeQuote(tl, crawler.upgradePool ?? 0)

  const standing = useStanding({ owed: !done })

  /** Pay the Upkeep in full and credit it to the Upgrade Pool; a short pool pays nothing (p.219). */
  function handlePay() {
    press(async () => {
      const fresh = freshEntity(storeState, 'crawler', crawler)
      const { patch, payment } = payUpkeepPatch(fresh, fresh.techLevel)
      // The pool the screen read can be older than the one it pays from.
      if (payment.short > 0) return
      await storeState.update('crawler', crawler.id, patch, txn)
      letDiceGo(sheetDeterioration(crawler.id))
      dispatch({
        type: 'paid',
        message: describeUpkeepPaid(payment, patch.upgradePool, quote?.cost)
      })
    })
  }

  /**
   * Failed Upkeep: roll the Deterioration Table. SP loss and the "chosen at
   * random" Bay damage auto-apply; the 6-10 band leaves the Bay pick to the
   * player (ADR-007). The SP loss and the Bay are one write, so a refusal
   * leaves neither half applied.
   */
  function handleDeterioration() {
    runWrite(async () => {
      // Out of the Scrap's turn, so what is added while they are in the air counts.
      const roll = await keptRoll(sheetDeterioration(crawler.id), () =>
        rollFor('Crawler Deterioration')
      )
      // Closed or settled meanwhile: never thrown.
      if (standing.current?.owed) press(() => deteriorateNow(roll))
    })
  }

  async function deteriorateNow(roll: Roll) {
    const fresh = freshEntity(storeState, 'crawler', crawler)
    // Scrap gained while this waited or the dice loaded: a pool that pays owes no roll.
    if (upkeepShortfall(fresh.scrapPool ?? {}, fresh.techLevel, fresh.type) === 0) return
    const { effect, bayRef, patch } = deteriorate(fresh, roll)
    if (Object.keys(patch).length > 0) {
      await storeState.update('crawler', crawler.id, patch, txn)
    }
    letDiceGo(sheetDeterioration(crawler.id))
    void postRoll(
      { kind: 'crawler', crawler },
      { table: 'Crawler Deterioration', roll: effect.roll }
    )
    const bayName = bayRef === null ? null : (resolveCrawlerBay(bayRef)?.name ?? bayRef)
    dispatch({
      type: 'deteriorated',
      message: describeDeterioration(effect, bayName),
      choosePrompt: effect.requiresPlayerChoice
    })
  }

  return (
    <ModalShell
      tone="crawler"
      open
      onOpenChange={next => {
        if (!next) onClose()
      }}
      title={buildSheetCopy('payUpkeep')}
      subtitle={buildSheetCopy('techScrapPerDowntime', {
        downtimeUpkeepScrap: upkeepCost,
        tl
      })}
      width="narrow"
    >
      <div style={BODY}>
        <p style={MUTED}>
          {buildSheetCopy('upkeepCostsScrapOfTech', {
            downtimeUpkeepScrap: upkeepCost,
            tl
          })}{' '}
          {PAID_IN_FULL}
        </p>
        <p style={TEXT}>
          {buildSheetCopy('poolHolds')} <strong>{available}</strong>{' '}
          {buildSheetCopy('scrapAtTech', { tl })}
        </p>

        {!done && shortfall > 0 && (
          <FieldError>{buildSheetCopy('thePoolIsScrapShort', { shortfall })}</FieldError>
        )}
        {/* The table's Scrap is often counted after the fact: add it here (UX audit 47). */}
        {!done && (shortfall > 0 || adjusting) && (
          <>
            <Cluster gap={8}>
              <Button size="compact" onClick={() => setAdjusting(value => !value)}>
                {adjusting ? buildSheetCopy('doneAdjusting') : buildSheetCopy('adjustScrap')}
              </Button>
            </Cluster>
            {adjusting && <ScrapSteppers crawler={crawler} store={store} exotic={false} />}
          </>
        )}

        {result && (
          <p role="status" style={TEXT}>
            {result}
          </p>
        )}
        {choosePrompt && <FieldError>{buildSheetCopy('chooseABayAndMark')}</FieldError>}

        <DialogActions>
          <Button variant="ghost" size="compact" onClick={onClose}>
            {done ? buildSheetCopy('done') : buildSheetCopy('cancel')}
          </Button>
          {!done && (
            <Button
              variant={shortfall > 0 ? 'ghost' : 'primary'}
              size="compact"
              onClick={handlePay}
              disabled={saving || shortfall > 0}
            >
              {buildSheetCopy('payUpkeep')}
            </Button>
          )}
          {!done && shortfall > 0 && (
            <Button
              variant="primary"
              size="compact"
              onClick={handleDeterioration}
              disabled={saving}
            >
              {buildSheetCopy('rollDeteriorationD20')}
            </Button>
          )}
        </DialogActions>
      </div>
    </ModalShell>
  )
}
