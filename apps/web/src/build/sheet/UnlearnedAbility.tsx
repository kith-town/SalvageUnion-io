/**
 * UnlearnedAbility — an ability of a pilot's tree they have not taken (R48): an
 * outlined row with no fill, its tier, its name in full ink, and "Not learned"
 * with what it costs. The words say it, so it needs no grey, and the name
 * carries them too for a reader who only hears it.
 */

import type { RefAbility } from 'salvageunion-reference'
import { toEntityModel } from 'salvageunion-reference'
import { capsLabel, cn, Mention } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'

const NAME = cn('su-unlearned__name', capsLabel({ weight: 'inherit' }))

export function UnlearnedAbility({ ability }: { ability: RefAbility }) {
  const { title, tier, ref, cost } = toEntityModel(ability)
  const words = cost ? buildSheetCopy('notLearnedCost', { cost }) : buildSheetCopy('notLearned')
  return (
    <div className="su-unlearned">
      {tier && <b className="su-unlearned__tier">{tier}</b>}
      <span className={NAME}>
        <Mention entityRef={ref} goes>
          {title}
          <span className="su-sr-only">, {words}</span>
        </Mention>
      </span>
      <span className="su-unlearned__note" aria-hidden="true">
        {words}
      </span>
    </div>
  )
}
