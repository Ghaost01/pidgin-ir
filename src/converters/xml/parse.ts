import { buildFieldId } from "@/ir/overrides";
import type { IRField, IRNode, PrimitiveKind } from "@/ir/types";

export interface XmlParseOptions {
  rootPath?: string;
  attributePrefix?: string;
  textFieldName?: string;
}

function inferPrimitiveFromText(raw: string): PrimitiveKind {
  const value = raw.trim();
  if (value === "" || value.toLowerCase() === "null") {
    return "null";
  }
  if (value === "true" || value === "false") {
    return "boolean";
  }
  if (/^[+-]?\d+$/.test(value)) {
    const num = Number(value);
    if (Number.isSafeInteger(num)) {
      return "integer";
    }
  }
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(value)) {
    const num = Number(value);
    if (Number.isFinite(num)) {
      return "number";
    }
  }
  return "string";
}

function parseScalarValue(raw: string): unknown {
  const value = raw.trim();
  if (value === "" || value.toLowerCase() === "null") return null;
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^[+-]?\d+$/.test(value)) {
    const num = Number(value);
    if (Number.isSafeInteger(num)) return num;
  }
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(value)) {
    const num = Number(value);
    if (Number.isFinite(num)) return num;
  }
  return value;
}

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
      const sig = node.fields
        .map(
          (f) => `${f.name}:${f.optional ? "?" : ""}:${nodeSignature(f.node)}`,
        )
        .sort()
        .join(",");
      return `object{${sig}}`;
    }
  }
}

function mergeNodes(nodes: IRNode[]): IRNode {
  if (nodes.length === 0) return { kind: "any" };
  if (nodes.length === 1) return nodes[0];

  if (
    nodes.every(
      (n): n is Extract<IRNode, { kind: "object" }> => n.kind === "object",
    )
  ) {
    const total = nodes.length;
    const fieldMap = new Map<
      string,
      { id: string; name: string; nodes: IRNode[]; count: number }
    >();

    for (const obj of nodes) {
      for (const field of obj.fields) {
        const current = fieldMap.get(field.name);
        if (current) {
          current.nodes.push(field.node);
          current.count += 1;
        } else {
          fieldMap.set(field.name, {
            id: field.id,
            name: field.name,
            nodes: [field.node],
            count: 1,
          });
        }
      }
    }

    return {
      kind: "object",
      fields: Array.from(fieldMap.values()).map((entry) => ({
        id: entry.id,
        name: entry.name,
        node: mergeNodes(entry.nodes),
        optional: entry.count < total,
      })),
    };
  }

  const flat: IRNode[] = [];
  for (const node of nodes) {
    if (node.kind === "union") {
      flat.push(...node.variants);
    } else {
      flat.push(node);
    }
  }

  const unique = new Map<string, IRNode>();
  for (const variant of flat) {
    const sig = nodeSignature(variant);
    if (!unique.has(sig)) {
      unique.set(sig, variant);
    }
  }

  const variants = Array.from(unique.values());
  return variants.length === 1 ? variants[0] : { kind: "union", variants };
}

function getDirectText(el: Element): string {
  let text = "";
  for (const child of Array.from(el.childNodes)) {
    if (
      child.nodeType === Node.TEXT_NODE ||
      child.nodeType === Node.CDATA_SECTION_NODE
    ) {
      text += child.nodeValue ?? "";
    }
  }
  return text.trim();
}

function elementToIR(
  el: Element,
  path: string,
  options: Required<Pick<XmlParseOptions, "attributePrefix" | "textFieldName">>,
): IRNode {
  const childElements = Array.from(el.children);
  const attributes = Array.from(el.attributes);
  const directText = getDirectText(el);

  // Caso 1: elemento hoja sin hijos ni atributos -> primitivo directo
  if (childElements.length === 0 && attributes.length === 0) {
    const primitive = inferPrimitiveFromText(directText);
    return {
      kind: "primitive",
      primitive,
      example: parseScalarValue(directText),
    };
  }

  // Caso 2: objeto con atributos y/o elementos hijos
  const fields: IRField[] = [];
  const exampleObj: Record<string, unknown> = {};

  for (const attr of attributes) {
    const attrFieldName = `${options.attributePrefix}${attr.name}`;
    const fieldId = buildFieldId(path, attrFieldName);
    const primitive = inferPrimitiveFromText(attr.value);
    const parsedVal = parseScalarValue(attr.value);

    fields.push({
      id: fieldId,
      name: attrFieldName,
      optional: false,
      node: {
        kind: "primitive",
        primitive,
        example: parsedVal,
      },
    });
    exampleObj[attrFieldName] = parsedVal;
  }

  // Agrupamos hijos por tagName para detectar arrays
  const groupedChildren = new Map<string, Element[]>();
  for (const child of childElements) {
    const tag = child.tagName;
    const list = groupedChildren.get(tag);
    if (list) {
      list.push(child);
    } else {
      groupedChildren.set(tag, [child]);
    }
  }

  for (const [tag, group] of groupedChildren.entries()) {
    const fieldId = buildFieldId(path, tag);

    if (group.length > 1) {
      const itemPath = `${fieldId}[]`;
      const itemNodes = group.map((itemEl) =>
        elementToIR(itemEl, itemPath, options),
      );
      fields.push({
        id: fieldId,
        name: tag,
        optional: false,
        node: {
          kind: "array",
          items: mergeNodes(itemNodes),
        },
      });
    } else {
      const singleNode = elementToIR(group[0], fieldId, options);
      fields.push({
        id: fieldId,
        name: tag,
        optional: false,
        node: singleNode,
      });
    }
  }

  // Si además tiene texto directo junto a atributos o hijos
  if (directText.length > 0) {
    const textId = buildFieldId(path, options.textFieldName);
    const primitive = inferPrimitiveFromText(directText);
    const parsedVal = parseScalarValue(directText);

    fields.push({
      id: textId,
      name: options.textFieldName,
      optional: false,
      node: {
        kind: "primitive",
        primitive,
        example: parsedVal,
      },
    });
    exampleObj[options.textFieldName] = parsedVal;
  }

  return {
    kind: "object",
    fields,
    ...(Object.keys(exampleObj).length > 0 ? { example: exampleObj } : {}),
  };
}

export function xmlToIR(rawXml: string, options: XmlParseOptions = {}): IRNode {
  const trimmed = rawXml.trim();
  if (!trimmed) {
    throw new Error("La entrada XML está vacía.");
  }

  if (typeof DOMParser === "undefined") {
    throw new Error("DOMParser no está disponible en este entorno.");
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, "application/xml");
  const parserError = doc.querySelector("parsererror");

  if (parserError) {
    throw new Error(
      `XML inválido: ${parserError.textContent?.trim() ?? "error de sintaxis"}`,
    );
  }

  const rootPath = options.rootPath ?? "root";
  const attrPrefix = options.attributePrefix ?? "@";
  const textFieldName = options.textFieldName ?? "#text";

  return elementToIR(doc.documentElement, rootPath, {
    attributePrefix: attrPrefix,
    textFieldName,
  });
}
