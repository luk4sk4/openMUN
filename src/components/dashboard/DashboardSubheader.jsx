import React from 'react';
import { Users, UserCheck, CheckCircle2, UserX, Scale, Plus, Play, Vote, FileSignature, LayoutGrid } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const PHASE_META = {
  COMIENZO: {
    titleKey: 'phase.setup.title',
    defaultTitle: 'Preparar sesión',
    descKey: 'phase.setup.desc',
    defaultDesc: 'Configura la agenda del comité y registra la asistencia nominal de las delegaciones.'
  },
  GSL: {
    titleKey: 'phase.gsl.title',
    defaultTitle: 'Lista General de Oradores',
    descKey: 'phase.gsl.desc',
    defaultDesc: 'Gestiona la cola de intervenciones generales, cesiones de tiempo y cronómetro principal.'
  },
  DEBATE: {
    titleKey: 'phase.debate.title',
    defaultTitle: 'Debate Moderado y Mociones',
    descKey: 'phase.debate.desc',
    defaultDesc: 'Propón y vota mociones parlamentarias, modera caucus y controla tiempos duales.'
  },
  VOTING: {
    titleKey: 'phase.voting.title',
    defaultTitle: 'Votación Oficial',
    descKey: 'phase.voting.desc',
    defaultDesc: 'Ejecuta votaciones procedimentales o sustantivas con cálculo de mayorías y derecho a veto.'
  },
  ENMIENDAS: {
    titleKey: 'phase.amendments.title',
    defaultTitle: 'Enmiendas y Proyecto de Resolución',
    descKey: 'phase.amendments.desc',
    defaultDesc: 'Revisa propuestas sobre el articulado, debate modificaciones y consolida el texto oficial.'
  },
  INFO: {
    titleKey: 'phase.info.title',
    defaultTitle: 'Información y Estadísticas',
    descKey: 'phase.info.desc',
    defaultDesc: 'Consulta el histórico de participación, tiempos acumulados y padrón de delegaciones.'
  },
  LIBRE: {
    titleKey: 'phase.custom.title',
    defaultTitle: 'Lienzo Modular Personalizado',
    descKey: 'phase.custom.desc',
    defaultDesc: 'Combina y dimensiona libremente cualquier módulo para adaptar la vista a tu comité.'
  }
};

const DashboardSubheader = ({
  activeTab = 'COMIENZO',
  setActiveTab,
  paises = [],
  tipoSesion = 'formal',
  cambiarTipoSesion,
  openQuickAddCountry,
  openWidgetCatalog
}) => {
  const { t } = useTranslation();

  const meta = PHASE_META[activeTab] || PHASE_META.COMIENZO;

  // Cálculos de Quórum y Mayorías en tiempo real
  const totalPaises = paises.length;
  const presentes = paises.filter(p => p.estatus === 'Presente').length;
  const presentesYVotando = paises.filter(p => p.estatus === 'Presente y Votando').length;
  const ausentes = paises.filter(p => p.estatus === 'Ausente').length;
  const totalAsistentes = presentes + presentesYVotando;
  const porcentajeAsistencia = totalPaises > 0 ? Math.round((totalAsistentes / totalPaises) * 100) : 0;
  const mayoriaSimple = totalAsistentes > 0 ? Math.floor(totalAsistentes / 2) + 1 : 0;
  const mayoriaCualificada = totalAsistentes > 0 ? Math.ceil((totalAsistentes * 2) / 3) : 0;
  const quorumAlcanzado = totalPaises > 0 && totalAsistentes >= Math.ceil(totalPaises / 3);

  const renderPrimaryAction = () => {
    if (activeTab === 'COMIENZO') {
      return (
        <button
          type="button"
          onClick={() => setActiveTab && setActiveTab('GSL')}
          className="tactile-btn-primary"
        >
          <Play size={13} fill="currentColor" />
          <span>{t('subheader.startGsl', 'Abrir Lista de Oradores')}</span>
        </button>
      );
    }
    if (activeTab === 'GSL' || activeTab === 'DEBATE') {
      return (
        <button
          type="button"
          onClick={openQuickAddCountry}
          className="tactile-btn-primary"
        >
          <Plus size={14} />
          <span>{t('subheader.quickAddSpeaker', 'Añadir delegación')}</span>
        </button>
      );
    }
    if (activeTab === 'VOTING') {
      return (
        <button
          type="button"
          onClick={() => setActiveTab && setActiveTab('ENMIENDAS')}
          className="tactile-btn-primary"
        >
          <FileSignature size={13} />
          <span>{t('subheader.goToResolution', 'Ver Resolución')}</span>
        </button>
      );
    }
    if (activeTab === 'ENMIENDAS') {
      return (
        <button
          type="button"
          onClick={() => setActiveTab && setActiveTab('VOTING')}
          className="tactile-btn-primary"
        >
          <Vote size={13} />
          <span>{t('subheader.voteResolution', 'Pasar a Votación')}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={openWidgetCatalog}
        className="tactile-btn-primary"
      >
        <LayoutGrid size={13} />
        <span>{t('subheader.manageWidgets', 'Añadir módulo')}</span>
      </button>
    );
  };

  return (
    <section
      style={{
        padding: '1.1rem 1.5rem 0.5rem 1.5rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.95rem',
        backgroundColor: 'var(--surface-panel)'
      }}
    >
      {/* ── FILA 1: Título de Fase (20/28 ink-12) + Toggles de Estado + Acción Primaria ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ minWidth: '220px' }}>
          <h1
            style={{
              margin: 0,
              fontSize: '1.25rem',
              lineHeight: '1.75rem',
              fontWeight: 600,
              letterSpacing: '-0.015em',
              color: 'var(--ink-12)'
            }}
          >
            {t(meta.titleKey, meta.defaultTitle)}
          </h1>
          <p
            style={{
              margin: '3px 0 0 0',
              fontSize: '0.8125rem',
              lineHeight: '1.25rem',
              fontWeight: 400,
              color: 'var(--ink-10)'
            }}
          >
            {t(meta.descKey, meta.defaultDesc)}
          </p>
        </div>

        {/* Acciones a la derecha del título (Regla #3 de tactile-design) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {cambiarTipoSesion && (
            <div
              role="group"
              aria-label="Estado de la sesión"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                backgroundColor: 'var(--surface-well)',
                border: '0.5px solid var(--hairline)',
                borderRadius: '8px',
                padding: '3px',
                gap: '2px'
              }}
            >
              {[
                { id: 'formal', label: t('subheader.formal', 'Formal'), dot: '#10b981' },
                { id: 'informal', label: t('subheader.informal', 'Informal'), dot: '#f59e0b' },
                { id: 'receso', label: t('subheader.recess', 'Receso'), dot: '#a855f7' },
                { id: 'votacion', label: t('subheader.voting', 'Votando'), dot: '#3b82f6' }
              ].map(s => {
                const isActivo = (tipoSesion || 'formal') === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => cambiarTipoSesion(s.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.38rem',
                      height: '28px',
                      padding: '0 0.65rem',
                      borderRadius: '6px',
                      border: 'none',
                      backgroundColor: isActivo ? 'var(--surface-control)' : 'transparent',
                      color: isActivo ? 'var(--ink-12)' : 'var(--ink-10)',
                      boxShadow: isActivo ? 'var(--shadow-button)' : 'none',
                      fontSize: '0.76rem',
                      fontWeight: isActivo ? 600 : 500,
                      cursor: 'pointer'
                    }}
                  >
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        backgroundColor: s.dot,
                        opacity: isActivo ? 1 : 0.65
                      }}
                    />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {renderPrimaryAction()}
        </div>
      </div>

      {/* ── FILA 2: Franja Táctil de Quórum y Mayorías de Ancho Completo ── */}
      <div
        className="tactile-card"
        style={{
          padding: '0.75rem 1.15rem 0.65rem 1.15rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
          backgroundColor: 'var(--surface-raised)'
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
            gap: '0.75rem',
            alignItems: 'center'
          }}
        >
          {/* 1. Quórum */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', borderRight: '0.5px solid var(--hairline)', paddingRight: '0.75rem' }}>
            <Users size={15} style={{ color: 'var(--ink-9)', marginTop: '2px', flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--ink-10)', fontWeight: 500 }}>
                {t('subheader.quorum', 'Quórum')}
              </div>
              <div className="tabular-nums" style={{ fontSize: '1.25rem', lineHeight: '1.65rem', fontWeight: 600, color: 'var(--ink-12)' }}>
                {totalAsistentes} <span style={{ fontSize: '0.88rem', color: 'var(--ink-9)', fontWeight: 500 }}>/ {totalPaises}</span>
              </div>
              <div className="tabular-nums" style={{ fontSize: '0.7rem', color: 'var(--ink-9)' }}>
                {porcentajeAsistencia}% {t('subheader.attendanceRate', 'de asistencia')}
              </div>
            </div>
          </div>

          {/* 2. Presentes */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', borderRight: '0.5px solid var(--hairline)', paddingRight: '0.75rem' }}>
            <UserCheck size={15} style={{ color: '#10b981', marginTop: '2px', flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--ink-10)', fontWeight: 500 }}>
                {t('countries.present', 'Presentes')}
              </div>
              <div className="tabular-nums" style={{ fontSize: '1.25rem', lineHeight: '1.65rem', fontWeight: 600, color: '#10b981' }}>
                {presentes}
              </div>
            </div>
          </div>

          {/* 3. Presentes y votando */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', borderRight: '0.5px solid var(--hairline)', paddingRight: '0.75rem' }}>
            <CheckCircle2 size={15} style={{ color: '#3b82f6', marginTop: '2px', flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--ink-10)', fontWeight: 500 }}>
                {t('countries.presentAndVoting', 'Presentes y votando')}
              </div>
              <div className="tabular-nums" style={{ fontSize: '1.25rem', lineHeight: '1.65rem', fontWeight: 600, color: '#3b82f6' }}>
                {presentesYVotando}
              </div>
            </div>
          </div>

          {/* 4. Ausentes */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', borderRight: '0.5px solid var(--hairline)', paddingRight: '0.75rem' }}>
            <UserX size={15} style={{ color: '#ef4444', marginTop: '2px', flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--ink-10)', fontWeight: 500 }}>
                {t('countries.absent', 'Ausentes')}
              </div>
              <div className="tabular-nums" style={{ fontSize: '1.25rem', lineHeight: '1.65rem', fontWeight: 600, color: '#ef4444' }}>
                {ausentes}
              </div>
            </div>
          </div>

          {/* 5. Mayoría requerida */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem' }}>
            <Scale size={15} style={{ color: 'var(--accent-gold)', marginTop: '2px', flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--ink-10)', fontWeight: 500 }}>
                {t('subheader.requiredMajority', 'Mayoría requerida')}
              </div>
              <div className="tabular-nums" style={{ fontSize: '1.25rem', lineHeight: '1.65rem', fontWeight: 600, color: 'var(--accent-gold)' }}>
                {mayoriaSimple}
                <span style={{ fontSize: '0.75rem', color: 'var(--ink-9)', fontWeight: 500, marginLeft: '6px' }}>
                  (2/3: {mayoriaCualificada})
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Barra de progreso fina (3px) + Etiqueta de estado */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              flex: 1,
              height: '4px',
              borderRadius: '9999px',
              backgroundColor: 'var(--surface-well)',
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                width: `${porcentajeAsistencia}%`,
                height: '100%',
                borderRadius: '9999px',
                backgroundColor: quorumAlcanzado ? '#10b981' : 'var(--accent-gold)',
                transition: 'width 250ms var(--ease-out-strong)'
              }}
            />
          </div>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 500,
              color: quorumAlcanzado ? '#10b981' : 'var(--accent-gold)',
              whiteSpace: 'nowrap'
            }}
          >
            {totalPaises === 0
              ? t('subheader.noDelegationsLoaded', 'Sin delegaciones cargadas')
              : quorumAlcanzado
                ? t('subheader.quorumReached', 'Quórum reglamentario alcanzado')
                : t('subheader.pendingAttendance', 'Pendiente de asistencia')}
          </span>
        </div>
      </div>
    </section>
  );
};

export default DashboardSubheader;
