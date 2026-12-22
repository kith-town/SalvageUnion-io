/** What the Worker's sources read of the build's variables (`src/lib/siteUrl.ts`). */
interface ImportMeta {
  readonly env: { readonly VITE_SITE_ORIGIN?: string }
}
