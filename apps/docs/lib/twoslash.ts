import { resolve } from "node:path";

// Resolve @onrails/* to source (not built dist) so hover types never go stale.
// Shared by the MDX pipeline (source.config.ts) and the server-rendered
// frontpage snippets (components/twoslash-snippet.tsx). Build/codegen always
// run from apps/docs, so the repo root is two levels up. (Avoid
// `new URL(import.meta.url)` here — the bundler treats it as an asset import.)
const repoRoot = resolve(process.cwd(), "../..");

/**
 * Repairs the JSDoc markdown twoslash hands to the hover renderer.
 *
 * TypeScript splits an inline `{@link X}` tag into three separate
 * `SymbolDisplayPart`s (`"{@link "`, `"X"`, `"}"`); twoslash core joins doc
 * parts with `"\n"`, so the tag arrives as `"{@link \nX\n}"` — and the source
 * line break that often precedes a link adds a second `"\n"`. fumadocs then
 * strips the braces, leaving `"\n\nX\n\n"`: a blank line markdown turns into a
 * paragraph break. The result is one `<p>` per fragment, so a sentence like
 * "...call {@link resolve} / {@link match} to settle it." renders as a column
 * of single words instead of flowing prose, blowing out the popup layout.
 *
 * Collapse each link (and the newline artifacts hugging it) back into an inline
 * `code` reference before fumadocs' renderer sees it. Wired in via
 * `rendererRich.processHoverDocs`, so fumadocs' own markdown/code rendering
 * stays intact — it just runs on the cleaned-up string.
 */
export const processHoverDocs = (docs: string): string =>
  docs
    .replace(
      /[ \t]*\n*[ \t]*\{@link\s+([^}]*?)\s*\}[ \t]*\n*[ \t]*/g,
      (_match, name: string) => ` \`${name.trim()}\` `,
    )
    .replace(/[ \t]+([,.;:)])/g, "$1")
    .replace(/(\()[ \t]+/g, "$1")
    .trim();

// fumadocs-twoslash 4 runs on the TypeScript 7 API: options are in
// tsconfig.json form, and `baseUrl` is gone, so `paths` are absolute.
export const twoslashCompilerOptions = {
  moduleResolution: "bundler",
  module: "esnext",
  target: "es2022",
  strict: true,
  paths: {
    "@onrails/result": [resolve(repoRoot, "packages/result/src/index.ts")],
    "@onrails/result/*": [resolve(repoRoot, "packages/result/src/*")],
    "@onrails/maybe": [resolve(repoRoot, "packages/maybe/src/index.ts")],
    "@onrails/maybe/*": [resolve(repoRoot, "packages/maybe/src/*")],
    "@onrails/pattern": [resolve(repoRoot, "packages/pattern/src/index.ts")],
  },
};
