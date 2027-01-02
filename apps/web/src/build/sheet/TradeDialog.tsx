/**
 * The Trading Bay (Core Book p.223): the fixed-rate Scrap exchange, and the
 * availability roll on the crawler type's own table (`tradingTable`, p.217).
 */

import { useReducer } from 'react'
import { bookQuote } from 'salvageunion-reference'
import { NUMERIC_TECH_LEVELS } from 'salvageunion-reference/rules'
import { DialogActions, FieldError } from '../../components/app'
import { Button, EmptyState, Eyebrow, ModalShell, Select, Slab, Stat } from '../../components/index'
import { scrapPoolBucket } from '../../lib/cargo/cargoTransfer'
import { bayGate, convertedCount, convertScrap } from '../../lib/rules/crawlerEconomy'
import {
  performTradingRoll,
  TRADING_AVAILABILITY_LABEL,
  tradingSourceTl,
  tradingTable
} from '../../lib/rules/tradingBay'
import { useScrapTurn } from '../../lib/useScrapTurn'
import { buildSheetCopy } from '../../messages/build-sheet'
import { libRulesCopy } from '../../messages/lib-rules'
import { postRoll } from '../roll/postRoll.model'
import { initialTradeState, tradeReducer, tradeStep } from './crawlerEconomyDialogState.model'
import { ExoticTrade } from './ExoticTrade'
import type { EconomyDialogProps, RollFor } from './economyDialog.model'
import {
  ACTION_ROW,
  BODY,
  MUTED,
  PICKER,
  PICKER_LABEL,
  PICKERS,
  QTY,
  TEXT_AFTER,
  TEXT_TIGHT
} from './economyStyles.model'
import { freshEntity } from './freshEntity.model'

/** What the book says of the table this rolls on. */
const TRADING_BAY_TABLE = bookQuote(
  { source: 'Salvage Union Workshop Manual', page: 223 },
  'An Intact Mech Chassis, System, or Module costs an amount of Scrap equal to its Salvage Value of its Tech Level.'
)

const TRADING_BAY = 'trading-bay'

export function TradeDialog({
  crawler,
  store,
  rollFor,
  txn,
  onClose
}: EconomyDialogProps & RollFor) {
  const storeState = store()
  const { saving, press } = useScrapTurn(crawler.id)
  const tl = crawler.techLevel
  const gate = bayGate(crawler, TRADING_BAY)
  const pool = crawler.scrapPool ?? {}

  const [{ fromTl, toTl, count, convertNote, availability }, dispatch] = useReducer(
    tradeReducer,
    undefined,
    initialTradeState
  )

  // The stepper moves in whole exchange steps; `count` is re-seated on one
  // whenever the pair changes (`tradeReducer`), so it is always a multiple.
  const step = tradeStep(fromTl, toTl)
  const toCount = convertedCount(fromTl, count, toTl)
  const bucket = scrapPoolBucket(pool, fromTl)
  const convertible =
    gate.operational && fromTl !== toTl && toCount !== null && count > 0 && bucket >= count

  /** Apply the fixed equal-value exchange to the pool buckets (auto-applies). */
  function handleConvert() {
    press(async () => {
      const fresh = freshEntity(storeState, 'crawler', crawler)
      const result = convertScrap(fresh.scrapPool ?? {}, fromTl, count, toTl)
      if (!result) {
        dispatch({ type: 'converted', note: buildSheetCopy('thePoolNoLongerCovers') })
        return
      }
      await storeState.update('crawler', crawler.id, { scrapPool: result.pool }, txn)
      dispatch({
        type: 'converted',
        note: buildSheetCopy('tradedTForT', { count, fromTl, toCount: result.toCount, toTl })
      })
    })
  }

  /** Once per Downtime (honor system) — what the wastelanders brought. */
  async function handleAvailabilityRoll() {
    const result = await performTradingRoll({
      crawlerTl: tl,
      typeRef: crawler.type,
      rollOn: rollFor
    })
    void postRoll(
      { kind: 'crawler', crawler },
      { table: tradingTable(crawler.type), roll: result.roll }
    )
    dispatch({ type: 'rolled', result })
  }

  return (
    <ModalShell
      tone="crawler"
      open
      onOpenChange={next => {
        if (!next) onClose()
      }}
      title={buildSheetCopy('tradingBay')}
      subtitle={buildSheetCopy('scrapExchangeDowntimeSourcingTech', { tl })}
      width="narrow"
    >
      <div style={BODY}>
        {!gate.present && (
          <EmptyState variant="inline" body={buildSheetCopy('thisCrawlerHasNoTrading')} />
        )}
        {gate.damaged && <FieldError>{buildSheetCopy('theTradingBayIsDamaged')}</FieldError>}

        {gate.operational && (
          <>
            <div>
              <Slab
                label={buildSheetCopy('tradeScrap')}
                count={buildSheetCopy('fixedEqualValueRates')}
              />
              <div style={PICKERS}>
                <Eyebrow as="label" tone="ink" htmlFor="trade-from-tl" style={PICKER_LABEL}>
                  {buildSheetCopy('tradeFrom')}
                  <Select
                    id="trade-from-tl"
                    style={PICKER}
                    value={fromTl}
                    onChange={e => dispatch({ type: 'pickFrom', tl: Number(e.target.value) })}
                  >
                    {NUMERIC_TECH_LEVELS.map(t => (
                      <option key={t} value={t}>
                        {buildSheetCopy('techInPool', {
                          t,
                          scrapPoolBucket: scrapPoolBucket(pool, t)
                        })}
                      </option>
                    ))}
                  </Select>
                </Eyebrow>
                <Eyebrow as="label" tone="ink" htmlFor="trade-to-tl" style={PICKER_LABEL}>
                  {buildSheetCopy('tradeTo')}
                  <Select
                    id="trade-to-tl"
                    style={PICKER}
                    value={toTl}
                    onChange={e => dispatch({ type: 'pickTo', tl: Number(e.target.value) })}
                  >
                    {NUMERIC_TECH_LEVELS.map(t => (
                      <option key={t} value={t}>
                        {buildSheetCopy('tech', { t })}
                      </option>
                    ))}
                  </Select>
                </Eyebrow>
                <span style={QTY}>
                  <Stat
                    size="mini"
                    label={buildSheetCopy('qty')}
                    value={count}
                    min={step}
                    step={step}
                    mode="edit"
                    stepperLabel={buildSheetCopy('tradeAmountBy', { step })}
                    onChange={next => dispatch({ type: 'setCount', count: next })}
                  />
                </span>
              </div>
              <div style={ACTION_ROW}>
                <p style={TEXT_TIGHT} data-testid="trade-preview">
                  {fromTl === toTl
                    ? buildSheetCopy('pickTwoDifferentTechLevels')
                    : toCount === null
                      ? buildSheetCopy('notAnExactTradeThe')
                      : buildSheetCopy('tT', { count, fromTl, toCount, toTl })}
                </p>
                <Button
                  size="compact"
                  variant="primary"
                  disabled={!convertible || saving}
                  title={
                    bucket < count
                      ? buildSheetCopy('thePoolOnlyHoldsT', { bucket, fromTl })
                      : buildSheetCopy('applyTheExchangeToThe')
                  }
                  onClick={handleConvert}
                >
                  {buildSheetCopy('makeTheTrade')}
                </Button>
              </div>
              {convertNote && (
                <p role="status" style={TEXT_AFTER}>
                  {convertNote}
                </p>
              )}
            </div>

            <ExoticTrade crawler={crawler} store={store} txn={txn} />
            <div>
              <Slab
                label={buildSheetCopy('sourceWares')}
                count={buildSheetCopy('oncePerDowntimeWaresAre', { tl: tradingSourceTl(tl) })}
              />
              <p style={MUTED}>{TRADING_BAY_TABLE}</p>
              <div style={ACTION_ROW}>
                <Button size="compact" variant="primary" onClick={handleAvailabilityRoll}>
                  {buildSheetCopy('rollAvailabilityD20')}
                </Button>
                {availability && (
                  <p role="status" style={TEXT_TIGHT}>
                    {buildSheetCopy('rolled', { roll: availability.roll })}{' '}
                    {availability.rerolled && `${libRulesCopy('tradeRerolled')} `}
                    {TRADING_AVAILABILITY_LABEL[availability.availability]}
                    {availability.availability !== 'nothing' &&
                      buildSheetCopy('tech2', { sourceTl: availability.sourceTl })}
                  </p>
                )}
              </div>
            </div>
          </>
        )}

        <DialogActions>
          <Button variant="ghost" size="compact" onClick={onClose}>
            {buildSheetCopy('close')}
          </Button>
        </DialogActions>
      </div>
    </ModalShell>
  )
}
