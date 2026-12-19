# PidginIR Intermediate Representation (IR)

PidginIR uses a format-agnostic **Intermediate Representation (IR)** as the single source of truth between input parsing and output generation. Instead of implementing $N \times M$ direct converters (e.g., `JSON -> HL7`, `YAML -> TypeScript`), each supported format only implements two functions:

* `parse.ts`: `raw string -> IRNode`
* `generate.ts`: `IRNode -> formatted string`

## Core Data Structures (`src/ir/types.ts`)

### `PrimitiveKind`
Supported scalar types across formats:
* `"string"`
* `"integer"`
* `"number"`
* `"boolean"`
* `"null"`

### `IRNode`
`IRNode` is a discriminated union representing any data shape:

| `kind` | Description | Properties |
| :--- | :--- | :--- |
| `"primitive"` | Scalar value | `primitive: PrimitiveKind`, `example?: unknown` |
| `"array"` | Homogeneous or merged list | `items: IRNode`, `example?: unknown[]` |
| `"object"` | Keyed record / segment | `fields: IRField[]`, `example?: Record<string, unknown>` |
| `"union"` | Multiple possible shapes | `variants: IRNode[]` |
| `"any"` | Unknown / untyped value | `example?: unknown` |

> **Important:** The `union` variant does **not** carry an `example` property. Always respect this contract when implementing parsers or generators.

### `IRField`
Each property inside an `object` node is represented as an `IRField`:

```ts
export interface IRField {
  id: string;        // Stable path-based identifier (e.g. "root.profile.bio" or "root[].id")
  name: string;      // Field or segment name
  node: IRNode;      // Recursive value shape
  optional: boolean; // Whether the field may be omitted or null
  meta?: IRFieldMeta;
}
```

## Stable Path IDs & Overrides (`src/ir/overrides.ts`)

Because users can edit the raw input at any time, PidginIR relies on deterministic, path-based field IDs generated via `buildFieldId(parentPath, fieldName)`:

* Root object field: `root.username`
* Nested object field: `root.profile.bio`
* Root array item field (e.g., CSV): `root[].username`
* Repeated HL7 segment fields: `root.OBX.f5`

When a user toggles `optional` or changes a `primitive` type in `FieldRefiner.tsx`, the edit is stored in `IROverrides` keyed by `IRField.id`. On every re-parse:

1. `parseInputToIR(inputFormat, rawInput)` builds a fresh `baseIR`.
2. `applyIROverrides(baseIR, overrides)` merges user edits back into the tree.
3. `generateFromIR(outputFormat, mergedIR)` emits the updated target output.

## Handling Non-Standard Structures

* **Array-root formats (e.g., CSV):** The root `IRNode` has `kind: "array"` with `items.kind === "object"`. `FieldRefiner.tsx` automatically unwraps `node.items` so row columns remain editable.
* **Repeated segments (e.g., HL7 v2):** When a segment code like `OBX` appears multiple times, the parser consolidates all occurrences into a single `array` whose `items` merges field sets, optionality, and primitive types (`integer` + `number` -> `number`).
* **Lossy projections (e.g., generic JSON -> HL7 v2):** Formats with strict domain semantics (like HL7 v2 segments) may use a best-effort fallback projection (wrapping generic fields in `MSH` + `ZIR`/`ZSB`/`OBX` segments) while the UI surfaces a non-blocking notice.

## Execution Flow

```text
[Raw Input]
    │
    ▼
parseInputToIR(inputFormat, rawInput)
    │
    ▼
baseIR (IRNode)
    │
    ▼
applyIROverrides(baseIR, overrides)
    │
    ▼
resolvedIR (IRNode) ──► FieldRefiner.tsx (read/edit overrides)
    │
    ▼
generateFromIR(outputFormat, resolvedIR)
    │
    ▼
[Formatted Output]
```