import { isTypeOnlyNative, isValueImport, splitImportNames, stripInlineType } from "./ast.js";
import { COMPAT_SPEC, NATIVE_SPEC } from "./constants.js";

// Every entry must have a matching call-site rewrite in chains.ts, or the
// renamed import strands the old name at call sites. `of` is intentionally
// absent: bare `of(...)` calls collide with other libraries (e.g. RxJS) and
// the canonical target differs per carrier (result `ok` vs maybe `some`) —
// the native package still exports the deprecated alias, so imports of `of`
// pass through unchanged and the lint rules flag them for manual migration.
const IMPORT_RENAMES = new Map([
  ["sequenceTupleAsync", "ResultAsync"],
  ["getOrElse", "unwrapOr"],
  ["collect", "combine"],
  ["matchResult", "match"],
  ["matchMaybe", "match"],
  ["fold", "match"],
]);

export function toNativeImport(full: string, specifiers: string, quote: string): string {
  const imports = splitImportNames(specifiers);
  const typeNames = imports.filter(isTypeOnlyNative).map(stripInlineType);
  const rawValueNames = imports.filter(isValueImport);
  const valueNames = rawValueNames.map((name) => IMPORT_RENAMES.get(name) ?? name);

  const uniqueValueNames = [...new Set(valueNames)];
  const uniqueTypeNames = [...new Set(typeNames)];
  const chunks: string[] = [];

  if (uniqueValueNames.length > 0) {
    chunks.push(`import { ${uniqueValueNames.join(", ")} } from ${quote}${NATIVE_SPEC}${quote};`);
  }

  if (uniqueTypeNames.length > 0) {
    chunks.push(
      `import type { ${uniqueTypeNames.join(", ")} } from ${quote}${NATIVE_SPEC}${quote};`,
    );
  }

  return chunks.length > 0 ? chunks.join("\n") : full;
}

export function rewriteCompatImportsToNative(src: string): string {
  const namedImportRe = new RegExp(
    String.raw`import\s+\{\s*([^}]+?)\s*\}\s+from\s+(['"])${COMPAT_SPEC.replaceAll("/", String.raw`\/`)}\2\s*;?`,
    "g",
  );
  const typeNamedImportRe = new RegExp(
    String.raw`import\s+type\s+\{\s*([^}]+?)\s*\}\s+from\s+(['"])${COMPAT_SPEC.replaceAll("/", String.raw`\/`)}\2\s*;?`,
    "g",
  );

  return src
    .replace(typeNamedImportRe, (_full, specifiers: string, quote: string) => {
      const imports = splitImportNames(specifiers);
      return `import type { ${imports.join(", ")} } from ${quote}${NATIVE_SPEC}${quote};`;
    })
    .replace(namedImportRe, (full: string, specifiers: string, quote: string) =>
      toNativeImport(full, specifiers, quote),
    );
}

/** Drops `names` from `import type { … }` clauses: a value import of the same name would clash. */
const dropTypeImports = (src: string, names: readonly string[]): string =>
  src.replace(
    new RegExp(
      String.raw`import\s+type\s+\{\s*([^}]+?)\s*\}(\s+from\s+(['"])${NATIVE_SPEC}\3\s*?;?(?:\r?\n)?)`,
      "g",
    ),
    (full: string, specifiers: string, tail: string) => {
      const all = splitImportNames(specifiers);
      const kept = all.filter((s) => !names.includes(s));
      if (kept.length === all.length) return full;
      return kept.length === 0 ? "" : `import type { ${kept.join(", ")} }${tail}`;
    },
  );

export function addNativeValueImports(source: string, imports: readonly string[]): string {
  const names = [...new Set(imports)].sort();
  if (names.length === 0) return source;
  const src = dropTypeImports(source, names);
  const importRe = new RegExp(
    String.raw`import\s+\{\s*([^}]*?)\s*\}\s+from\s+(['"])${NATIVE_SPEC.replaceAll("/", String.raw`\/`)}\2\s*;?`,
  );
  const match = importRe.exec(src);

  if (!match?.[1]) {
    return `import { ${names.join(", ")} } from "${NATIVE_SPEC}";\n${src}`;
  }

  // keep existing specifiers verbatim: dropping an inline `type` breaks `verbatimModuleSyntax`
  const existing = splitImportNames(match[1]).filter((s) => !names.includes(stripInlineType(s)));
  const next = [...new Set([...existing, ...names])].sort((a, b) =>
    stripInlineType(a) < stripInlineType(b) ? -1 : 1,
  );
  return `${src.slice(0, match.index)}import { ${next.join(", ")} } from ${match[2]}${NATIVE_SPEC}${match[2]};${src.slice(match.index + match[0].length)}`;
}
