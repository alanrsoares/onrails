declare const r: { _unsafeUnwrap(o?: unknown): number; _unsafeUnwrapErr(o?: unknown): unknown };
declare const maybeR: typeof r | undefined;

export const a = maybeR?._unsafeUnwrap();
export const b = maybeR?._unsafeUnwrapErr();
export const c = r._unsafeUnwrap({ withStackTrace: true });
export const d = r._unsafeUnwrapErr({ withStackTrace: true });
