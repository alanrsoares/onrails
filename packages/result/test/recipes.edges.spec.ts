/**
 * Runtime + type assertions for the edge recipes in RECIPES.md (sections 19,
 * 21, 22). Recipe 18 needs @onrails/pattern and recipe 20 is test code itself;
 * both are compile-checked by scripts/check-doc-snippets.ts.
 */
import { describe, expect, it } from "bun:test";
import { expectType, type TypeEqual } from "ts-expect";
import { ResultAsync } from "../src/async.js";
import { Railway } from "../src/railway.js";
import { err, ok } from "../src/result.js";
import { Result, type ResultData } from "../src/types.js";

// Recipe 19 — carriers across a wire

describe("recipe 19 — Result.from after a JSON round-trip", () => {
  it.each([
    { label: "Ok", r: ok<number, string>(1) },
    { label: "Err", r: err<number, string>("x") },
  ])("$label: the copy has no methods, the lifted one does", ({ r }) => {
    const wire = JSON.parse(JSON.stringify(r)) as ResultData<number, string>;
    expect(typeof (wire as { map?: unknown }).map).toBe("undefined");
    expect(Result.from(wire).map((n) => n + 1)).toEqual(r.map((n) => n + 1));
  });
});

// Recipe 21 — retry with backoff

type RetryPolicy<E> = { attempts: number; delayMs: number; retryable: (e: E) => boolean };

const wait = (ms: number) =>
  ResultAsync.fromSafePromise<void>(new Promise((resolve) => setTimeout(resolve, ms)));

const retry = <T, E>(run: () => ResultAsync<T, E>, policy: RetryPolicy<E>): ResultAsync<T, E> =>
  run().recover((e) =>
    policy.attempts > 1 && policy.retryable(e)
      ? wait(policy.delayMs).flatMap(() =>
          retry(run, { ...policy, attempts: policy.attempts - 1, delayMs: policy.delayMs * 2 }),
        )
      : ResultAsync.err<T, E>(e),
  );

type FetchError = { kind: "network" } | { kind: "not_found" };

const flaky = (outcomes: readonly ("ok" | FetchError["kind"])[]) => {
  let calls = 0;
  const run = (): ResultAsync<string, FetchError> => {
    const next = outcomes[Math.min(calls, outcomes.length - 1)];
    calls += 1;
    return next === "ok" ? ResultAsync.ok("data") : ResultAsync.err({ kind: next ?? "network" });
  };
  return { run, calls: () => calls };
};

const policy: RetryPolicy<FetchError> = {
  attempts: 3,
  delayMs: 0,
  retryable: (e) => e.kind !== "not_found",
};

describe("recipe 21 — retry with backoff", () => {
  it.each([
    {
      label: "succeeds after retries",
      outcomes: ["network", "network", "ok"],
      calls: 3,
      expected: ok("data"),
    },
    {
      label: "stops at the attempt limit",
      outcomes: ["network"],
      calls: 3,
      expected: err({ kind: "network" }),
    },
    {
      label: "does not retry a non-retryable error",
      outcomes: ["not_found"],
      calls: 1,
      expected: err({ kind: "not_found" }),
    },
  ] as const)("$label", async ({ outcomes, calls, expected }) => {
    const f = flaky(outcomes);
    expect(await retry(f.run, policy)).toEqual(expected);
    expect(f.calls()).toBe(calls);
  });

  it("keeps the value and error types", () => {
    const r = retry(flaky(["ok"]).run, policy);
    expectType<TypeEqual<typeof r, ResultAsync<string, FetchError>>>(true);
  });
});

// Recipe 22 — concurrent named loads

type User = { id: string; teamId: string };
type LoadError = { kind: "network" } | { kind: "not_found" };

const page = (
  team: ResultAsync<{ name: string }, LoadError>,
  posts: ResultAsync<string[], LoadError>,
) =>
  Railway.fromAsync(
    "user",
    (): ResultAsync<User, LoadError> => ResultAsync.ok({ id: "u1", teamId: "t1" }),
  )
    .parallel({ team: () => team, posts: () => posts })
    .select(({ user, team, posts }) => ({ id: user.id, team: team.name, postCount: posts.length }));

describe("recipe 22 — Railway.parallel", () => {
  it("merges named branch values", async () => {
    expect(await page(ResultAsync.ok({ name: "Core" }), ResultAsync.ok(["a", "b"]))).toEqual(
      ok({ id: "u1", team: "Core", postCount: 2 }),
    );
  });

  it("fails with the first error in key order when several fail", async () => {
    const r = page(ResultAsync.err({ kind: "not_found" }), ResultAsync.err({ kind: "network" }));
    expect(await r).toEqual(err({ kind: "not_found" }));
  });

  it("types the output and error union", () => {
    const r = page(ResultAsync.ok({ name: "Core" }), ResultAsync.ok([]));
    expectType<
      TypeEqual<typeof r, ResultAsync<{ id: string; team: string; postCount: number }, LoadError>>
    >(true);
  });
});
