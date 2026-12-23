/**
 * The line under a Page's art says whose it is and links to the artists.
 */
import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { SalvageUnionReference } from 'salvageunion-reference'
import { ReferenceEntityCard } from '../ReferenceEntityCard'

describe('the art credit', () => {
  test('names the art and its owner, and links to the artists on About', () => {
    const kelpie = SalvageUnionReference.Chassis.getByName('Kelpie')
    if (!kelpie) throw new Error('fixture missing: Kelpie')
    render(<ReferenceEntityCard data={kelpie} presentation="page" />)
    const link = screen.getByRole('link', { name: 'See the artists' })
    expect(link.getAttribute('href')).toBe('/about/#artists')
    expect(link.closest('figcaption')?.textContent).toBe(
      'Kelpie. Art © Leyline Press. See the artists'
    )
  })
})
