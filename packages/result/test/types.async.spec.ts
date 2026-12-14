import { describe, it } from "bun:test";
import { expectType, type TypeEqual } from "ts-expect";
import { ResultAsync } from "../src/async.js";
import { tryAsync } from "../src/async-lift.js";
import { err, ok } from "../src/result.js";

describe("ResultAsync types", () => {
  it("ok and err static factories", () => {
    const ra = ResultAsync.ok(1);
    const rb = ResultAsync.err("x");
    expectType<TypeEqual<typeof ra, ResultAsync<1, never>>>(true);
    expectType<TypeEqual<typeof rb, ResultAsync<never, "x">>>(true);
  });

  it("fromPromise maps rejection", () => {
    const ra = ResultAsync.fromPromise(Promise.resolve(1), (e) => String(e));
    expectType<TypeEqual<typeof ra, ResultAsync<number, string>>>(true);
  });

  it("tryAsync defaults rejection type to Error", () => {
    const ra = tryAsync(Promise.resolve(1));
    const rb = tryAsync(Promise.resolve(1), (e) => String(e));
    expectType<TypeEqual<typeof ra, ResultAsync<number, Error>>>(true);
    expectType<TypeEqual<typeof rb, ResultAsync<number, string>>>(true);
  });

  it("combineTuple and combineTupleParallel preserve tuple shape and union errors", () => {
    const a = ResultAsync.ok<number, "a">(1);
    const b = ResultAsync.ok<string, "b">("x");
    const combined = ResultAsync.combineTuple([a, b]);
    const paralleled = ResultAsync.combineTupleParallel([a, b]);

    expectType<TypeEqual<typeof combined, ResultAsync<readonly [number, string], "a" | "b">>>(true);
    expectType<TypeEqual<typeof paralleled, ResultAsync<readonly [number, string], "a" | "b">>>(
      true,
    );
  });

  it("flatMap unions errors from inner Result", () => {
    const ra = ResultAsync.ok(1).flatMap((n) =>
      n > 0 ? ok(String(n)) : err({ code: 1 as const }),
    );
    expectType<TypeEqual<typeof ra, ResultAsync<string, { readonly code: 1 }>>>(true);
  });

  it("map changes success type", () => {
    const ra = ResultAsync.ok(1).map((n) => String(n));
    expectType<TypeEqual<typeof ra, ResultAsync<string, never>>>(true);
  });

  it("recover and tap preserve async track types", () => {
    const recovered = ResultAsync.err<number, string>("x").recover((error) =>
      error.length > 0 ? ResultAsync.ok(0) : ResultAsync.err({ kind: "empty" as const }),
    );
    const tapped = ResultAsync.ok<number, string>(1).tap(() => undefined);
    const tappedErr = ResultAsync.err<number, string>("x").tapErr(() => undefined);

    expectType<TypeEqual<typeof recovered, ResultAsync<number, { readonly kind: "empty" }>>>(true);
    expectType<TypeEqual<typeof tapped, ResultAsync<number, string>>>(true);
    expectType<TypeEqual<typeof tappedErr, ResultAsync<number, string>>>(true);
  });
});

describe("ResultAsync.never types", () => {
  it("never is typed in both channels and infers from context", () => {
    const explicit = ResultAsync.never<number, "e">();
    const contextual: ResultAsync<string, "x"> = ResultAsync.never();
    const bare = ResultAsync.never();

    expectType<TypeEqual<typeof explicit, ResultAsync<number, "e">>>(true);
    expectType<ResultAsync<string, "x">>(contextual);
    expectType<TypeEqual<typeof bare, ResultAsync<never, never>>>(true);
  });
});

describe("tryAsync function form types", () => {
  it("tryAsync function form infers T from the returned promise", () => {
    const ra = tryAsync(() => Promise.resolve(1));
    const rb = tryAsync(
      async () => "x",
      (e) => String(e),
    );
    expectType<TypeEqual<typeof ra, ResultAsync<number, Error>>>(true);
    expectType<TypeEqual<typeof rb, ResultAsync<string, string>>>(true);
  });
});
