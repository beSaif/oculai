"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { translate, LOCALES, type Locale, type T, type Vars } from "./core";

export { DATE_LOCALE, LOCALE_ENGLISH_NAME, LOCALE_NAME, LOCALE_SHORT, LOCALES, fill, translate, type Locale, type T, type Vars } from "./core";

/**
 * The interface language: English, German or French, picked in the sidebar and remembered in
 * this browser. English is the source text: `t("Pay plan")` looks the English string up in the
 * German or French table (`./messages/*.ts`) and falls back to the English when a line has no
 * translation yet. Placeholders in braces are filled from `vars`: `t("{n} open", { n: 3 })`.
 *
 * Server code imports from `@/lib/i18n/core` instead: this module holds React hooks.
 *
 * The server always renders English (it cannot know the choice), so a German or French reader
 * sees English for a moment on a full reload, then the page switches.
 */
const KEY = "ap.locale";
let current: Locale = "en";
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const v = window.localStorage.getItem(KEY);
    if (isLocale(v)) current = v;
  } catch {
    /* storage blocked: English */
  }
}

function subscribe(l: () => void) {
  load();
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The current language, outside React (assistant tools, timers). */
export function getLocale(): Locale {
  load();
  return current;
}

export function setLocale(v: Locale) {
  current = v;
  loaded = true;
  try {
    window.localStorage.setItem(KEY, v);
  } catch {
    /* storage blocked: lasts for this visit */
  }
  emit();
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, () => "en");
}

/** `t` for the current language; components re-render when it changes. */
export function useT(): T {
  const locale = useLocale();
  return useCallback((en: string, vars?: Vars) => translate(locale, en, vars), [locale]);
}

/** Keeps `<html lang>` in step with the choice. Mounted once, in the app shell. */
export function useHtmlLang() {
  const locale = useLocale();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
}
