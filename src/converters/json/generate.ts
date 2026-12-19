import type { IRNode, PrimitiveKind } from "@/ir/types";

function defaultPrimitiveValue(
  primitive: PrimitiveKind,
  fieldHint?: string,
): unknown {
  switch (primitive) {
    case "string":
      if (fieldHint?.toLowerCase().includes("email")) return "user@example.com";
      if (fieldHint?.toLowerCase().includes("id")) return "id_123";
      return "string";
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

export function irNodeToSampleValue(node: IRNode, fieldHint?: string): unknown {
  switch (node.kind) {
    case "primitive": {
      if (node.example !== undefined) {
        return node.example;
      }
      return defaultPrimitiveValue(node.primitive, fieldHint);
    }

    case "array": {
      if (node.example !== undefined) {
        return node.example;
      }
      return [irNodeToSampleValue(node.items, fieldHint)];
    }

    case "object": {
      const result: Record<string, unknown> = {};
      for (const field of node.fields) {
        result[field.name] = irNodeToSampleValue(field.node, field.name);
      }
      return result;
    }

    case "union": {
      const nonNullVariant = node.variants.find(
        (v) => !(v.kind === "primitive" && v.primitive === "null"),
      );
      const chosen = nonNullVariant ?? node.variants[0];
      return chosen ? irNodeToSampleValue(chosen, fieldHint) : null;
    }

    case "any": {
      return node.example !== undefined ? node.example : {};
    }
  }
}

export function irToJsonExample(node: IRNode, indent = 2): string {
  const sample = irNodeToSampleValue(node);
  return JSON.stringify(sample, null, indent);
}
