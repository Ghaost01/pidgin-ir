# PidginIR

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![GitHub Issues](https://img.shields.io/github/issues/Ghaost01/pidgin-ir)](https://github.com/Ghaost01/pidgin-ir/issues)

> Convert data and schemas across formats in an instant — 100% client-side, powered by a neutral Intermediate Representation (IR).

PidginIR is a clean, code-first data transformation workbench that runs entirely in the browser. Instead of maintaining $N \times M$ pairwise converters, every input format is parsed into a strongly typed `IRNode` tree, refined interactively, and compiled out to any supported target format.

---

## Supported Formats

- **JSON**
- **TypeScript** (interfaces / types)
- **XML**
- **YAML**
- **CSV**
- **JSON Schema**
- **HL7 v2** (with automatic `Z-segment` best-effort projection for generic inputs)

---

## Features

- **100% Browser-Based:** No payloads are sent to any backend — safe for inspecting sensitive schemas and samples.
- **N-to-M Architecture via IR:** Decoupled parsers and generators built around a shared `IRNode` contract.
- **Live Field Refinement (`FieldRefiner`):** Inspect inferred fields, toggle optionality, and override primitive types (`string`, `integer`, `number`, `boolean`, `null`) without editing raw source text.
- **HL7 v2 Fallback Projection:** Automatically projects generic schemas into valid HL7 v2 structures using minimal `MSH` headers and `ZIR`/`ZSB`/`OBX` segments when native segments aren't present.
- **Minimal, Borderless UI:** High-density workbench with dark/light theme support and icon-driven action bars (paste from clipboard, load sample, swap formats, copy output).
- **Lightweight i18n:** JSON-based localization (`ES` / `EN`) with automatic fallback and `localStorage` persistence.

---

## Architecture Overview

```text
Input (JSON | XML | TS | YAML | CSV | HL7 v2 | JSON Schema)
                         │
                         ▼
                  parseInputToIR()
                         │
                         ▼
                 ┌───────────────┐
                 │    IRNode     │  ◄── Live FieldRefiner overrides
                 └───────────────┘
                         │
                         ▼
                 generateFromIR()
                         │
                         ▼
Output (JSON | XML | TS | YAML | CSV | HL7 v2 | JSON Schema)
```

---

## Extending PidginIR

### Adding a New Format

1. Implement a parser (`input -> IRNode`) and/or generator (`IRNode -> output`) under `src/converters/`.
2. Register the new format option and sample payload in `FORMAT_OPTIONS` (`src/converters/index.ts`).

### Adding a New Language (i18n)

1. Create a new JSON file in `src/i18n/locales/<locale>.json` using `es.json` or `en.json` as a template.
2. Import and register it inside `LOCALES` in `src/i18n/index.ts`.

---

## Getting Started

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build
```

---

## License

This project is licensed under the [MIT License](LICENSE).

Copyright (c) 2026 Ghaost01
