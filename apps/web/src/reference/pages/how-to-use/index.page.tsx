/** `/how-to-use`: every topic of the section, by who it is for (`messages/how-to.ts`). */

import { howToIndexHtml } from 'kithtown/core/how-to'
import { space } from '../../../design/tokens'
import { pageTitle } from '../../../lib/pageTitle'
import { HOW_TO, HOW_TO_DESCRIPTION, HOW_TO_TITLE } from '../../../messages/how-to'
import { DocPage } from '../../DocPage'
import type { PageModule, PageResult } from '../../types'

function page(): PageResult {
  return {
    meta: { title: pageTitle(HOW_TO_TITLE), description: HOW_TO_DESCRIPTION },
    children: (
      <DocPage title={HOW_TO_TITLE} measure="full" gap={space[24]}>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: the kit's markup of this repo's own words, escaped there */}
        <div className="su-how-to" dangerouslySetInnerHTML={{ __html: howToIndexHtml(HOW_TO) }} />
      </DocPage>
    )
  }
}

export const howToPage: PageModule = { pattern: '/how-to-use', page }
