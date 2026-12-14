import { describe, it } from "bun:test";
import { expectType, type TypeEqual } from "ts-expect";
import {
  type andThen,
  filter,
  find,
  flatMap,
  fromNullable,
  head,
  type Maybe,
  map,
  match,
  none,
  orElse,
  some,
  tap,
  unwrapOr,
} from "../src/maybe.js";

describe("Maybe types", () => {
  it("tags infer Maybe variants", () => {
    const s = some(1);
    const n = none<string>();
    expectType<TypeEqual<typeof s, Maybe<number>>>(true);
    expectType<TypeEqual<typeof n, Maybe<string>>>(true);
  });

  it("map changes inner type", () => {
    const m = map(some(1), (n) => String(n));
    type Out = typeof m;
    expectType<TypeEqual<Out, Maybe<string>>>(true);
  });

  it("flatMap unions inner types", () => {
    const m = flatMap(some(1), (n) => (n > 0 ? some(String(n)) : none()));
    type Out = typeof m;
    expectType<TypeEqual<Out, Maybe<string>>>(true);
  });

  it("andThen is flatMap", () => {
    expectType<TypeEqual<typeof andThen, typeof flatMap>>(true);
  });

  it("fromNullable strips null and undefined", () => {
    const m = fromNullable("x" as string | null);
    type Out = typeof m;
    expectType<TypeEqual<Out, Maybe<string>>>(true);
  });

  it("match preserves handler return type", () => {
    const out = match(
      some(1),
      (v) => v + 1,
      () => 0,
    );
    expectType<TypeEqual<typeof out, number>>(true);
  });

  it("unwrapOr returns default type on None", () => {
    const v = unwrapOr(none<number>(), 0);
    expectType<TypeEqual<typeof v, number>>(true);
  });
});

describe("Maybe tap types", () => {
  it("tap data-first preserves the Maybe type", () => {
    const m = tap(some(1), (n) => void n);
    expectType<TypeEqual<typeof m, Maybe<number>>>(true);
  });

  it("tap curried returns a Maybe-to-Maybe endomorphism", () => {
    const run = tap<number>((n) => void n);
    expectType<TypeEqual<typeof run, (maybe: Maybe<number>) => Maybe<number>>>(true);
  });
});

describe("Maybe unwrapOr types", () => {
  it("same-type default stays T", () => {
    const v = unwrapOr(some(1), 0);
    expectType<TypeEqual<typeof v, number>>(true);
  });

  it("data-first widens to T | U", () => {
    const v = unwrapOr(some(1), null);
    expectType<TypeEqual<typeof v, number | null>>(true);
  });

  it("curried widens to T | U", () => {
    const v = unwrapOr("none" as const)(some(1));
    expectType<TypeEqual<typeof v, number | "none">>(true);
  });

  it("method widens to T | U", () => {
    const v = some(1).unwrapOr(undefined);
    expectType<TypeEqual<typeof v, number | undefined>>(true);
  });
});

describe("iterable lookups", () => {
  type Click = { type: "click"; x: number };
  type Key = { type: "key"; key: string };
  const events: readonly (Click | Key)[] = [];

  it("find with a type guard narrows", () => {
    const m = find(events, (e): e is Click => e.type === "click");
    expectType<TypeEqual<typeof m, Maybe<Click>>>(true);
  });

  it("find with a boolean predicate keeps the element type", () => {
    const m = find(events, (e) => e.type.length > 3);
    expectType<TypeEqual<typeof m, Maybe<Click | Key>>>(true);
  });

  it("curried find narrows", () => {
    const m = find((e: Click | Key): e is Key => e.type === "key")(events);
    expectType<TypeEqual<typeof m, Maybe<Key>>>(true);
  });

  it("head reads the iterable element type", () => {
    const m = head(new Set(["a"]));
    expectType<TypeEqual<typeof m, Maybe<string>>>(true);
  });
});

describe("orElse / filter types", () => {
  type Click = { type: "click"; x: number };
  type Key = { type: "key"; key: string };
  const ev = some<Click | Key>({ type: "key", key: "a" });

  it("orElse widens to T | U", () => {
    const m = orElse(some(1), () => some("a"));
    expectType<TypeEqual<typeof m, Maybe<number | string>>>(true);
  });

  it("curried orElse widens to T | U", () => {
    const m = orElse(() => some("a"))(some(1));
    expectType<TypeEqual<typeof m, Maybe<number | string>>>(true);
  });

  it("orElse method with the same type stays T", () => {
    const m = some(1).orElse(() => none());
    expectType<TypeEqual<typeof m, Maybe<number>>>(true);
  });

  it("filter with a type guard narrows (fn, curried, method)", () => {
    const isKey = (e: Click | Key): e is Key => e.type === "key";
    const a = filter(ev, isKey);
    const b = filter(isKey)(ev);
    const c = ev.filter(isKey);
    expectType<TypeEqual<typeof a, Maybe<Key>>>(true);
    expectType<TypeEqual<typeof b, Maybe<Key>>>(true);
    expectType<TypeEqual<typeof c, Maybe<Key>>>(true);
  });

  it("filter with a boolean predicate keeps T", () => {
    const m = ev.filter((e) => e.type.length > 3);
    expectType<TypeEqual<typeof m, Maybe<Click | Key>>>(true);
  });
});
