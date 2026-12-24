# NPC Builder

A built NPC is the app's fourth entity, designed by anyone and able to crew a crawler's slots. Decisions: ADR-044 in [ARCHITECTURE.md](../ARCHITECTURE.md).

1. **§1 Record** — `packages/game-domain/src/schemas/npc.ts`: the `npcs` stat block plus a crew member's identity; actions are slugs, traits the package's refs, never copies.
   Owned and synced like a pilot, never an `encounterNpcs` row; `apps/web/src/lib/npcs/npcModel.ts` reads it against the reference.
2. **§2 Assignment** — The `npc-to-crawler` link carries the slot (`bay` or `type`); one NPC per slot, authorised by the crawler owner or table runner.
   A linked slot replaces the inline crew without writing it, so unlinking restores it; conflicts live in `packages/game-domain/src/links/linkRules.ts`.
3. **§3 Storage modes** — Solo: sign-in panel. Disconnected or Outdated: designer opens but cannot save; crew board read-only. A Game shows an NPC to its Mediator and maker read-only. In Read whoever may write an NPC still steps its HP, with an Undo.
4. **§4 Surfaces** — Designer (`/npcs/new`), sheet, crew board, an NPC shelf on Shelves (`apps/web/src/build/shelves/Shelves.tsx`), and linked slots on the crawler sheet (`apps/web/src/build/npc/`).
   - **§4.1 Designer** — in the split view, the steps and a live preview on the coloured side: Template, then one page; blank, Stats → Actions & traits → Identity. Any denizen is a template (ADR-067 §2); a drone's Systems and Modules come as their actions, and it is salvaged for its template's figures (`templateSalvage`).
     Form state: `apps/web/src/lib/wizard/npcFormState.ts`. Gates: a name and HP ≥ 1; Roll only where data has a table.
   - **§4.2 Sheet** — `/npcs/:id`: the user-made card and the identity panel, with move, delete, redesign.
   - **§4.3 Crew board** — The crawler type's slot and one per bay: design, assign, unassign.
5. **§5 Phone and accessibility** — Below 48rem: a one-line step strip, sticky Back/Next, a Preview button, full-height slot modal.
   Repeated controls name their target; the open slot carries `aria-current`; a Roll is announced once.
6. **§6 Tests** — `e2e/npc-crew.e2e.ts` and the Game room's crew links (`src/rooms/game/__tests__/units.test.ts`).
