import { buildFieldId } from "@/ir/overrides";
import type { IRField, IRNode, PrimitiveKind } from "@/ir/types";

export interface Hl7ParseOptions {
  rootPath?: string;
}

type ObjectNode = Extract<IRNode, { kind: "object" }>;
type PrimitiveNode = Extract<IRNode, { kind: "primitive" }>;

function inferPrimitive(raw: string): { kind: PrimitiveKind; value: unknown } {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === '""') {
    return { kind: "null", value: null };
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

function mergePrimitiveKinds(kinds: PrimitiveKind[]): PrimitiveKind {
  const nonNull = Array.from(new Set(kinds.filter((k) => k !== "null")));
  if (nonNull.length === 0) return "null";
  if (nonNull.length === 1) return nonNull[0];
  if (nonNull.every((k) => k === "integer" || k === "number")) {
    return "number";
  }
  return "string";
}

function mergeNodes(nodes: IRNode[]): IRNode {
  if (nodes.length === 0) return { kind: "any" };
  if (nodes.length === 1) return nodes[0];

  if (nodes.every((n) => n.kind === "primitive")) {
    const prims = nodes as PrimitiveNode[];
    const kinds = prims.map((p) => p.primitive);
    const nonNullKinds = Array.from(new Set(kinds.filter((k) => k !== "null")));
    const example =
      prims.find((p) => p.primitive !== "null")?.example ?? prims[0].example;

    if (
      nonNullKinds.length <= 1 ||
      nonNullKinds.every((k) => k === "integer" || k === "number")
    ) {
      return {
        kind: "primitive",
        primitive: mergePrimitiveKinds(kinds),
        ...(example !== undefined ? { example } : {}),
      };
    }

    return {
      kind: "union",
      variants: nonNullKinds.map((kind) => ({
        kind: "primitive" as const,
        primitive: kind,
      })),
      ...(example !== undefined ? { example } : {}),
    };
  }

  if (nodes.every((n) => n.kind === "object")) {
    const objs = nodes as ObjectNode[];
    const order: string[] = [];
    const byName = new Map<string, IRField[]>();

    for (const obj of objs) {
      for (const field of obj.fields) {
        if (!byName.has(field.name)) {
          order.push(field.name);
          byName.set(field.name, []);
        }
        byName.get(field.name)!.push(field);
      }
    }

    const fields: IRField[] = order.map((name) => {
      const seen = byName.get(name)!;
      const missingInSome = seen.length < objs.length;
      const optionalInSome = seen.some((f) => f.optional);

      return {
        id: seen[0].id,
        name,
        optional: missingInSome || optionalInSome,
        node: mergeNodes(seen.map((f) => f.node)),
      };
    });

    return { kind: "object", fields };
  }

  if (nodes.every((n) => n.kind === "array")) {
    const arrs = nodes as Extract<IRNode, { kind: "array" }>[];
    return {
      kind: "array",
      items: mergeNodes(arrs.map((a) => a.items)),
    };
  }

  return nodes[0];
}

function parseComponentNode(rawComponent: string, path: string): IRNode {
  const subParts = rawComponent.split("&");
  if (subParts.length === 1) {
    const { kind, value } = inferPrimitive(subParts[0]);
    return { kind: "primitive", primitive: kind, example: value };
  }

  const fields: IRField[] = subParts.map((part, idx) => {
    const name = `s${idx + 1}`;
    const fieldId = buildFieldId(path, name);
    const { kind, value } = inferPrimitive(part);
    return {
      id: fieldId,
      name,
      optional: part.trim() === "",
      node: { kind: "primitive", primitive: kind, example: value },
    };
  });

  return { kind: "object", fields };
}

function parseFieldNode(rawField: string, path: string): IRNode {
  const repetitions = rawField.split("~");

  const repNodes: IRNode[] = repetitions.map((rep, repIdx) => {
    const repPath = repetitions.length > 1 ? `${path}[${repIdx}]` : path;
    const components = rep.split("^");

    if (components.length === 1) {
      const { kind, value } = inferPrimitive(components[0]);
      return { kind: "primitive", primitive: kind, example: value };
    }

    const fields: IRField[] = components.map((comp, compIdx) => {
      const name = `c${compIdx + 1}`;
      const fieldId = buildFieldId(repPath, name);
      return {
        id: fieldId,
        name,
        optional: comp.trim() === "",
        node: parseComponentNode(comp, fieldId),
      };
    });

    return { kind: "object", fields };
  });

  if (repNodes.length === 1) return repNodes[0];

  return {
    kind: "array",
    items: mergeNodes(repNodes),
  };
}

function segmentToObjectNode(
  segmentName: string,
  parts: string[],
  segmentPath: string,
): ObjectNode {
  const fields: IRField[] = [];

  if (segmentName === "MSH") {
    fields.push({
      id: buildFieldId(segmentPath, "f1"),
      name: "f1",
      optional: false,
      node: { kind: "primitive", primitive: "string", example: "|" },
    });

    for (let i = 1; i < parts.length; i += 1) {
      const fieldNum = i + 1;
      const name = `f${fieldNum}`;
      const fieldId = buildFieldId(segmentPath, name);
      fields.push({
        id: fieldId,
        name,
        optional: parts[i].trim() === "",
        node: parseFieldNode(parts[i], fieldId),
      });
    }
    return { kind: "object", fields };
  }

  for (let i = 1; i < parts.length; i += 1) {
    const name = `f${i}`;
    const fieldId = buildFieldId(segmentPath, name);
    fields.push({
      id: fieldId,
      name,
      optional: parts[i].trim() === "",
      node: parseFieldNode(parts[i], fieldId),
    });
  }

  return { kind: "object", fields };
}

export function hl7ToIR(rawHl7: string, options: Hl7ParseOptions = {}): IRNode {
  const normalized = rawHl7.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) {
    throw new Error("La entrada HL7 está vacía.");
  }

  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rootPath = options.rootPath ?? "root";
  const grouped = new Map<string, ObjectNode[]>();

  for (const line of lines) {
    const parts = line.split("|");
    const segName = parts[0]?.trim();
    if (!segName || !/^[A-Z][A-Z0-9]{2}$/.test(segName)) {
      throw new Error(`Segmento HL7 inválido: "${line.slice(0, 24)}"`);
    }

    const segPath = buildFieldId(rootPath, segName);
    const segNode = segmentToObjectNode(segName, parts, segPath);
    const list = grouped.get(segName);
    if (list) {
      list.push(segNode);
    } else {
      grouped.set(segName, [segNode]);
    }
  }

  const rootFields: IRField[] = [];
  for (const [segName, nodes] of grouped.entries()) {
    const fieldId = buildFieldId(rootPath, segName);
    if (nodes.length > 1) {
      rootFields.push({
        id: fieldId,
        name: segName,
        optional: false,
        node: {
          kind: "array",
          items: mergeNodes(nodes),
        },
      });
    } else {
      rootFields.push({
        id: fieldId,
        name: segName,
        optional: false,
        node: nodes[0],
      });
    }
  }

  return { kind: "object", fields: rootFields };
}
