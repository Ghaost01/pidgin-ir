import type { IRField, IRNode } from "@/ir/types";

export interface TsGenerateOptions {
  rootName?: string;
  exportTypes?: boolean;
  indent?: string;
}

function isValidIdentifier(name: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name);
}

function toTsPropName(raw: string): string {
  return isValidIdentifier(raw) ? raw : JSON.stringify(raw);
}

function toTsTypeName(raw: string): string {
  const clean = raw
    .replace(/^[@#]/, "")
    .replace(/[^A-Za-z0-9]+(.)/g, (_, chr: string) => chr.toUpperCase())
    .replace(/[^A-Za-z0-9]/g, "");

  if (!clean) return "NestedObject";
  const capitalized = clean.charAt(0).toUpperCase() + clean.slice(1);
  return /^[0-9]/.test(capitalized) ? `T${capitalized}` : capitalized;
}

function nodeToTsType(
  node: IRNode,
  fieldHint: string,
  extraBlocks: string[],
  exportPrefix: string,
  indent: string,
): string {
  switch (node.kind) {
    case "primitive": {
      switch (node.primitive) {
        case "string":
          return "string";
        case "integer":
        case "number":
          return "number";
        case "boolean":
          return "boolean";
        case "null":
          return "null";
      }
      break;
    }

    case "array": {
      const itemType = nodeToTsType(
        node.items,
        `${fieldHint}Item`,
        extraBlocks,
        exportPrefix,
        indent,
      );
      const needsParens = itemType.includes(" | ");
      return needsParens ? `(${itemType})[]` : `${itemType}[]`;
    }

    case "object": {
      const ifaceName = `${toTsTypeName(fieldHint)}Object`;
      extraBlocks.push(
        renderTsInterface(
          node.fields,
          ifaceName,
          extraBlocks,
          exportPrefix,
          indent,
        ),
      );
      return ifaceName;
    }

    case "union": {
      const variantTypes = node.variants.map((variant, idx) =>
        nodeToTsType(
          variant,
          `${fieldHint}Variant${idx + 1}`,
          extraBlocks,
          exportPrefix,
          indent,
        ),
      );
      const unique = Array.from(new Set(variantTypes));
      return unique.length > 0 ? unique.join(" | ") : "unknown";
    }

    case "any":
      return "unknown";
  }
}

function renderTsInterface(
  fields: IRField[],
  interfaceName: string,
  extraBlocks: string[],
  exportPrefix: string,
  indent: string,
): string {
  const lines: string[] = [`${exportPrefix}interface ${interfaceName} {`];

  for (const field of fields) {
    const propName = toTsPropName(field.name);
    const optionalMark = field.optional ? "?" : "";
    const readonlyPrefix = field.meta?.tsReadonly ? "readonly " : "";
    const tsType = nodeToTsType(
      field.node,
      field.name,
      extraBlocks,
      exportPrefix,
      indent,
    );
    lines.push(
      `${indent}${readonlyPrefix}${propName}${optionalMark}: ${tsType};`,
    );
  }

  lines.push("}");
  return lines.join("\n");
}

export function irToTypeScript(
  node: IRNode,
  options: TsGenerateOptions = {},
): string {
  const exportPrefix = options.exportTypes === false ? "" : "export ";
  const indent = options.indent ?? "  ";
  const rootName = toTsTypeName(options.rootName ?? "Root");
  const extraBlocks: string[] = [];

  if (node.kind === "object") {
    const mainInterface = renderTsInterface(
      node.fields,
      rootName,
      extraBlocks,
      exportPrefix,
      indent,
    );
    return [...extraBlocks, mainInterface].join("\n\n");
  }

  const rootType = nodeToTsType(
    node,
    rootName,
    extraBlocks,
    exportPrefix,
    indent,
  );
  const aliasLine = `${exportPrefix}type ${rootName} = ${rootType};`;
  return [...extraBlocks, aliasLine].join("\n\n");
}
