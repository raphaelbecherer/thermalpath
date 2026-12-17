import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './en';
import { de } from './de';

export const LANG_KEY = 'thermalpath.lang';
export const LANGUAGES = ['en', 'de'] as const;

function initialLanguage(): 'en' | 'de' {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === 'en' || stored === 'de') return stored;
  } catch {
    // Storage off: fall back to the browser language.
  }
  const browserLang = typeof navigator !== 'undefined' ? navigator.language.slice(0, 2) : 'en';
  return browserLang === 'de' ? 'de' : 'en';
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, de: { translation: de } },
  lng: initialLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

/** Switch and remember the UI language (About dialog). */
export function setLanguage(lang: 'en' | 'de') {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Session only.
  }
  void i18n.changeLanguage(lang);
}

export default i18n;
