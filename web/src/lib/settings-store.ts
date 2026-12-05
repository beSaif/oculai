import { CHECK_SETTING, DEFAULT_SETTINGS, type SettingsValues } from "@/data/settings";
import { BUILTIN_CHECKS, type CustomRule, type Policy } from "./rules";

/**
 * The saved settings, remembered in this browser (localStorage `ap.settings`). The Settings
 * screen edits a copy and saves it here; the checks read the policy from here (`getPolicy`).
 * No React and no "use client": `dataset.ts` reads it on the server too, where it is always the defaults.
 */
const KEY = "ap.settings";

let state: SettingsValues = DEFAULT_SETTINGS;
let policy: Policy | null = null;
let loaded = false;
const listeners = new Set<() => void>();

/** Saved values over the defaults: a key added since keeps its default, a key dropped since is ignored. */
function merge(saved: unknown): SettingsValues {
  if (!saved || typeof saved !== "object") return DEFAULT_SETTINGS;
  const o = saved as Record<string, unknown>;
  const out = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    const d = (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[k];
    if (k in o && typeof o[k] === typeof d && Array.isArray(o[k]) === Array.isArray(d)) out[k] = o[k];
  }
  return out as unknown as SettingsValues;
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const s = window.localStorage.getItem(KEY);
    if (s) {
      state = merge(JSON.parse(s));
      policy = null;
    }
  } catch {
    /* storage blocked or bad JSON: keep the defaults */
  }
}

/**
 * Listens for saved changes. The saved settings are read on the first subscription, after
 * hydration, so the first client render matches the server's (defaults) and then updates.
 */
export function subscribeSettings(l: () => void) {
  const before = state;
  load();
  listeners.add(l);
  if (state !== before) queueMicrotask(() => listeners.forEach((x) => x()));
  return () => {
    listeners.delete(l);
  };
}

/** The saved settings, outside React (defaults until a screen has subscribed). The hook is `useSettings` in `dataset-store.ts`. */
export const getSettings = (): SettingsValues => state;

/** What the checks need from settings: built-in checks turned off, enabled custom rules. */
export function policyOf(s: SettingsValues): Policy {
  return {
    off: BUILTIN_CHECKS.map(([k]) => k).filter((k) => !s[CHECK_SETTING[k]]),
    rules: s.customRules.filter((r) => r.enabled),
  };
}

/** The policy of the saved settings, cached until they change. */
export function getPolicy(): Policy {
  const s = getSettings();
  return (policy ??= policyOf(s));
}

export const settingsActions = {
  save(v: SettingsValues) {
    state = v;
    policy = null;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      /* storage blocked: the settings last for this visit */
    }
    listeners.forEach((l) => l());
  },
};

/** What changed in the custom checks between two saves, for the audit log. */
export type RuleChange = { action: "created" | "edited" | "deleted" | "enabled" | "disabled"; name: string };

export function ruleChanges(before: readonly CustomRule[], after: readonly CustomRule[]): RuleChange[] {
  const out: RuleChange[] = [];
  const old = new Map(before.map((r) => [r.id, r]));
  for (const r of after) {
    const o = old.get(r.id);
    if (!o) out.push({ action: "created", name: r.name });
    else {
      const { enabled: a, ...restA } = o;
      const { enabled: b, ...restB } = r;
      if (JSON.stringify(restA) !== JSON.stringify(restB)) out.push({ action: "edited", name: r.name });
      if (a !== b) out.push({ action: b ? "enabled" : "disabled", name: r.name });
    }
  }
  const now = new Set(after.map((r) => r.id));
  for (const r of before) if (!now.has(r.id)) out.push({ action: "deleted", name: r.name });
  return out;
}
