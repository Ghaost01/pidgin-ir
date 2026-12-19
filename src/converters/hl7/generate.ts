import type { IRField, IRNode } from "@/ir/types";

export interface Hl7GenerateOptions {
  lineEnding?: "\r" | "\n";
}

type ObjectNode = Extract<IRNode, { kind: "object" }>;

function sortIndexedFields(
  fields: IRField[],
  prefix: "f" | "c" | "s",
): IRField[] {
  return [...fields].sort((a, b) => {
    const na = Number(a.name.slice(prefix.length));
    const nb = Number(b.name.slice(prefix.length));
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    return a.name.localeCompare(b.name);
  });
}

function primitiveFallback(
  node: Extract<IRNode, { kind: "primitive" }>,
): string {
  if (node.example !== undefined && node.example !== null) {
    return String(node.example);
  }
  switch (node.primitive) {
    case "string":
      return "value";
    case "integer":
      return "0";
    case "number":
      return "0.0";
    case "boolean":
      return "false";
    case "null":
      return "";
  }
}

function nodeToSubcomponentText(node: IRNode): string {
  switch (node.kind) {
    case "primitive":
      return primitiveFallback(node);
    case "any":
      return node.example !== undefined && node.example !== null
        ? String(node.example)
        : "";
    case "union": {
      const nonNull = node.variants.find(
        (v) => !(v.kind === "primitive" && v.primitive === "null"),
      );
      return nodeToSubcomponentText(
        nonNull ?? node.variants[0] ?? { kind: "any" },
      );
    }
    case "array":
      return nodeToSubcomponentText(node.items);
    case "object":
      return sortIndexedFields(node.fields, "s")
        .map((f) => nodeToSubcomponentText(f.node))
        .join("&");
  }
}

function nodeToFieldText(field: IRField): string {
  const node = field.node;
  if (node.kind === "object") {
    return sortIndexedFields(node.fields, "c")
      .map((child) => nodeToSubcomponentText(child.node))
      .join("^");
  }
  if (node.kind === "array") {
    return nodeToSubcomponentText(node.items);
  }
  return nodeToSubcomponentText(node);
}

function objectToSegmentLine(segName: string, obj: ObjectNode): string {
  const fieldMap = new Map<string, IRField>();
  for (const f of obj.fields) {
    fieldMap.set(f.name, f);
  }

  if (segName === "MSH") {
    const encField = fieldMap.get("f2");
    const enc = encField ? nodeToFieldText(encField) : "^~\\&";
    const indices = Array.from(fieldMap.keys())
      .map((k) => Number(k.replace(/^f/, "")))
      .filter((n) => Number.isFinite(n) && n >= 3)
      .sort((a, b) => a - b);
    const maxIdx = indices.length > 0 ? indices[indices.length - 1] : 2;
    const cols: string[] = [enc];
    for (let i = 3; i <= maxIdx; i += 1) {
      const f = fieldMap.get(`f${i}`);
      cols.push(f ? nodeToFieldText(f) : "");
    }
    return `MSH|${cols.join("|")}`;
  }

  const indices = Array.from(fieldMap.keys())
    .map((k) => Number(k.replace(/^f/, "")))
    .filter((n) => Number.isFinite(n) && n >= 1)
    .sort((a, b) => a - b);
  const maxIdx = indices.length > 0 ? indices[indices.length - 1] : 0;
  const cols: string[] = [];
  for (let i = 1; i <= maxIdx; i += 1) {
    const f = fieldMap.get(`f${i}`);
    cols.push(f ? nodeToFieldText(f) : "");
  }
  return cols.length > 0 ? `${segName}|${cols.join("|")}` : segName;
}

function isHl7SegmentObject(node: ObjectNode): boolean {
  return (
    node.fields.length > 0 &&
    node.fields.every((f) => /^[A-Z][A-Z0-9]{2}$/.test(f.name))
  );
}

function sanitizeHl7Token(raw: string): string {
  return raw.replace(/[|\r\n]/g, " ").trim();
}

function nodeToCompactHl7Component(node: IRNode): string {
  switch (node.kind) {
    case "primitive":
      return sanitizeHl7Token(primitiveFallback(node));
    case "any":
      return node.example !== undefined && node.example !== null
        ? sanitizeHl7Token(String(node.example))
        : "";
    case "union": {
      const nonNull = node.variants.find(
        (v) => !(v.kind === "primitive" && v.primitive === "null"),
      );
      return nodeToCompactHl7Component(
        nonNull ?? node.variants[0] ?? { kind: "any" },
      );
    }
    case "array": {
      if (Array.isArray(node.example) && node.example.length > 0) {
        return node.example
          .map((item) => sanitizeHl7Token(String(item ?? "")))
          .join("~");
      }
      return nodeToCompactHl7Component(node.items);
    }
    case "object":
      return node.fields
        .map(
          (f) =>
            `${sanitizeHl7Token(f.name)}&${nodeToCompactHl7Component(f.node)}`,
        )
        .join("^");
  }
}

function fallbackSegmentsFromNode(node: IRNode): string[] {
  const header =
    "MSH|^~\\&|PIDGIN_IR|WORKBENCH|HL7_TARGET|EXT|20261218012900||ADT^A01|MSG_FALLBACK|P|2.5";

  if (node.kind === "array") {
    const rows =
      Array.isArray(node.example) && node.example.length > 0
        ? node.example
        : [null];

    const itemLines = rows.map((row, idx) => {
      if (row && typeof row === "object" && !Array.isArray(row)) {
        const entries = Object.entries(row as Record<string, unknown>);
        const payload = entries
          .map(
            ([k, v]) =>
              `${sanitizeHl7Token(k)}^${sanitizeHl7Token(String(v ?? ""))}`,
          )
          .join("~");
        return `OBX|${idx + 1}|ST|ROW_${idx + 1}||${payload}||||||F`;
      }
      if (node.items.kind === "object") {
        const fields = node.items.fields
          .map(
            (f) =>
              `${sanitizeHl7Token(f.name)}^${nodeToCompactHl7Component(f.node)}`,
          )
          .join("~");
        return `OBX|${idx + 1}|ST|ROW_${idx + 1}||${fields}||||||F`;
      }
      return `OBX|${idx + 1}|ST|ITEM_${idx + 1}||${nodeToCompactHl7Component(node.items)}||||||F`;
    });

    return [header, ...itemLines];
  }

  if (node.kind === "object") {
    const scalarFields: IRField[] = [];
    const nestedLines: string[] = [];
    let obxIndex = 1;

    for (const field of node.fields) {
      if (
        field.node.kind === "primitive" ||
        field.node.kind === "any" ||
        field.node.kind === "union"
      ) {
        scalarFields.push(field);
      } else if (field.node.kind === "object") {
        const parts = field.node.fields
          .map(
            (child) =>
              `${sanitizeHl7Token(child.name)}^${nodeToCompactHl7Component(child.node)}`,
          )
          .join("|");
        nestedLines.push(`ZSB|${sanitizeHl7Token(field.name)}|${parts}`);
      } else if (field.node.kind === "array") {
        const value = nodeToCompactHl7Component(field.node);
        nestedLines.push(
          `OBX|${obxIndex}|ST|${sanitizeHl7Token(field.name)}||${value}||||||F`,
        );
        obxIndex += 1;
      }
    }

    const lines = [header];
    if (scalarFields.length > 0) {
      const cols = scalarFields.map(
        (f) =>
          `${sanitizeHl7Token(f.name)}^${nodeToCompactHl7Component(f.node)}`,
      );
      lines.push(`ZIR|${cols.join("|")}`);
    }
    lines.push(...nestedLines);
    return lines;
  }

  return [header, `OBX|1|ST|VALUE||${nodeToCompactHl7Component(node)}||||||F`];
}

export function irToHl7(
  node: IRNode,
  options: Hl7GenerateOptions = {},
): string {
  const sep = options.lineEnding ?? "\n";

  if (node.kind === "object" && isHl7SegmentObject(node)) {
    const lines: string[] = [];
    for (const field of node.fields) {
      if (field.node.kind === "object") {
        lines.push(objectToSegmentLine(field.name, field.node));
      } else if (
        field.node.kind === "array" &&
        field.node.items.kind === "object"
      ) {
        lines.push(objectToSegmentLine(field.name, field.node.items));
      }
    }
    return lines.join(sep);
  }

  return fallbackSegmentsFromNode(node).join(sep);
}
