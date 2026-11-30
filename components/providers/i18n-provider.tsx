"use client";

import * as React from "react";

import { useAuth } from "@/components/providers/auth-provider";
import {
  LANGUAGE_LOCALES,
  normalizeDashboardLanguage,
  translate,
  type DashboardLanguage,
  type TranslationKey,
} from "@/lib/i18n/dashboard";

interface I18nContextValue {
  language: DashboardLanguage;
  locale: string;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const I18nContext = React.createContext<I18nContextValue>({
  language: "en",
  locale: LANGUAGE_LOCALES.en,
  t: (key, params) => translate("en", key, params),
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const language = normalizeDashboardLanguage(profile?.language);
  const locale = LANGUAGE_LOCALES[language];

  React.useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = React.useMemo<I18nContextValue>(
    () => ({
      language,
      locale,
      t: (key, params) => translate(language, key, params),
    }),
    [language, locale]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return React.useContext(I18nContext);
}
