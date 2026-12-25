import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ENTRY = join(import.meta.dir, "../src/index.ts");
const RESULT_PKG = join(import.meta.dir, "../../result/package.json");
const NEVERTHROW = 'import { ok } from "neverthrow";\nexport const a = ok(1);\n';
const LODASH =
  'import _ from "lodash";\nexport const b = _.chain([1]).map((x) => x).value();\nexport const c = door.isOk();\n';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "onrails-codemod-"));
  await Bun.write(join(dir, "a.ts"), NEVERTHROW);
  await Bun.write(join(dir, "lodash.ts"), LODASH);
  await Bun.write(join(dir, "package.json"), '{"dependencies":{"neverthrow":"^8.0.0"}}');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const run = (...argv: string[]) => {
  const p = Bun.spawnSync([process.execPath, ENTRY, ...argv]);
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
};
const read = (name: string) => Bun.file(join(dir, name)).text();

describe("codemod CLI", () => {
  it.each(["--dry-run", "--dyr"])("%s never writes files", async (flag) => {
    run(dir, flag);
    expect(await read("a.ts")).toBe(NEVERTHROW);
  });

  it("--dry prints the changes and writes nothing", async () => {
    const { code, out } = run(dir, "--dry");
    expect(code).toBe(0);
    expect(out).toContain(
      '-import { ok } from "neverthrow";\n+import { ok } from "@onrails/result/compat/neverthrow";\n',
    );
    expect(out).toContain('+    "@onrails/result":');
    expect(out).not.toContain("diff --git");
    expect(await read("a.ts")).toBe(NEVERTHROW);
  });

  it("--dry still lists files when git is missing", () => {
    const p = Bun.spawnSync([process.execPath, ENTRY, dir, "--dry"], {
      env: { PATH: "/nonexistent" },
    });
    expect(p.exitCode).toBe(0);
    expect(p.stdout.toString()).toContain("a.ts  (1 import)\n(no diff: git is not available)");
  });

  it("depends on the published @onrails/result by default", async () => {
    const { version } = await Bun.file(RESULT_PKG).json();
    expect(run(dir).code).toBe(0);
    expect(JSON.parse(await read("package.json")).dependencies).toEqual({
      "@onrails/result": `^${version}`,
    });
  });

  it("depends on a local checkout with --onrails", async () => {
    run(dir, `--onrails=${join(dir, "vendor/result")}`);
    expect(JSON.parse(await read("package.json")).dependencies).toEqual({
      "@onrails/result": "file:vendor/result",
    });
  });

  it("--to-native leaves files without an onrails import alone", async () => {
    expect(run(dir, "--to-native").code).toBe(0);
    expect(await read("lodash.ts")).toBe(LODASH);
  });

  it.each([
    { label: "missing directory", target: "nope" },
    { label: "single file", target: "a.ts" },
  ])("names a bad target: $label", ({ target }) => {
    const r = run(join(dir, target));
    expect(r.code).toBe(2);
    expect(r.err).toBe(`not a directory: ${join(dir, target)}\n`);
  });

  it("--help prints usage and succeeds", () => {
    const r = run("--help");
    expect(r.code).toBe(0);
    expect(r.out).toContain("usage:");
  });
});

describe("codemod CLI failures", () => {
  it("exits 1 when a file fails, after processing the rest", async () => {
    await Bun.write(join(dir, "package.json"), "{broken");
    const r = run(dir);
    expect(r.code).toBe(1);
    expect(r.err).toContain(`error processing ${join(dir, "package.json")}:`);
    expect(r.err).toContain("1 file failed");
    expect(await read("a.ts")).toContain("@onrails/result/compat/neverthrow");
  });
});
