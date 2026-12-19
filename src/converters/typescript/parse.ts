import { buildFieldId } from "@/ir/overrides";
import type { IRField, IRNode, PrimitiveKind } from "@/ir/types";

interface NamedTsDeclaration {
  name: string;
  kind: "interface" | "type";
  body: string;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

function splitTopLevel(input: string, separator: string): string[] {
  const parts: string[] = [];
  let current = "";
  let braceDepth = 0;
  let bracketDepth = 0;
  let parenDepth = 0;
  let quoteChar: string | null = null;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const prev = i > 0 ? input[i - 1] : "";

    if (quoteChar) {
      current += ch;
      if (ch === quoteChar && prev !== "\\") {
        quoteChar = null;
      }
      continue;
    }

    if (ch === '"' || ch === "'" || ch === "`") {
      quoteChar = ch;
      current += ch;
      continue;
    }

    if (ch === "{") braceDepth += 1;
    else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === "[") bracketDepth += 1;
    else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === "(") parenDepth += 1;
    else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);

    if (
      ch === separator &&
      braceDepth === 0 &&
      bracketDepth === 0 &&
      parenDepth === 0
    ) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }

  if (current.trim()) {
    parts.push(current);
  }
  return parts;
}

function extractBalancedBraceBlock(
  source: string,
  openBraceIndex: number,
): { body: string; endIndex: number } {
  let depth = 0;
  let quoteChar: string | null = null;

  for (let i = openBraceIndex; i < source.length; i += 1) {
    const ch = source[i];
    const prev = i > 0 ? source[i - 1] : "";

    if (quoteChar) {
      if (ch === quoteChar && prev !== "\\") quoteChar = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quoteChar = ch;
      continue;
    }

    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return {
          body: source.slice(openBraceIndex + 1, i),
          endIndex: i,
        };
      }
    }
  }

  throw new Error("Llaves sin cerrar en la definición de TypeScript.");
}

function collectDeclarations(source: string): NamedTsDeclaration[] {
  const declarations: NamedTsDeclaration[] = [];
  const headerRegex =
    /(?:export\s+)?(interface|type)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(\{|=)/g;

  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(source)) !== null) {
    const declKind = match[1] as "interface" | "type";
    const name = match[2];
    const delimiter = match[3];
    const delimIndex = match.index + match[0].length - 1;

    if (delimiter === "{") {
      const { body, endIndex } = extractBalancedBraceBlock(source, delimIndex);
      declarations.push({ name, kind: "interface", body });
      headerRegex.lastIndex = endIndex + 1;
    } else {
      const afterEq = source.slice(delimIndex + 1).trimStart();
      if (afterEq.startsWith("{")) {
        const braceOffset = source.indexOf("{", delimIndex + 1);
        const { body, endIndex } = extractBalancedBraceBlock(
          source,
          braceOffset,
        );
        declarations.push({ name, kind: "type", body: `{${body}}` });
        headerRegex.lastIndex = endIndex + 1;
      } else {
        const rest = source.slice(delimIndex + 1);
        const semiIdx = rest.indexOf(";");
        const expr = (semiIdx === -1 ? rest : rest.slice(0, semiIdx)).trim();
        declarations.push({ name, kind: declKind, body: expr });
        if (semiIdx !== -1) {
          headerRegex.lastIndex = delimIndex + 1 + semiIdx + 1;
        }
      }
    }
  }

  return declarations;
}

function findTopLevelColon(expr: string): number {
  let braceDepth = 0;
  let bracketDepth = 0;
  let parenDepth = 0;
  let quoteChar: string | null = null;

  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    const prev = i > 0 ? expr[i - 1] : "";

    if (quoteChar) {
      if (ch === quoteChar && prev !== "\\") quoteChar = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quoteChar = ch;
      continue;
    }

    if (ch === "{") braceDepth += 1;
    else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === "[") bracketDepth += 1;
    else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === "(") parenDepth += 1;
    else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);

    if (
      ch === ":" &&
      braceDepth === 0 &&
      bracketDepth === 0 &&
      parenDepth === 0
    ) {
      return i;
    }
  }

  return -1;
}

function unwrapOuterParens(expr: string): string {
  let current = expr.trim();
  while (current.startsWith("(") && current.endsWith(")")) {
    let depth = 0;
    let wrapsWhole = true;
    for (let i = 0; i < current.length; i += 1) {
      if (current[i] === "(") depth += 1;
      else if (current[i] === ")") {
        depth -= 1;
        if (depth === 0 && i < current.length - 1) {
          wrapsWhole = false;
          break;
        }
      }
    }
    if (!wrapsWhole) break;
    current = current.slice(1, -1).trim();
  }
  return current;
}

function parseObjectBodyToFields(
  body: string,
  parentPath: string,
  registry: Map<string, NamedTsDeclaration>,
  visited: Set<string>,
): IRField[] {
  const normalized = body.replace(/\n/g, ";");
  const rawMembers = splitTopLevel(normalized, ";");
  const fields: IRField[] = [];

  for (const rawMember of rawMembers) {
    const member = rawMember.trim();
    if (!member) continue;
    if (/^\[[^\]]+\]\s*:/.test(member)) continue;

    const cleanedMember = member.replace(/^readonly\s+/, "");
    const colonIndex = findTopLevelColon(cleanedMember);
    if (colonIndex === -1) continue;

    let rawKey = cleanedMember.slice(0, colonIndex).trim();
    const rawType = cleanedMember.slice(colonIndex + 1).trim();

    let optional = false;
    if (rawKey.endsWith("?")) {
      optional = true;
      rawKey = rawKey.slice(0, -1).trim();
    }

    if (
      (rawKey.startsWith('"') && rawKey.endsWith('"')) ||
      (rawKey.startsWith("'") && rawKey.endsWith("'"))
    ) {
      try {
        rawKey = String(JSON.parse(rawKey));
      } catch {
        rawKey = rawKey.slice(1, -1);
      }
    }

    if (!rawKey || !rawType) continue;

    const fieldId = buildFieldId(parentPath, rawKey);
    fields.push({
      id: fieldId,
      name: rawKey,
      optional,
      node: parseTsTypeExpression(rawType, fieldId, registry, visited),
      ...(member.startsWith("readonly ") ? { meta: { tsReadonly: true } } : {}),
    });
  }

  return fields;
}

function parseTsTypeExpression(
  rawExpr: string,
  path: string,
  registry: Map<string, NamedTsDeclaration>,
  visited: Set<string>,
): IRNode {
  const expr = unwrapOuterParens(rawExpr);

  // Unión: A | B
  const unionParts = splitTopLevel(expr, "|")
    .map((p) => p.trim())
    .filter(Boolean);
  if (unionParts.length > 1) {
    return {
      kind: "union",
      variants: unionParts.map((part, idx) =>
        parseTsTypeExpression(part, `${path}|${idx}`, registry, visited),
      ),
    };
  }

  // Array con sufijo []
  if (expr.endsWith("[]")) {
    const inner = expr.slice(0, -2).trim();
    const itemPath = `${path}[]`;
    return {
      kind: "array",
      items: parseTsTypeExpression(
        inner || "unknown",
        itemPath,
        registry,
        visited,
      ),
    };
  }

  // Array<T> o ReadonlyArray<T>
  const genericArrayMatch = expr.match(/^(?:ReadonlyArray|Array)<([\s\S]+)>$/);
  if (genericArrayMatch) {
    const itemPath = `${path}[]`;
    return {
      kind: "array",
      items: parseTsTypeExpression(
        genericArrayMatch[1].trim(),
        itemPath,
        registry,
        visited,
      ),
    };
  }

  // Objeto literal inline { ... }
  if (expr.startsWith("{") && expr.endsWith("}")) {
    const { body } = extractBalancedBraceBlock(expr, 0);
    return {
      kind: "object",
      fields: parseObjectBodyToFields(body, path, registry, visited),
    };
  }

  // Primitivos y literales simples
  if (expr === "string" || /^["'].*["']$/.test(expr)) {
    const primitive: PrimitiveKind = "string";
    return { kind: "primitive", primitive };
  }

  if (expr === "number" || /^\d+(\.\d+)?$/.test(expr)) {
    const primitive: PrimitiveKind = /^\d+$/.test(expr) ? "integer" : "number";
    return { kind: "primitive", primitive };
  }

  if (expr === "boolean" || expr === "true" || expr === "false") {
    const primitive: PrimitiveKind = "boolean";
    return { kind: "primitive", primitive };
  }

  if (expr === "null" || expr === "undefined" || expr === "void") {
    const primitive: PrimitiveKind = "null";
    return { kind: "primitive", primitive };
  }

  if (expr === "any" || expr === "unknown") {
    return { kind: "any" };
  }

  // Referencia a otra interface o type declarado en el mismo bloque
  const referenced = registry.get(expr);
  if (referenced && !visited.has(expr)) {
    const nextVisited = new Set(visited);
    nextVisited.add(expr);

    if (referenced.kind === "interface") {
      return {
        kind: "object",
        fields: parseObjectBodyToFields(
          referenced.body,
          path,
          registry,
          nextVisited,
        ),
      };
    }

    return parseTsTypeExpression(referenced.body, path, registry, nextVisited);
  }

  return { kind: "any" };
}

export function typeScriptToIR(rawTs: string, rootPath = "root"): IRNode {
  const cleaned = stripComments(rawTs).trim();
  if (!cleaned) {
    throw new Error("La entrada TypeScript está vacía.");
  }

  const declarations = collectDeclarations(cleaned);
  if (declarations.length > 0) {
    const registry = new Map<string, NamedTsDeclaration>();
    for (const decl of declarations) {
      registry.set(decl.name, decl);
    }

    // Prioriza "Root"; si no existe, usa la última declaración (suele ser el tipo principal)
    const rootDecl =
      declarations.find((d) => d.name === "Root") ??
      declarations[declarations.length - 1];

    const visited = new Set<string>([rootDecl.name]);

    if (rootDecl.kind === "interface") {
      return {
        kind: "object",
        fields: parseObjectBodyToFields(
          rootDecl.body,
          rootPath,
          registry,
          visited,
        ),
      };
    }

    return parseTsTypeExpression(rootDecl.body, rootPath, registry, visited);
  }

  if (cleaned.startsWith("{") && cleaned.endsWith("}")) {
    return parseTsTypeExpression(cleaned, rootPath, new Map(), new Set());
  }

  throw new Error(
    "No se encontró una declaración `interface` o `type` válida en TypeScript.",
  );
}
