/** Type and runtime helpers behind `ResultAsync.combine*`. */

import type { ResultAsync } from "../async.js";
import { isErr } from "../result.js";
import type { Result } from "../types.js";
import { mkErr, mkOk } from "./ctor.js";
import type { InferErr, InferOk } from "./infer.js";

export type AnyResultAsync = ResultAsync<unknown, unknown>;

/**
 * Mirrors the sync `CombineTuple` in `../collections.ts`: the element check
 * lives in the RETURN type, never in the parameter constraint. A
 * `ResultAsync<unknown, unknown>` constraint contextually types the arguments
 * and widens `okAsync(1)`'s defaulted `E = never` to `unknown`, so call sites
 * would need hoisted intermediates to keep their error union.
 */
export type CombineTupleAsync<R extends readonly unknown[]> = R[number] extends AnyResultAsync
  ? ResultAsync<{ [K in keyof R]: InferOk<R[K]> }, InferErr<R[number]>>
  : never;

/** Mirrors `TupleGuard` in `../collections.ts` — see the note there. */
export type AsyncTupleGuard<R extends readonly unknown[]> = R[number] extends AnyResultAsync
  ? []
  : [error: "expected an array of ResultAsync values"];

/** Collapses settled results left-to-right, short-circuiting on the first `Err`. */
export const sequenceSettled = (
  settled: readonly Result<unknown, unknown>[],
): Result<unknown[], unknown> => {
  const values: unknown[] = [];
  for (const result of settled) {
    if (isErr(result)) {
      return mkErr(result.error);
    }
    values.push(result.value);
  }
  return mkOk(values);
};
