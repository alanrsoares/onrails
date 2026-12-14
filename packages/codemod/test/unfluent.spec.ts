import { describe, expect, it } from "bun:test";
import { parseArgs } from "../src/cli.js";
import { computeFileChange } from "../src/file-change.js";
import { collectFluentWarnings, rewriteFluentChains } from "../src/unfluent.js";

const RF = 'import { fluent } from "@onrails/result/fluent";\n';
const MF = 'import { fluent } from "@onrails/maybe/fluent";\n';

const REWRITES = [
  {
    label: "toResult terminal is dropped",
    src: `${RF}const a = fluent(r).map(f).mapErr(g).toResult();`,
    out: "const a = r.map(f).mapErr(g);",
  },
  {
    label: "toMaybe terminal is dropped",
    src: `${MF}const a = fluent(m).flatMap(f).tapNone(g).toMaybe();`,
    out: "const a = m.flatMap(f).tapNone(g);",
  },
  {
    label: "match terminal stays as the carrier method",
    src: `${RF}const a = fluent(r).andThen(f).match(onOk, onErr);`,
    out: "const a = r.andThen(f).match(onOk, onErr);",
  },
  {
    label: "unwrapOr terminal on the bare wrapper",
    src: `${MF}const a = fluent(m).unwrapOr(0);`,
    out: "const a = m.unwrapOr(0);",
  },
  {
    label: "result property is dropped",
    src: `${RF}const a = fluent(r).bimap(f, g).result;`,
    out: "const a = r.bimap(f, g);",
  },
  {
    label: "non-member argument is parenthesized",
    src: `${RF}const a = fluent(x ?? y).map(f).toResult();`,
    out: "const a = (x ?? y).map(f);",
  },
  {
    label: "call argument needs no parentheses",
    src: `${RF}const a = fluent(parse(s)).tap(log).toResult();`,
    out: "const a = parse(s).tap(log);",
  },
  {
    label: "aliased import",
    src: 'import { fluent as F } from "@onrails/result/fluent";\nconst a = F(r).recover(h).toResult();',
    out: "const a = r.recover(h);",
  },
  {
    label: "bracket nested in a callback",
    src: `${RF}const a = fluent(r).flatMap((v) => fluent(g(v)).map(h).toResult()).toResult();`,
    out: "const a = r.flatMap((v) => g(v).map(h));",
  },
  {
    label: "type specifiers keep the import",
    src: 'import { fluent, type FluentResult } from "@onrails/result/fluent";\nconst a = fluent(r).toResult();',
    out: 'import { type FluentResult } from "@onrails/result/fluent";\nconst a = r;',
  },
];

const UNTOUCHED = [
  { label: "escaping return", src: `${RF}const w = () => fluent(r).map(f);` },
  { label: "toString terminal", src: `${MF}const s = fluent(m).map(f).toString();` },
  {
    label: "fluent from another package",
    src: 'import { fluent } from "x";\nfluent(r).toResult();',
  },
  { label: "no fluent import", src: "const a = fluent(r).toResult();" },
];

describe("rewriteFluentChains", () => {
  it.each(REWRITES)("rewrites: $label", ({ src, out }) => {
    expect(rewriteFluentChains(src)).toBe(out);
  });

  it.each(UNTOUCHED)("leaves untouched: $label", ({ src }) => {
    expect(rewriteFluentChains(src)).toBe(src);
  });

  it("keeps the import while one bracket is left", () => {
    const src = `${RF}const a = fluent(r).toResult();\nconst w = fluent(r);`;
    expect(rewriteFluentChains(src)).toBe(`${RF}const a = r;\nconst w = fluent(r);`);
  });

  it("is idempotent", () => {
    const once = rewriteFluentChains(
      `${RF}const a = fluent(r).map(f).toResult();\nconst w = fluent(r);`,
    );
    expect(rewriteFluentChains(once)).toBe(once);
  });

  it("parses tsx", () => {
    const src = `${MF}const el = <b>{fluent(m).unwrapOr("")}</b>;`;
    expect(rewriteFluentChains(src, true)).toBe('const el = <b>{m.unwrapOr("")}</b>;');
  });
});

describe("collectFluentWarnings", () => {
  it("reports each bracket left in place, with its line", () => {
    const src = `${RF}const a = fluent(r).toResult();\nconst s = fluent(r).toString();`;
    expect(collectFluentWarnings(rewriteFluentChains(src)).map((w) => [w.line, w.text])).toEqual([
      [3, "fluent(r)"],
    ]);
  });
});

describe("fluent mode wiring", () => {
  it("--fluent selects the mode", () => {
    const r = parseArgs(["dir", "--fluent"]);
    expect(r._tag === "Ok" && r.value.mode).toBe("fluent");
  });

  it("skips files without a fluent subpath", () => {
    expect(computeFileChange("const a = 1;", "fluent")._tag).toBe("None");
  });

  it("reports a change with warnings", () => {
    const c = computeFileChange(`${RF}const a = fluent(r).toResult();\nfluent(r);`, "fluent");
    expect(c._tag === "Some" && [c.value.changed, c.value.warnings.length]).toEqual([true, 1]);
  });
});
