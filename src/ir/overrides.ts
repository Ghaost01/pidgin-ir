import type {
  FieldOverride,
  IRField,
  IRNode,
  IROverrides,
  PrimitiveKind,
} from "./types";

/**
 * Construye un identificador estable por ruta para cada campo del IR.
 * Ejemplo: "root.user.profile.avatar" o "root.orders[].total"
 */
export function buildFieldId(parentPath: string, fieldName: string): string {
  return parentPath ? `${parentPath}.${fieldName}` : fieldName;
}

/**
 * Crea un IRField nuevo para el modo "IR-to-ANY" o para agregar campos manualmente.
 */
export function createIRField(params: {
  id: string;
  name: string;
  primitive?: PrimitiveKind;
  optional?: boolean;
}): IRField {
  const primitive: PrimitiveKind = params.primitive ?? "string";
  return {
    id: params.id,
    name: params.name,
    optional: params.optional ?? false,
    node: {
      kind: "primitive",
      primitive,
    },
  };
}

function applyOverrideToNode(
  node: IRNode,
  fieldOverride: FieldOverride | undefined,
  currentPath: string,
  allOverrides: IROverrides,
): IRNode {
  switch (node.kind) {
    case "primitive": {
      if (fieldOverride?.primitive) {
        return {
          ...node,
          primitive: fieldOverride.primitive,
        };
      }
      return { ...node };
    }

    case "array": {
      const itemPath = `${currentPath}[]`;
      return {
        ...node,
        items: applyOverrideToNode(
          node.items,
          allOverrides[itemPath],
          itemPath,
          allOverrides,
        ),
      };
    }

    case "object": {
      return {
        ...node,
        fields: node.fields.map((field) =>
          applyOverridesToField(field, currentPath, allOverrides),
        ),
      };
    }

    case "union": {
      return {
        ...node,
        variants: node.variants.map((variant, index) =>
          applyOverrideToNode(
            variant,
            allOverrides[`${currentPath}|${index}`],
            `${currentPath}|${index}`,
            allOverrides,
          ),
        ),
      };
    }

    case "any": {
      if (fieldOverride?.primitive) {
        return {
          kind: "primitive",
          primitive: fieldOverride.primitive,
          example: node.example,
        };
      }
      return { ...node };
    }
  }
}

function applyOverridesToField(
  field: IRField,
  parentPath: string,
  overrides: IROverrides,
): IRField {
  const fieldId = field.id || buildFieldId(parentPath, field.name);
  const ov = overrides[fieldId];

  const nextName = ov?.name?.trim() ? ov.name.trim() : field.name;
  const nextOptional =
    ov?.optional !== undefined ? ov.optional : field.optional;

  const nextMeta = {
    ...field.meta,
    ...(ov?.jsonTag !== undefined ? { jsonTag: ov.jsonTag } : {}),
    ...(ov?.goTypeHint !== undefined ? { goTypeHint: ov.goTypeHint } : {}),
    ...(ov?.tsReadonly !== undefined ? { tsReadonly: ov.tsReadonly } : {}),
  };

  const hasMeta = Object.keys(nextMeta).length > 0;

  return {
    id: fieldId,
    name: nextName,
    optional: nextOptional,
    node: applyOverrideToNode(field.node, ov, fieldId, overrides),
    ...(hasMeta ? { meta: nextMeta } : {}),
  };
}

/**
 * Combina el IR inferido (`baseIR`) con las ediciones manuales del usuario (`overrides`)
 * para producir el `resolvedIR` que consumen los generadores de salida.
 */
export function applyIROverrides(
  baseIR: IRNode,
  overrides: IROverrides,
  rootPath = "root",
): IRNode {
  if (!overrides || Object.keys(overrides).length === 0) {
    return baseIR;
  }

  return applyOverrideToNode(baseIR, overrides[rootPath], rootPath, overrides);
}
