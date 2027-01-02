import React, { useState, useMemo } from 'react';
import {
  ExternalLink,
  Mail,
  Copy,
  Check,
  Search,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Code2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import HowToUseModal from '../modals/HowToUseModal';
import Portada from './Portada';
import KineticGrid from '../../assets/Kinetic';
import { navigateTo } from '../../utils/router';
import { useSession } from '../../context/SessionContext';

// Los textos están en los idiomas: home.faq.<id>.
const FAQ_ITEMS = [
  { id: 'que-es', categoria: 'General' },
  { id: 'sin-moviles', categoria: 'Uso' },
  { id: 'gratuito', categoria: 'Licencia' },
  { id: 'p2p-sync', categoria: 'Tecnología' },
  { id: 'instalacion-cuenta', categoria: 'Uso' },
  { id: 'persistencia-datos', categoria: 'Datos' },
  { id: 'servidor-propio', categoria: 'Datos' },
  { id: 'importar-paises', categoria: 'Comité' },
  { id: 'faculty', categoria: 'Comité' },
  { id: 'modo-offline', categoria: 'Tecnología' },
  { id: 'como-funcionan-conferencias', categoria: 'Tecnología' },
  { id: 'capacidad', categoria: 'Tecnología' },
  { id: 'donar', categoria: 'Comunidad' },
  { id: 'colaborar', categoria: 'Comunidad' }
];

const HomePage = ({ onNavigateToComienzo, onNavigateToJoin, isLight }) => {
  const { t } = useTranslation();
  const { paises, nombreComite } = useSession();
  const [isHowToUseModalOpen, setIsHowToUseModalOpen] = useState(false);

  // Copiar email
  const [copiado, setCopiado] = useState(false);
  const emailPlaceholder = 'contacto@openmun.app';

  // FAQ
  const [faqAbierto, setFaqAbierto] = useState('que-es');
  const [busquedaFaq, setBusquedaFaq] = useState('');
  const [categoriaFaq, setCategoriaFaq] = useState('Todas');

  // El código va en la dirección, como en el enlace o el QR de la Mesa: la pantalla de unirse lo trae ya puesto.
  const unirse = codigo => {
    if (codigo) {
      const url = new URL(window.location.href);
      url.searchParams.set('room', codigo);
      window.history.replaceState({}, '', url);
    }
    onNavigateToJoin();
  };

  const handleCopyEmail = () => {
    navigator.clipboard.writeText(emailPlaceholder);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const faqsFiltrados = useMemo(() => {
    const consulta = busquedaFaq.toLowerCase();
    return FAQ_ITEMS
      .map(item => ({ ...item, pregunta: t(`home.faq.${item.id}.pregunta`), respuesta: t(`home.faq.${item.id}.respuesta`) }))
      .filter(item => (categoriaFaq === 'Todas' || item.categoria === categoriaFaq) &&
        (item.pregunta.toLowerCase().includes(consulta) || item.respuesta.toLowerCase().includes(consulta)));
  }, [busquedaFaq, categoriaFaq, t]);

  const categorias = useMemo(() => {
    return ['Todas', ...new Set(FAQ_ITEMS.map((item) => item.categoria))];
  }, []);

  // Tokens de diseño del sistema OpenMUN (fondos sólidos no transparentes para botones y controles)
  const controlBg = isLight ? '#ffffff' : '#363636';
  const borderColor = 'var(--border-color)';
  const subBorderColor = 'var(--subborder-color)';
  const textPrimary = 'var(--text-color)';
  const textMuted = 'var(--muted-text)';
  const accentColor = 'var(--accent-color)';

  return (
    <div style={{
      position: 'relative',
      minHeight: '100%',
      width: '100%',
      color: textPrimary,
      fontFamily: 'var(--font-family, Inter, system-ui, sans-serif)'
    }}>

      {/* ── FONDO INTERACTIVO KINETIC GRID (DETRÁS DE TODA LA PÁGINA) ── */}
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        opacity: isLight ? 0.35 : 0.45
      }}>
        <KineticGrid
          background="transparent"
          dotColor={isLight ? "rgba(0, 0, 0, 0.22)" : "rgba(255, 255, 255, 0.25)"}
          lineColor={isLight ? "rgba(184, 84, 52, 0.32)" : "rgba(239, 163, 127, 0.38)"}
          trailColor={isLight ? "#b85434" : "#efa37f"}
          spacing={42}
          radius={300}
          strength={6}
          trail={true}
        />
      </div>

      <div style={{ position: 'relative', zIndex: 1 }}>
        <Portada
          comite={nombreComite}
          delegaciones={paises?.length || 0}
          onMesa={onNavigateToComienzo}
          onUnirse={unirse}
          onComoUsar={() => setIsHowToUseModalOpen(true)}
        />
      </div>

      {/* Contenedor Principal Integrado en el Fondo */}
      <div style={{
        position: 'relative',
        zIndex: 1,
        maxWidth: '1080px',
        margin: '0 auto',
        padding: '3.5rem 1.25rem 4rem 1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '3.5rem'
      }}>

        {/* ── 2. PROPÓSITO EDUCATIVO DE OPENMUN (Columnas editoriales sin tarjeta) ── */}
        <section style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '2rem'
        }}>
          <div style={{ textAlign: 'center', maxWidth: '750px', margin: '0 auto' }}>
            <h2 style={{
              fontSize: '1.5rem',
              fontWeight: '800',
              margin: '0 0 0.4rem 0',
              color: textPrimary,
              letterSpacing: '-0.02em'
            }}>
              {t('home.purposeSectionTitle', 'Propósito Educativo de OpenMUN')}
            </h2>
            <p style={{ fontSize: '0.92rem', color: textMuted, margin: 0, lineHeight: '1.6' }}>
              {t('home.purposeSectionSubtitle', 'Fomentando el debate diplomático, la oratoria y la resolución constructiva de controversias internacionales en colegios y universidades.')}
            </p>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
            gap: '2rem'
          }}>
            {/* Columna 1: Qué es MUN */}
            <div style={{
              paddingTop: '1.25rem',
              borderTop: `2px solid ${subBorderColor}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem'
            }}>
              <h3 style={{ fontSize: '1.02rem', fontWeight: '700', margin: 0, color: textPrimary }}>
                {t('home.purposeMunTitle', '¿Qué es un Modelo de Naciones Unidas (MUN)?')}
              </h3>
              <p style={{ fontSize: '0.88rem', color: textMuted, lineHeight: '1.6', margin: 0 }}>
                {t('home.purposeMunDesc', 'Un Modelo de Naciones Unidas es una actividad pedagógica donde estudiantes asumen el papel de diplomáticos de Estados Miembros de la ONU para debatir problemas globales reales, redactar resoluciones y negociar acuerdos siguiendo procedimientos parlamentarios formales.')}
              </p>
            </div>

            {/* Columna 2: Cómo ayuda OpenMUN */}
            <div style={{
              paddingTop: '1.25rem',
              borderTop: `2px solid ${subBorderColor}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem'
            }}>
              <h3 style={{ fontSize: '1.02rem', fontWeight: '700', margin: 0, color: textPrimary }}>
                {t('home.purposeRoleTitle', '¿Cómo ayuda OpenMUN a la educación?')}
              </h3>
              <p style={{ fontSize: '0.88rem', color: textMuted, lineHeight: '1.6', margin: 0 }}>
                {t('home.purposeRoleDesc', 'OpenMUN digitaliza y simplifica las herramientas de moderación. Permite a las Mesas calcular quórums, gestionar listas de oradores (GSL), cronometrar discursos y registrar votaciones en tiempo real, y compartir la sala con delegaciones y proyectores sin coste.')}
              </p>
            </div>

            {/* Columna 3: 100% Libre */}
            <div style={{
              paddingTop: '1.25rem',
              borderTop: `2px solid ${subBorderColor}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem'
            }}>
              <h3 style={{ fontSize: '1.02rem', fontWeight: '700', margin: 0, color: textPrimary }}>
                {t('home.purposeOpenTitle', '100% Gratuito y Libre (AGPLv3)')}
              </h3>
              <p style={{ fontSize: '0.88rem', color: textMuted, lineHeight: '1.6', margin: 0 }}>
                {t('home.purposeOpenDesc', 'OpenMUN es software libre accesible para cualquier institución educativa del mundo. Sin muros de pago, sin suscripciones, sin publicidad y sin recopilación de datos invasiva.')}
              </p>
            </div>
          </div>
        </section>

        {/* ── 3. PREGUNTAS FRECUENTES (FAQ) (Integradas en el fondo) ── */}
        <section style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1.75rem'
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <HelpCircle size={20} style={{ color: accentColor }} />
              <h2 style={{ fontSize: '1.35rem', fontWeight: '800', margin: 0, color: textPrimary, letterSpacing: '-0.02em' }}>
                {t('home.faqTitle', 'Preguntas Frecuentes')}
              </h2>
            </div>
            <p style={{ fontSize: '0.9rem', color: textMuted, margin: 0 }}>
              {t('home.faqSubtitle', 'Respuestas a las dudas habituales sobre el funcionamiento y privacidad de OpenMUN.')}
            </p>
          </div>

          {/* Buscador y Filtros */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ position: 'relative', width: '100%' }}>
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: textMuted,
                  pointerEvents: 'none'
                }}
              />
              <input
                type="text"
                placeholder={t('home.faqSearchPlaceholder', 'Buscar en preguntas frecuentes (ej. en vivo, Excel, offline...)')}
                value={busquedaFaq}
                onChange={(e) => setBusquedaFaq(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.7rem 0.85rem 0.7rem 2.4rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: `1px solid ${borderColor}`,
                  backgroundColor: controlBg,
                  color: textPrimary,
                  fontSize: '0.88rem',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
              {busquedaFaq && (
                <button
                  onClick={() => setBusquedaFaq('')}
                  style={{
                    position: 'absolute',
                    right: '0.85rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: textMuted,
                    cursor: 'pointer',
                    fontSize: '0.78rem',
                    fontWeight: '600'
                  }}
                >
                  {t('common.clear', 'Limpiar')}
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {categorias.map((cat) => {
                const activa = categoriaFaq === cat;
                const catLabel = cat === 'Todas' ? t('home.faqAllCategories', 'Todas') : t(`home.faqCategories.${cat}`, cat);
                return (
                  <button
                    key={cat}
                    onClick={() => setCategoriaFaq(cat)}
                    style={{
                      padding: '0.4rem 0.8rem',
                      borderRadius: 'var(--border-radius, 6px)',
                      fontSize: '0.78rem',
                      fontWeight: activa ? '700' : '500',
                      border: `1px solid ${activa ? 'var(--btn-bg)' : borderColor}`,
                      backgroundColor: activa ? 'var(--btn-bg)' : controlBg,
                      color: activa ? 'var(--btn-text)' : textPrimary,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {catLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lista de Acordeones continuos */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {faqsFiltrados.length === 0 ? (
              <div style={{ padding: '2rem 1rem', textAlign: 'center', color: textMuted, fontSize: '0.9rem' }}>
                {t('home.faqNoResults', 'No se encontraron resultados para')} "<strong>{busquedaFaq}</strong>".
              </div>
            ) : (
              faqsFiltrados.map((faq) => {
                const estaAbierto = faqAbierto === faq.id;
                const { pregunta, respuesta } = faq;
                const catLabel = t(`home.faqCategories.${faq.categoria}`, faq.categoria);
                return (
                  <div
                    key={faq.id}
                    style={{
                      borderBottom: `1px solid ${subBorderColor}`,
                      transition: 'border-color 0.15s ease'
                    }}
                  >
                    <button
                      onClick={() => setFaqAbierto(estaAbierto ? null : faq.id)}
                      style={{
                        width: '100%',
                        padding: '1rem 0.25rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        background: 'none',
                        border: 'none',
                        textAlign: 'left',
                        cursor: 'pointer',
                        color: textPrimary
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <span style={{
                          padding: '0.15rem 0.45rem',
                          borderRadius: '4px',
                          border: `1px solid ${subBorderColor}`,
                          backgroundColor: controlBg,
                          color: textMuted,
                          fontSize: '0.7rem',
                          fontWeight: '700'
                        }}>
                          {catLabel}
                        </span>
                        <span style={{
                          fontSize: '0.94rem',
                          fontWeight: '600',
                          color: estaAbierto ? accentColor : textPrimary,
                          transition: 'color 0.15s ease'
                        }}>
                          {pregunta}
                        </span>
                      </div>
                      {estaAbierto ? (
                        <ChevronUp size={18} style={{ color: accentColor, flexShrink: 0 }} />
                      ) : (
                        <ChevronDown size={18} style={{ color: textMuted, flexShrink: 0 }} />
                      )}
                    </button>

                    {estaAbierto && (
                      <div style={{
                        padding: '0 0.25rem 1.1rem 0.25rem',
                        fontSize: '0.88rem',
                        lineHeight: '1.6',
                        color: textMuted
                      }}>
                        {respuesta}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* ── 4. SUGERENCIAS Y COMUNIDAD (Integrada en el fondo) ── */}
        <section style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '1.25rem',
          padding: '1rem 0'
        }}>
          <div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: '800', margin: '0 0 0.35rem 0', color: textPrimary, letterSpacing: '-0.02em' }}>
              {t('home.communityTitle', 'Sugerencias y Comunidad')}
            </h3>
            <p style={{ fontSize: '0.9rem', color: textMuted, margin: 0, maxWidth: '620px', lineHeight: '1.6' }}>
              {t('home.communityDesc', 'OpenMUN se mantiene en constante evolución. Si deseas reportar un error o sugerir una mejora, contáctanos directamente.')}
            </p>
          </div>

          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.75rem',
            backgroundColor: controlBg,
            border: `1px solid ${borderColor}`,
            borderRadius: 'var(--border-radius, 6px)',
            padding: '0.55rem 0.9rem',
            flexWrap: 'wrap',
            justifyContent: 'center'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Mail size={16} style={{ color: textMuted }} />
              <span style={{ fontSize: '0.9rem', fontWeight: '600', fontFamily: 'monospace', color: textPrimary }}>
                {emailPlaceholder}
              </span>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                onClick={handleCopyEmail}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.38rem 0.75rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: 'none',
                  backgroundColor: copiado ? 'var(--success-color)' : 'var(--btn-bg)',
                  color: 'var(--btn-text)',
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  transition: 'background-color 0.15s ease'
                }}
              >
                {copiado ? <Check size={14} /> : <Copy size={14} />}
                {copiado ? t('common.copied', 'Copiado') : t('common.copy', 'Copiar')}
              </button>

              <a
                href="https://github.com/luk4sk4/OPENMUN"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.38rem 0.75rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: `1px solid ${borderColor}`,
                  backgroundColor: controlBg,
                  color: textPrimary,
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  textDecoration: 'none'
                }}
              >
                <Code2 size={14} style={{ color: textMuted }} /> GitHub <ExternalLink size={12} style={{ opacity: 0.6 }} />
              </a>
            </div>
          </div>
        </section>

        {/* ── 5. FOOTER ── */}
        <footer style={{
          paddingTop: '1.25rem',
          borderTop: `1px solid ${subBorderColor}`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.75rem',
          fontSize: '0.82rem',
          color: textMuted,
          textAlign: 'center'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <span>{t('home.developedBy', 'Desarrollado por')} <strong>Lucas R. Kowalski</strong></span>
            <span style={{ color: subBorderColor }}>•</span>
            <a
              href="https://github.com/luk4sk4"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: textMuted, textDecoration: 'none', fontWeight: '500' }}
              onMouseEnter={(e) => e.currentTarget.style.color = textPrimary}
              onMouseLeave={(e) => e.currentTarget.style.color = textMuted}
            >
              GitHub
            </a>
            <span style={{ color: subBorderColor }}>•</span>
            <a
              href="https://www.linkedin.com/in/lucas-rodr%C3%ADguez-kowalski-136b3628b/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: textMuted, textDecoration: 'none', fontWeight: '500' }}
              onMouseEnter={(e) => e.currentTarget.style.color = textPrimary}
              onMouseLeave={(e) => e.currentTarget.style.color = textMuted}
            >
              LinkedIn
            </a>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              onClick={() => navigateTo('/privacy')}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: textMuted,
                cursor: 'pointer',
                fontSize: '0.82rem',
                fontWeight: '500',
                textDecoration: 'underline'
              }}
              onMouseEnter={(e) => e.currentTarget.style.color = textPrimary}
              onMouseLeave={(e) => e.currentTarget.style.color = textMuted}
            >
              {t('legalBanner.privacyLink', 'Política de Privacidad')}
            </button>
            <span style={{ color: subBorderColor }}>•</span>
            <button
              onClick={() => navigateTo('/terms')}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: textMuted,
                cursor: 'pointer',
                fontSize: '0.82rem',
                fontWeight: '500',
                textDecoration: 'underline'
              }}
              onMouseEnter={(e) => e.currentTarget.style.color = textPrimary}
              onMouseLeave={(e) => e.currentTarget.style.color = textMuted}
            >
              {t('legalBanner.termsLink', 'Términos y Condiciones')}
            </button>
            <span style={{ color: subBorderColor }}>•</span>
            <span style={{ color: textMuted, fontWeight: '500', fontSize: '0.8rem' }}>
              0 Cookies / 100% LocalStorage
            </span>
          </div>

          <div>
            OpenMUN 1.3 © {new Date().getFullYear()} — {t('home.footerDesc', 'Software Libre para Modelos de Naciones Unidas')}
          </div>
          <div>
            {t('home.footerTagline', 'Por una cultura accesible para todos')}
          </div>
        </footer>
      </div>

      {/* Modal Cómo Usar OpenMUN */}
      <HowToUseModal
        isOpen={isHowToUseModalOpen}
        onClose={() => setIsHowToUseModalOpen(false)}
        onStartModeration={onNavigateToComienzo}
      />
    </div>
  );
};

export default HomePage;
