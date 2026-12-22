# SUSRD Docs

Intent → doc. Area links and "ADR-N" resolve in [ARCHITECTURE.md](ARCHITECTURE.md): the Area whose headline names it.

1. **UI component** — [ruleset.md](design-system/ruleset.md) (the laws), [hard-rules.md](design-system/hard-rules.md) (gates, chrome); [display](ARCHITECTURE.md#display); [design review](agents/design-reviewer.md).
2. **Drawing an entity** — [entity-display-language.md](design-system/entity-display-language.md); chips and actions: [chips-and-actions.md](design-system/chips-and-actions.md).
3. **Styling** — ADR-046; the working rules: [`.claude/rules/styling.md`](../.claude/rules/styling.md).
4. **Data flow or persistence** — [data flow](ARCHITECTURE.md#data-flow) to [the replica](ARCHITECTURE.md#stores); [rooms.md](architecture/rooms.md).
5. **Where a rule is enforced, combat** — [surfaces](ARCHITECTURE.md#surfaces) to [combat](ARCHITECTURE.md#combat); ADR-021, ADR-007.
6. **Play mode** — [table.md](architecture/table.md) (the rules), [play.md](architecture/play.md) (as built; rules driver §14).
7. **A Game's page** — the Games': [games.md](architecture/games.md) §15, [play.md](architecture/play.md) §16; prep: [prep.md](architecture/prep.md).
8. **NPCs** — [npc-builder.md](architecture/npc-builder.md).
9. **Sharing, Homebrew** — [sharing.md](architecture/sharing.md).
10. **Accounts, Games, the rooms** — [games.md](architecture/games.md), [rooms.md](architecture/rooms.md); [room backups](ops/room-backups.md); [deployments](ARCHITECTURE.md#deployments) to [conventions](ARCHITECTURE.md#room-conventions); procedures: [site operations](agents/site-ops.md).
11. **Invites, links between entities** — [games.md](architecture/games.md) §6, §9.
12. **Feature names in copy (Game, Shelf, assign)** — [glossary.md](architecture/glossary.md).
13. **Discord bot** — [Game client](ARCHITECTURE.md#bot-game-client); [its CLAUDE.md](../apps/discord-bot/CLAUDE.md)
14. **Package API, public dataset** — [packages](ARCHITECTURE.md#packages) to [dataset API](ARCHITECTURE.md#dataset-api); ADR-040, ADR-043.
15. **Static pages (Astro)** — [`apps/web/astro/DESIGN.md`](../apps/web/astro/DESIGN.md); ADR-065, ADR-050.
16. **Hosting, CI, deploys, PRs** — [hosting.md](architecture/hosting.md); [CI](ARCHITECTURE.md#ci) to [previews](ARCHITECTURE.md#previews); [pull requests](agents/open-pr.md).
17. **Dependencies** — [dependencies](ARCHITECTURE.md#dependencies) to [dead code](ARCHITECTURE.md#dead-code).
18. **Services, MCP, cloud sessions** — [MCP](ARCHITECTURE.md#mcp) to [identifiers](ARCHITECTURE.md#identifiers); [cloud-environment.md](ops/cloud-environment.md).
19. **A Salvage Union rule** — the kithtown plugin's `rules-lookup` agent, or `bun run rules:find <term>`; setup is AGENTS.md's Rules text.
