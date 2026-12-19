import type { IRNode } from "@/ir/types";

export interface YamlGenerateOptions {
  indent?: string;
}

function formatScalar(raw: unknown, primitive?: string): string {
  if (primitive === "null" || raw === null || raw === undefined) {
    return "null";
  }
  if (typeof raw === "boolean" || typeof raw === "number") {
    return String(raw);
  }
  const str = String(raw);
  if (
    str === "" ||
    /[:#[\]{}&*!|>'"%@`]|^\s|\s$/.test(str) ||
    /^(true|false|null|~)$/i.test(str)
  ) {
    return JSON.stringify(str);
  }
  return str;
}

function nodeToYamlLines(
  node: IRNode,
  indentLevel: number,
  unit: string,
): string[] {
  const pad = unit.repeat(indentLevel);

  switch (node.kind) {
    case "primitive": {
      if (node.example !== undefined) {
        return [`${pad}${formatScalar(node.example, node.primitive)}`];
      }
      switch (node.primitive) {
        case "string":
          return [`${pad}"string"`];
        case "integer":
          return [`${pad}0`];
        case "number":
          return [`${pad}0.0`];
        case "boolean":
          return [`${pad}false`];
        case "null":
          return [`${pad}null`];
      }
      break;
    }

    case "any":
      return [
        `${pad}${node.example !== undefined ? formatScalar(node.example) : "null"}`,
      ];

    case "union": {
      const nonNull = node.variants.find(
        (v) => !(v.kind === "primitive" && v.primitive === "null"),
      );
      return nodeToYamlLines(
        nonNull ?? node.variants[0] ?? { kind: "any" },
        indentLevel,
        unit,
      );
    }

    case "array": {
      if (Array.isArray(node.example) && node.example.length > 0) {
        return node.example.map((item) => `${pad}- ${formatScalar(item)}`);
      }

      const itemLines = nodeToYamlLines(node.items, 0, unit);
      if (itemLines.length === 1 && !itemLines[0].includes("\n")) {
        return [`${pad}- ${itemLines[0]}`];
      }

      const lines: string[] = [`${pad}-`];
      for (const line of itemLines) {
        lines.push(`${pad}${unit}${line}`);
      }
      return lines;
    }

    case "object": {
      if (node.fields.length === 0) {
        return [`${pad}{}`];
      }

      const lines: string[] = [];
      for (const field of node.fields) {
        const key = /^[A-Za-z0-9_-]+$/.test(field.name)
          ? field.name
          : JSON.stringify(field.name);

        if (field.node.kind === "primitive") {
          const val =
            field.node.example !== undefined
              ? formatScalar(field.node.example, field.node.primitive)
              : field.node.primitive === "string"
                ? `"${field.name}"`
                : field.node.primitive === "integer"
                  ? "0"
                  : field.node.primitive === "number"
                    ? "0.0"
                    : field.node.primitive === "boolean"
                      ? "false"
                      : "null";
          lines.push(`${pad}${key}: ${val}`);
          continue;
        }

        if (field.node.kind === "array") {
          lines.push(`${pad}${key}:`);
          const arrLines = nodeToYamlLines(field.node, indentLevel + 1, unit);
          lines.push(...arrLines);
          continue;
        }

        if (field.node.kind === "object") {
          lines.push(`${pad}${key}:`);
          const objLines = nodeToYamlLines(field.node, indentLevel + 1, unit);
          lines.push(...objLines);
          continue;
        }

        const fallback = nodeToYamlLines(field.node, 0, unit)[0] ?? "null";
        lines.push(`${pad}${key}: ${fallback}`);
      }
      return lines;
    }
  }

  return [`${pad}null`];
}

export function irToYaml(
  node: IRNode,
  options: YamlGenerateOptions = {},
): string {
  const unit = options.indent ?? "  ";
  return nodeToYamlLines(node, 0, unit).join("\n");
}
