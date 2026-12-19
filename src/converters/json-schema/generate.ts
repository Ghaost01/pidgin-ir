import type { IRNode } from "@/ir/types";

export interface JsonSchemaGenerateOptions {
  title?: string;
  draft?: string;
}

type SchemaNode = Record<string, unknown>;

function nodeToSchema(node: IRNode): SchemaNode {
  switch (node.kind) {
    case "primitive": {
      const schema: SchemaNode = { type: node.primitive };
      if (node.example !== undefined) {
        schema.examples = [node.example];
      }
      return schema;
    }

    case "array": {
      const schema: SchemaNode = {
        type: "array",
        items: nodeToSchema(node.items),
      };
      if (node.example !== undefined) {
        schema.examples = [node.example];
      }
      return schema;
    }

    case "union": {
      return {
        anyOf: node.variants.map((v) => nodeToSchema(v)),
      };
    }

    case "object": {
      const properties: Record<string, SchemaNode> = {};
      const required: string[] = [];

      for (const field of node.fields) {
        const propSchema = nodeToSchema(field.node);
        if (
          field.optional &&
          typeof propSchema.type === "string" &&
          propSchema.type !== "null"
        ) {
          properties[field.name] = {
            ...propSchema,
            type: [propSchema.type, "null"],
          };
        } else {
          properties[field.name] = propSchema;
        }

        if (!field.optional) {
          required.push(field.name);
        }
      }

      const schema: SchemaNode = {
        type: "object",
        properties,
      };
      if (required.length > 0) {
        schema.required = required;
      }
      if (node.example !== undefined) {
        schema.examples = [node.example];
      }
      return schema;
    }

    case "any": {
      const schema: SchemaNode = {};
      if (node.example !== undefined) {
        schema.examples = [node.example];
      }
      return schema;
    }
  }
}

export function irToJsonSchema(
  node: IRNode,
  options: JsonSchemaGenerateOptions = {},
): string {
  const root: SchemaNode = {
    $schema: options.draft ?? "https://json-schema.org/draft/2020-12/schema",
    ...(options.title ? { title: options.title } : {}),
    ...nodeToSchema(node),
  };

  return JSON.stringify(root, null, 2);
}
