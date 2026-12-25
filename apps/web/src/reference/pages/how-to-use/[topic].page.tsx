/** `/how-to-use/<topic>`: one topic, with the others beside it (`messages/how-to.ts`). */

import type { HowToTopic } from 'kithtown/core/how-to'
import { howToArticleHtml, howToHref, howToNavHtml } from 'kithtown/core/how-to'
import { space } from '../../../design/tokens'
import { SITE_URL } from '../../../lib/constants'
import { pageTitle } from '../../../lib/pageTitle'
import { HOW_TO, HOW_TO_TITLE } from '../../../messages/how-to'
import { DocPage } from '../../DocPage'
import type { PageModule, PageResult, RouteContext } from '../../types'

type Params = { topic: string }
type Props = { topic: HowToTopic }

function page({ props: { topic } }: RouteContext<Params, Props>): PageResult {
  const article = { __html: howToArticleHtml(HOW_TO, topic.slug) }
  const topics = { __html: howToNavHtml(HOW_TO, topic.slug) }
  return {
    meta: {
      title: pageTitle(topic.title),
      description: topic.summary,
      breadcrumbs: [
        { name: HOW_TO_TITLE, url: `${SITE_URL}${HOW_TO.href}` },
        { name: topic.title, url: `${SITE_URL}${howToHref(HOW_TO, topic.slug)}` }
      ]
    },
    children: (
      <DocPage
        title={topic.title}
        measure="full"
        gap={space[24]}
        sidebar={
          // biome-ignore lint/security/noDangerouslySetInnerHtml: as below
          <div className="su-how-to-topics" dangerouslySetInnerHTML={topics} />
        }
      >
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: the kit's markup of this repo's own words, escaped there */}
        <div className="su-how-to" dangerouslySetInnerHTML={article} />
      </DocPage>
    )
  }
}

export const howToTopicPage: PageModule<Params, Props> = {
  pattern: '/how-to-use/[topic]',
  getStaticPaths: () =>
    HOW_TO.topics.map(topic => ({ params: { topic: topic.slug }, props: { topic } })),
  page
}
