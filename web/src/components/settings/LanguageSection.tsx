"use client";

import { LOCALES, LOCALE_NAME, setLocale, useLocale } from "@/lib/i18n";
import { PILL_P, PILL_S } from "./ui";

/**
 * The interface language. Applies at once and is remembered in this browser; like the data set,
 * it is a browser setting, not part of the saved settings. Each name is written in its own language.
 */
export function LanguageSection() {
  const locale = useLocale();
  return (
    <div className="px-6 py-5 max-[720px]:p-4">
      <div role="radiogroup" aria-labelledby="sec-title" className="flex flex-wrap gap-2">
        {LOCALES.map((l) => {
          const on = l === locale;
          return (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={on}
              lang={l}
              onClick={() => setLocale(l)}
              className={`${on ? PILL_P : PILL_S} min-w-[112px] px-4`}
            >
              {LOCALE_NAME[l]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
