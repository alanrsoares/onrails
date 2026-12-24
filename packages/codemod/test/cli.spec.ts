import { describe, expect, it } from "bun:test";
import { isErr, isOk, unwrapErr, unwrapOk } from "@onrails/result";
import { parseArgs } from "../src/cli.js";

describe("parseArgs", () => {
  it("parses target with defaults", () => {
    const r = parseArgs(["/tmp/app"]);
    expect(isOk(r)).toBe(true);
    const args = unwrapOk(r);
    expect(args.target).toBe("/tmp/app");
    expect(args.dry).toBe(false);
    expect(args.mode).toBe("compat");
  });

  it("parses flags in any position", () => {
    const r = parseArgs(["--dry", "/tmp/app", "--to-native"]);
    const args = unwrapOk(r);
    expect(args.dry).toBe(true);
    expect(args.mode).toBe("native");
  });

  it("resolves --onrails to an absolute path", () => {
    const args = unwrapOk(parseArgs(["/tmp/app", "--onrails=/vendor/onrails"]));
    expect(args.onrails).toBe("/vendor/onrails");
  });

  it("returns Err with usage when no target is given", () => {
    const r = parseArgs(["--dry"]);
    expect(isErr(r)).toBe(true);
  });

  it("returns Err with usage on multiple targets", () => {
    expect(isErr(parseArgs(["a", "b"]))).toBe(true);
  });

  it.each(["--dry", "--dry-run", "-n"])("%s means dry", (flag) => {
    expect(unwrapOk(parseArgs(["/tmp/app", flag])).dry).toBe(true);
  });

  it.each([
    {
      label: "misspelled long flag",
      argv: ["/tmp/app", "--dyr"],
      message: "unknown option: --dyr",
    },
    { label: "unknown short flag", argv: ["/tmp/app", "-x"], message: "unknown option: -x" },
    {
      label: "empty path",
      argv: ["/tmp/app", "--onrails="],
      message: "unknown option: --onrails=",
    },
    {
      label: "two modes",
      argv: ["/tmp/app", "--fluent", "--literals"],
      message: "pick one mode, got: fluent, literals",
    },
  ])("rejects $label", ({ argv, message }) => {
    expect(unwrapErr(parseArgs(argv))).toContain(message);
  });
});
