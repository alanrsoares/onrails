export type Mode = "compat" | "native" | "tersify" | "literals" | "fluent";
export type Args = {
  target: string;
  dry: boolean;
  /** Local `@onrails/result` checkout from `--onrails=`; absent means the published version. */
  onrails: string | undefined;
  mode: Mode;
};

export type Warning = { line: number; label: string; text: string };
export type FileChange = {
  path: string;
  before: number;
  after: number;
  changed: boolean;
  warnings: readonly Warning[];
  /** Hunks from the file on disk to the rewrite; dry runs only. */
  diff?: string;
};
export type Edit = { start: number; end: number; text: string; imports: readonly string[] };
export type ChainStep = { method: string; argsText: string; argCount: number };
export type PipelinePart = { importName: string; text: string };

export type ComputedChange = {
  next: string;
  before: number;
  after: number;
  changed: boolean;
  warnings: readonly Warning[];
};

export type ModeStrategy = {
  countBefore: (src: string) => number;
  earlyExit: (src: string, before: number) => boolean;
  transform: (src: string, jsx: boolean) => string;
  warnings: (next: string, jsx: boolean) => readonly Warning[];
  countAfter: (next: string) => number;
};

export type PkgChange = { path: string; removed: string[]; addedAs: string; diff?: string };
export type PkgUpdate = { json: Record<string, unknown>; removed: readonly string[] };
export type ComputedPkg = {
  json: Record<string, unknown>;
  removed: readonly string[];
  fileSpec: string;
};

export type ArgState = {
  positional: readonly string[];
  dry: boolean;
  modes: readonly Mode[];
  onrails: string | undefined;
  unknown: readonly string[];
};
export type EditAcc = { src: string; imports: Set<string> };
