/** Bringing what a step asks for to the reader, its top first where it is too tall to centre. */

/** The first table the step asks a first Ability from (`ClassAbilityStep`). */
export const FIRST_ABILITY_ID = 'wiz-first-ability'

/** Top first when the target takes more than half the screen, else centred. */
export function scrollBlockFor(targetHeight: number, viewportHeight: number): 'start' | 'center' {
  return targetHeight > viewportHeight / 2 ? 'start' : 'center'
}

/** Bring the prompt's target to the reader. */
export function scrollToAsked(target: Element): void {
  target.scrollIntoView({
    behavior: 'smooth',
    block: scrollBlockFor(target.getBoundingClientRect().height, window.innerHeight)
  })
}

/**
 * Whether a class just picked brings its first-Ability list to the reader
 * (r8 F3, SB8-17): below lg, where the list opens under the classes and not
 * beside them, when it opens in the lower half of the screen or past it.
 */
export function bringsAbilitiesIntoView(args: {
  top: number
  viewportHeight: number
  wide: boolean
}): boolean {
  return !args.wide && args.top > args.viewportHeight / 2
}
