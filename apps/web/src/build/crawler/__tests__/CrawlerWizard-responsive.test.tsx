/**
 * CrawlerWizard responsive layout tests.
 *
 * The builder sits on the shared WizShell skeleton: a 196px
 * stepper rail beside the panes on desktop (lg:flex-row), stacked full-width
 * with a horizontal stepper on mobile. Asserts the responsive scaffolding is
 * present on initial render.
 *
 * Conventions:
 *  - toBeTruthy() not toBeInTheDocument()
 *  - No mock.module()
 *  - className string assertions for layout classes (happy-dom has no layout engine)
 */

import { describe, expect, test } from 'bun:test'
import { act, render } from '@testing-library/react'
import { CrawlerWizard } from '../CrawlerWizard'

async function renderBuilder() {
  const result = render(<CrawlerWizard onComplete={() => {}} onCancel={() => {}} />)
  // Flush the mount-effect preload chain so its setState lands inside act.
  await act(async () => {})
  return result
}

describe('CrawlerWizard — responsive wizard layout', () => {
  test('stands in the split view, its steps down the side half', async () => {
    const { container } = await renderBuilder()
    const steps = container.querySelector('st-campaign[halves] .su-split-page__side .su-wiz-rail')
    expect(steps).toBeTruthy()
  })

  test('renders a stepper navigation rail with its four steps', async () => {
    const { container } = await renderBuilder()
    const stepper = container.querySelector('nav[aria-label="Steps"]')
    expect(stepper).toBeTruthy()
    for (const label of ['Crawler Type', 'Armament Bay', 'Name & Crew Leads', 'Review']) {
      expect(stepper?.textContent).toContain(label)
    }
  })
})
