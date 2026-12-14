import ts from "typescript6";
import type { Warning } from "./types.js";

const FLUENT_SPECS = new Set(["@onrails/result/fluent", "@onrails/maybe/fluent"]);

/** Fluent members that every live carrier also has as a prototype method. */
const CHAIN = new Set([
  "map",
  "mapErr",
  "bimap",
  "flatMap",
  "andThen",
  "recover",
  "tap",
  "tapErr",
  "tapNone",
]);
const KEEP_TERMINALS = new Set(["match", "unwrapOr"]);
const DROP_CALLS = new Set(["toResult", "toMaybe"]);
const DROP_PROPS = new Set(["result", "maybe"]);

type Edit = { start: number; end: number; text: string };

const parse = (src: string, jsx: boolean): ts.SourceFile =>
  ts.createSourceFile(
    jsx ? "codemod.tsx" : "codemod.ts",
    src,
    ts.ScriptTarget.Latest,
    true,
    jsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

/** Value imports of `fluent` (aliased or not) from a fluent subpath. */
const fluentImports = (
  sf: ts.SourceFile,
): readonly { decl: ts.ImportDeclaration; el: ts.ImportSpecifier }[] =>
  sf.statements.flatMap((st) => {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) return [];
    if (!FLUENT_SPECS.has(st.moduleSpecifier.text) || st.importClause?.isTypeOnly) return [];
    const nb = st.importClause?.namedBindings;
    if (!nb || !ts.isNamedImports(nb)) return [];
    return nb.elements
      .filter((el) => !el.isTypeOnly && (el.propertyName ?? el.name).text === "fluent")
      .map((el) => ({ decl: st, el }));
  });

const isFluentCall = (node: ts.Node, locals: ReadonlySet<string>): node is ts.CallExpression =>
  ts.isCallExpression(node) &&
  ts.isIdentifier(node.expression) &&
  locals.has(node.expression.text) &&
  node.arguments.length === 1;

/** Arguments that can take a `.method` without parentheses. */
const needsParens = (arg: ts.Expression): boolean =>
  !(
    ts.isIdentifier(arg) ||
    ts.isCallExpression(arg) ||
    ts.isPropertyAccessExpression(arg) ||
    ts.isElementAccessExpression(arg) ||
    ts.isParenthesizedExpression(arg)
  );

const calledWith = (pa: ts.PropertyAccessExpression): ts.CallExpression | null =>
  ts.isCallExpression(pa.parent) && pa.parent.expression === pa ? pa.parent : null;

/**
 * Walks up from `fluent(arg)` through chain methods to the terminal. Returns the edit that
 * replaces the whole bracket with the bare carrier chain, or null when the wrapper escapes or
 * ends in a terminal the carriers do not have (`toString`).
 */
const bracketEdit = (call: ts.CallExpression, sf: ts.SourceFile): Edit | null => {
  const [arg] = call.arguments;
  if (!arg) return null;
  const argText = needsParens(arg) ? `(${arg.getText(sf)})` : arg.getText(sf);
  const rewrite = (outer: ts.Node, keptEnd: number): Edit => ({
    start: outer.getStart(sf),
    end: outer.getEnd(),
    text: argText + sf.text.slice(call.getEnd(), keptEnd),
  });
  let cur: ts.Expression = call;
  for (;;) {
    const pa = cur.parent;
    if (!ts.isPropertyAccessExpression(pa) || pa.expression !== cur) return null;
    const name = pa.name.text;
    const invoked = calledWith(pa);
    if (DROP_PROPS.has(name) && !invoked) return rewrite(pa, cur.getEnd());
    if (!invoked) return null;
    if (CHAIN.has(name)) {
      cur = invoked;
      continue;
    }
    if (KEEP_TERMINALS.has(name)) return rewrite(invoked, invoked.getEnd());
    if (DROP_CALLS.has(name) && invoked.arguments.length === 0)
      return rewrite(invoked, cur.getEnd());
    return null;
  }
};

/** Every `fluent(arg)` call in the file, outermost first. */
const fluentCalls = (sf: ts.SourceFile): readonly ts.CallExpression[] => {
  const locals = new Set(fluentImports(sf).map(({ el }) => el.name.text));
  const out: ts.CallExpression[] = [];
  const visit = (n: ts.Node): void => {
    if (isFluentCall(n, locals)) out.push(n);
    ts.forEachChild(n, visit);
  };
  if (locals.size > 0) visit(sf);
  return out;
};

const collectEdits = (src: string, jsx: boolean): readonly Edit[] => {
  const sf = parse(src, jsx);
  const edits = fluentCalls(sf).flatMap((call) => bracketEdit(call, sf) ?? []);
  // outermost only: a bracket nested in another bracket's arguments is rewritten on the next pass
  return edits.filter((e) => !edits.some((o) => o !== e && o.start <= e.start && e.end <= o.end));
};

/** Drops `fluent` import specifiers whose local name is no longer referenced. */
const pruneImports = (src: string, jsx: boolean): string => {
  const sf = parse(src, jsx);
  const used = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n)) return;
    if (ts.isIdentifier(n)) used.add(n.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  const edits: Edit[] = [];
  for (const { decl, el } of fluentImports(sf)) {
    if (used.has(el.name.text)) continue;
    const nb = decl.importClause?.namedBindings;
    if (!nb || !ts.isNamedImports(nb)) continue;
    const kept = nb.elements.filter((x) => x !== el);
    if (kept.length === 0 && !decl.importClause?.name) {
      const end = src[decl.getEnd()] === "\n" ? decl.getEnd() + 1 : decl.getEnd();
      edits.push({ start: decl.getStart(sf), end, text: "" });
    } else {
      edits.push({
        start: nb.getStart(sf),
        end: nb.getEnd(),
        text: `{ ${kept.map((x) => x.getText(sf)).join(", ")} }`,
      });
    }
  }
  return applyEdits(src, edits);
};

const applyEdits = (src: string, edits: readonly Edit[]): string =>
  [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce((acc, e) => `${acc.slice(0, e.start)}${e.text}${acc.slice(e.end)}`, src);

/**
 * Rewrites `fluent(x).map(f).toResult()` to `x.map(f)` (and `match` / `unwrapOr` terminals to the
 * carrier method), then drops the `fluent` import once nothing uses it. Brackets that escape or
 * end in `toString` are left for {@link collectFluentWarnings} to report.
 * shortcut: assumes the imported `fluent` name is not shadowed in an inner scope.
 */
export function rewriteFluentChains(src: string, jsx = false): string {
  let cur = src;
  // each pass removes at least one `fluent(` call, so this terminates
  for (;;) {
    const edits = collectEdits(cur, jsx);
    if (edits.length === 0) break;
    cur = applyEdits(cur, edits);
  }
  return cur === src ? src : pruneImports(cur, jsx);
}

/** One TODO per `fluent(...)` call the rewrite left in place. */
export const collectFluentWarnings = (src: string, jsx = false): readonly Warning[] => {
  const sf = parse(src, jsx);
  return fluentCalls(sf).map((call) => ({
    line: sf.getLineAndCharacterOfPosition(call.getStart(sf)).line + 1,
    label: "fluent bracket not rewritten (escapes, or ends in toString: use show())",
    text: call.getText(sf),
  }));
};
