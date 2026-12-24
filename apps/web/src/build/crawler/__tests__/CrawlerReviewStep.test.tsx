/**
 * CrawlerReviewStep: label and value rows in two groups, then the weapons,
 * each with the Edit that goes back to its step.
 */

import { describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { SalvageUnionReference } from 'salvageunion-reference'
import { EMPTY_CRAWLER_FORM_STATE } from '../../../lib/wizard/crawlerFormState'
import { CrawlerReviewStep } from '../CrawlerReviewStep'

const techLevel = SalvageUnionReference.CrawlerTechLevels.all().find(tl => tl.techLevel === 1)
const exploratory = SalvageUnionReference.Crawlers.getByName('Exploratory')

describe('CrawlerReviewStep', () => {
  const show = (name: string) => {
    if (!techLevel || !exploratory) throw new Error('fixture missing')
    const onEdit = mock((_: string) => {})
    const { container } = render(
      <CrawlerReviewStep
        form={{
          ...EMPTY_CRAWLER_FORM_STATE,
          name,
          type: 'exploratory',
          scrapPool: { ...EMPTY_CRAWLER_FORM_STATE.scrapPool, tl1: 3 }
        }}
        techLevel={techLevel}
        selectedType={exploratory}
        systems={[]}
        submitError={null}
        onEdit={onEdit}
      />
    )
    const rows = Object.fromEntries(
      [...container.querySelectorAll('dl > div')].map(row => [
        row.querySelector('dt')?.textContent,
        row.querySelector('dd')?.textContent
      ])
    )
    return { rows, onEdit }
  }

  test('says each fact beside its label, in the words as they were typed', () => {
    expect(show('Tenacity').rows).toMatchObject({
      Name: 'Tenacity',
      'Crew leads': 'None named. Fill them in during play.',
      'Scrap Pool': 'T1: 3',
      Type: 'Exploratory',
      'Tech Level': '1',
      Structure: '20 of 20'
    })
  })

  test('a required one left empty says so', () => {
    expect(show('').rows.Name).toBe('Required')
  })

  test('each group goes back to its own step', () => {
    const { onEdit } = show('Tenacity')
    for (const name of ['Edit Name & Crew Leads', 'Edit Crawler Type', 'Edit Weapons'])
      fireEvent.click(screen.getByRole('button', { name }))
    expect(onEdit.mock.calls.flat()).toEqual(['crew', 'type', 'weapons'])
  })
})
