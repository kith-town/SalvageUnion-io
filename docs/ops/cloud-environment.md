# Cloud sessions

Threads run in the account's `Default` claude.ai/code environment, shared by every repo. Nothing is set up for this repo alone; its settings live on claude.ai (selector → Cloud), not here.

1. **No setup script, no variables.** The kithtown plugin's session-start hook installs Bun (from `.claude/pins`), the dependencies and the git hooks in each checkout.
2. **Network: a short list of hosts, package managers included.** `salvageunion.io` and `staging.salvageunion.io` answer. A host the proxy refuses is the owner's to allow.
3. **No secrets.** There is no 1Password token, so nothing that needs `op` runs here. Cloudflare goes through the Cloudflare API connector, not a token.
4. **The site, signed in with no setup.** `bun run dev:backend` ([site operations](../agents/site-ops.md#local-and-agent-backends)); `bun run dev` needs no env file either.
5. **Playwright.** The image's Chromium is older than `@playwright/test`'s: run a spec with `executablePath: '/opt/pw-browsers/chromium'`, never `playwright install`.
6. **Rules text.** Attach private `kith-town/su-rules` as a second repo; `bun run rules:find` reads it.
   `bun run rules:fidelity` finds the sibling checkout itself.
