import { act, fireEvent, screen } from '@testing-library/react'

/** Open an item's condition menu (`ConditionMenu`) and pick a condition from it. */
export async function chooseCondition(
  menu: HTMLElement | RegExp | string,
  condition: 'Intact' | 'Damaged' | 'Destroyed'
): Promise<void> {
  const trigger = menu instanceof HTMLElement ? menu : screen.getByRole('button', { name: menu })
  await act(async () => {
    fireEvent.click(trigger)
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('menuitemradio', { name: condition }))
  })
}
