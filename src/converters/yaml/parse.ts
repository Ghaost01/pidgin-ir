import { buildFieldId } from "@/ir/overrides";
import type { IRField, IRNode, PrimitiveKind } from "@/ir/types";

export interface YamlParseOptions {
  rootPath?: string;
}

interface ParsedLine {
  indent: number;
  content: string;
}

function stripYamlComment(line: string): string {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : "";
    if (quote) {
      if (ch === quote && prev !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function tokenizeLines(raw: string): ParsedLine[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines: ParsedLine[] = [];

  for (const rawLine of normalized.split("\n")) {
    const withoutComment = stripYamlComment(rawLine).trimEnd();
    const trimmed = withoutComment.trim();
    if (!trimmed || trimmed === "---" || trimmed === "...") continue;

    const indentMatch = withoutComment.match(/^[ ]*/);
    const indent = indentMatch ? indentMatch[0].length : 0;
    lines.push({ indent, content: trimmed });
  }

  return lines;
}

function unquoteScalar(raw: string): string {
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return String(JSON.parse(raw));
    } catch {
      return raw.slice(1, -1);
    }
  }
  if (raw.startsWith("'") && raw.endsWith("'")) {
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  return raw;
}

function parseScalarNode(raw: string): IRNode {
  const trimmed = raw.trim();

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    const value = unquoteScalar(trimmed);
    return { kind: "primitive", primitive: "string", example: value };
  }

  if (trimmed === "" || trimmed === "null" || trimmed === "~") {
    return { kind: "primitive", primitive: "null", example: null };
  }

  if (trimmed === "true" || trimmed === "false") {
    return {
      kind: "primitive",
      primitive: "boolean",
      example: trimmed === "true",
    };
  }

  if (/^[+-]?\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isSafeInteger(n)) {
      return { kind: "primitive", primitive: "integer", example: n };
    }
  }

  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) {
      return { kind: "primitive", primitive: "number", example: n };
    }
  }

  return { kind: "primitive", primitive: "string", example: trimmed };
}

function splitKeyValue(
  content: string,
): { key: string; rest: string | null } | null {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];
    const prev = i > 0 ? content[i - 1] : "";
    if (quote) {
      if (ch === quote && prev !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ":" && (i === content.length - 1 || /\s/.test(content[i + 1]))) {
      const rawKey = content.slice(0, i).trim();
      const after = content.slice(i + 1).trim();
      const key =
        (rawKey.startsWith('"') && rawKey.endsWith('"')) ||
        (rawKey.startsWith("'") && rawKey.endsWith("'"))
          ? unquoteScalar(rawKey)
          : rawKey;
      return { key, rest: after.length > 0 ? after : null };
    }
  }
  return null;
}

function parseBlock(
  lines: ParsedLine[],
  startIndex: number,
  minIndent: number,
  path: string,
): { node: IRNode; nextIndex: number } {
  if (startIndex >= lines.length) {
    return { node: { kind: "any" }, nextIndex: startIndex };
  }

  const first = lines[startIndex];
  const isSequence = first.content === "-" || first.content.startsWith("- ");

  if (isSequence) {
    const items: IRNode[] = [];
    let i = startIndex;

    while (i < lines.length) {
      const line = lines[i];
      if (line.indent < minIndent) break;
      if (line.indent !== first.indent) break;
      if (!(line.content === "-" || line.content.startsWith("- "))) break;

      const itemPath = `${path}[]`;
      const afterDash =
        line.content === "-" ? "" : line.content.slice(2).trim();

      if (!afterDash) {
        const nextLine = lines[i + 1];
        if (nextLine && nextLine.indent > line.indent) {
          const parsed = parseBlock(lines, i + 1, nextLine.indent, itemPath);
          items.push(parsed.node);
          i = parsed.nextIndex;
        } else {
          items.push({ kind: "primitive", primitive: "null", example: null });
          i += 1;
        }
        continue;
      }

      const kv = splitKeyValue(afterDash);
      if (kv) {
        const syntheticLines: ParsedLine[] = [
          { indent: line.indent + 2, content: afterDash },
        ];
        let j = i + 1;
        while (j < lines.length && lines[j].indent > line.indent) {
          syntheticLines.push(lines[j]);
          j += 1;
        }
        const objParsed = parseBlock(
          syntheticLines,
          0,
          line.indent + 2,
          itemPath,
        );
        items.push(objParsed.node);
        i = j;
      } else {
        items.push(parseScalarNode(afterDash));
        i += 1;
      }
    }

    const primaryItem = items[0] ?? { kind: "any" as const };
    const examples = items.map((item) =>
      item.kind === "primitive" || item.kind === "any"
        ? item.example
        : undefined,
    );

    return {
      node: {
        kind: "array",
        items: primaryItem,
        ...(examples.every((v) => v !== undefined)
          ? { example: examples }
          : {}),
      },
      nextIndex: i,
    };
  }

  const firstKv = splitKeyValue(first.content);
  if (!firstKv) {
    return {
      node: parseScalarNode(first.content),
      nextIndex: startIndex + 1,
    };
  }

  const fields: IRField[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (line.indent < minIndent) break;
    if (line.indent !== first.indent) break;

    const kv = splitKeyValue(line.content);
    if (!kv) break;

    const fieldId = buildFieldId(path, kv.key);
    let fieldNode: IRNode;

    if (kv.rest !== null) {
      fieldNode = parseScalarNode(kv.rest);
      i += 1;
    } else {
      const nextLine = lines[i + 1];
      if (nextLine && nextLine.indent > line.indent) {
        const child = parseBlock(lines, i + 1, nextLine.indent, fieldId);
        fieldNode = child.node;
        i = child.nextIndex;
      } else {
        fieldNode = { kind: "primitive", primitive: "null", example: null };
        i += 1;
      }
    }

    const isNullPrimitive: PrimitiveKind | null =
      fieldNode.kind === "primitive" && fieldNode.primitive === "null"
        ? "null"
        : null;

    fields.push({
      id: fieldId,
      name: kv.key,
      optional: isNullPrimitive === "null",
      node: fieldNode,
    });
  }

  return {
    node: { kind: "object", fields },
    nextIndex: i,
  };
}

export function yamlToIR(
  rawYaml: string,
  options: YamlParseOptions = {},
): IRNode {
  const lines = tokenizeLines(rawYaml);
  if (lines.length === 0) {
    throw new Error("La entrada YAML está vacía.");
  }

  const rootPath = options.rootPath ?? "root";
  const { node } = parseBlock(lines, 0, lines[0].indent, rootPath);
  return node;
}
