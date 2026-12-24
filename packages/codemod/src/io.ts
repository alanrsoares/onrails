import { ok, ResultAsync } from "@onrails/result";

export const toError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

export const readFileText = (path: string): ResultAsync<string, Error> =>
  ResultAsync.fromPromise(Bun.file(path).text(), toError);

export const writeFileText = (path: string, content: string): ResultAsync<unknown, Error> =>
  ResultAsync.fromPromise(Bun.write(path, content), toError);

const gitDiff = async (path: string, next: string): Promise<string> => {
  const git = Bun.spawn(
    // autocrlf would report every line of a CRLF file as changed
    [
      "git",
      "-c",
      "core.autocrlf=false",
      "diff",
      "--no-index",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--",
      path,
      "-",
    ],
    { stdin: Buffer.from(next), stdout: "pipe", stderr: "ignore" },
  );
  const out = await new Response(git.stdout).text();
  // drop the header: the report names the file already
  return out.slice(out.indexOf("\n@@") + 1);
};

const NO_DIFF = "(no diff: git is not available)\n";

/** Diff hunks from the file on disk to `next`. Never fails: without git a dry run still lists files. */
export const diffWithDisk = (path: string, next: string): ResultAsync<string, never> =>
  ResultAsync.fromPromise(gitDiff(path, next), toError)
    .map((diff) => diff || NO_DIFF)
    .recover(() => ok(NO_DIFF));
