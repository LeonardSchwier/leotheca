import { computed, signal } from "@preact/signals";
import { de } from "./de";
import { en, type MessageKey } from "./en";
import {
  LANGUAGE_PREFERENCES,
  type LanguagePreference,
  type Locale,
} from "./locales";

export { LANGUAGE_NAMES, LANGUAGE_PREFERENCES } from "./locales";
export type { LanguagePreference, Locale } from "./locales";
export type { MessageKey } from "./en";

export const catalogs: Record<Locale, Record<MessageKey, string>> = { en, de };

export const languagePreference = signal<LanguagePreference>("system");

function readDeviceLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return [...navigator.languages];
  }
  return navigator.language ? [navigator.language] : [];
}

const deviceLanguages = signal<readonly string[]>(readDeviceLanguages());

if (typeof window !== "undefined") {
  window.addEventListener("languagechange", () => {
    deviceLanguages.value = readDeviceLanguages();
  });
}

export function resolveLocale(
  preference: LanguagePreference,
  languages: readonly string[],
): Locale {
  if (preference !== "system") return preference;
  for (const tag of languages) {
    const primary = tag.toLowerCase().split(/[-_]/)[0];
    if (primary && Object.prototype.hasOwnProperty.call(catalogs, primary)) {
      return primary as Locale;
    }
  }
  return "en";
}

export const activeLocale = computed<Locale>(() =>
  resolveLocale(languagePreference.value, deviceLanguages.value),
);

export function interpolate(
  template: string,
  params?: Readonly<Record<string, string | number>>,
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name)
      ? String(params[name])
      : whole,
  );
}

function own(
  catalog: Readonly<Record<string, string>>,
  key: string,
): string | undefined {
  return Object.prototype.hasOwnProperty.call(catalog, key)
    ? catalog[key]
    : undefined;
}

export function t(
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  const text = own(catalogs[activeLocale.value], key) ?? own(en, key) ?? key;
  return interpolate(text, params);
}

export function isLanguagePreference(
  value: unknown,
): value is LanguagePreference {
  return (
    typeof value === "string" &&
    (LANGUAGE_PREFERENCES as readonly string[]).includes(value)
  );
}
