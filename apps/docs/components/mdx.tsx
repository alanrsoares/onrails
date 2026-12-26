import { Popup, PopupContent, PopupTrigger } from "fumadocs-twoslash/ui";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import { CodeCompare } from "@/components/code-compare";
import { Illustration } from "@/components/illustration";
import { Snippet } from "@/components/snippet";

export const getMDXComponents = (components?: MDXComponents) =>
  ({
    ...defaultMdxComponents,
    Tab,
    Tabs,
    Step,
    Steps,
    CodeCompare,
    Illustration,
    Snippet,
    Popup,
    PopupContent,
    PopupTrigger,
    ...components,
  }) satisfies MDXComponents;

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
