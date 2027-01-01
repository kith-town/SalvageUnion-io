/**
 * Which players' sheets this tab's Mediator has open to edit: pressed on each,
 * and read again once they leave the page. A companion is its host's.
 */
import { createStore } from '../../lib/createStore'

export const useGmEditing = createStore<{ ids: readonly string[] }>({ ids: [] })

export const setGmEditing = (id: string, editing: boolean): void =>
  useGmEditing.setState(({ ids }) => ({
    ids: editing ? [...ids, id] : ids.filter(each => each !== id)
  }))

export const endGmEditing = (): void => useGmEditing.setState({ ids: [] })
