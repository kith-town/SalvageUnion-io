/**
 * `/api` — the Dataset API reference: v1 and its stability promise (ADR-056).
 *
 * Pure static prose plus one table driven by the reference dataset. The code
 * samples live in template literals rather than as JSX text: JSX collapses
 * newlines and strips per-line indentation, which would silently reflow every
 * `<pre>` block.
 */

import type { CSSProperties } from 'react'
import { getEntitySlug } from 'salvageunion-reference'
import { Chips, capsLabel, InlineRef, Slab, SlabSection, Stack } from '../../components/index'
import {
  borderWidth,
  color,
  font,
  fontSize,
  radius,
  space,
  themed,
  weight
} from '../../design/tokens'
import { apiSampleChassis } from '../../lib/apiSample'
import { API_V1_PATH } from '../../lib/apiV1Paths'
import { cn } from '../../lib/cn'
import { SITE_URL, WEBSITE } from '../../lib/constants'
import {
  ASIDE,
  BOLD,
  BREAKABLE_BOLD,
  ITALIC,
  inlineCode,
  PROSE,
  PROSE_12
} from '../../lib/docPageStyles'
import { itemHref, schemaHref } from '../../lib/entityHref'
import { getEntitySchemas } from '../../lib/gameData'
import { pageTitle } from '../../lib/pageTitle'
import { pagesCopy } from '../../messages/reference-pages'
import { DocPage } from '../DocPage'
import { DocPanel } from '../DocPanel'
import { apiV1Manifest } from '../endpoints/apiV1'
import type { PageModule, PageResult } from '../types'

const TITLE = pageTitle(pagesCopy('datasetApi'))
const DESCRIPTION = pagesCopy('apiDescription')

/** The v1 tree, absolute: every endpoint below sits under it. */
const BASE = `${SITE_URL}${API_V1_PATH}`

const CODE = inlineCode()
const CODE_ON_GROUND = inlineCode(true)

/** An endpoint's method, its one stamp beside its name, as an action's type is. */
const GET = <Chips chips={{ durations: ['GET'], facts: [], tags: [] }} size="mini" />

/** A `<pre>` code sample; the padding is per sample. */
const CODE_SAMPLE = {
  backgroundColor: themed.wkBg,
  borderRadius: radius.card,
  fontSize: fontSize.chip,
  lineHeight: 1.625,
  overflowX: 'auto'
} satisfies CSSProperties

// — The schema table. Its narrow-screen column drop is `.su-api__wide-cell`. —
const TABLE = {
  fontSize: fontSize.body,
  lineHeight: 'calc(1.25 / 0.875)',
  width: '100%'
} satisfies CSSProperties

const TABLE_HEAD = {
  backgroundColor: themed.stamp,
  borderColor: themed.wkFaint,
  borderStyle: 'solid',
  borderWidth: `0 0 ${borderWidth.pill}`,
  color: color.paper
} satisfies CSSProperties

const TABLE_ROW = {
  borderColor: themed.wkFaint,
  borderStyle: 'solid',
  borderWidth: `0 0 ${borderWidth.hairline}`
} satisfies CSSProperties

const TD = { paddingBlock: space[8], paddingInline: space[16] } satisfies CSSProperties

const TH = {
  ...TD,
  fontSize: fontSize.chip,
  lineHeight: 'calc(1 / 0.75)',
  textAlign: 'left'
} satisfies CSSProperties
const TH_CAPS = capsLabel()

const TH_END = { ...TH, textAlign: 'right' } satisfies CSSProperties

const TD_NAME = { ...TD, fontWeight: weight.medium } satisfies CSSProperties

const TD_DESCRIPTION = { ...TD, color: themed.wkMuted } satisfies CSSProperties

const TD_COUNT = { ...TD, fontFamily: font.body, textAlign: 'right' } satisfies CSSProperties

const SCHEMA_ID = {
  fontFamily: font.body,
  fontSize: fontSize.chip,
  fontWeight: weight.bold,
  lineHeight: 'calc(1 / 0.75)'
} satisfies CSSProperties

/**
 * A code sample. Focusable because it scrolls: at phone width the longer
 * samples overflow sideways, and a scroll region the keyboard cannot reach
 * cannot be read without a pointer (WCAG 2.1.1 — axe's
 * `scrollable-region-focusable`, found by the first phone scan).
 */
function CodeSample({ children, roomy = false }: { children: string; roomy?: boolean }) {
  return (
    <pre
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls must be reachable by keyboard (WCAG 2.1.1)
      tabIndex={0}
      style={{ ...CODE_SAMPLE, padding: roomy ? space[16] : space[12] }}
    >
      <code>{children}</code>
    </pre>
  )
}

/**
 * Every sample on this page is DERIVED from a real record at build time.
 *
 * Hand-written samples are prose, and prose is not typechecked: a sample can
 * name an entity the dataset lacks (a 404), show a UUID as a slug, or document
 * fields a chassis does not have. This is the page whose readers copy-paste
 * most directly into their own code, so it never hand-writes one.
 *
 * The generator already holds the dataset in memory when it renders this page —
 * the same trick `llms.txt` uses for its category list. Deriving costs nothing
 * and the samples cannot drift from the data again.
 */

/**
 * Built inside `page()`, never at module scope.
 *
 * the `noModuleScopeReferenceCall` Biome plugin forbids a module-scope `SalvageUnionReference` call:
 * it would execute at import time, before the build's `preload()` bootstrap,
 * and throw "Schema not loaded". `page()` runs after that bootstrap.
 */
function buildSamples() {
  const entity = apiSampleChassis()
  const slug = getEntitySlug(entity)
  const name = entity.name

  /**
   * A readable excerpt of a real record: identity fields plus the first few
   * scalars, then an ellipsis. Long prose (`content`) and nested arrays are
   * skipped — the point is the SHAPE and the real field names, not a full dump.
   */
  const json = (indent: string): string => {
    const record = entity as unknown as Record<string, unknown>
    const scalars = Object.entries(record)
      .filter(([key, value]) => {
        if (key === 'schemaName') return false
        return typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string'
      })
      .slice(0, 6)
    const lines = scalars.map(
      ([key, value]) => `${indent}  ${JSON.stringify(key)}: ${JSON.stringify(value)},`
    )
    return `${lines.join('\n')}\n${indent}  ...`
  }

  return {
    slug,
    name,
    schemaArray: `[\n  {\n${json('  ')}\n  },\n  ...\n]`,
    entity: `{\n${json('')}\n}`,
    fetch: `const response = await fetch('${BASE}/chassis.json')
const chassis = await response.json()
console.log(chassis[0].name) // ${JSON.stringify(name)}`,
    manifest: manifestSample()
  }
}

/** The manifest's head and its first schema, as the build emits them. */
function manifestSample(): string {
  const { schemas, licence: _licence, stability: _stability, ...head } = apiV1Manifest()
  const first = JSON.stringify(schemas[0], null, 2).replace(/\n/g, '\n    ')
  const lines = Object.entries(head).map(
    ([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`
  )
  return `{\n${lines.join('\n')}\n  ...\n  "schemas": [\n    ${first},\n    ...\n  ]\n}`
}

const JSON_SCHEMA_SAMPLE = `{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "array",
  "items": {
    "type": "object",
    "properties": {
      "id": { "type": "string" },
      "name": { "type": "string" },
      ...
    }
  }
}`

const CORS_HEADERS_SAMPLE = `Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET
Content-Type: application/json`

function page(): PageResult {
  const schemas = getEntitySchemas()
  const samples = buildSamples()

  return {
    meta: {
      title: TITLE,
      description: DESCRIPTION,
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'TechArticle',
        name: pagesCopy('datasetApiV1'),
        description: pagesCopy('documentationForThePublicJson'),
        url: `${SITE_URL}/api/`,
        isPartOf: WEBSITE
      }
    },
    children: (
      <DocPage title={pagesCopy('datasetApi')} measure="64rem" gap={space[32]}>
        {/* Overview */}
        <SlabSection as="h2" title={pagesCopy('overview')} bodyStyle={PROSE_12} page>
          <p>{pagesCopy('allGameDataOnSalvageunion')}</p>
          <p>
            {pagesCopy('corsIsFullyOpen')}
            <code style={CODE}>{pagesCopy('accessControlAllowOrigin')}</code>
            {pagesCopy('soYouCanFetchFrom')}
          </p>
          <p>
            {pagesCopy('everyEndpointSitsUnder')} <code style={CODE}>{`${API_V1_PATH}/`}</code>.{' '}
            {pagesCopy('startAtTheManifest')} <code style={CODE}>{`${BASE}/index.json`}</code>
          </p>
          <p style={ASIDE}>
            <strong>{pagesCopy('tip')}</strong> {pagesCopy('everyPageOnThisSite')}{' '}
            <code style={CODE_ON_GROUND}>{schemaHref('chassis')}</code>{' '}
            {pagesCopy('rendersTheHtmlIndexAnd')}{' '}
            <code style={CODE_ON_GROUND}>{`${API_V1_PATH}/chassis.json`}</code>{' '}
            {pagesCopy('servesTheRawArray')}{' '}
            <code style={CODE_ON_GROUND}>{itemHref('chassis', samples.slug)}</code>{' '}
            {pagesCopy('isThePageAnd')}{' '}
            <code style={CODE_ON_GROUND}>{`${API_V1_PATH}/chassis/${samples.slug}.json`}</code>{' '}
            {pagesCopy('itsData')}
          </p>
        </SlabSection>

        {/* Versions */}
        <SlabSection as="h2" title={pagesCopy('versionsAndStability')} bodyStyle={PROSE_12} page>
          <p>{pagesCopy('thisIsVersion1')}</p>
          <p>{pagesCopy('aBreakingChangeShips')}</p>
          <p>{pagesCopy('theManifestGivesEachSchema')}</p>
          <p style={ASIDE}>
            {pagesCopy('theOlderUnversionedUrls', {
              data: '/schema/chassis.json',
              item: `/schema/chassis/item/${samples.slug}.json`
            })}
          </p>
        </SlabSection>

        {/* Endpoints */}
        <Stack as="section" gap={24}>
          <Slab as="h2" label={pagesCopy('endpoints')} />

          <DocPanel title={pagesCopy('theManifest')} chips={GET}>
            <p style={BREAKABLE_BOLD}>
              <code>{`${API_V1_PATH}/index.json`}</code>
            </p>
            <p>{pagesCopy('listsEverySchema')}</p>
            <p>
              <strong>{pagesCopy('example')}</strong>{' '}
              <InlineRef
                href={`${BASE}/index.json`}
                target="_blank"
                rel="noopener noreferrer"
                style={BREAKABLE_BOLD}
              >
                {`${BASE}/index.json`}
              </InlineRef>
            </p>
            <CodeSample>{samples.manifest}</CodeSample>
          </DocPanel>

          <DocPanel title={pagesCopy('everyEntityOfASchema')} chips={GET}>
            <p style={BREAKABLE_BOLD}>
              <code>
                {`${API_V1_PATH}/`}
                <span style={ITALIC}>{'{schemaId}'}</span>.json
              </code>
            </p>
            <p>{pagesCopy('returnsTheFullDataArray')}</p>
            <p>
              <strong>{pagesCopy('example')}</strong>{' '}
              <InlineRef
                href={`${BASE}/chassis.json`}
                target="_blank"
                rel="noopener noreferrer"
                style={BREAKABLE_BOLD}
              >
                {`${BASE}/chassis.json`}
              </InlineRef>
            </p>
            <CodeSample>{samples.schemaArray}</CodeSample>
          </DocPanel>
          <DocPanel title={pagesCopy('aSchemasJsonSchema')} chips={GET}>
            <p style={BREAKABLE_BOLD}>
              <code>
                {`${API_V1_PATH}/`}
                <span style={ITALIC}>{'{schemaId}'}</span>.schema.json
              </code>
            </p>
            <p>{pagesCopy('returnsTheJsonSchemaDefinition')}</p>
            <p>
              <strong>{pagesCopy('example')}</strong>{' '}
              <InlineRef
                href={`${BASE}/chassis.schema.json`}
                target="_blank"
                rel="noopener noreferrer"
                style={BREAKABLE_BOLD}
              >
                {`${BASE}/chassis.schema.json`}
              </InlineRef>
            </p>
            <CodeSample>{JSON_SCHEMA_SAMPLE}</CodeSample>
          </DocPanel>
          <DocPanel title={pagesCopy('oneEntity')} chips={GET}>
            <p style={BREAKABLE_BOLD}>
              <code>
                {`${API_V1_PATH}/`}
                <span style={ITALIC}>{'{schemaId}'}</span>/<span style={ITALIC}>{'{slug}'}</span>
                .json
              </code>
            </p>
            <p>
              {pagesCopy('returnsASingleEntityBy')} <code style={CODE}>{samples.name}</code>{' '}
              {pagesCopy('becomes')} <code style={CODE}>{samples.slug}</code>
              {pagesCopy('slugsMatchThePageUrls')}
            </p>
            <p>
              <strong>{pagesCopy('example')}</strong>{' '}
              <InlineRef
                href={`${BASE}/chassis/${samples.slug}.json`}
                target="_blank"
                rel="noopener noreferrer"
                style={BREAKABLE_BOLD}
              >
                {`${BASE}/chassis/${samples.slug}.json`}
              </InlineRef>
            </p>
            <CodeSample>{samples.entity}</CodeSample>
          </DocPanel>
        </Stack>

        {/* Usage example */}
        <DocPanel title={pagesCopy('usageExample')}>
          <p>{pagesCopy('fetchAllChassisDataIn')}</p>
          <CodeSample roomy>{samples.fetch}</CodeSample>
        </DocPanel>

        {/* Available schemas */}
        <Stack as="section" gap={16}>
          <Slab as="h2" label={pagesCopy('availableSchemas')} />
          <p style={PROSE}>{pagesCopy('theFollowingSchemaIdsAre')}</p>
          <p style={PROSE}>
            {pagesCopy('oneMoreActions', { path: `${API_V1_PATH}/actions.json` })}
          </p>

          <DocPanel title={pagesCopy('schemaIds')} flush>
            <table style={TABLE} className="su-api__schemas">
              <thead>
                <tr className="su-print-ink" style={TABLE_HEAD}>
                  <th className={TH_CAPS} style={TH}>
                    {pagesCopy('schemaId')}
                  </th>
                  <th className={TH_CAPS} style={TH}>
                    {pagesCopy('name')}
                  </th>
                  <th className={cn('su-api__wide-cell', TH_CAPS)} style={TH}>
                    {pagesCopy('description')}
                  </th>
                  <th className={TH_CAPS} style={TH_END}>
                    {pagesCopy('items')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {schemas.map((schema, i) => (
                  <tr
                    key={schema.id}
                    style={{
                      ...TABLE_ROW,
                      backgroundColor: i % 2 === 0 ? themed.surface : themed.wkBg
                    }}
                  >
                    <td style={TD}>
                      <InlineRef href={schemaHref(schema.id)} style={SCHEMA_ID}>
                        {schema.id}
                      </InlineRef>
                    </td>
                    <td style={TD_NAME}>{schema.displayNamePlural}</td>
                    <td className="su-api__wide-cell" style={TD_DESCRIPTION}>
                      {schema.description}
                    </td>
                    <td style={TD_COUNT}>{schema.itemCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DocPanel>
        </Stack>

        {/* CORS & headers */}
        <DocPanel title={pagesCopy('corsPolicy')}>
          <p>{pagesCopy('everyEndpointIncludesHeaders', { v1: `${API_V1_PATH}/` })}</p>
          <CodeSample roomy>{CORS_HEADERS_SAMPLE}</CodeSample>
          <p>{pagesCopy('noPreflightRequestsAreRequired')}</p>
        </DocPanel>

        {/* Licensing note */}
        <SlabSection as="h2" title={pagesCopy('licensing')} bodyStyle={PROSE_12} page>
          <p>
            {pagesCopy('dataReturnedByThisApi')}{' '}
            <InlineRef
              href="https://leyline.press/pages/salvage-union-open-game-licence-1-0b"
              target="_blank"
              rel="noopener noreferrer"
              style={BOLD}
            >
              {pagesCopy('salvageUnionOpenGameLicence2')}
            </InlineRef>
            {pagesCopy('salvageUnionIsCreatedAnd')}{' '}
            <InlineRef
              href="https://leyline.press"
              target="_blank"
              rel="noopener noreferrer"
              style={BOLD}
            >
              {pagesCopy('leylinePress')}
            </InlineRef>
            .
          </p>
          <p>
            {pagesCopy('theLicenceCoversGameText')} <strong>{pagesCopy('not')}</strong>{' '}
            {pagesCopy('coveredThoseImagesAreUsed')}
          </p>
        </SlabSection>
      </DocPage>
    )
  }
}

export const apiPage: PageModule = {
  pattern: '/api',
  page
}
