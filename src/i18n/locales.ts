export type Locale = "en" | "de";

export type LanguagePreference = "system" | Locale;

export const LANGUAGE_PREFERENCES: readonly LanguagePreference[] = [
  "system",
  "en",
  "de",
];

export const LANGUAGE_NAMES: Record<Locale, string> = {
  en: "English",
  de: "Deutsch",
};
