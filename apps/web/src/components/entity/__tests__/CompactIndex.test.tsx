/**
 * A CompactIndex carries its value cells beside the name on the band, and the
 * entity's lore line while browsing (`lead`): under the band, clamped to
 * three lines, the full text in its tooltip.
 */
import { describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { readPackageStylesheet } from '../../../styles/__tests__/packageStylesheet'
import { Entity } from '../Entity'

const need = <T,>(value: T | undefined, label: string): T => {
  if (value === undefined) throw new Error(`fixture missing: ${label}`)
  return value
}
const mule = () => need(SalvageUnionReference.Chassis.getByName('Mule'), 'mule')
const muleLead = () => need(toEntityModel(mule()).lead, 'mule lead')

const chipsOf = (container: HTMLElement) => {
  const chips = container.querySelector('.su-entity-index__band > .su-entity-index__chips')
  if (!(chips instanceof HTMLElement)) throw new Error('no chips')
  return chips
}

const cellsOf = (container: HTMLElement) => {
  const cells = container.querySelector('.su-entity-index__cells')
  if (!(cells instanceof HTMLElement)) throw new Error('no cells')
  return cells
}

describe('CompactIndex lead', () => {
  test('renders the lore line under the band, the value cells beside the name', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} lead />)
    const cells = cellsOf(container)
    expect(cells.childElementCount).toBe(1)
    expect(cells.firstElementChild?.tagName).toBe('P')
    expect(cells.firstElementChild?.textContent).toBe(muleLead())
    expect(chipsOf(container).querySelectorAll('.su-stat-cell').length).toBeGreaterThan(1)
  })

  // happy-dom drops `-webkit-box` and `-webkit-line-clamp` from a parsed
  // style, so the clamp is read from the markup React emits.
  test('clamps it to three lines, the full text in the tooltip', () => {
    const html = renderToStaticMarkup(<Entity size="compact" layout="index" entity={mule()} lead />)
    const style = html.match(/<p [^>]*style="([^"]*)"[^>]*title="/)?.[1]
    expect(style).toContain('display:-webkit-box')
    expect(style).toContain('-webkit-box-orient:vertical')
    expect(style).toContain('-webkit-line-clamp:3')
    expect(style).toContain('overflow:hidden')

    const { container } = render(<Entity size="compact" layout="index" entity={mule()} lead />)
    expect(cellsOf(container).querySelector('p')?.title).toBe(muleLead())
  })

  test('an index tile never Peeks: it links through to the entry', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} lead />)
    expect(container.querySelector('[data-peek]')).toBeNull()
  })

  test('without `lead`, the tile carries no lore line', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} />)
    expect(container.querySelector('.su-entity-index__cells p')).toBeNull()
    expect(container.textContent).not.toContain(muleLead())
  })
})

describe('CompactIndex cells', () => {
  test("a hybrid's requirements wrap in the tile rather than being clipped", () => {
    const cyborg = need(SalvageUnionReference.Classes.getByName('Cyborg'), 'cyborg')
    const { container } = render(<Entity size="compact" layout="index" entity={cyborg} lead />)
    const req = [...chipsOf(container).querySelectorAll('.su-stat-cell')].find(
      cell => cell.firstElementChild?.textContent === 'REQ'
    )
    expect(req?.classList.contains('su-stat-cell--wrap')).toBe(true)
  })
})

describe('CompactIndex art', () => {
  test('an entity with art opens on its art, then the band', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} />)
    const frame = container.querySelector('.su-entity-index__frame')
    expect(frame?.firstElementChild?.classList).toContain('su-entity-index__art')
    expect(container.querySelector('.su-entity-index__art img')).not.toBeNull()
    expect(container.querySelector('.su-entity-index--bare')).toBeNull()
  })

  test('an entity without art has no art place: the tile opens on its band', () => {
    const tl = need(SalvageUnionReference.CrawlerTechLevels.all()[2], 'crawler tech level 3')
    const vrTubes = need(SalvageUnionReference.CrawlerBays.getByName('VR Tubes'), 'vr tubes')
    for (const entity of [tl, vrTubes]) {
      const { container } = render(<Entity size="compact" layout="index" entity={entity} />)
      expect(container.querySelector('.su-entity-index__art')).toBeNull()
      const frame = container.querySelector('.su-entity-index__frame')
      expect(frame?.firstElementChild?.classList).toContain('su-entity-index__band')
      expect(container.querySelector('.su-entity-index--bare')).not.toBeNull()
    }
  })

  test('in a catalog with art, an art-less tile keeps the art place with a No illustration plate and its page (r5 E7)', () => {
    const tl = need(SalvageUnionReference.CrawlerTechLevels.all()[2], 'crawler tech level 3')
    const { container } = render(
      <Entity size="compact" layout="index" entity={tl} missingArt={0} />
    )
    const frame = container.querySelector('.su-entity-index__frame')
    expect(frame?.firstElementChild?.classList).toContain('su-entity-index__art')
    const plate = container.querySelector('.su-entity-index__art .su-no-art')
    expect(plate?.getAttribute('aria-hidden')).toBe('true')
    expect(plate?.textContent).toMatch(/^No illustration.+ · p\.\d+$/)
    // Nothing on it reads as withheld: no REDACTED bar, no blueprint behind.
    expect(plate?.textContent).not.toMatch(/redacted|removed/i)
    expect(plate?.querySelector('img')).toBeNull()
    expect(container.querySelector('.su-entity-index--bare')).toBeNull()
  })

  test('its facts are an illustrated tile’s: the plate takes the art’s place alone', () => {
    const tl = need(SalvageUnionReference.CrawlerTechLevels.all()[2], 'crawler tech level 3')
    const chips = (missingArt?: number) =>
      render(
        <Entity
          size="compact"
          layout="index"
          entity={tl}
          {...(missingArt !== undefined ? { missingArt } : {})}
        />
      ).container.querySelector('.su-entity-index__band')?.textContent
    expect(chips(0)).toBe(chips())
  })

  test('an entity with art ignores the plate', () => {
    const { container } = render(
      <Entity size="compact" layout="index" entity={mule()} missingArt={0} />
    )
    expect(container.querySelector('.su-no-art')).toBeNull()
    expect(container.querySelector('.su-entity-index__art img')).not.toBeNull()
  })

  test('measured art sits in a window carrying its ink box', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} />)
    const window = container.querySelector('.su-entity-index__art > .su-entity-index__window')
    if (!(window instanceof HTMLElement)) throw new Error('no art window')
    expect(window.querySelector('img')).not.toBeNull()
    expect(window.style.getPropertyValue('--su-art-aspect')).toBe('0.9454')
    for (const side of ['left', 'top', 'width', 'height'])
      expect(window.style.getPropertyValue(`--su-index-art-${side}`)).toMatch(/%$/)
  })

  test('the art place is a square, a 2:1 band on a phone, and the window is a box in both', () => {
    const css = readPackageStylesheet().replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).toMatch(/\.su-entity-index__art\s*\{\s*aspect-ratio: 1;/)
    expect(css).not.toMatch(/\.su-entity-index__window\s*\{\s*display: contents;/)
    const phone = css.slice(css.indexOf('.su-entity-index__window {'))
    expect(phone).toMatch(
      /@media not \(width >= 40rem\)\s*\{\s*\.su-entity-index__art\s*\{\s*aspect-ratio: 2 \/ 1;/
    )
  })
})

describe('CompactIndex chips for systems and modules', () => {
  const chips = (schema: string, name: string) => {
    const entity = need(SalvageUnionReference.getByNameIn(schema as never, name), name)
    const { container } = render(<Entity size="compact" layout="index" entity={entity as never} />)
    // A header-only CompactIndex's +MORE is hidden until a chip does not fit (C5).
    return Array.from(
      chipsOf(container).querySelectorAll(':scope > .su-chip-lane > :not([hidden])')
    ).map(chip => (chip.textContent ?? '').replace(/\s+/g, ' ').trim())
  }

  test("a system's chips are one strip in the stat order, without SV, its range spelled out (RR6-09)", () => {
    // One flat strip in reading order, beside the name and rising over it,
    // on one line wherever it fits: never split into fixed lines.
    expect(chips('systems', 'Red Laser')).toEqual(['TL1', 'Slots3', 'RNGClose', 'DMG3 SP'])
  })

  test("a module's salvage value stays off its tile; its cost is its last chip", () => {
    const strip = chips('modules', 'Laser Guidance')
    expect(strip.some(chip => chip.startsWith('SV'))).toBe(false)
    expect(strip.at(-1)).toBe('3 EP')
  })

  test('no tile splits its chips into lines', () => {
    for (const [schema, name] of [
      ['systems', 'Cargo Pod'],
      ['systems', 'Red Laser']
    ] as const) {
      const entity = need(SalvageUnionReference.getByNameIn(schema as never, name), name)
      const { container } = render(
        <Entity size="compact" layout="index" entity={entity as never} />
      )
      expect(chipsOf(container).querySelector('.su-entity-index__line')).toBeNull()
    }
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} />)
    expect(chipsOf(container).querySelector('.su-entity-index__line')).toBeNull()
  })
})

describe('CompactIndex with no lead to browse by', () => {
  const hamlet = () =>
    need(SalvageUnionReference.CrawlerTechLevels.getByName('Hamlet Crawler'), 'hamlet')

  test('is contentful: its head keeps TL and SP, its body the measures left out', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={hamlet()} lead />)
    const head = chipsOf(container).textContent ?? ''
    expect(head).toContain('TL')
    expect(head).toContain('SP')
    expect(head).not.toContain('Upkeep')
    const body = cellsOf(container).textContent ?? ''
    expect(body).toContain('Upkeep')
    expect(body).toContain('Upgrade')
    expect(body).toContain('POP')
  })

  test('without `lead`, it stays header-only', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={hamlet()} />)
    expect(container.querySelector('.su-entity-index__cells')).toBeNull()
  })
})
