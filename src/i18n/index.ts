import { useCallback, useEffect, useState } from "react";
import es from "./locales/es.json";
import en from "./locales/en.json";

export const LOCALES = {
  es: { label: "ES", name: "Español", messages: es },
  en: { label: "EN", name: "English", messages: en },
} as const;

export type Locale = keyof typeof LOCALES;

const STORAGE_KEY = "pidginir:locale";
const DEFAULT_LOCALE: Locale = "es";

type Messages = typeof es;

function resolvePath(obj: unknown, path: string): string | undefined {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

function interpolate(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
    params[key] !== undefined ? String(params[key]) : `{{${key}}}`,
  );
}

function getInitialLocale(): Locale {
  if (typeof window === "undefined") return DEFAULT_LOCALE;
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved && saved in LOCALES) return saved as Locale;
  const browserLang = window.navigator.language?.slice(0, 2).toLowerCase();
  if (browserLang && browserLang in LOCALES) return browserLang as Locale;
  return DEFAULT_LOCALE;
}

export function useI18n() {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignorar errores de almacenamiento (modo privado, etc.)
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      const currentMessages: Messages = LOCALES[locale].messages;
      const fallbackMessages: Messages = LOCALES[DEFAULT_LOCALE].messages;
      const raw =
        resolvePath(currentMessages, key) ??
        resolvePath(fallbackMessages, key) ??
        key;
      return interpolate(raw, params);
    },
    [locale],
  );

  return {
    locale,
    setLocale,
    t,
    localeOptions: Object.entries(LOCALES).map(([value, meta]) => ({
      value: value as Locale,
      label: meta.label,
      name: meta.name,
    })),
  };
}
