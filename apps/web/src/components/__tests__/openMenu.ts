/** The menu that is open (`KitMenu`), or null: its `role="menu"` stands in the kit element's shadow, out of a query's reach. */
export function queryOpenMenu(): HTMLElement | null {
  return document.querySelector<HTMLElement>('st-menu[open]')
}

/** The menu that is open, holding its rows. */
export function openMenu(): HTMLElement {
  const menu = queryOpenMenu()
  if (menu === null) throw new Error('No menu is open')
  return menu
}
