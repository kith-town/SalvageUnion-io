/**
 * The structured data each kind of page serves, parsed back out of its
 * document: a block that does not parse, or names no schema.org type, is read
 * by no search engine and fails nothing else.
 */

import { describe, expect, it } from 'bun:test'
import { SITE_URL } from '../../../src/lib/constants'
import { shells } from './pages'

type Block = Record<string, unknown>

const LD = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g

function blocks(html: string): Block[] {
  return [...html.matchAll(LD)].map(match => JSON.parse(match[1] ?? '') as Block)
}

const first = (pattern: string): string =>
  shells.find(shell => shell.module.pattern === pattern)?.pages[0]?.render() ?? ''

describe('structured data', () => {
  it.each(shells.map(shell => shell.module.pattern))('parses on the first %s page', pattern => {
    for (const block of blocks(first(pattern))) {
      expect(block['@context']).toBe('https://schema.org')
      expect(typeof block['@type']).toBe('string')
    }
  })

  it('names the site and where its search answers, on the home page', () => {
    const [site] = blocks(first('/'))
    expect(site).toMatchObject({
      '@type': 'WebSite',
      name: 'SalvageUnion.io',
      url: `${SITE_URL}/`,
      potentialAction: {
        '@type': 'SearchAction',
        target: {
          '@type': 'EntryPoint',
          urlTemplate: `${SITE_URL}/search/?q={search_term_string}`
        },
        'query-input': 'required name=search_term_string'
      }
    })
  })

  it('gives an entity page its trail as a BreadcrumbList of absolute, numbered items', () => {
    const trail = blocks(first('/[schemaId]/[itemId]')).find(
      block => block['@type'] === 'BreadcrumbList'
    )
    const items = (trail?.itemListElement ?? []) as {
      position: number
      name: string
      item: string
    }[]
    expect(items.length).toBeGreaterThan(1)
    items.forEach((item, index) => {
      expect(item.position).toBe(index + 1)
      expect(item.name).not.toBe('')
      expect(item.item.startsWith(`${SITE_URL}/`)).toBe(true)
    })
  })
})
