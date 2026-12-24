#!/usr/bin/env bun
/**
 * Bun version guard. Before 1.3.9, `bun run --parallel` runs only its first
 * script and exits 0, so `bun run check` would pass without lint or tests.
 */
import { engines } from "../package.json";

export const isSupported = (version: string): boolean =>
  Bun.semver.satisfies(version, engines.bun);

if (import.meta.main && !isSupported(Bun.version)) {
  console.error(`✗ Bun ${engines.bun} is required, found ${Bun.version}. Run \`bun upgrade\`.`);
  process.exit(1);
}
