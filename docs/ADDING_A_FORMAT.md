# Adding a New Format to PidginIR

PidginIR uses a self-contained plugin architecture. Each format lives in its own directory under `src/converters/<format>/` and is registered once in `src/converters/index.ts`. The UI (`App.tsx`) and `FieldRefiner.tsx` automatically pick up new formats from the registry.

## 1. Create the Converter Directory

Create the following files under `src/converters/<format>/`:

```text
src/converters/<format>/
├── parse.ts
├── generate.ts
└── sample.<ext>
```

### `sample.<ext>`
Provide a small, representative example payload that showcases primitives, nested objects, arrays, and optional/null values where applicable. It is imported using Vite's `?raw` suffix:

```ts
import sampleFormat from "./<format>/sample.<ext>?raw";
```

### `parse.ts`
Export a parser function that converts the raw string into an `IRNode`:

```ts
import { buildFieldId } from "@/ir/overrides";
import type { IRField, IRNode, PrimitiveKind } from "@/ir/types";

export interface MyFormatParseOptions {
  rootPath?: string;
}

export function myFormatToIR(
  raw: string,
  options: MyFormatParseOptions = {},
): IRNode {
  const rootPath = options.rootPath ?? "root";
  // 1. Validate non-empty input and throw descriptive Errors on invalid syntax.
  // 2. Build IRField entries using buildFieldId(parentPath, fieldName).
  // 3. Respect the IRNode union contract (do not add `example` to `union` nodes).
  return { kind: "object", fields: [] };
}
```

**Checklist for `parse.ts`:**
* Use `import type` for all type-only imports (`verbatimModuleSyntax` is enabled).
* Avoid enums or non-erasable TypeScript syntax (`erasableSyntaxOnly` is enabled).
* Use `buildFieldId(path, name)` for every `IRField.id` so overrides persist across re-parses.
* If headers or keys can repeat (like in CSV), deduplicate them before calling `buildFieldId`.

### `generate.ts`
Export a generator function that converts an `IRNode` back into the target format:

```ts
import type { IRNode } from "@/ir/types";

export interface MyFormatGenerateOptions {
  indent?: string;
}

export function irToMyFormat(
  node: IRNode,
  options: MyFormatGenerateOptions = {},
): string {
  switch (node.kind) {
    case "primitive":
    case "array":
    case "object":
    case "union":
    case "any":
      // Handle every IRNode variant exhaustively
      return "";
  }
}
```

**Checklist for `generate.ts`:**
* Handle all 5 `IRNode` kinds (`primitive`, `array`, `object`, `union`, `any`).
* Honor `field.optional` and `primitive` overrides applied via `FieldRefiner`.
* Never assume `node.example` contains `IRNode` instances.
* If the format cannot represent arbitrary trees 1:1, provide a clear best-effort fallback or throw an actionable error.

## 2. Register the Format in `src/converters/index.ts`

Update `src/converters/index.ts` in five places:

1. **Imports:** Import `parse.ts`, `generate.ts`, and `sample.<ext>?raw`.
2. **`SUPPORTED_FORMATS`:** Add the format slug to the `as const` tuple.
3. **`FORMAT_OPTIONS`:** Add `{ value, label, shortLabel }` for the UI selectors and header badge.
4. **`SAMPLES`:** Map the format slug to `sampleFormat.trim()`.
5. **`parseInputToIR` / `generateFromIR`:** Add the new `case` branches to both `switch` statements.

## 3. UI & Special Cases (Optional)

You generally do **not** need to modify `src/App.tsx` or `src/features/workbench/FieldRefiner.tsx`. Only update them if:

* Your format requires a user-facing disclaimer when converting from incompatible formats (similar to the HL7 fallback notice in `App.tsx`).
* You need to update input placeholder text in `App.tsx`.

## 4. Type-Check Verification

Run the strict TypeScript checks before committing:

```bash
npx tsc --noEmit -p tsconfig.app.json && npx tsc --noEmit -p tsconfig.node.json
```