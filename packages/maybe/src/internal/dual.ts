/**
 * Owning module for the dual-form call idiom used across `@onrails/maybe`:
 * a function accepts either data-first (`map(m, fn)`) or curried data-last
 * (`map(fn)(m)`) invocation, dispatching on argument count against a fixed
 * `arity`.
 *
 * This is a deliberate twin of `packages/result/src/internal/dual.ts` — keep
 * the two in sync. No cross-package imports are allowed in this repo, so the
 * helper is vendored independently in each package rather than shared.
 */
export const dual = <F>(arity: number, body: (...args: never[]) => unknown): F => {
  // `(...args: never[]) => unknown` is the top function type, so every typed
  // body is assignable to the parameter — but it cannot be invoked with
  // `unknown` arguments. Re-view it through the shape the dispatcher actually
  // forwards; the constraint is that `body` only ever receives the arguments
  // the caller's overload annotation admitted.
  const run = body as (...args: readonly unknown[]) => unknown;
  // The caller's overload annotation on the exported const supplies the real
  // public type; internally the dispatcher stays `unknown`-typed.
  return (dispatchers[arity]?.(run) ?? variadic(arity, run)) as F;
};

type Body = (...args: readonly unknown[]) => unknown;

/**
 * Fixed-arity dispatchers. Rest params + spread cost ~3x per call on JSC, so
 * the arities in use get named parameters. `arguments.length` (not an
 * `undefined` check) decides the form, so `unwrapOr(r, undefined)` stays
 * data-first.
 */
const dispatchers: Readonly<Record<number, (run: Body) => unknown>> = {
  1: (run) =>
    function (this: void, self?: unknown): unknown {
      // biome-ignore lint/complexity/noArguments: arity check without rest-param allocation
      return arguments.length >= 1 ? run(self) : (s: unknown) => run(s);
    },
  2: (run) =>
    function (this: void, a?: unknown, b?: unknown): unknown {
      // biome-ignore lint/complexity/noArguments: arity check without rest-param allocation
      return arguments.length >= 2 ? run(a, b) : (self: unknown) => run(self, a);
    },
  3: (run) =>
    function (this: void, a?: unknown, b?: unknown, c?: unknown): unknown {
      // biome-ignore lint/complexity/noArguments: arity check without rest-param allocation
      return arguments.length >= 3 ? run(a, b, c) : (self: unknown) => run(self, a, b);
    },
};

const variadic =
  (arity: number, run: Body) =>
  (...args: readonly unknown[]): unknown =>
    args.length >= arity ? run(...args) : (self: unknown) => run(self, ...args);
