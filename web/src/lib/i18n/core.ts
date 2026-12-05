import { MESSAGES } from "./messages";

/**
 * The parts of the language system that need no React, so server code (the assistant's offline
 * replies) can import them. Client code imports everything from `@/lib/i18n`.
 */
export const LOCALES = ["en", "de", "fr"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_NAME: Record<Locale, string> = { en: "English", de: "Deutsch", fr: "Français" };
export const LOCALE_SHORT: Record<Locale, string> = { en: "EN", de: "DE", fr: "FR" };
/** The language name in English, for the assistant's prompt. */
export const LOCALE_ENGLISH_NAME: Record<Locale, string> = { en: "English", de: "German", fr: "French" };

/** Locale tag for `toLocaleDateString` and friends. */
export const DATE_LOCALE: Record<Locale, string> = { en: "en-GB", de: "de-CH", fr: "fr-CH" };

export type Vars = Record<string, string | number>;

/** Fills `{name}` placeholders. */
export function fill(s: string, vars?: Vars): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** The English string in `locale`, outside React. */
/**
 * The English string in `locale`. A key may carry a context after a bar, for a word whose
 * translation depends on what it refers to: `t("All|vendors")` shows "All" in English and
 * looks up "All|vendors" in the tables ("Tous", not the feminine "Toutes").
 */
export function translate(locale: Locale, en: string, vars?: Vars): string {
  const bar = en.indexOf("|");
  const shown = bar < 0 ? en : en.slice(0, bar);
  const s = locale === "en" ? shown : (MESSAGES[locale][en] ?? shown);
  return fill(s, vars);
}

export type T = (en: string, vars?: Vars) => string;
