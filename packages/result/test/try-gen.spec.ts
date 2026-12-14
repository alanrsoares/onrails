import { describe, expect, it } from "bun:test";
import { err, ok } from "../src/result.js";
import { $, tryGen, yieldResult } from "../src/try-gen.js";

describe("tryGen", () => {
  it("short-circuits on first Err", () => {
    const out = tryGen(() => {
      yieldResult(err<number, string>("a"));
      return ok<number, string>(99);
    });
    expect(out).toEqual(err<number, string>("a"));
  });

  it("returns final Ok", () => {
    const out = tryGen(() => {
      const n = yieldResult(ok(2));
      return ok(n * 3);
    });
    expect(out).toEqual(ok(6));
  });

  it("$ aliases yieldResult", () => {
    const out = tryGen(() => {
      const n = $(ok(2));
      return ok(n * 3);
    });
    expect(out).toEqual(ok(6));
  });
});

describe("tryGen generator form", () => {
  const fail = (e: string) => err<number, string>(e);

  it.each([
    {
      label: "all Ok returns the final result",
      a: ok(2),
      b: ok(3),
      expected: ok(5),
      reached: true,
    },
    {
      label: "first Err short-circuits",
      a: fail("a"),
      b: ok(3),
      expected: err("a"),
      reached: false,
    },
    {
      label: "later Err short-circuits",
      a: ok(2),
      b: fail("b"),
      expected: err("b"),
      reached: false,
    },
  ])("$label", ({ a, b, expected, reached }) => {
    let end = false;
    const out = tryGen(function* ($) {
      const x = yield* $(a);
      const y = yield* $(b);
      end = true;
      return ok(x + y);
    });
    expect({ out, end }).toEqual({ out: expected, end: reached });
  });

  it("runs finally clauses on short-circuit", () => {
    const log: string[] = [];
    tryGen(function* ($) {
      try {
        yield* $(fail("e"));
        return ok(1);
      } finally {
        log.push("cleanup");
      }
    });
    expect(log).toEqual(["cleanup"]);
  });

  it("still honours the throwing $ inside a generator", () => {
    // biome-ignore lint/correctness/useYield: tests the throwing $ inside a generator block
    const out = tryGen(function* () {
      $(fail("thrown"));
      return ok<number, string>(1);
    });
    expect(out).toEqual(fail("thrown"));
  });

  it("rethrows a defect", () => {
    expect(() =>
      // biome-ignore lint/correctness/useYield: the block fails before any yield
      tryGen(function* () {
        throw new Error("boom");
      }),
    ).toThrow("boom");
  });
});
