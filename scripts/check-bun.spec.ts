import { describe, expect, it } from "bun:test";
import { isSupported } from "./check-bun.js";

describe("Bun version guard", () => {
  it.each([
    { label: "last version without --parallel", version: "1.3.8", expected: false },
    { label: "first version with --parallel", version: "1.3.9", expected: true },
    { label: "later minor", version: "1.5.0", expected: true },
  ])("$label ($version)", ({ version, expected }) => {
    expect(isSupported(version)).toBe(expected);
  });
});
