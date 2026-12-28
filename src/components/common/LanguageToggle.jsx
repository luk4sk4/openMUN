import React from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AVAILABLE_LANGUAGES, changeAppLanguage } from '../../languages';

/** Idiomas a la vista, un botón por idioma y cada uno escrito en su lengua. En menús estrechos, `LanguageSelector`. */
export default function LanguageToggle() {
  const { t, i18n } = useTranslation();
  return (
    <div className="language-toggle" role="group" aria-label={t('ui.selectLanguage')}>
      <Globe size={20} aria-hidden="true" />
      {AVAILABLE_LANGUAGES.map(({ code, label }) => (
        <button key={code} type="button" lang={code} aria-pressed={i18n.language === code} onClick={() => changeAppLanguage(code)}>
          {label}
        </button>
      ))}
    </div>
  );
}
