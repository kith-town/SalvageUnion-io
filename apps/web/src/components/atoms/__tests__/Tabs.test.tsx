/**
 * Tabs — the tabs keyboard model Play's narrow tabs rely on:
 * arrows and Home/End move and select, and every tab
 * names the panel it controls.
 */
import { describe, expect, it } from 'bun:test'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { tabRow } from '../../__tests__/tabRow'
import { Tab, TabList, TabPanel, Tabs } from '../Tabs'

const VALUES = ['resolve', 'reference', 'tables'] as const
type Value = (typeof VALUES)[number]

function Harness({ seen }: { seen: Value[] }) {
  const [open, setOpen] = useState<Value>('resolve')
  return (
    <Tabs
      value={open}
      onValueChange={next => {
        seen.push(next)
        setOpen(next)
      }}
    >
      <TabList label="Display">
        {VALUES.map(v => (
          <Tab key={v} value={v}>
            {v}
          </Tab>
        ))}
      </TabList>
      {VALUES.map(v => (
        <TabPanel key={v} value={v}>
          {`${v} panel`}
        </TabPanel>
      ))}
    </Tabs>
  )
}

/** Renders the harness, then waits for the kit's tabs, which load after it. */
async function renderTabs(seen: Value[] = []) {
  render(<Harness seen={seen} />)
  await act(async () => {
    await customElements.whenDefined('st-tabs')
    await customElements.whenDefined('st-tab-list')
  })
  await act(async () => {})
}

async function press(key: string) {
  await act(async () => {
    fireEvent.keyDown(document.activeElement as Element, { key })
  })
}

describe('Tabs', () => {
  it('is a labelled tablist whose open tab controls the panel shown', async () => {
    await renderTabs()
    expect(tabRow('Display')).toBeTruthy()
    const open = screen.getByRole('tab', { name: 'resolve' })
    expect(open.getAttribute('aria-selected')).toBe('true')
    const panel = screen.getByRole('tabpanel')
    expect(panel.textContent).toBe('resolve panel')
    expect(open.getAttribute('aria-controls')).toBe(panel.id)
    expect(panel.getAttribute('aria-labelledby')).toBe(open.id)
  })

  it('ArrowRight selects the next tab, Home and End the ends, wrapping round', async () => {
    const seen: Value[] = []
    await renderTabs(seen)
    await act(async () => {
      screen.getByRole('tab', { name: 'resolve' }).focus()
    })

    await press('ArrowRight')
    expect(screen.getByRole('tab', { name: 'reference' }).getAttribute('aria-selected')).toBe(
      'true'
    )
    expect(screen.getByRole('tabpanel').textContent).toBe('reference panel')

    await press('End')
    expect(screen.getByRole('tabpanel').textContent).toBe('tables panel')
    await press('ArrowRight')
    expect(screen.getByRole('tabpanel').textContent).toBe('resolve panel')
    await press('ArrowLeft')
    expect(screen.getByRole('tabpanel').textContent).toBe('tables panel')
    await press('Home')
    expect(screen.getByRole('tabpanel').textContent).toBe('resolve panel')

    expect(seen).toEqual(['reference', 'tables', 'resolve', 'tables', 'resolve'])
  })

  it('Home on the open first tab changes nothing, and the tab still answers a click', async () => {
    const seen: Value[] = []
    await renderTabs(seen)
    await act(async () => {
      screen.getByRole('tab', { name: 'resolve' }).focus()
    })
    await press('Home')
    expect(seen).toEqual([])
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'tables' }))
    })
    expect(seen).toEqual(['tables'])
  })

  it('a click selects, and only the open panel renders', async () => {
    await renderTabs()
    // The kit's elements update a microtask later.
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'tables' }))
    })
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
    expect(screen.getByRole('tabpanel').textContent).toBe('tables panel')
  })
})
