import { describe, expect, test } from 'bun:test'
import { act, render, screen, waitFor } from '@testing-library/react'
import { ToasterMount, toast } from '../Toaster'
import { holdPlayToasts, holdToastsOnTop } from '../toastPlacement'

const regions = () => document.body.querySelectorAll('st-toaster')
const list = () => document.body.querySelector('st-toaster')
const at = () => list()?.getAttribute('position')

describe('ToasterMount (chrome K5)', () => {
  test('three mounts on a page draw one toast region', async () => {
    render(
      <>
        <ToasterMount />
        <ToasterMount />
      </>
    )
    render(<ToasterMount />)
    await waitFor(() => expect(regions()).toHaveLength(1))
  })

  test('when the one drawing it goes, the next takes it over', async () => {
    const first = render(<ToasterMount />)
    render(<ToasterMount />)
    first.unmount()
    await act(async () => {
      toast('Saved')
    })
    expect(await screen.findByText('Saved')).toBeTruthy()
    // The one left places them: a hold moves them, as only a placing mount can.
    let release = () => {}
    await act(async () => {
      release = holdToastsOnTop()
    })
    try {
      await waitFor(() => expect(at()).toBe('top-center'))
    } finally {
      await act(async () => {
        release()
      })
    }
  })

  test('a screen that holds the toasts moves them to the top, and lets go (r2 C4)', async () => {
    render(<ToasterMount />)
    await act(async () => {
      toast('Saved')
    })
    await screen.findByText('Saved')
    await waitFor(() => expect(at()).toBe('bottom-right'))
    let release = () => {}
    await act(async () => {
      release = holdToastsOnTop()
    })
    await act(async () => {
      toast('Held')
    })
    await screen.findByText('Held')
    expect(at()).toBe('top-center')
    await act(async () => {
      release()
      // Letting go twice lets go once.
      release()
    })
    expect(at()).toBe('bottom-right')
  })

  test('a Play screen holds them bottom left, one at a time (r6 A3)', async () => {
    render(<ToasterMount />)
    let release = () => {}
    await act(async () => {
      release = holdPlayToasts()
    })
    await act(async () => {
      toast('First')
      toast('Second')
    })
    await screen.findByText('Second')
    await waitFor(() => expect(at()).toBe('bottom-left'))
    // The newer replaces the older: one shows.
    expect(document.body.querySelectorAll('[part="toast"]')).toHaveLength(1)
    await act(async () => {
      release()
    })
    expect(at()).toBe('bottom-right')
  })

  test('everywhere a newer toast replaces the older (r7 A4)', async () => {
    render(<ToasterMount />)
    await act(async () => {
      toast('Removed Green Laser.', { action: { label: 'Undo', onClick: () => {} } })
      toast('Removed Hydraulic Crusher.', { action: { label: 'Undo', onClick: () => {} } })
    })
    await screen.findByText('Removed Hydraulic Crusher.')
    const open = toast.getToasts().filter(t => !('dismiss' in t && t.dismiss))
    expect(open.map(t => (t as { title?: unknown }).title)).toEqual(['Removed Hydraulic Crusher.'])
  })

  test('over a dialog on a phone, toasts held at the top stand at the foot (r7 A4)', async () => {
    const realMatch = window.matchMedia
    window.matchMedia = ((query: string) => ({
      ...realMatch(query),
      matches: query === 'not (width >= 40rem)',
      addEventListener: () => {},
      removeEventListener: () => {}
    })) as typeof window.matchMedia
    let release = () => {}
    try {
      render(<ToasterMount />)
      await act(async () => {
        release = holdToastsOnTop()
        toast('Built Longhaul Tank from the pattern.')
      })
      await screen.findByText('Built Longhaul Tank from the pattern.')
      await waitFor(() => expect(at()).toBe('top-center'))
      const dialog = document.createElement('div')
      dialog.setAttribute('role', 'dialog')
      await act(async () => {
        document.body.append(dialog)
      })
      await waitFor(() => expect(at()).toBe('bottom-right'))
      await act(async () => {
        dialog.remove()
        release()
      })
    } finally {
      window.matchMedia = realMatch
    }
  })
})
