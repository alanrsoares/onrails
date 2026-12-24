import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { type Maybe, match, none, some } from "@onrails/maybe";
import { type Result, ResultAsync, trySync } from "@onrails/result";
import { DEP_KEYS } from "./constants.js";
import { diffWithDisk, readFileText, toError, writeFileText } from "./io.js";
import type { ComputedPkg, PkgChange, PkgUpdate } from "./types.js";

const reorderDeps = (deps: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b)));

export const parsePackageJson = (raw: string): Result<Record<string, unknown>, Error> =>
  trySync(() => JSON.parse(raw) as Record<string, unknown>, toError);

const applyDepRewrite =
  (fileSpec: string) =>
  (acc: PkgUpdate, key: string): PkgUpdate => {
    const deps = acc.json[key] as Record<string, string> | undefined;
    if (!deps || typeof deps !== "object" || !("neverthrow" in deps)) return acc;
    const { neverthrow: _drop, ...rest } = deps;
    return {
      json: { ...acc.json, [key]: reorderDeps({ ...rest, "@onrails/result": fileSpec }) },
      removed: [...acc.removed, key],
    };
  };

/** Dependency spec that points the `package.json` at `path` to a local checkout. */
export const localDepSpec = (path: string, onrailsAbs: string): string =>
  `file:${relative(path.replace(/\/package\.json$/, ""), onrailsAbs)}`;

/** Caret range for the `@onrails/result` this codemod is installed with. */
export const publishedDepSpec = (): ResultAsync<string, Error> =>
  readFileText(fileURLToPath(new URL("../package.json", import.meta.resolve("@onrails/result"))))
    .flatMap((raw) => ResultAsync.fromResult(parsePackageJson(raw)))
    .map((json) => `^${String(json["version"])}`);

export const computePkgRewrite = (
  json: Record<string, unknown>,
  path: string,
  onrailsAbs: string,
): Maybe<ComputedPkg> => replaceNeverthrowDep(json, localDepSpec(path, onrailsAbs));

export const replaceNeverthrowDep = (
  json: Record<string, unknown>,
  fileSpec: string,
): Maybe<ComputedPkg> => {
  const updated = DEP_KEYS.reduce(applyDepRewrite(fileSpec), { json, removed: [] } as PkgUpdate);
  return updated.removed.length === 0
    ? none()
    : some({ json: updated.json, removed: updated.removed, fileSpec });
};

const toPkgChange = (path: string, c: ComputedPkg): PkgChange => ({
  path,
  removed: [...c.removed],
  addedAs: c.fileSpec,
});

export const rewritePkg = (
  path: string,
  depSpec: string,
  dry: boolean,
): ResultAsync<Maybe<PkgChange>, Error> =>
  readFileText(path)
    .flatMap((raw) => ResultAsync.fromResult(parsePackageJson(raw)))
    .flatMap((json) =>
      match(
        replaceNeverthrowDep(json, depSpec),
        (c) => {
          const change = toPkgChange(path, c);
          const next = `${JSON.stringify(c.json, null, 2)}\n`;
          return dry
            ? diffWithDisk(path, next).map((diff) => some({ ...change, diff }))
            : writeFileText(path, next).map(() => some(change));
        },
        () => ResultAsync.ok<Maybe<PkgChange>, Error>(none()),
      ),
    );
