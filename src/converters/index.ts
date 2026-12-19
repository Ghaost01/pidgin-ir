import { jsonToIR } from "./json/parse";
import { irToJsonExample } from "./json/generate";
import sampleJson from "./json/sample.json?raw";

import { xmlToIR } from "./xml/parse";
import { irToXml } from "./xml/generate";
import sampleXml from "./xml/sample.xml?raw";

import { typeScriptToIR } from "./typescript/parse";
import { irToTypeScript } from "./typescript/generate";
import sampleTs from "./typescript/sample.ts?raw";

import { hl7ToIR } from "./hl7/parse";
import { irToHl7 } from "./hl7/generate";
import sampleHl7 from "./hl7/sample.hl7?raw";

import { yamlToIR } from "./yaml/parse";
import { irToYaml } from "./yaml/generate";
import sampleYaml from "./yaml/sample.yaml?raw";

import { csvToIR } from "./csv/parse";
import { irToCsv } from "./csv/generate";
import sampleCsv from "./csv/sample.csv?raw";

import { jsonSchemaToIR } from "./json-schema/parse";
import { irToJsonSchema } from "./json-schema/generate";
import sampleJsonSchema from "./json-schema/sample.schema.json?raw";

import type { IRNode } from "@/ir/types";

export const SUPPORTED_FORMATS = [
  "json",
  "xml",
  "typescript",
  "hl7",
  "yaml",
  "csv",
  "json-schema",
] as const;

export type DataFormat = (typeof SUPPORTED_FORMATS)[number];

export interface FormatOption {
  value: DataFormat;
  label: string;
  shortLabel: string;
}

export const FORMAT_OPTIONS: readonly FormatOption[] = [
  { value: "json", label: "JSON", shortLabel: "JSON" },
  { value: "xml", label: "XML", shortLabel: "XML" },
  { value: "typescript", label: "TypeScript", shortLabel: "TS" },
  { value: "hl7", label: "HL7 v2", shortLabel: "HL7" },
  { value: "yaml", label: "YAML", shortLabel: "YAML" },
  { value: "csv", label: "CSV", shortLabel: "CSV" },
  { value: "json-schema", label: "JSON Schema", shortLabel: "Schema" },
];

export const SUPPORTED_FORMAT_COUNT = SUPPORTED_FORMATS.length;

export const SAMPLES: Record<DataFormat, string> = {
  json: sampleJson.trim(),
  xml: sampleXml.trim(),
  typescript: sampleTs.trim(),
  hl7: sampleHl7.trim(),
  yaml: sampleYaml.trim(),
  csv: sampleCsv.trim(),
  "json-schema": sampleJsonSchema.trim(),
};

export function getSampleForFormat(format: DataFormat): string {
  return SAMPLES[format];
}

export function parseInputToIR(format: DataFormat, raw: string): IRNode {
  switch (format) {
    case "json":
      return jsonToIR(raw);
    case "xml":
      return xmlToIR(raw);
    case "typescript":
      return typeScriptToIR(raw);
    case "hl7":
      return hl7ToIR(raw);
    case "yaml":
      return yamlToIR(raw);
    case "csv":
      return csvToIR(raw);
    case "json-schema":
      return jsonSchemaToIR(raw);
  }
}

export function generateFromIR(format: DataFormat, node: IRNode): string {
  switch (format) {
    case "json":
      return irToJsonExample(node);
    case "xml":
      return irToXml(node);
    case "typescript":
      return irToTypeScript(node);
    case "hl7":
      return irToHl7(node);
    case "yaml":
      return irToYaml(node);
    case "csv":
      return irToCsv(node);
    case "json-schema":
      return irToJsonSchema(node);
  }
}
