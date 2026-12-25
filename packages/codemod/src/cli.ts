import { stat } from "node:fs/promises";
import { relative, resolve } from "node:path";
import * as Maybe from "@onrails/maybe";
import { match } from "@onrails/pattern";
import { err, isErr, ok, type Result, ResultAsync, tryAsync } from "@onrails/result";
import { Glob } from "bun";
import { CODE_EXT, JSX_EXT, SKIP } from "./constants.js";
import { computeFileChange, toFileChange } from "./file-change.js";
import { diffWithDisk, readFileText, toError, writeFileText } from "./io.js";
import { localDepSpec, publishedDepSpec, rewritePkg } from "./pkg.js";
import type { ArgState, Args, FileChange, Mode, PkgChange } from "./types.js";

const ONRAILS_FLAG = "--onrails=";

const applyArg = (s: ArgState, a: string): ArgState =>
  match(a)
    .returnType<ArgState>()
    .withOneOf(["--dry", "--dry-run", "-n"], () => ({ ...s, dry: true }))
    .with("--to-native", () => ({ ...s, modes: [...s.modes, "native"] }))
    .with("--tersify", () => ({ ...s, modes: [...s.modes, "tersify"] }))
    .with("--literals", () => ({ ...s, modes: [...s.modes, "literals"] }))
    .with("--fluent", () => ({ ...s, modes: [...s.modes, "fluent"] }))
    .with(
      (x) => x.startsWith(ONRAILS_FLAG) && x !== ONRAILS_FLAG,
      (x) => ({ ...s, onrails: resolve(x.slice(ONRAILS_FLAG.length)) }),
    )
    .with(
      (x) => !x.startsWith("-"),
      (x) => ({ ...s, positional: [...s.positional, x] }),
    )
    .otherwise((x) => ({ ...s, unknown: [...s.unknown, x] }));

const USAGE =
  "usage: onrails-codemod-neverthrow <target-dir> [--dry] [--to-native | --tersify | --literals | --fluent] [--onrails=<path>]";

export function parseArgs(argv: readonly string[]): Result<Args, string> {
  const initial: ArgState = {
    positional: [],
    dry: false,
    modes: [],
    onrails: undefined,
    unknown: [],
  };
  const { positional, dry, modes, onrails, unknown } = argv.reduce(applyArg, initial);
  const [target] = positional;
  // An ignored flag is not harmless here: a misspelled `--dry` would write files.
  if (unknown.length > 0) return err(`unknown option: ${unknown.join(", ")}\n${USAGE}`);
  if (new Set(modes).size > 1) return err(`pick one mode, got: ${modes.join(", ")}\n${USAGE}`);
  return target === undefined || positional.length > 1
    ? err(USAGE)
    : ok({ target: resolve(target), dry, onrails, mode: modes[0] ?? "compat" });
}

const shouldSkip = (path: string) => path.split("/").some((seg) => SKIP.has(seg));

async function* walk(root: string): AsyncGenerator<string> {
  const glob = new Glob("**/*");
  for await (const rel of glob.scan({ cwd: root, dot: false, onlyFiles: true })) {
    if (!shouldSkip(rel)) yield `${root}/${rel}`;
  }
}

const rewriteCode = (
  path: string,
  dry: boolean,
  mode: Mode,
): ResultAsync<Maybe.Maybe<FileChange>, Error> =>
  readFileText(path).flatMap((src) =>
    Maybe.match(
      computeFileChange(src, mode, JSX_EXT.test(path)),
      (c) => {
        const change = toFileChange(path, c);
        if (!c.changed) return ResultAsync.ok<Maybe.Maybe<FileChange>, Error>(Maybe.some(change));
        return dry
          ? diffWithDisk(path, c.next).map((diff) => Maybe.some({ ...change, diff }))
          : writeFileText(path, c.next).map(() => Maybe.some(change));
      },
      () => ResultAsync.ok<Maybe.Maybe<FileChange>, Error>(Maybe.none()),
    ),
  );

const collectInto =
  <T>(into: T[], failed: string[], file: string) =>
  (r: ResultAsync<Maybe.Maybe<T>, Error>): Promise<void> =>
    r.match(
      (m) => void Maybe.tap(m, (c) => into.push(c)),
      (e) => {
        failed.push(file);
        console.error(`error processing ${file}:`, e.message);
      },
    );

const isDirectory = (path: string): Promise<boolean> =>
  tryAsync(() => stat(path), toError).match(
    (s) => s.isDirectory(),
    () => false,
  );

const printReport = (
  { target, dry, mode }: Args,
  codeChanges: readonly FileChange[],
  pkgChanges: readonly PkgChange[],
): void => {
  const label = dry ? "DRY" : "APPLY";
  console.log(`[${label}] target=${target}`);
  console.log(`[${label}] mode=${mode}`);
  const changedCodeCount = codeChanges.filter((c) => c.changed).length;
  console.log(`[${label}] code files changed: ${changedCodeCount}`);
  if (mode === "native") {
    console.log(`[${label}] code files reported only: ${codeChanges.length - changedCodeCount}`);
  }
  for (const c of codeChanges) {
    console.log(`  ${relative(target, c.path)}  (${c.before} import${c.before === 1 ? "" : "s"})`);
    for (const warning of c.warnings) {
      console.log(`    TODO line ${warning.line}: ${warning.label}: ${warning.text}`);
    }
    if (c.diff) console.log(c.diff);
  }
  if (mode === "compat") {
    console.log(`[${label}] package.json updated: ${pkgChanges.length}`);
    for (const c of pkgChanges) {
      console.log(`  ${relative(target, c.path)}  [${c.removed.join(", ")}] -> ${c.addedAs}`);
      if (c.diff) console.log(c.diff);
    }
  }
  if (dry) console.log(`[${label}] no files written. re-run without --dry to apply.`);
};

const fail = (message: string): never => {
  console.error(message);
  process.exit(2);
};

export async function main() {
  const argv = Bun.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(USAGE);
    return;
  }
  const parsed = parseArgs(argv);
  if (isErr(parsed)) return fail(parsed.error);
  const { target, dry, onrails, mode } = parsed.value;
  if (!(await isDirectory(target))) return fail(`not a directory: ${target}`);
  const codeChanges: FileChange[] = [];
  const pkgChanges: PkgChange[] = [];
  const failed: string[] = [];
  for await (const file of walk(target)) {
    if (mode === "compat" && file.endsWith("/package.json")) {
      const spec =
        onrails === undefined ? publishedDepSpec() : ResultAsync.ok(localDepSpec(file, onrails));
      await collectInto(pkgChanges, failed, file)(spec.flatMap((s) => rewritePkg(file, s, dry)));
    } else if (CODE_EXT.test(file))
      await collectInto(codeChanges, failed, file)(rewriteCode(file, dry, mode));
  }
  printReport(parsed.value, codeChanges, pkgChanges);
  if (failed.length > 0) {
    console.error(
      `${failed.length} file${failed.length === 1 ? "" : "s"} failed, see the errors above`,
    );
    process.exitCode = 1;
  }
}
