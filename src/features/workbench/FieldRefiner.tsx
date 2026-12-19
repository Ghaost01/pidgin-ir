import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { IRField, IRNode, IROverrides, PrimitiveKind } from "@/ir/types";

type TranslateFn = (
  key: string,
  params?: Record<string, string | number>,
) => string;

const FALLBACK_LABELS: Record<string, string> = {
  "refiner.title": "Campos inferidos",
  "refiner.arrayRoot": "array root",
  "refiner.reset": "Restaurar",
  "refiner.empty":
    "Ingresa una entrada válida (JSON, XML, TypeScript, HL7, YAML o CSV) para ajustar sus campos.",
  "refiner.optional": "Opcional",
  "refiner.containerItem": "fila / item[]",
  "refiner.containerArray": "{{name}}[]",
};

const defaultTranslate: TranslateFn = (key, params) => {
  const base = FALLBACK_LABELS[key] ?? key;
  if (!params) return base;
  return base.replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{{${k}}}`,
  );
};

interface FieldRefinerProps {
  irNode: IRNode | null;
  overrides: IROverrides;
  onChangeOverride: (
    fieldId: string,
    patch: { optional?: boolean; primitive?: PrimitiveKind },
  ) => void;
  onResetOverrides: () => void;
  t?: TranslateFn;
  defaultOpen?: boolean;
}

interface RefinerEntry {
  field: IRField;
  depth: number;
  containerLabel?: string;
}

function collectFields(
  node: IRNode | null,
  t: TranslateFn,
  depth = 0,
  containerLabel?: string,
  seen = new Set<IRNode>(),
): RefinerEntry[] {
  if (!node || seen.has(node)) return [];
  seen.add(node);

  if (node.kind === "array") {
    return collectFields(
      node.items,
      t,
      depth,
      t("refiner.containerItem"),
      seen,
    );
  }

  if (node.kind !== "object") return [];

  const entries: RefinerEntry[] = [];

  for (const field of node.fields) {
    entries.push({ field, depth, containerLabel });

    if (field.node.kind === "object") {
      entries.push(...collectFields(field.node, t, depth + 1, undefined, seen));
    } else if (field.node.kind === "array") {
      entries.push(
        ...collectFields(
          field.node.items,
          t,
          depth + 1,
          t("refiner.containerArray", { name: field.name }),
          seen,
        ),
      );
    }
  }

  return entries;
}

export function FieldRefiner({
  irNode,
  overrides,
  onChangeOverride,
  onResetOverrides,
  t = defaultTranslate,
  defaultOpen = false,
}: FieldRefinerProps) {
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);
  const entries = collectFields(irNode, t);
  const hasOverrides = Object.keys(overrides).length > 0;
  const isRootArray = irNode?.kind === "array";

  return (
    <Card className="border-0 bg-muted/20 shadow-none">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 py-3.5">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls="field-refiner-panel"
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex flex-1 items-center gap-2.5 text-left"
        >
          <ChevronDown
            className={cn(
              "h-4 w-4 text-muted-foreground transition-transform duration-200",
              isOpen && "rotate-180",
            )}
          />
          <CardTitle className="text-base">{t("refiner.title")}</CardTitle>
          {isRootArray && (
            <span className="rounded bg-background/70 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
              {t("refiner.arrayRoot")}
            </span>
          )}
          <span className="rounded bg-background/70 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
            {entries.length}
          </span>
        </button>

        {hasOverrides && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 bg-background/60 text-xs"
            onClick={onResetOverrides}
          >
            {t("refiner.reset")}
          </Button>
        )}
      </CardHeader>

      {isOpen && (
        <CardContent id="field-refiner-panel" className="pt-1">
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("refiner.empty")}
            </p>
          ) : (
            <div className="space-y-2.5">
              {entries.map(({ field, depth, containerLabel }) => {
                const primitiveNode =
                  field.node.kind === "primitive" ? field.node : null;

                return (
                  <div
                    key={field.id}
                    style={{ marginLeft: `${depth * 16}px` }}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-background/70 p-3 text-sm"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-medium">
                          {field.name}
                        </span>
                        {containerLabel && (
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {containerLabel}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {field.id}
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {t("refiner.optional")}
                        </span>
                        <Switch
                          checked={field.optional}
                          onCheckedChange={(checked) =>
                            onChangeOverride(field.id, { optional: checked })
                          }
                        />
                      </div>

                      {primitiveNode ? (
                        <Select
                          value={primitiveNode.primitive}
                          onValueChange={(value) =>
                            onChangeOverride(field.id, {
                              primitive: value as PrimitiveKind,
                            })
                          }
                        >
                          <SelectTrigger className="w-32 border-0 bg-muted/40">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="string">string</SelectItem>
                            <SelectItem value="integer">integer</SelectItem>
                            <SelectItem value="number">number</SelectItem>
                            <SelectItem value="boolean">boolean</SelectItem>
                            <SelectItem value="null">null</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="rounded bg-muted px-2 py-1 font-mono text-xs text-muted-foreground">
                          {field.node.kind}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
