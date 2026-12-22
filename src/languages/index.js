import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';


/**
 * Lista de idiomas soportados.
 * Para agregar un idioma en el futuro:
 * 1. Crea su archivo de traducción en /src/languages/{codigo}.json
 * 2. Añádelo aquí al array `AVAILABLE_LANGUAGES` y a `CARGAR`.
 */
export const AVAILABLE_LANGUAGES = [
  { code: 'es', label: 'Español', flag: '🇪🇸' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
];

// Cada idioma es un archivo aparte: solo se descarga el que se usa.
const CARGAR = {
  es: () => import('./es.json', { with: { type: 'json' } }),
  en: () => import('./en.json', { with: { type: 'json' } }),
};

const savedLanguage = typeof window !== 'undefined' 
  ? localStorage.getItem('openmun_language') 
  : 'es';
const idiomaInicial = CARGAR[savedLanguage] ? savedLanguage : 'es';
// Los módulos que importan i18n esperan a los textos: ninguno llega a pintar claves sin traducir.
const { default: textos } = await CARGAR[idiomaInicial]();

i18n
  .on('languageChanged', (language) => {
    if (typeof document !== 'undefined') document.documentElement.lang = language;
  })
  .use(initReactI18next)
  .init({
    resources: { [idiomaInicial]: { translation: textos } },
    lng: idiomaInicial,
    fallbackLng: 'es',
    interpolation: {
      escapeValue: false,
    },
  });

export const changeAppLanguage = async (langCode) => {
  if (!CARGAR[langCode]) return;
  if (!i18n.hasResourceBundle(langCode, 'translation')) {
    const { default: nuevos } = await CARGAR[langCode]();
    i18n.addResourceBundle(langCode, 'translation', nuevos);
  }
  await i18n.changeLanguage(langCode);
  if (typeof window !== 'undefined') {
    localStorage.setItem('openmun_language', langCode);
  }
};

export default i18n;
