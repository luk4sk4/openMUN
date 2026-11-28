import React, { useEffect } from 'react';
import { Mail, Wrench } from 'lucide-react';
import i18n from '../../languages';
import { useAccessibility } from '../../context/AccessibilityContext';
import OpenMunLogo from '../common/OpenMunLogo';
import { MAINTENANCE_CONTACT, MAINTENANCE_UNTIL } from '../../maintenance';
import './MaintenancePage.css';

// Both languages on one page, so nobody has to find a language switch to read it. The texts
// live here and not in languages/*.json: the page goes away with the maintenance commit.
const TEXTS = {
  es: {
    label: 'Mantenimiento programado',
    title: 'OpenMUN está en mantenimiento',
    until: 'hasta el 5 de diciembre de 2026',
    body: 'Estamos actualizando los servidores, así que hasta entonces no se puede entrar en conferencias ni comités.',
    contactBefore: 'Si pasa algo o necesitas tus datos, escríbenos a ',
    contactAfter: '.'
  },
  en: {
    label: 'Scheduled maintenance',
    title: 'OpenMUN is under maintenance',
    until: 'until 5 December 2026',
    body: 'We are upgrading our servers, so conferences and committees are unavailable until then.',
    contactBefore: 'If something goes wrong or you need your data, email us at ',
    contactAfter: '.'
  }
};

function Notice({ lang, headingLevel }) {
  const text = TEXTS[lang];
  const Heading = headingLevel;
  const mailto = `mailto:${MAINTENANCE_CONTACT}`;
  return (
    <section className="maintenance-notice" lang={lang} aria-labelledby={`maintenance-title-${lang}`}>
      <p className="maintenance-label">
        <Wrench size={16} aria-hidden="true" />
        {text.label}
      </p>
      <Heading id={`maintenance-title-${lang}`} className="maintenance-title">{text.title}</Heading>
      <p className="maintenance-until">
        <time dateTime={MAINTENANCE_UNTIL}>{text.until}</time>
      </p>
      <p className="maintenance-text">{text.body}</p>
      <p className="maintenance-text">
        {text.contactBefore}
        <a className="maintenance-link" href={mailto}>{MAINTENANCE_CONTACT}</a>
        {text.contactAfter}
      </p>
    </section>
  );
}

export default function MaintenancePage() {
  const { isLight } = useAccessibility();
  const englishFirst = (i18n.resolvedLanguage || i18n.language || 'es').startsWith('en');
  const order = englishFirst ? ['en', 'es'] : ['es', 'en'];

  useEffect(() => {
    document.title = englishFirst
      ? 'OpenMUN · Under maintenance until 5 December 2026'
      : 'OpenMUN · En mantenimiento hasta el 5 de diciembre de 2026';
  }, [englishFirst]);

  return (
    <div className="maintenance-page">
      <main className="maintenance-main">
        <OpenMunLogo isLight={isLight} height={40} className="maintenance-logo" />
        <Notice lang={order[0]} headingLevel="h1" />
        <hr className="maintenance-divider" />
        <Notice lang={order[1]} headingLevel="h2" />
        <a className="maintenance-action" href={`mailto:${MAINTENANCE_CONTACT}`}>
          <Mail size={16} aria-hidden="true" />
          {MAINTENANCE_CONTACT}
        </a>
      </main>
    </div>
  );
}
