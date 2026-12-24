import { describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { chooseCondition } from '../../__tests__/chooseCondition'
import { ConditionMenu } from '../ConditionMenu'

const options = () => screen.getAllByRole('menuitemradio').map(option => option.textContent)

describe('ConditionMenu', () => {
  test('its button names the item and its condition, and one pick sets any other', async () => {
    const onSet = mock(() => {})
    render(<ConditionMenu name="Plasma Torch" condition="intact" onSet={onSet} />)
    await chooseCondition('Plasma Torch status: Intact', 'Destroyed')
    expect(onSet).toHaveBeenCalledTimes(1)
    expect(onSet).toHaveBeenCalledWith('destroyed')
  })

  test('the one it is in is the one checked, and picking it again sets nothing', async () => {
    const onSet = mock(() => {})
    render(<ConditionMenu name="Kit" condition="damaged" onSet={onSet} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button'))
    })
    expect(options()).toEqual(['Intact', 'Damaged', 'Destroyed'])
    const here = screen.getByRole('menuitemradio', { checked: true })
    expect(here.textContent).toBe('Damaged')
    await act(async () => {
      fireEvent.click(here)
    })
    expect(onSet).not.toHaveBeenCalled()
  })

  test('offers only the conditions it is given', async () => {
    render(
      <ConditionMenu
        name="Mech Bay"
        condition="intact"
        conditions={['intact', 'damaged']}
        onSet={() => {}}
      />
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button'))
    })
    expect(options()).toEqual(['Intact', 'Damaged'])
  })

  test('its own change is said once the write lands, never one made elsewhere', async () => {
    const menu = (condition: 'intact' | 'damaged' | 'destroyed') => (
      <ConditionMenu name="Kit" condition={condition} onSet={() => {}} />
    )
    const { rerender } = render(menu('intact'))
    const said = () => screen.getByRole('status').textContent
    rerender(menu('damaged'))
    expect(said()).toBe('')
    await chooseCondition('Kit status: Damaged', 'Destroyed')
    expect(said()).toBe('')
    rerender(menu('destroyed'))
    expect(said()).toBe('Kit status: Destroyed')
  })
})
