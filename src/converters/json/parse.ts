import { buildFieldId } from "@/ir/overrides";
import type { IRField, IRNode, PrimitiveKind } from "@/ir/types";

function nodeSignature(node: IRNode): string {
  switch (node.kind) {
    case "primitive":
      return `primitive:${node.primitive}`;
    case "any":
      return "any";
    case "array":
      return `array(${nodeSignature(node.items)})`;
    case "union":
      return `union(${node.variants.map(nodeSignature).sort().join("|")})`;
    case "object": {
      const fieldsSig = node.fields
        .map(
          (f) => `${f.name}:${f.optional ? "?" : ""}:${nodeSignature(f.node)}`,
        )
        .sort()
        .join(",");
      return `object{${fieldsSig}}`;
    }
  }
}

function mergeNodes(nodes: IRNode[]): IRNode {
  if (nodes.length === 0) {
    return { kind: "any" };
  }
  if (nodes.length === 1) {
    return nodes[0];
  }

  // Si todos son objetos, fusionamos sus campos por nombre
  if (
    nodes.every(
      (n): n is Extract<IRNode, { kind: "object" }> => n.kind === "object",
    )
  ) {
    const totalObjects = nodes.length;
    const fieldMap = new Map<
      string,
      { id: string; name: string; nodes: IRNode[]; seenCount: number }
    >();

    for (const obj of nodes) {
      for (const field of obj.fields) {
        const existing = fieldMap.get(field.name);
        if (existing) {
          existing.nodes.push(field.node);
          existing.seenCount += 1;
        } else {
          fieldMap.set(field.name, {
            id: field.id,
            name: field.name,
            nodes: [field.node],
            seenCount: 1,
          });
        }
      }
    }

    const mergedFields: IRField[] = Array.from(fieldMap.values()).map(
      (entry) => ({
        id: entry.id,
        name: entry.name,
        node: mergeNodes(entry.nodes),
        optional: entry.seenCount < totalObjects,
      }),
    );

    return {
      kind: "object",
      fields: mergedFields,
    };
  }

  // Aplanamos uniones anidadas y deduplicamos variantes
  const flattened: IRNode[] = [];
  for (const node of nodes) {
    if (node.kind === "union") {
      flattened.push(...node.variants);
    } else {
      flattened.push(node);
    }
  }

  const uniqueBySig = new Map<string, IRNode>();
  for (const variant of flattened) {
    const sig = nodeSignature(variant);
    if (!uniqueBySig.has(sig)) {
      uniqueBySig.set(sig, variant);
    }
  }

  const variants = Array.from(uniqueBySig.values());
  return variants.length === 1 ? variants[0] : { kind: "union", variants };
}

function inferFromValue(value: unknown, path: string): IRNode {
  if (value === null) {
    const primitive: PrimitiveKind = "null";
    return { kind: "primitive", primitive, example: null };
  }

  if (typeof value === "string") {
    const primitive: PrimitiveKind = "string";
    return { kind: "primitive", primitive, example: value };
  }

  if (typeof value === "boolean") {
    const primitive: PrimitiveKind = "boolean";
    return { kind: "primitive", primitive, example: value };
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return { kind: "any" };
    }
    const primitive: PrimitiveKind = Number.isInteger(value)
      ? "integer"
      : "number";
    return { kind: "primitive", primitive, example: value };
  }

  if (Array.isArray(value)) {
    const itemPath = `${path}[]`;
    if (value.length === 0) {
      return { kind: "array", items: { kind: "any" }, example: [] };
    }
    const inferredItems = value.map((item) => inferFromValue(item, itemPath));
    return {
      kind: "array",
      items: mergeNodes(inferredItems),
      example: value,
    };
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const fields: IRField[] = Object.entries(record).map(([key, val]) => {
      const fieldId = buildFieldId(path, key);
      return {
        id: fieldId,
        name: key,
        node: inferFromValue(val, fieldId),
        optional: false,
      };
    });

    return {
      kind: "object",
      fields,
      example: record,
    };
  }

  return { kind: "any" };
}

export function jsonToIR(rawJson: string, rootPath = "root"): IRNode {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    throw new Error("La entrada JSON está vacía.");
  }

  const parsed: unknown = JSON.parse(trimmed);
  return inferFromValue(parsed, rootPath);
}
