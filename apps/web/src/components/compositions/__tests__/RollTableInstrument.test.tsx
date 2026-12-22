/**
 * The roll, at the bar's far right: given `onRoll`, it is the table's one
 * roll control, the shared Button ("Roll the Die") named for its table;
 * without it, or in server markup, it is the plain "ROLL THE DIE:" stamp, so
 * static HTML never carries a dead button. A rolled row's pennant is pinned
 * out of the flow, so the row's content is the same rolled or not.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { RollTableInstrument } from '../RollTableInstrument'

const rows = [
  { key: '20', label: 'Nailed it', value: 'You succeed.' },
  { key: '1-19', label: 'Not quite', value: 'You do not.' }
]

const instrument = (onRoll?: () => void) => (
  <RollTableInstrument
    name="Core Mechanic"
    size="full"
    onRoll={onRoll}
    table={{ kind: 'bands', rows }}
  />
)

describe('RollTableInstrument — the roll', () => {
  test('with onRoll, a Button at the bar’s end is the one roll control, named for its table', () => {
    let rolled = 0
    const { container } = render(instrument(() => rolled++))
    const controls = screen.getAllByRole('button')
    expect(controls).toHaveLength(1)
    const roll = screen.getByRole('button', { name: 'Roll the die on Core Mechanic' })
    expect(roll.textContent).toBe('Roll the Die')
    expect(roll.className).toContain('su-btn')
    expect(roll.className).toContain('su-roll__roll')
    expect(roll.className).not.toContain('su-roll__stamp')
    expect(container.querySelector('.su-roll__bar')?.contains(roll)).toBe(true)
    expect(roll.nextElementSibling).toBeNull()
    fireEvent.click(roll)
    expect(rolled).toBe(1)
  })

  test('a columns table names its roll by its own words', () => {
    render(
      <RollTableInstrument
        name="Callsign Table"
        size="full"
        stamp="Roll the Dice:"
        onRoll={() => {}}
        table={{ kind: 'columns', columns: [] }}
      />
    )
    expect(
      screen.getByRole('button', { name: 'Roll the dice on Callsign Table' }).textContent
    ).toBe('Roll the Dice')
  })

  test('without onRoll, the roll is the plain stamp, in the same place', () => {
    render(instrument())
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByText('Roll the Die:').tagName).toBe('SPAN')
  })

  test('server markup prints the stamp, never a dead button, even with onRoll', () => {
    const html = renderToStaticMarkup(instrument(() => {}))
    // Marked as waiting on the script, so its page still ships an island.
    expect(html).toMatch(
      /<span class="su-roll__stamp su-roll__roll[^"]*" data-roll-pending="">Roll the Die:<\/span>/
    )
    expect(html).not.toContain('<button')
  })
})

describe('RollTableInstrument — the rolled row', () => {
  test('reads the roll in its range cell, adding no line to the row’s content', () => {
    const marked = (mark?: { key: string; roll: number }) => {
      const { container, unmount } = render(
        <RollTableInstrument
          name="Core Mechanic"
          size="full"
          table={{ kind: 'bands', rows, mark }}
        />
      )
      const row = container.querySelectorAll('.su-roll__row')[1] as HTMLElement
      const body = row.querySelector('.su-roll__body') as HTMLElement
      const shape = [...body.children].map(child => child.classList[0])
      const tag = row.querySelector('.su-roll__range .su-roll__tag')?.textContent ?? null
      unmount()
      return { shape, tag }
    }
    const before = marked()
    const after = marked({ key: '1-19', roll: 7 })
    expect(after.tag).toBe('Rolled 7')
    // The same head and value as unrolled: the reading is the range cell's.
    expect(after.shape).toEqual(before.shape)
  })
})

describe('RollTableInstrument — the ink head’s column labels', () => {
  const inked = (split: boolean) => (
    <RollTableInstrument
      name="Core Mechanic"
      size="full"
      onRoll={() => {}}
      table={{ kind: 'bands', rows, split }}
    />
  )

  test('labels the columns for sight only, the roll still the one button at its end', () => {
    const { container } = render(inked(false))
    const bar = container.querySelector('.su-roll__bar')
    expect(bar?.querySelector('[aria-hidden="true"]')?.textContent).toBe('d20Result')
    expect(screen.getAllByRole('button')).toHaveLength(1)
    // The Roll sits in the kit's st-button, which ends the bar.
    const roll = screen.getByRole('button', { name: 'Roll the die on Core Mechanic' })
    expect(bar?.lastElementChild?.lastElementChild).toBe(roll.closest('st-button'))
  })

  test('a split table repeats Result over its second half', () => {
    const { container } = render(inked(true))
    expect(container.querySelector('.su-roll__bar')?.getAttribute('data-split')).toBe('true')
    expect(container.querySelectorAll('.su-roll__col-text')).toHaveLength(2)
  })

  test('a bar carrying the host’s title has no column labels', () => {
    const { container } = render(
      <RollTableInstrument
        name="Core Mechanic"
        title="Core Mechanic"
        size="compact"
        table={{ kind: 'bands', rows }}
      />
    )
    expect(container.querySelector('.su-roll__cols')).toBeNull()
  })
})

describe('RollTableInstrument — a roll brings its row on screen', () => {
  const realScroll = Element.prototype.scrollIntoView
  const realRect = Element.prototype.getBoundingClientRect
  let scrolled: Element[] = []

  beforeEach(() => {
    scrolled = []
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this)
    }
    // Every row sits below the fold.
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const top = this.tagName === 'LI' ? window.innerHeight + 500 : 0
      return { top, bottom: top + 40 } as DOMRect
    }
  })

  afterEach(() => {
    Element.prototype.scrollIntoView = realScroll
    Element.prototype.getBoundingClientRect = realRect
  })

  function Host({ start, open }: { start?: string; open?: boolean }) {
    const [key, setKey] = useState(start)
    return (
      <RollTableInstrument
        name="Core Mechanic"
        size="full"
        open={open}
        onRoll={() => setKey('1-19')}
        table={{ kind: 'bands', rows, mark: key ? { key, roll: 7 } : undefined }}
      />
    )
  }

  const roll = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Roll the die on Core Mechanic' }))

  test('the rolled row scrolls into view, and focus stays on the Roll', () => {
    render(<Host />)
    const button = screen.getByRole('button', { name: 'Roll the die on Core Mechanic' })
    button.focus()
    roll()
    expect(scrolled).toHaveLength(1)
    expect(scrolled[0]?.getAttribute('data-rolled')).toBe('true')
    expect(document.activeElement).toBe(button)
  })

  test('a re-roll waits for its own mark, not the old one a re-render still shows', async () => {
    function Late() {
      const [key, setKey] = useState('20')
      const [, setTick] = useState(0)
      return (
        <RollTableInstrument
          name="Core Mechanic"
          size="full"
          onRoll={() => {
            setTick(tick => tick + 1)
            setTimeout(() => setKey('1-19'), 0)
          }}
          table={{ kind: 'bands', rows, mark: { key, roll: 7 } }}
        />
      )
    }
    render(<Late />)
    roll()
    expect(scrolled).toEqual([])
    await waitFor(() => expect(scrolled).toHaveLength(1))
    expect(scrolled[0]?.textContent).toContain('Not quite')
  })

  test('a restored roll does not move the page on load', () => {
    render(<Host start="20" />)
    expect(scrolled).toEqual([])
  })

  test('a folded table rolls without scrolling', () => {
    render(<Host open={false} />)
    roll()
    expect(scrolled).toEqual([])
  })
})
