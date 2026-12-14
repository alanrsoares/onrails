import { describe, expect, it } from "bun:test";
import {
  andThen,
  compact,
  compactMap,
  filter,
  flatMap,
  fromNullable,
  isNone,
  isSome,
  map,
  match,
  none,
  optional,
  orElse,
  some,
  tap,
  tapNone,
  unwrap,
  unwrapOr,
} from "../src/maybe.js";

describe("Maybe", () => {
  it("some / none tags", () => {
    expect(some(1)._tag).toBe("Some");
    expect(none()._tag).toBe("None");
  });

  it("fromNullable", () => {
    expect(isSome(fromNullable("x"))).toBe(true);
    expect(isNone(fromNullable(null))).toBe(true);
    expect(isNone(fromNullable(undefined))).toBe(true);
  });

  it("map / flatMap / andThen", () => {
    const mapped = map(some(2), (n) => n + 1);
    expect(isSome(mapped) && mapped.value).toBe(3);
    expect(isNone(map(none<number>(), (n) => n + 1))).toBe(true);
    const chained = flatMap(some(2), (n) => some(String(n)));
    expect(isSome(chained) && chained.value).toBe("2");
    expect(isNone(andThen(none<number>(), () => some("x")))).toBe(true);
  });

  it("match", () => {
    expect(
      match(
        some(1),
        (v) => v + 1,
        () => 0,
      ),
    ).toBe(2);
    expect(
      match(
        none<number>(),
        () => 1,
        () => 0,
      ),
    ).toBe(0);
  });

  it("unwrapOr / unwrap", () => {
    expect(unwrapOr(none<number>(), 0)).toBe(0);
    expect(unwrapOr(0)(none<number>())).toBe(0);
    expect(unwrapOr(0)(some(5))).toBe(5);
    expect(unwrap(some("ok"))).toBe("ok");
    expect(() => unwrap(none())).toThrow("Called unwrap on None");
  });

  it("compact drops None", () => {
    expect(compact([some(1), none(), some(2)])).toEqual([1, 2]);
  });

  it("compactMap maps then compacts", () => {
    expect(compactMap([1, 2, 3], (n) => (n % 2 === 0 ? some(n) : none<number>()))).toEqual([2]);
  });

  it("optional lifts nullable then binds", () => {
    expect(optional("x", (s) => some(s.length))).toEqual(some(1));
    expect(optional(null, (s) => some(s))).toEqual(none());
  });
});

describe("Maybe tap", () => {
  it("tap runs effect on Some and passes the Maybe through", () => {
    let seen: number | undefined;
    const out = tap(some(2), (n) => {
      seen = n;
    });
    expect(seen).toBe(2);
    expect(out).toEqual(some(2));
  });

  it("tap is a no-op on None", () => {
    let called = false;
    const out = tap(none<number>(), () => {
      called = true;
    });
    expect(called).toBe(false);
    expect(isNone(out)).toBe(true);
  });

  it("tap is dual-form (curried)", () => {
    const log: number[] = [];
    const collect = tap<number>((n) => log.push(n));
    expect(collect(some(5))).toEqual(some(5));
    expect(isNone(collect(none<number>()))).toBe(true);
    expect(log).toEqual([5]);
  });

  it("tapNone runs effect on None only", () => {
    let misses = 0;
    const onMiss = tapNone<number>(() => {
      misses += 1;
    });
    expect(onMiss(none<number>())).toEqual(none());
    expect(onMiss(some(1))).toEqual(some(1));
    expect(misses).toBe(1);
  });

  it("tapNone data-first runs effect on None only", () => {
    let misses = 0;
    const outNone = tapNone(none<number>(), () => {
      misses += 1;
    });
    expect(outNone).toEqual(none());
    expect(misses).toBe(1);

    const outSome = tapNone(some(1), () => {
      misses += 1;
    });
    expect(outSome).toEqual(some(1));
    expect(misses).toBe(1);
  });
});

describe("Maybe orElse", () => {
  it.each([
    { label: "Some passes through", m: some(1), expected: some(1), calls: 0 },
    { label: "None runs the fallback", m: none<number>(), expected: some(2), calls: 1 },
  ])("$label", ({ m, expected, calls }) => {
    let ran = 0;
    const out = orElse(m, () => {
      ran += 1;
      return some(2);
    });
    expect({ out, ran }).toEqual({ out: expected, ran: calls });
  });

  it("chains lookups until one hits", () => {
    const cache = () => none<string>();
    const disk = () => some("disk");
    expect(
      cache()
        .orElse(disk)
        .orElse(() => some("net")),
    ).toEqual(some("disk"));
  });
});

describe("Maybe filter", () => {
  const even = (n: number) => n % 2 === 0;
  it.each([
    { label: "Some that passes stays Some", m: some(2), expected: some(2) },
    { label: "Some that fails becomes None", m: some(3), expected: none<number>() },
    { label: "None stays None", m: none<number>(), expected: none<number>() },
  ])("$label", ({ m, expected }) => {
    expect(filter(m, even)).toEqual(expected);
  });

  it("does not call the predicate on None", () => {
    let calls = 0;
    filter(none<number>(), () => {
      calls += 1;
      return true;
    });
    expect(calls).toBe(0);
  });
});
