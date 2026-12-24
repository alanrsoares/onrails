import { readFileSync } from "node:fs";
import "@onrails/result";

declare const r: { chain(fn: (v: unknown) => unknown): unknown; isOk(): Promise<boolean> };

export const raw = readFileSync("x");
export const a = r.chain(() => {});
export const b = r.isOk();
