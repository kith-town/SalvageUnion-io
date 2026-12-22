/**
 * PickList: the words a row may come to say hold the name column's width from
 * the start, in hidden rows, so picking a part moves no column.
 */
import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { PickList } from '../PickList'

const list = (whys?: readonly string[]) => (
  <PickList
    title="Tech 1 Systems"
    rows={['Chainsaw Arm']}
    rowKey={row => row}
    rowName={row => row}
    columns={[]}
    selected={undefined}
    onSelect={() => {}}
    {...(whys ? { whys } : {})}
  />
)

describe('PickList', () => {
  test('its hidden rows carry the widest word a row may come to say', () => {
    const { container } = render(list(['No Slots', 'Not enough Slots']))
    const sizer = container.querySelector('.su-ledger__sizer')
    expect(sizer?.textContent).toContain('Chainsaw Arm')
    expect(sizer?.textContent).toContain('Not enough Slots')
    expect(screen.queryAllByRole('row', { name: /Not enough Slots/ })).toHaveLength(0)
  })

  test('a list with nothing to say draws none', () => {
    const { container } = render(list())
    expect(container.querySelector('.su-ledger__sizer .su-ledger__why')).toBeNull()
  })
})
