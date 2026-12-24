import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { CardImage } from '../CardImage'

describe('CardImage', () => {
  test('renders the alt attribute on the img element', () => {
    render(<CardImage url="https://example.com/image.png" alt="Iron Mongrel chassis" />)
    const img = screen.getByRole('img')
    expect(img.getAttribute('alt')).toBe('Iron Mongrel chassis')
  })

  test('renders with an empty-string alt for decorative images', () => {
    // An img with alt="" gets role="presentation" per ARIA spec
    const { container } = render(<CardImage url="https://example.com/image.png" alt="" />)
    const img = container.querySelector('img')
    expect(img).toBeTruthy()
    expect(img?.getAttribute('alt')).toBe('')
  })

  test('a hero cut out of its page stands with no plate; line art does not', () => {
    const art = 'https://assets.salvageunion.io'
    const hero = (url: string) =>
      render(<CardImage hero url={url} alt="" />).container.querySelector('figure')
    expect(hero(`${art}/cutouts/classes/engineer.webp`)?.className).toContain('--cutout')
    expect(hero(`${art}/chassis/mule.webp`)?.className).not.toContain('--cutout')
  })
})
