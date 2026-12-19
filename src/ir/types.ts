export type PrimitiveKind =
  | "string"
  | "integer"
  | "number"
  | "boolean"
  | "null";

export type GoIntHint = "int" | "int64" | "float64";

export type IRNode =
  | {
      kind: "primitive";
      primitive: PrimitiveKind;
      example?: unknown;
    }
  | {
      kind: "array";
      items: IRNode;
      example?: unknown[];
    }
  | {
      kind: "object";
      fields: IRField[];
      example?: Record<string, unknown>;
    }
  | {
      kind: "union";
      variants: IRNode[];
    }
  | {
      kind: "any";
      example?: unknown;
    };

export interface IRFieldMeta {
  jsonTag?: string;
  goTypeHint?: GoIntHint;
  tsReadonly?: boolean;
}

export interface IRField {
  /** Ruta estable del campo en el árbol, ej: "root.user.email" o "root.items[].id" */
  id: string;
  name: string;
  node: IRNode;
  optional: boolean;
  meta?: IRFieldMeta;
}

export interface FieldOverride {
  name?: string;
  optional?: boolean;
  primitive?: PrimitiveKind;
  goTypeHint?: GoIntHint;
  jsonTag?: string;
  tsReadonly?: boolean;
}

/** Mapa de ediciones del usuario indexado por `IRField.id` */
export type IROverrides = Record<string, FieldOverride>;
