/**
 * Runtime + type assertions for the error-handling recipes in RECIPES.md
 * (sections 3 and 17). Stubs are inlined so the file is self-contained.
 */
import { describe, expect, it } from "bun:test";
import { expectType, type TypeEqual } from "ts-expect";
import { validateTuple } from "../src/collections.js";
import { flow } from "../src/pipe.js";
import { err, flatMap, mapErr, ok, type Result } from "../src/result.js";

// ─────────────────────────────────────────────────────────────────────────────
// Recipe 3 — Tagged-error unification across sources
// ─────────────────────────────────────────────────────────────────────────────

type AppError =
  | { kind: "auth"; reason: string }
  | { kind: "http"; status: number }
  | { kind: "decode"; field: string };
type Session = { userId: string };
type DTO = { displayName: string };

const loadDashboardWith = (
  verifyToken: (t: string) => Result<Session, "expired" | "bad_sig">,
  fetchProfileSync: (s: Session) => Result<{ name: string }, { status: number }>,
  decodeProfile: (p: { name: string }) => Result<DTO, { field: string }>,
) => {
  const authenticate = flow(
    verifyToken,
    mapErr((reason): AppError => ({ kind: "auth", reason })),
  );
  const fetchProfile = flow(
    fetchProfileSync,
    mapErr(({ status }): AppError => ({ kind: "http", status })),
  );
  const decode = flow(
    decodeProfile,
    mapErr(({ field }): AppError => ({ kind: "decode", field })),
  );
  return flow(authenticate, flatMap(fetchProfile), flatMap(decode));
};

describe("recipe 3 — tagged-error unification", () => {
  const session = (): Result<Session, "expired" | "bad_sig"> => ok({ userId: "u1" });
  const profile = (): Result<{ name: string }, { status: number }> => ok({ name: "Ada" });
  const decodeOk = (p: { name: string }): Result<DTO, { field: string }> =>
    ok({ displayName: p.name });

  it.each([
    {
      label: "auth",
      load: loadDashboardWith(() => err("expired"), profile, decodeOk),
      expected: err({ kind: "auth", reason: "expired" }),
    },
    {
      label: "http",
      load: loadDashboardWith(session, () => err({ status: 503 }), decodeOk),
      expected: err({ kind: "http", status: 503 }),
    },
    {
      label: "decode",
      load: loadDashboardWith(session, profile, () => err({ field: "name" })),
      expected: err({ kind: "decode", field: "name" }),
    },
    {
      label: "ok",
      load: loadDashboardWith(session, profile, decodeOk),
      expected: ok({ displayName: "Ada" }),
    },
  ])("$label", ({ load, expected }) => {
    expect(load("t")).toEqual(expected);
  });

  it("infers one app-level error union", () => {
    const load = loadDashboardWith(session, profile, decodeOk);
    expectType<TypeEqual<typeof load, (t: string) => Result<DTO, AppError>>>(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Recipe 17 — Report every failure (validateTuple)
// ─────────────────────────────────────────────────────────────────────────────

type FieldError = { field: string; message: string };
type Signup = { email: string; age: number; name: string };

const emailField = (raw: string): Result<string, FieldError> =>
  raw.includes("@") ? ok(raw) : err({ field: "email", message: "must contain @" });
const ageField = (raw: string): Result<number, FieldError> =>
  /^\d+$/.test(raw) ? ok(Number(raw)) : err({ field: "age", message: "must be a number" });
const nameField = (raw: string): Result<string, FieldError> =>
  raw.trim() ? ok(raw.trim()) : err({ field: "name", message: "required" });

const parseSignup = (form: Record<"email" | "age" | "name", string>) =>
  validateTuple([emailField(form.email), ageField(form.age), nameField(form.name)]).map(
    ([email, age, name]): Signup => ({ email, age, name }),
  );

describe("recipe 17 — report every failure", () => {
  it("builds the record when every field passes", () => {
    expect(parseSignup({ email: "a@b", age: "36", name: " Ada " })).toEqual(
      ok({ email: "a@b", age: 36, name: "Ada" }),
    );
  });

  it("collects every failure, in field order", () => {
    expect(parseSignup({ email: "nope", age: "x", name: " " })).toEqual(
      err([
        { field: "email", message: "must contain @" },
        { field: "age", message: "must be a number" },
        { field: "name", message: "required" },
      ]),
    );
  });

  it("types the error channel as a readonly array", () => {
    expectType<TypeEqual<ReturnType<typeof parseSignup>, Result<Signup, readonly FieldError[]>>>(
      true,
    );
  });
});
