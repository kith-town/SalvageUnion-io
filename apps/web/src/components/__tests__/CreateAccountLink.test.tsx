/** Create account comes back to the page it was pressed on, never to a sign-in form. */
import { afterEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { watchCreateAccount } from '../../lib/auth/signUpHref'
import { CreateAccountLink } from '../unionBar/CreateAccountLink'

afterEach(() => {
  window.location.href = 'http://localhost/'
})

function pressedAt(address: string): string | null {
  window.location.href = `http://localhost${address}`
  render(<CreateAccountLink />)
  const link = screen.getByRole('link', { name: 'Create account' })
  link.addEventListener('click', e => e.preventDefault())
  fireEvent.click(link)
  return link.getAttribute('href')
}

const back = (to: string) => `/sign-up/?to=${encodeURIComponent(to)}`

describe('Create account', () => {
  test('from a page, comes back to it', () => {
    expect(pressedAt('/build/mechs/new?chassis=mule')).toBe(back('/build/mechs/new?chassis=mule'))
  })
  test('from the front page, goes nowhere in particular', () => {
    expect(pressedAt('/')).toBe('/sign-up/')
  })
  test('from a sign-in page, keeps where that page was headed', () => {
    expect(pressedAt('/sign-in/?to=/build/mechs/new')).toBe(back('/build/mechs/new'))
  })
  test('from a sign-in page headed nowhere, carries nothing', () => {
    expect(pressedAt('/sign-up/')).toBe('/sign-up/')
  })

  test('in the served header, where no React runs, it does the same', () => {
    watchCreateAccount()
    window.location.href = 'http://localhost/chassis/mule/'
    document.body.innerHTML = renderToStaticMarkup(<CreateAccountLink />)
    const link = screen.getByRole('link', { name: 'Create account' })
    link.addEventListener('click', e => e.preventDefault())
    fireEvent.click(link)
    expect(link.getAttribute('href')).toBe(back('/chassis/mule/'))
    document.body.innerHTML = ''
  })
})
