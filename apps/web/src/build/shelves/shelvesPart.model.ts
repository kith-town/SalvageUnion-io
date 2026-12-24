/**
 * Which half of the Shelves a page draws (ADR-066): the Builder's unit
 * shelves (`bay`), NPCs & Encounters, NPCs and Encounters, on the Games
 * front (`kit`), or the Patterns shelf alone, on the Patterns page (`patterns`):
 * the same rows, menu and "+ From a Mech" as the Builder's panel.
 */

import { createContext } from 'react'

export const ShelvesPart = createContext<'bay' | 'kit' | 'patterns'>('bay')
