/**
 * `/[schemaId]/[itemId]/pattern/[patternId]` — a pattern's own page: a
 * chassis's mech pattern or a Bio-Titan's variant.
 *
 * `schemaId` is the host's schema, so the route sits inside the existing
 * `/<schema>/<item>/` tree and its breadcrumbs resolve like every
 * other page's.
 */

import type {
  EnhancedSchemaMetadata,
  RefChassis,
  RefEntity,
  RefObjectAnyPattern
} from 'salvageunion-reference'
import { isBioTitanPattern, toEntityModel } from 'salvageunion-reference'
import { isLegalStartingPatternOf, resolveEntityPageMeta } from '../../../../../components/index'
import { patternBuildLinkFor } from '../../../../../lib/buildLink'
import { bandFillFor, chapterForSchema } from '../../../../../lib/chapters'
import { componentEmbedFor } from '../../../../../lib/componentEmbed'
import { entityTitle, SITE_URL } from '../../../../../lib/constants'
import { itemHref, patternHref, schemaHref } from '../../../../../lib/entityHref'
import {
  entityPageHead,
  metaDescriptionOf,
  previewDescriptionFor
} from '../../../../../lib/entityPageHead'
import { getReferenceEntityData } from '../../../../../lib/gameData'
import { dataModifiedFor } from '../../../../../lib/gitDataDates'
import { ogCardFor, ogImagePath, ogMetaFor } from '../../../../../lib/ogCard'
import { pageTitle } from '../../../../../lib/pageTitle'
import { patternStaticSummary } from '../../../../../lib/patternSummary'
import { getPatternStaticPaths } from '../../../../../lib/staticPaths'
import { pagesCopy } from '../../../../../messages/reference-pages'
import { EntityPageFrame } from '../../../../EntityPageFrame'
import { EntityView } from '../../../../EntityView'
import { PatternLoadout } from '../../../../PatternLoadout'
import type { PageModule, PageResult, RouteContext } from '../../../../types'

type Params = { schemaId: string; itemId: string; patternId: string }

type Props = {
  host: RefEntity
  schema: EnhancedSchemaMetadata
  pattern: RefObjectAnyPattern
  hostName: string
  patternName: string
}

function page({ params, props }: RouteContext<Params, Props>): PageResult {
  const { host, schema, pattern, hostName, patternName } = props
  const { schemaId, itemId, patternId } = params

  const canonicalUrl = `${SITE_URL}${patternHref(schemaId, itemId, patternId)}`
  const hostUrl = `${SITE_URL}${itemHref(schemaId, itemId)}`
  const pluralName = schema.displayNamePlural || schema.displayName || 'Items'

  const displayData = getReferenceEntityData(host)
  const summary = patternStaticSummary(host, pattern)
  const chapter = chapterForSchema(schemaId)
  const pageMeta = resolveEntityPageMeta(host, pattern)

  // The PATTERN's own prose (`summary.description`), not the leading host
  // prose — otherwise every pattern of a host ships the same meta description
  // as the host page and as each other.
  const firstParagraph = summary.description
  const metaDescription = metaDescriptionOf(
    firstParagraph || pagesCopy('patternMeta', { patternName, hostName })
  )

  return {
    meta: entityPageHead({
      title: entityTitle(patternName, `${hostName} Pattern`),
      name: summary.name,
      description: metaDescription,
      canonical: canonicalUrl,
      dateModified: dataModifiedFor(schemaId),
      cardImage: `${SITE_URL}${ogImagePath(schemaId, itemId, patternId)}`,
      keywords: ['Pattern', hostName, patternName],
      parentPage: { type: 'ItemPage', name: pageTitle(hostName), url: hostUrl },
      source: summary.source,
      assetUrl: displayData?.assetUrl,
      // The preview's words and colour come from the card its image is
      // screenshotted from.
      og: ogMetaFor(ogCardFor(schemaId, itemId, host, pattern, patternId)),
      // A shared link says what the pattern is: its own summary.
      previewDescription: previewDescriptionFor({
        kind: `${hostName} Pattern`,
        stats: [],
        traits: [],
        summary: firstParagraph || undefined
      }),
      componentEmbed: componentEmbedFor(host, pattern),
      crumbs: [
        { name: pluralName, url: `${SITE_URL}${schemaHref(schemaId)}` },
        { name: hostName, url: hostUrl }
      ],
      crumb: patternName
    }),
    foot: { printings: pageMeta.printings },
    children: (
      <EntityPageFrame
        title={`“${patternName}”`}
        tone={chapter.tone}
        // A bio-chassis's pattern wears its chassis's green band.
        fill={bandFillFor(schemaId, host)}
        meta={pageMeta}
        parent={{
          label: pagesCopy('patternOf'),
          entityRef: toEntityModel(host).ref,
          href: itemHref(schemaId, itemId)
        }}
        legalStartingPattern={isLegalStartingPatternOf(pattern)}
        build={patternBuildLinkFor(schemaId, host, pattern)}
      >
        {/* The pattern renders through the same Entity unit as every other page —
            the interactive island card (in its pattern view) plus the static
            SEO / no-JS sub-content. */}
        {/* A mech pattern opens on its loadout at a glance, with its totals. */}
        {schemaId === 'chassis' && !isBioTitanPattern(pattern) && (
          <PatternLoadout chassis={host as RefChassis} pattern={pattern} />
        )}
        <EntityView item={host} schemaId={schemaId} pattern={pattern} />
      </EntityPageFrame>
    )
  }
}

export const patternPage: PageModule<Params, Props> = {
  pattern: '/[schemaId]/[itemId]/pattern/[patternId]',
  getStaticPaths: getPatternStaticPaths,
  page
}
