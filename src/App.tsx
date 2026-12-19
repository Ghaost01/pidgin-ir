import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  ClipboardPaste,
  Copy,
  Moon,
  RotateCcw,
  Sun,
} from "lucide-react";
import logoWebp from "@/assets/logo.webp";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { GitHubStarButton } from "@/components/GitHubStarButton";
import {
  FORMAT_OPTIONS,
  generateFromIR,
  getSampleForFormat,
  parseInputToIR,
  type DataFormat,
} from "@/converters";
import { applyIROverrides } from "@/ir/overrides";
import type { IRNode, IROverrides, PrimitiveKind } from "@/ir/types";
import { FieldRefiner } from "@/features/workbench/FieldRefiner";
import { useI18n, type Locale } from "@/i18n";
import { SITE_CONFIG } from "@/config/site";
import { FaqSection } from "./components/FaqSection";
import { SiteFooter } from "./components/SiteFooter";

function hasNativeHl7Segments(node: IRNode | null): boolean {
  if (!node || node.kind !== "object" || node.fields.length === 0) {
    return false;
  }
  return node.fields.every((f) => /^[A-Z][A-Z0-9]{2}$/.test(f.name));
}

export function App() {
  const { locale, setLocale, t, localeOptions } = useI18n();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [inputFormat, setInputFormat] = useState<DataFormat>("json");
  const [outputFormat, setOutputFormat] = useState<DataFormat>("typescript");
  const [rawInput, setRawInput] = useState<string>(() =>
    getSampleForFormat("json"),
  );
  const [overrides, setOverrides] = useState<IROverrides>({});
  const [copied, setCopied] = useState<boolean>(false);
  const [pasteError, setPasteError] = useState<boolean>(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (!pasteError) return;
    const timer = window.setTimeout(() => setPasteError(false), 2400);
    return () => window.clearTimeout(timer);
  }, [pasteError]);

  const handleCopyOutput = async () => {
    if (!outputText) return;
    try {
      await navigator.clipboard?.writeText(outputText);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handlePasteInput = async () => {
    try {
      const text = await navigator.clipboard?.readText();
      if (typeof text !== "string") return;
      setOverrides({});
      setRawInput(text);
      setPasteError(false);
    } catch {
      setPasteError(true);
    }
  };

  const handleInputFormatChange = (nextFormat: DataFormat) => {
    setInputFormat(nextFormat);
    if (nextFormat === outputFormat) {
      const fallback = FORMAT_OPTIONS.find(
        (opt) => opt.value !== nextFormat,
      )?.value;
      if (fallback) setOutputFormat(fallback);
    }
    setOverrides({});
    setRawInput(getSampleForFormat(nextFormat));
  };

  const handleSwapFormats = () => {
    setRawInput(outputText || getSampleForFormat(outputFormat));
    setInputFormat(outputFormat);
    setOutputFormat(inputFormat);
    setOverrides({});
  };

  const handleLoadSample = () => {
    setOverrides({});
    setRawInput(getSampleForFormat(inputFormat));
  };

  const handleChangeOverride = (
    fieldId: string,
    patch: { optional?: boolean; primitive?: PrimitiveKind },
  ) => {
    setOverrides((prev) => ({
      ...prev,
      [fieldId]: {
        ...prev[fieldId],
        ...patch,
      },
    }));
  };

  const { resolvedIR, outputText, errorMessage } = useMemo(() => {
    try {
      const baseIR = parseInputToIR(inputFormat, rawInput);
      const mergedIR = applyIROverrides(baseIR, overrides);
      const generated = generateFromIR(outputFormat, mergedIR);
      return {
        resolvedIR: mergedIR,
        outputText: generated,
        errorMessage: null,
      };
    } catch (err) {
      return {
        resolvedIR: null,
        outputText: "",
        errorMessage:
          err instanceof Error ? err.message : t("input.convertError"),
      };
    }
  }, [inputFormat, rawInput, overrides, outputFormat, t]);

  const showHl7FallbackNotice =
    outputFormat === "hl7" &&
    !errorMessage &&
    resolvedIR !== null &&
    !hasNativeHl7Segments(resolvedIR);

  return (
    <main className="min-h-screen w-full bg-background text-foreground px-4 py-4 md:px-6 md:py-5 transition-colors">
      <div className="w-full space-y-5">
        <header className="relative flex items-center justify-between gap-4 pb-2">
          <img
            src={logoWebp}
            alt="PidginIR"
            className="h-10 md:h-12 w-auto object-contain select-none"
          />

          <p className="hidden xl:block pointer-events-none absolute left-1/2 -translate-x-1/2 text-center text-xs sm:text-sm text-muted-foreground whitespace-nowrap">
            {t("header.tagline")}
          </p>

          <div className="flex items-center gap-1.5">
            <GitHubStarButton
              key={`${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}`}
              owner={SITE_CONFIG.githubOwner}
              repo={SITE_CONFIG.githubRepo}
              repoLabel={t("header.githubRepo")}
              starLabel={t("header.githubStar")}
            />

            <Select
              value={locale}
              onValueChange={(val) => setLocale(val as Locale)}
            >
              <SelectTrigger
                className="h-9 w-20 border-0 bg-background/70"
                aria-label={t("header.language")}
                title={t("header.language")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {localeOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="secondary"
              size="icon"
              className="h-9 w-9"
              aria-label={
                theme === "dark"
                  ? t("header.themeToLight")
                  : t("header.themeToDark")
              }
              title={
                theme === "dark"
                  ? t("header.themeLight")
                  : t("header.themeDark")
              }
              onClick={() =>
                setTheme((prev) => (prev === "dark" ? "light" : "dark"))
              }
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
          </div>
        </header>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-0 shadow-none bg-muted/20">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-base">{t("input.title")}</CardTitle>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 border-0 bg-background/70"
                  onClick={handlePasteInput}
                  aria-label={t("input.paste")}
                  title={t("input.paste")}
                >
                  <ClipboardPaste className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 border-0 bg-background/70"
                  onClick={handleLoadSample}
                  aria-label={t("input.reloadSample")}
                  title={t("input.reloadSample")}
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
                <Select
                  value={inputFormat}
                  onValueChange={(val) =>
                    handleInputFormatChange(val as DataFormat)
                  }
                >
                  <SelectTrigger className="w-36 border-0 bg-background/70">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FORMAT_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                className="min-h-[calc(100vh-18rem)] border-0 bg-background/80 font-mono text-xs leading-relaxed focus-visible:ring-1"
                placeholder={t("input.placeholder")}
              />
              {pasteError && (
                <p className="rounded-md bg-destructive/10 p-2.5 text-xs text-destructive">
                  {t("input.pasteError")}
                </p>
              )}
              {errorMessage && (
                <p className="rounded-md bg-destructive/10 p-2.5 text-xs text-destructive">
                  {errorMessage}
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="border-0 shadow-none bg-muted/20">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-base">{t("output.title")}</CardTitle>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 border-0 bg-background/70"
                  onClick={handleSwapFormats}
                  aria-label={t("output.swap")}
                  title={t("output.swap")}
                >
                  <ArrowLeftRight className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 border-0 bg-background/70"
                  onClick={handleCopyOutput}
                  disabled={!outputText}
                  aria-label={copied ? t("output.copied") : t("output.copy")}
                  title={copied ? t("output.copied") : t("output.copy")}
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
                <Select
                  value={outputFormat}
                  onValueChange={(val) => setOutputFormat(val as DataFormat)}
                >
                  <SelectTrigger className="w-36 border-0 bg-background/70">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FORMAT_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                readOnly
                value={outputText}
                className="min-h-[calc(100vh-18rem)] border-0 bg-background/80 font-mono text-xs leading-relaxed focus-visible:ring-1"
                placeholder={t("output.placeholder")}
              />
              {showHl7FallbackNotice && (
                <p className="rounded-md bg-amber-500/10 p-2.5 text-xs text-amber-200">
                  {t("output.hl7Fallback")}
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <FieldRefiner
          irNode={resolvedIR}
          overrides={overrides}
          onChangeOverride={handleChangeOverride}
          onResetOverrides={() => setOverrides({})}
          t={t}
        />
        <FaqSection t={t} />
        <SiteFooter t={t} />
      </div>
    </main>
  );
}

export default App;
