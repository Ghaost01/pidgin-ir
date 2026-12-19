import { buildFieldId } from "@/ir/overrides";
import type { IRField, IRNode, PrimitiveKind } from "@/ir/types";

export interface CsvParseOptions {
  rootPath?: string;
  delimiter?: string;
}

function parseRows(raw: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === delimiter) {
      row.push(cell);
      cell = "";
      continue;
    }

    if (ch === "\n") {
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      continue;
    }

    cell += ch;
  }

  if (inQuotes) {
    throw new Error("CSV inválido: comillas dobles sin cerrar.");
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

function inferCellValue(raw: string): { kind: PrimitiveKind; value: unknown } {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed.toLowerCase() === "null") {
    return { kind: "null", value: null };
  }
  const lower = trimmed.toLowerCase();
  if (lower === "true" || lower === "false") {
    return { kind: "boolean", value: lower === "true" };
  }
  if (/^[+-]?\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isSafeInteger(n)) return { kind: "integer", value: n };
  }
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return { kind: "number", value: n };
  }
  return { kind: "string", value: trimmed };
}

function mergePrimitives(kinds: PrimitiveKind[]): PrimitiveKind {
  const nonNull = Array.from(new Set(kinds.filter((k) => k !== "null")));
  if (nonNull.length === 0) return "null";
  if (nonNull.length === 1) return nonNull[0];
  if (nonNull.every((k) => k === "integer" || k === "number")) {
    return "number";
  }
  return "string";
}

function deduplicateHeaders(rawHeaders: string[]): string[] {
  const counts = new Map<string, number>();
  return rawHeaders.map((raw, idx) => {
    const base = raw.trim() || `column_${idx + 1}`;
    const nextCount = (counts.get(base) ?? 0) + 1;
    counts.set(base, nextCount);
    return nextCount === 1 ? base : `${base}_${nextCount}`;
  });
}

export function csvToIR(rawCsv: string, options: CsvParseOptions = {}): IRNode {
  const delimiter = options.delimiter ?? ",";
  const rows = parseRows(rawCsv, delimiter);

  if (rows.length === 0) {
    throw new Error("La entrada CSV está vacía.");
  }

  const headers = deduplicateHeaders(rows[0]);
  const dataRows = rows.slice(1);
  const rootPath = options.rootPath ?? "root";
  const itemPath = `${rootPath}[]`;

  const records: Record<string, unknown>[] = dataRows.map((cells) => {
    const record: Record<string, unknown> = {};
    for (let i = 0; i < headers.length; i += 1) {
      record[headers[i]] = inferCellValue(cells[i] ?? "").value;
    }
    return record;
  });

  const fields: IRField[] = headers.map((header, colIdx) => {
    const fieldId = buildFieldId(itemPath, header);
    const inferences = dataRows.map((cells) =>
      inferCellValue(cells[colIdx] ?? ""),
    );
    const hasEmpty =
      dataRows.length === 0 || inferences.some((inf) => inf.kind === "null");
    const primitive = mergePrimitives(inferences.map((inf) => inf.kind));
    const firstNonNull = inferences.find((inf) => inf.kind !== "null");

    return {
      id: fieldId,
      name: header,
      optional: hasEmpty,
      node: {
        kind: "primitive",
        primitive,
        ...(firstNonNull !== undefined ? { example: firstNonNull.value } : {}),
      },
    };
  });

  const rowObjectNode: IRNode = {
    kind: "object",
    fields,
  };

  return {
    kind: "array",
    items: rowObjectNode,
    ...(records.length > 0 ? { example: records } : {}),
  };
}
