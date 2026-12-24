import type { CSSProperties } from 'react'
import { Fragment } from 'react'
import type { RefCrawler, RefMetaCrawlerTechLevel, RefSystem } from 'salvageunion-reference'
import { crawlerMaxSPParts } from 'salvageunion-reference/rules'
import { FieldError } from '../../components/app'
import { Callout, Mention, ReferenceEntityCard, tokens } from '../../components/index'
import { resolveCrawlerTypeAbilities } from '../../lib/crawlerRefs'
import type { CrawlerWizardFormState } from '../../lib/wizard/crawlerFormState'
import { toScrapPoolPatch } from '../../lib/wizard/crawlerFormState'
import { crawlerCopy } from '../../messages/build-crawler'
import { modelOf, weaponColumns } from '../wizard/pickColumns'
import { ReviewLedger } from '../wizard/ReviewLedger'
import { ReviewGroup } from '../wizard/ReviewRecap'

const WEAPON_COLUMNS = weaponColumns<RefSystem>()

/** The Augmented reminder's body copy. */
const REMINDER = { display: 'block', fontFamily: tokens.font.body } satisfies CSSProperties

type CrawlerReviewStepProps = {
  form: CrawlerWizardFormState
  /** Resolved tech-level entity for the form's chosen level. */
  techLevel: RefMetaCrawlerTechLevel | undefined
  /** The chosen crawler type, resolved. */
  selectedType: RefCrawler | undefined
  /** Chosen systems resolved from the form's system ids. */
  systems: RefSystem[]
  submitError: string | null
  /** Back to the step a group was filled in on. */
  onEdit: (step: 'type' | 'weapons' | 'crew') => void
}

/**
 * Review (Union Crawler pp.212–213): its name and crew leads, then its type
 * and the figures it starts with, in rows, each group with the Edit back to
 * its step; the weapons as a Ledger; and the type as its card beside them.
 * The Augmented type re-surfaces its +1 Training Point reminder: TEXT ONLY,
 * never a cross-pilot write (ADR-007).
 */
export function CrawlerReviewStep({
  form,
  techLevel,
  selectedType,
  systems,
  submitError,
  onEdit
}: CrawlerReviewStepProps) {
  const scrap = Object.entries(toScrapPoolPatch(form.scrapPool))
    .map(([bucket, qty]) => `${crawlerCopy('t', { slice: bucket.slice(2) })}: ${qty}`)
    .join(', ')

  const sp = techLevel
    ? crawlerMaxSPParts({
        techLevel: techLevel.techLevel,
        type: form.type ?? undefined
      })
    : undefined

  const crewNames = Object.values(form.crew)
    .map(entry => entry.name?.trim())
    .filter((name): name is string => !!name && name.length > 0)

  const isAugmented = selectedType?.name === 'Augmented'
  const abilities = resolveCrawlerTypeAbilities(form.type ?? undefined)

  return (
    <div className="su-wiz-compare-layout su-wiz-compare-layout--wide">
      <div className="su-wiz-compare-main">
        <ReviewGroup
          title={crawlerCopy('nameCrew')}
          onEdit={() => onEdit('crew')}
          rows={[
            { label: crawlerCopy('name'), value: form.name.trim(), required: true },
            {
              label: crawlerCopy('crew'),
              value: crewNames.join(', ') || crawlerCopy('unnamedFillInDuringPlay')
            },
            { label: crawlerCopy('scrapPool'), value: scrap }
          ]}
        />
        <ReviewGroup
          title={crawlerCopy('crawlerType')}
          onEdit={() => onEdit('type')}
          rows={[
            { label: crawlerCopy('type'), value: selectedType?.name, required: true },
            {
              label: crawlerCopy('ability'),
              value:
                abilities.length === 0
                  ? null
                  : abilities.map((ability, index) => (
                      <Fragment key={ability.id}>
                        {index > 0 && ', '}
                        <Mention entityRef={modelOf(ability).ref} goes>
                          {ability.name}
                        </Mention>
                      </Fragment>
                    ))
            },
            { label: crawlerCopy('techLevel'), value: techLevel?.techLevel, required: true },
            {
              label: crawlerCopy('structure'),
              value:
                sp &&
                crawlerCopy(sp.typeBonus > 0 ? 'fullWithBonus' : 'full', {
                  total: sp.total,
                  base: sp.base,
                  typeBonus: sp.typeBonus
                }),
              required: true
            },
            { label: crawlerCopy('bays'), value: crawlerCopy('fullBaseSetAllIntact') }
          ]}
        />
        {submitError && <FieldError>{submitError}</FieldError>}
        <ReviewLedger
          title={crawlerCopy('weapons')}
          entities={systems}
          columns={WEAPON_COLUMNS}
          empty={crawlerCopy('noWeaponsMounted')}
          onEdit={() => onEdit('weapons')}
        />
        {isAugmented && (
          <Callout tone="crawler">
            <span style={REMINDER}>
              {crawlerCopy('everyPilotGains')} <strong>{crawlerCopy('n1TrainingPoint')}</strong>{' '}
              {crawlerCopy('augmentOnlyApplyItYourself')}
            </span>
          </Callout>
        )}
      </div>

      <div className="su-wiz-compare-detail">
        {selectedType && (
          <ReferenceEntityCard data={selectedType} size="compact" hide={{ choices: true }} />
        )}
      </div>
    </div>
  )
}
