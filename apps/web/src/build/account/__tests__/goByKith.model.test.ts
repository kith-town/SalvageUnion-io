import { afterEach, expect, spyOn, test } from 'bun:test'
import { waitFor } from '@testing-library/react'
import { toast } from '../../../components/containers/toast'
import { goByKith } from '../goByKith.model'

const titles = () => toast.getToasts().map(line => line.title)
const restore = () =>
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))

afterEach(async () => {
  toast.dismiss()
  sessionStorage.clear()
  await waitFor(() => expect(titles()).toEqual([]))
})

test('Back to the page left behind loads it afresh, with nobody’s work on it', async () => {
  const reload = spyOn(window.location, 'reload').mockImplementation(() => undefined)
  try {
    // Pages other files' sign-outs left still listen in this process: theirs are counted out.
    restore()
    const others = reload.mock.calls.length
    reload.mockClear()
    await goByKith(async () => 'left', '/', { replace: false })
    window.dispatchEvent(new Event('pageshow'))
    expect(reload).not.toHaveBeenCalled()
    restore()
    expect(reload).toHaveBeenCalledTimes(others + 1)
  } finally {
    reload.mockRestore()
  }
})

test('a copy still in this browser is still told of after a reload on the way', async () => {
  const leave = async () => 'left' as const
  await goByKith(leave, '/chassis/mule/', { replace: true, copyLeft: true })
  await goByKith(leave, '/chassis/mule/', { replace: true })
  expect(sessionStorage.getItem('su:sign-out-notice')).toStartWith('signedOutCopyLeft ')
})

test('left before Kith.town answered, whichever page comes next is to say so', async () => {
  const mark = () => sessionStorage.getItem('su:sign-out-notice')?.split(' ')
  await goByKith(
    async (_, how) => {
      expect(mark()?.[2]).toBe('')
      how?.settingOff?.()
      expect(mark()?.[2]).toBe('off')
      return 'left'
    },
    '/',
    { replace: false }
  )
})
