import { describe, expect, it } from "bun:test";
import tsParser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import pkg from "../package.json";
import plugin, { configs } from "../src/index.js";

describe("plugin entry", () => {
  it("reports the package version, which ESLint uses in its cache key", () => {
    expect(plugin.meta.version).toBe(pkg.version);
  });

  it("exposes the recommended preset on the default export", () => {
    expect(plugin.configs.recommended).toBe(configs.recommended);
  });

  it("the recommended preset enables every rule", () => {
    const enabled = Object.keys(configs.recommended.rules ?? {}).map((id) => id.split("/").pop());
    expect(enabled.sort()).toEqual(Object.keys(plugin.rules).sort());
  });

  it("the README preset lints a TypeScript file", () => {
    const config = [
      { files: ["**/*.ts"], languageOptions: { parser: tsParser } },
      plugin.configs.recommended,
    ];
    const messages = new Linter().verify(
      "type X = Promise<Result<number, Error>>;",
      config,
      "a.ts",
    );
    expect(messages.map((m) => m.ruleId)).toEqual(["@onrails/result/no-promise-result"]);
  });
});
