/**
 * Upgrade Crawler (Core Book pp.218-219): put more Scrap in the Upgrade Pool,
 * and spend a full one on the next Tech Level, which repairs damaged Bays.
 */

import type { CSSProperties } from 'react'
import { useState } from 'react'
import { bookQuote } from 'salvageunion-reference'
import { crawlerUpkeepCost } from 'salvageunion-reference/rules'
import { Cluster, DialogActions, FieldError } from '../../components/app'
import { Button, capsLabel, ModalShell, Stack, Stat, tokens } from '../../components/index'
import {
  contributeToUpgradePool,
  crawlerUpgradeQuote,
  poolAvailableAtOrAbove,
  upgradePatch
} from '../../lib/rules/crawlerEconomy'
import { useScrapTurn } from '../../lib/useScrapTurn'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { EconomyDialogProps } from './economyDialog.model'
import { BODY } from './economyStyles.model'
import { freshEntity } from './freshEntity.model'

const BAYS_REPAIRED = bookQuote(
  { source: 'Salvage Union Workshop Manual', page: 219 },
  'Any damaged bays are repaired during the upgrade process.'
)
const HIGHEST_TECH_LEVEL = bookQuote(
  { source: 'Salvage Union Workshop Manual', page: 218 },
  'Tech 6 is the highest level of Union Crawler and it cannot be upgraded further.'
)

const CONTRIBUTE_LABEL = {
  fontSize: tokens.fontSize.chip,
  lineHeight: 1 / 0.75,
  color: tokens.themed.ink
} satisfies CSSProperties
const CONTRIBUTE_LABEL_CAPS = capsLabel({ tracking: 'snug' })

const SMALL = { fontSize: tokens.fontSize.chip, lineHeight: 1 / 0.75 } satisfies CSSProperties

export function UpgradeDialog({ crawler, store, txn, onClose }: EconomyDialogProps) {
  const storeState = store()
  const { saving, press } = useScrapTurn(crawler.id)
  const tl = crawler.techLevel
  const upgradePool = crawler.upgradePool ?? 0
  const quote = crawlerUpgradeQuote(tl, upgradePool)
  const upkeepAfter = quote ? crawlerUpkeepCost(quote.toTl, crawler.type) : 0
  const pool = crawler.scrapPool ?? {}
  const contributable = poolAvailableAtOrAbove(pool, tl)
  const [chosen, setContribution] = useState(1)
  // Never past what the pool holds: with no Scrap it reads 0 (UX audit 51).
  const contribution = Math.min(chosen, contributable)

  /** Voluntary acceleration (p.218): move pool scrap into the Upgrade Pool. */
  function handleContribute() {
    press(async () => {
      const fresh = freshEntity(storeState, 'crawler', crawler)
      const result = contributeToUpgradePool(fresh.scrapPool ?? {}, fresh.techLevel, contribution)
      if (!result) return
      const upgradePool = (fresh.upgradePool ?? 0) + contribution
      await storeState.update('crawler', crawler.id, { scrapPool: result.pool, upgradePool }, txn)
    })
  }

  /** Consume the pool, bump the Tech Level, repair damaged Bays (p.219). */
  function handleUpgrade() {
    press(async () => {
      const patch = upgradePatch(freshEntity(storeState, 'crawler', crawler))
      if (patch === null) return
      await storeState.update('crawler', crawler.id, patch, txn)
      onClose()
    })
  }

  return (
    <ModalShell
      tone="crawler"
      open
      onOpenChange={next => {
        if (!next) onClose()
      }}
      title={buildSheetCopy('upgradeCrawler')}
      width="narrow"
    >
      <div style={BODY}>
        {quote ? (
          <Stack gap={12}>
            <p>
              {buildSheetCopy('upgradingConsumes', { from: quote.fromTl, to: quote.toTl })}{' '}
              <strong>{quote.cost}</strong> {buildSheetCopy('fromTheUpgradePoolCurrently')}{' '}
              <strong>{upgradePool}</strong>
              {buildSheetCopy('upkeepRises', { upkeep: upkeepAfter, to: quote.toTl })}{' '}
              {BAYS_REPAIRED}
            </p>
            {!quote.affordable && (
              <FieldError>
                {buildSheetCopy('theUpgradePoolIsShort', { value: quote.cost - upgradePool })}
              </FieldError>
            )}
            <Cluster gap={8}>
              <span className={CONTRIBUTE_LABEL_CAPS} style={CONTRIBUTE_LABEL}>
                {buildSheetCopy('contributeScrapTech', { tl })}
              </span>
              <Stat
                size="mini"
                label={buildSheetCopy('scrap')}
                value={contribution}
                min={0}
                max={contributable}
                mode="edit"
                stepperLabel="contribution"
                onChange={setContribution}
              />
              <Button
                size="compact"
                variant="default"
                disabled={saving || contribution === 0}
                title={buildSheetCopy('moveScrapTechOrHigher', { contribution, tl })}
                onClick={handleContribute}
              >
                {buildSheetCopy('addToUpgradePool')}
              </Button>
            </Cluster>
            <p style={SMALL}>{buildSheetCopy('poolHoldsScrapAtTech', { contributable, tl })}</p>
          </Stack>
        ) : (
          <p>{HIGHEST_TECH_LEVEL}</p>
        )}
        <DialogActions>
          <Button variant="ghost" size="compact" onClick={onClose}>
            {buildSheetCopy('cancel')}
          </Button>
          <Button
            variant="primary"
            size="compact"
            onClick={handleUpgrade}
            disabled={saving || !quote?.affordable}
          >
            {quote
              ? buildSheetCopy('upgradeToTech', { toTl: quote.toTl })
              : buildSheetCopy('upgrade')}
          </Button>
        </DialogActions>
      </div>
    </ModalShell>
  )
}
