import React, {createContext, useContext, useEffect, useMemo, useState} from 'react';
import {TRANSLATIONS, type TranslationDictionary} from '../locales/translations';
import type {LocaleCode} from '../types';
import {readStorage, writeStorage} from './storage';

const LOCALE_STORAGE_KEY = 'aevyra_locale_v1';

interface LocaleContextValue {
  locale: LocaleCode;
  setLocale: (locale: LocaleCode) => void;
  t: TranslationDictionary;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({children}: {children: React.ReactNode}) {
  const [locale, setLocale] = useState<LocaleCode>(() => {
    if (typeof window === 'undefined') return 'en';
    const stored = readStorage(LOCALE_STORAGE_KEY);
    if (stored === 'en' || stored === 'hi' || stored === 'te') return stored;
    return 'en';
  });

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      writeStorage(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore storage errors
    }
  }, [locale]);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t: TRANSLATIONS[locale],
    }),
    [locale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useLocale must be used within LocaleProvider');
  return ctx;
}
