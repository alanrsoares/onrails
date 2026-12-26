import { highlight } from "fumadocs-core/highlight";
import { transformerTwoslash } from "fumadocs-twoslash";
import { Popup, PopupContent, PopupTrigger } from "fumadocs-twoslash/ui";
import { CodeBlock, Pre } from "fumadocs-ui/components/codeblock";
import { processHoverDocs, twoslashCompilerOptions } from "@/lib/twoslash";

type HighlightComponents = NonNullable<Parameters<typeof highlight>[1]["components"]>;

/**
 * Server-renders a twoslash snippet (compiled against the real @onrails/* source)
 * with hover lenses — for use outside MDX, e.g. the landing-page tabs. The input
 * is the `twoslash` form from lib/snippets.generated.ts.
 */
export const TwoslashSnippet = async ({ code }: { code: string }) =>
  highlight(code, {
    lang: "ts",
    themes: { light: "github-light", dark: "github-dark" },
    // emit both themes as CSS variables so it follows the .dark class instead of
    // baking only the first (light) theme.
    defaultColor: false,
    transformers: [
      transformerTwoslash({
        explicitTrigger: false,
        twoslashOptions: { compilerOptions: twoslashCompilerOptions },
        rendererRich: { processHoverDocs },
      }),
    ],
    components: {
      pre: (props) => (
        <CodeBlock {...props}>
          <Pre>{props.children}</Pre>
        </CodeBlock>
      ),
      // the twoslash transformer emits these three as custom elements, and the
      // type of `components` lists intrinsic tags only, hence the cast.
      ...({ Popup, PopupContent, PopupTrigger } as HighlightComponents),
    },
  });
