import type { IRField, IRNode, PrimitiveKind } from "@/ir/types";

export interface XmlGenerateOptions {
  rootTagName?: string;
  attributePrefix?: string;
  textFieldName?: string;
  indent?: string;
  includeDeclaration?: boolean;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function sanitizeTagName(name: string, fallback = "item"): string {
  const cleaned = name
    .replace(/^[@#]/, "")
    .replace(/[^A-Za-z0-9_.-]/g, "_")
    .replace(/^[^A-Za-z_]/, "_");
  return cleaned || fallback;
}

function primitiveToXmlString(
  primitive: PrimitiveKind,
  example?: unknown,
): string {
  if (example !== undefined && example !== null) {
    return String(example);
  }
  switch (primitive) {
    case "string":
      return "string";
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

function renderNodeLines(
  node: IRNode,
  tagName: string,
  depth: number,
  options: Required<XmlGenerateOptions>,
): string[] {
  const pad = options.indent.repeat(depth);
  const safeTag = sanitizeTagName(tagName);

  switch (node.kind) {
    case "primitive": {
      if (node.primitive === "null" && node.example === undefined) {
        return [`${pad}<${safeTag} />`];
      }
      const rawText = primitiveToXmlString(node.primitive, node.example);
      return [`${pad}<${safeTag}>${escapeXml(rawText)}</${safeTag}>`];
    }

    case "any": {
      const text =
        node.example !== undefined && node.example !== null
          ? String(node.example)
          : "";
      return text
        ? [`${pad}<${safeTag}>${escapeXml(text)}</${safeTag}>`]
        : [`${pad}<${safeTag} />`];
    }

    case "union": {
      const nonNull = node.variants.find(
        (v) => !(v.kind === "primitive" && v.primitive === "null"),
      );
      const chosen = nonNull ?? node.variants[0];
      if (!chosen) return [`${pad}<${safeTag} />`];
      return renderNodeLines(chosen, safeTag, depth, options);
    }

    case "array": {
      const itemTag = sanitizeTagName(
        safeTag.endsWith("s") && safeTag.length > 1
          ? safeTag.slice(0, -1)
          : "item",
      );
      const itemLines = renderNodeLines(
        node.items,
        itemTag,
        depth + 1,
        options,
      );
      return [`${pad}<${safeTag}>`, ...itemLines, `${pad}</${safeTag}>`];
    }

    case "object": {
      return renderObjectLines(node.fields, safeTag, depth, options);
    }
  }
}

function renderObjectLines(
  fields: IRField[],
  tagName: string,
  depth: number,
  options: Required<XmlGenerateOptions>,
): string[] {
  const pad = options.indent.repeat(depth);
  const safeTag = sanitizeTagName(tagName);

  const attrs: string[] = [];
  const childLines: string[] = [];
  let inlineText: string | undefined;

  for (const field of fields) {
    if (field.name.startsWith(options.attributePrefix)) {
      const attrName = sanitizeTagName(
        field.name.slice(options.attributePrefix.length),
        "attr",
      );
      const attrVal =
        field.node.kind === "primitive"
          ? primitiveToXmlString(field.node.primitive, field.node.example)
          : "";
      attrs.push(`${attrName}="${escapeXml(attrVal)}"`);
      continue;
    }

    if (field.name === options.textFieldName) {
      inlineText =
        field.node.kind === "primitive"
          ? primitiveToXmlString(field.node.primitive, field.node.example)
          : "";
      continue;
    }

    if (field.node.kind === "array") {
      const itemTag = sanitizeTagName(
        field.name.endsWith("s") && field.name.length > 1
          ? field.name.slice(0, -1)
          : `${field.name}_item`,
      );
      childLines.push(
        ...renderNodeLines(field.node.items, itemTag, depth + 1, options),
      );
    } else {
      childLines.push(
        ...renderNodeLines(field.node, field.name, depth + 1, options),
      );
    }
  }

  const attrPart = attrs.length > 0 ? ` ${attrs.join(" ")}` : "";

  if (childLines.length === 0 && inlineText === undefined) {
    return [`${pad}<${safeTag}${attrPart} />`];
  }

  if (childLines.length === 0 && inlineText !== undefined) {
    return [
      `${pad}<${safeTag}${attrPart}>${escapeXml(inlineText)}</${safeTag}>`,
    ];
  }

  const lines: string[] = [`${pad}<${safeTag}${attrPart}>`];
  if (inlineText) {
    lines.push(`${options.indent.repeat(depth + 1)}${escapeXml(inlineText)}`);
  }
  lines.push(...childLines);
  lines.push(`${pad}</${safeTag}>`);
  return lines;
}

export function irToXml(
  node: IRNode,
  options: XmlGenerateOptions = {},
): string {
  const resolved: Required<XmlGenerateOptions> = {
    rootTagName: options.rootTagName ?? "root",
    attributePrefix: options.attributePrefix ?? "@",
    textFieldName: options.textFieldName ?? "#text",
    indent: options.indent ?? "  ",
    includeDeclaration: options.includeDeclaration ?? true,
  };

  const lines: string[] = [];
  if (resolved.includeDeclaration) {
    lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  }

  lines.push(...renderNodeLines(node, resolved.rootTagName, 0, resolved));
  return lines.join("\n");
}
