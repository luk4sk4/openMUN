import React, { useEffect, useState } from 'react';
import { ShieldCheck, Scale, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAccessibility } from '../../context/AccessibilityContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import { navigateTo } from '../../utils/router';
import '../common/LegalBanner.css';

// ponytail: flat editorial prose on shared tokens instead of nested card boxes
export default function PrivacyPolicyPage({ isLight: propIsLight, onBack }) {
  const { t } = useTranslation();
  const { isLight: contextIsLight, toggleThemeMode } = useAccessibility();
  const isLight = propIsLight !== undefined ? propIsLight : contextIsLight;
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);

  useEffect(() => {
    document.title = t('privacy.pageTitle', 'OpenMUN - Política de Privacidad');
    window.scrollTo(0, 0);
  }, [t]);

  const legalTabs = [
    { id: 'privacy', label: t('legalBanner.privacyLink', 'Política de Privacidad'), icon: ShieldCheck },
    { id: 'terms', label: t('legalBanner.termsLink', 'Términos y Condiciones'), icon: Scale }
  ];

  return (
    <div className="openmun-legal-page">
      <AccessibilityModal isOpen={isAccessModalOpen} onClose={() => setIsAccessModalOpen(false)} />

      <ConsoleNavbar
        showContext={false}
        activeTab="privacy"
        setActiveTab={(tab) => navigateTo(tab === 'terms' ? '/terms' : '/privacy')}
        tabs={legalTabs}
        isLight={isLight}
        toggleThemeMode={toggleThemeMode}
        setIsAccessOpen={setIsAccessModalOpen}
        onBack={onBack || (() => navigateTo('/'))}
      />

      <main className="openmun-legal-doc">
        <header className="openmun-legal-doc-header">
          <div className="openmun-legal-kicker">
            <ShieldCheck size={14} />
            <span>{t('privacy.badge', 'Compromiso Total con la Privacidad')}</span>
          </div>

          <h1>{t('privacy.title', 'Política de Privacidad')}</h1>

          <p className="openmun-legal-lead">
            {t(
              'privacy.subtitle',
              'OpenMUN ha sido diseñado desde su origen bajo el principio de Privacidad por Diseño y por Defecto. Nuestro compromiso es la transparencia absoluta y el tratamiento mínimo de datos imprescindible para el funcionamiento de la plataforma.'
            )}
          </p>

          <div className="openmun-legal-note" role="note">
            <div className="openmun-legal-note-label">
              <CheckCircle2 size={14} />
              <span>{t('privacy.noCookiesTitle', 'Garantía Libre de Cookies Publicitarias y de Rastreo')}</span>
            </div>
            <h2>{t('privacy.noCookiesHeading', 'NO Utilizamos Cookies Publicitarias ni de Rastreo')}</h2>
            <p>
              {t(
                'privacy.noCookiesDescription',
                'En OpenMUN NO utilizamos cookies de seguimiento, ni cookies de terceros, ni píxeles publicitarios. No creamos perfiles de usuario ni comercializamos tu información bajo ninguna circunstancia. Para mantener tu sesión abierta usamos el almacenamiento de la propia pestaña, no cookies.'
              )}
            </p>
          </div>
        </header>

        <section className="openmun-legal-section">
          <h2>{t('privacy.sec1Title', '1. Almacenamiento y Tratamiento de Datos')}</h2>
          <p>{t('privacy.sec1Intro', 'OpenMUN guarda los datos en un sitio u otro según cómo lo uses:')}</p>

          <h3>{t('privacy.sec1LocalTitle', 'En tu navegador (modo Local):')}</h3>
          <p>
            {t(
              'privacy.sec1LocalDesc',
              'Mientras la Mesa trabaja en Local, sin entrar en una sala en vivo, los datos del comité (nombre, lista de delegaciones, oradores, mociones, votaciones, puntuación de las delegaciones, cronómetros y preferencias de interfaz) se guardan solo en tu navegador mediante LocalStorage y no se envían a nuestro servidor. Puedes exportarlos en un archivo .json y borrarlos limpiando el almacenamiento del navegador.'
            )}
          </p>

          <h3>{t('privacy.sec1ConfTitle', 'Salas en vivo y conferencias (modo Online):')}</h3>
          <p>
            {t(
              'privacy.sec1ConfDesc',
              'Cuando la Mesa entra en una sala en vivo o alguien crea una conferencia, nuestro servidor guarda en su base de datos la estructura de la conferencia y de sus comités, el estado del debate y el registro de lo que se hace en la sesión (oradores, mociones y votos de cada delegación), los perfiles que añada la organización (nombre, rol, delegación o país y, si se indica, el equipo o centro educativo, también para los faculty advisors), las notas y los avisos, y los documentos subidos a cada comité (guías de estudio, documentos de posición y resoluciones). Una sala en vivo abierta sin conferencia crea en el servidor una conferencia con ese único comité. Si la Mesa puntúa a las delegaciones, sus notas, los hechos que apunta y sus comentarios se guardan con el comité y solo los reciben la Mesa y la organización.'
            )}
          </p>

          <h3>{t('privacy.sec1CloudTitle')}</h3>
          <p>{t('privacy.sec1CloudDesc')}</p>
        </section>

        <section className="openmun-legal-section">
          <h2>{t('privacy.secRetTitle')}</h2>
          <p>{t('privacy.secRetIntro')}</p>
          <ul className="openmun-legal-list">
            <li>{t('privacy.secRetMessages')}</li>
            <li>{t('privacy.secRetDrafts')}</li>
            <li>{t('privacy.secRetConferences')}</li>
            <li>{t('privacy.secRetCloud')}</li>
            <li>{t('privacy.secRetSessions')}</li>
            <li>{t('privacy.secRetLogs')}</li>
          </ul>
        </section>

        <section className="openmun-legal-section">
          <h2>{t('privacy.sec2Title', '3. Correo Electrónico de Contacto')}</h2>
          <p>
            {t(
              'privacy.sec2Intro',
              'Si decides voluntariamente indicar un correo electrónico al crear la conferencia:'
            )}
          </p>
          <ul className="openmun-legal-list">
            <li>{t('privacy.sec2Finalidad', 'Finalidad: se guarda como contacto de la organización de la conferencia. OpenMUN no envía copias de respaldo por correo.')}</li>
            <li>{t('privacy.sec2BaseJuridica', 'Base jurídica: tu consentimiento, al indicarlo voluntariamente.')}</li>
            <li>{t('privacy.sec2Conservacion', 'Conservación: se conserva con la conferencia (hasta un año desde su última actividad) y no se emplea para fines comerciales, boletines (newsletters) ni cesión a terceros.')}</li>
            <li>{t('privacy.sec2Terceros', 'Terceros proveedores: no se comparte con proveedores de correo ni con terceros.')}</li>
          </ul>
        </section>

        <section className="openmun-legal-section">
          <h2>{t('privacy.sec3Title', '4. Acceso y Conexiones en Tiempo Real')}</h2>
          <p>
            {t(
              'privacy.sec3Desc',
              'Para entrar en una sala o conferencia te identificas con un código personal, un PIN o una contraseña. El servidor guarda los códigos, PIN y contraseñas transformados con una función de hash, nunca en claro. Al entrar recibes una sesión que se guarda solo en esa pestaña del navegador (no es una cookie): recargar la página la conserva y cerrar la pestaña la termina. Toda la comunicación va cifrada en tránsito (HTTPS y WebSockets seguros, wss://) entre tu dispositivo y nuestro servidor. Para frenar ataques de fuerza bruta, el servidor cuenta durante un minuto, solo en memoria, los intentos de acceso de cada dirección IP, sin guardarlos.'
            )}
          </p>
        </section>

        <section className="openmun-legal-section">
          <h2>{t('privacy.sec4Title', '5. Servidor Propio, sin Google ni Otros Terceros')}</h2>
          <p>
            {t(
              'privacy.sec4Desc',
              'OpenMUN funciona en un servidor propio con su propia base de datos. No utilizamos servicios, APIs, sistemas de autenticación ni almacenamiento en la nube de Google (como Google Drive, Google Identity, Google OAuth o Google Fonts: las fuentes de letra se sirven desde OpenMUN), ni intermediarios como Cloudflare o Supabase. Ningún dato de los comités, delegaciones o debates se recopila, procesa ni comparte con Google ni con otros proveedores tecnológicos externos.'
            )}
          </p>

          <h3>{t('privacy.sec4IndependenceTitle', '5.1 Autonomía e Independencia de Terceros')}</h3>
          <p>
            {t(
              'privacy.sec4IndependenceDesc',
              'OpenMUN no requiere cuentas de Google ni credenciales externas para su funcionamiento. La plataforma opera de forma autónoma sin dependencias de servicios en la nube de terceros ni vinculación con proveedores tecnológicos externos.'
            )}
          </p>

          <h3>{t('privacy.sec4StorageTitle', '5.2 Respaldos Locales y Soberanía de Datos')}</h3>
          <p>
            {t(
              'privacy.sec4StorageDesc',
              'Las copias de seguridad de las sesiones de debate las gestiona el usuario descargando archivos abiertos (.json) a su propio dispositivo. Las conferencias, las salas en vivo, los documentos subidos a ellas y las copias de la cuenta en la nube se guardan en nuestro propio servidor, no en servicios en la nube de terceros, durante los plazos de la sección 2.'
            )}
          </p>

          <h3>{t('privacy.sec4NoTransferTitle', '5.3 Cero Cesión o Transferencia de Datos')}</h3>
          <p>
            {t(
              'privacy.sec4NoTransferDesc',
              'No cedemos, no comercializamos ni transferimos información de ningún tipo a Google, empresas de intermediación de datos ni plataformas publicitarias bajo ninguna circunstancia. Tus datos nunca se emplean para publicidad dirigida ni para el entrenamiento de modelos de Inteligencia Artificial.'
            )}
          </p>

          <h3>{t('privacy.sec4ExternalTitle')}</h3>
          <p>{t('privacy.sec4ExternalDesc')}</p>
        </section>

        <section className="openmun-legal-section">
          <h2>{t('privacy.sec5Title', '6. Métricas de Visitas (Registros del Servidor)')}</h2>
          <p>
            {t(
              'privacy.sec5Desc',
              'Para saber cuántas visitas recibe OpenMUN, nuestro servidor anota cada petición con la dirección IP acortada (sin su último bloque, de modo que no identifica a una persona), la fecha y hora, la página pedida sin parámetros, el dominio desde el que llegas y el tipo de navegador. Ese registro se borra a los 14 días y solo se usa para contar visitas por día. No usamos cookies, identificadores persistentes ni servicios de analítica de terceros.'
            )}
          </p>
        </section>

        <section className="openmun-legal-section">
          <h2>{t('privacy.sec6Title', '7. Tus Derechos (RGPD / Normativa de Protección de Datos)')}</h2>
          <p>
            {t(
              'privacy.sec6Desc',
              'Tienes derecho a acceder, rectificar, limitar o solicitar la supresión de los datos que conservemos en nuestro servidor (incluida la eliminación de conferencias, perfiles, del correo de contacto o de tu cuenta en la nube). Las copias de la cuenta en la nube puedes borrarlas tú mismo desde ella. Si una organización ha añadido tu perfil a su conferencia, puedes pedir a esa organización o a nosotros que lo corrija o lo borre. Para ejercer estos derechos, escríbenos a contacto@openmun.app.'
            )}
          </p>
        </section>

        <section className="openmun-legal-section">
          <h2>{t('privacy.sec7Title', '8. Código Abierto y Transparencia')}</h2>
          <p>
            {t(
              'privacy.sec7Desc',
              'OpenMUN es un proyecto de Software Libre e independiente. Cualquiera puede auditar el código fuente público en nuestro repositorio de GitHub para verificar el funcionamiento técnico y el respeto estricto a la privacidad.'
            )}
          </p>
        </section>

        <section className="openmun-legal-section">
          <h2>{t('privacy.sec8Title', '9. Contacto')}</h2>
          <p>
            {t(
              'privacy.sec8Desc',
              'Si tienes dudas sobre esta política o sobre la gestión técnica de los datos, contáctanos en contacto@openmun.app.'
            )}
          </p>
        </section>

        <footer className="openmun-legal-doc-footer">
          <span>{t('ui.lastUpdatedNovember', 'Última actualización: Noviembre')} {new Date().getFullYear()} — OpenMUN</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <button type="button" className="openmun-legal-text-btn" onClick={() => navigateTo('/terms')}>
              {t('legalBanner.termsLink', 'Términos y Condiciones')}
            </button>
            <button type="button" className="openmun-legal-text-btn" onClick={onBack || (() => navigateTo('/'))}>
              {t('common.backToMainPanel', 'Volver al panel principal')}
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}
