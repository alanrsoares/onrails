#!/usr/bin/env bun
/**
 * Bun version guard. Before 1.3.9, `bun run --parallel` runs only its first
 * script and exits 0, so `bun run check` would pass without lint or tests.
 */
import { engines } from "../package.json";

if (!Bun.semver.satisfies(Bun.version, engines.bun)) {
  console.error(`✗ Bun ${engines.bun} is required, found ${Bun.version}. Run \`bun upgrade\`.`);
  process.exit(1);
}
