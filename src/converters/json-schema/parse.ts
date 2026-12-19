import { buildFieldId } from "@/ir/overrides";
import type { IRField, IRNode, PrimitiveKind } from "@/ir/types";

export interface JsonSchemaParseOptions {
  rootPath?: string;
}

type SchemaObject = Record<string, unknown>;

const PRIMITIVE_KINDS: readonly PrimitiveKind[] = [
  "string",
  "integer",
  "number",
  "boolean",
  "null",
];

function isPrimitiveKind(value: unknown): value is PrimitiveKind {
  return (
    typeof value === "string" &&
    (PRIMITIVE_KINDS as readonly string[]).includes(value)
  );
}

function extractExample(schema: SchemaObject): unknown {
  if (Array.isArray(schema.examples) && schema.examples.length > 0) {
    return schema.examples[0];
  }
  if (schema.example !== undefined) {
    return schema.example;
  }
  if (schema.default !== undefined) {
    return schema.default;
  }
  return undefined;
}

function isNullSchema(schema: unknown): boolean {
  return Boolean(
    schema &&
    typeof schema === "object" &&
    !Array.isArray(schema) &&
    (schema as SchemaObject).type === "null",
  );
}

function schemaToIRNode(
  schema: unknown,
  path: string,
  optionalHint = false,
): { node: IRNode; optional: boolean } {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return { node: { kind: "any" }, optional: optionalHint };
  }

  const obj = schema as SchemaObject;
  const example = extractExample(obj);

  const unionSource = Array.isArray(obj.anyOf)
    ? obj.anyOf
    : Array.isArray(obj.oneOf)
      ? obj.oneOf
      : null;

  if (unionSource && unionSource.length > 0) {
    const hasNull = unionSource.some(isNullSchema);
    const nonNullVariants = unionSource.filter((v) => !isNullSchema(v));

    if (nonNullVariants.length === 1) {
      const inner = schemaToIRNode(nonNullVariants[0], path, hasNull);
      const node: IRNode =
        example !== undefined &&
        (inner.node.kind === "primitive" || inner.node.kind === "any")
          ? { ...inner.node, example }
          : inner.node;
      return { node, optional: optionalHint || hasNull };
    }

    const variants = (
      nonNullVariants.length > 0 ? nonNullVariants : unionSource
    ).map((v, idx) => schemaToIRNode(v, `${path}|v${idx}`, false).node);

    return {
      node: { kind: "union", variants },
      optional: optionalHint || hasNull,
    };
  }

  if (Array.isArray(obj.type)) {
    const types = obj.type.filter((t): t is string => typeof t === "string");
    const hasNull = types.includes("null");
    const nonNullTypes = types.filter((t) => t !== "null");

    if (nonNullTypes.length === 1 && isPrimitiveKind(nonNullTypes[0])) {
      return {
        node: {
          kind: "primitive",
          primitive: nonNullTypes[0],
          ...(example !== undefined ? { example } : {}),
        },
        optional: optionalHint || hasNull,
      };
    }

    const variants: IRNode[] = (
      nonNullTypes.length > 0 ? nonNullTypes : types
    ).map((t) =>
      isPrimitiveKind(t)
        ? { kind: "primitive", primitive: t }
        : { kind: "any" },
    );

    return {
      node: { kind: "union", variants },
      optional: optionalHint || hasNull,
    };
  }

  const schemaType = typeof obj.type === "string" ? obj.type : undefined;

  if (
    schemaType === "object" ||
    (!schemaType &&
      obj.properties &&
      typeof obj.properties === "object" &&
      !Array.isArray(obj.properties))
  ) {
    const props =
      obj.properties &&
      typeof obj.properties === "object" &&
      !Array.isArray(obj.properties)
        ? (obj.properties as Record<string, unknown>)
        : {};
    const requiredSet = new Set(
      Array.isArray(obj.required)
        ? obj.required.filter((r): r is string => typeof r === "string")
        : [],
    );

    const fields: IRField[] = Object.entries(props).map(([key, propSchema]) => {
      const fieldId = buildFieldId(path, key);
      const isRequired = requiredSet.has(key);
      const child = schemaToIRNode(propSchema, fieldId, !isRequired);
      return {
        id: fieldId,
        name: key,
        optional: !isRequired || child.optional,
        node: child.node,
      };
    });

    const objectExample =
      example && typeof example === "object" && !Array.isArray(example)
        ? (example as Record<string, unknown>)
        : undefined;

    return {
      node: {
        kind: "object",
        fields,
        ...(objectExample ? { example: objectExample } : {}),
      },
      optional: optionalHint,
    };
  }

  if (schemaType === "array") {
    const itemPath = `${path}[]`;
    const items = schemaToIRNode(obj.items, itemPath, false).node;
    const arrayExample = Array.isArray(example) ? example : undefined;

    return {
      node: {
        kind: "array",
        items,
        ...(arrayExample ? { example: arrayExample } : {}),
      },
      optional: optionalHint,
    };
  }

  if (isPrimitiveKind(schemaType)) {
    return {
      node: {
        kind: "primitive",
        primitive: schemaType,
        ...(example !== undefined ? { example } : {}),
      },
      optional: optionalHint || schemaType === "null",
    };
  }

  return {
    node: {
      kind: "any",
      ...(example !== undefined ? { example } : {}),
    },
    optional: optionalHint,
  };
}

export function jsonSchemaToIR(
  rawSchema: string,
  options: JsonSchemaParseOptions = {},
): IRNode {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawSchema);
  } catch {
    throw new Error("JSON Schema inválido: no se pudo parsear como JSON.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("JSON Schema inválido: la raíz debe ser un objeto.");
  }

  const rootPath = options.rootPath ?? "root";
  return schemaToIRNode(parsed, rootPath, false).node;
}
