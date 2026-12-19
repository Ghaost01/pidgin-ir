import type { IRField, IRNode } from "@/ir/types";

export interface CsvGenerateOptions {
  delimiter?: string;
}

function escapeCsvCell(raw: unknown, delimiter: string): string {
  if (raw === null || raw === undefined) return "";
  const str = typeof raw === "object" ? JSON.stringify(raw) : String(raw);
  const needsQuotes =
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r");

  if (!needsQuotes) return str;
  return `"${str.replace(/"/g, '""')}"`;
}

function fallbackValueFromField(field: IRField): unknown {
  if (field.node.kind === "primitive") {
    if (field.node.example !== undefined) return field.node.example;
    switch (field.node.primitive) {
      case "string":
        return "";
      case "integer":
        return 0;
      case "number":
        return 0.0;
      case "boolean":
        return false;
      case "null":
        return null;
    }
  }
  return "";
}

function extractRowSpec(node: IRNode): {
  fields: IRField[];
  rows: Record<string, unknown>[];
} {
  if (node.kind === "array" && node.items.kind === "object") {
    const exampleRows = Array.isArray(node.example)
      ? node.example.filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object" && !Array.isArray(item),
        )
      : [];

    if (exampleRows.length > 0) {
      return { fields: node.items.fields, rows: exampleRows };
    }

    const synthesized: Record<string, unknown> = {};
    for (const f of node.items.fields) {
      synthesized[f.name] = fallbackValueFromField(f);
    }
    return { fields: node.items.fields, rows: [synthesized] };
  }

  if (node.kind === "object") {
    const arrayField = node.fields.find(
      (f) => f.node.kind === "array" && f.node.items.kind === "object",
    );
    if (
      arrayField &&
      arrayField.node.kind === "array" &&
      arrayField.node.items.kind === "object"
    ) {
      return extractRowSpec(arrayField.node);
    }

    const row: Record<string, unknown> = {};
    for (const f of node.fields) {
      row[f.name] = fallbackValueFromField(f);
    }
    return { fields: node.fields, rows: [row] };
  }

  throw new Error("El nodo IR no es compatible con una tabla CSV.");
}

export function irToCsv(
  node: IRNode,
  options: CsvGenerateOptions = {},
): string {
  const delimiter = options.delimiter ?? ",";
  const { fields, rows } = extractRowSpec(node);

  const columns = Array.from(
    new Set([
      ...fields.map((f) => f.name),
      ...rows.flatMap((r) => Object.keys(r)),
    ]),
  );

  if (columns.length === 0) return "";

  const headerLine = columns
    .map((col) => escapeCsvCell(col, delimiter))
    .join(delimiter);
  const bodyLines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(row[col], delimiter)).join(delimiter),
  );

  return [headerLine, ...bodyLines].join("\n");
}
