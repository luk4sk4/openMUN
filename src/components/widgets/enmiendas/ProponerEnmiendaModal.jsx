import { useTranslation } from 'react-i18next';
import { useId, useState } from 'react';
import {
  X,
  FilePlus,
  Check
} from 'lucide-react';
import CountryFlag from '../../common/CountryFlag';
import { enmiendaLista } from '../../../utils/resolutionUtils';
import SeleccionEnmienda from './SeleccionEnmienda';

const ProponerEnmiendaModal = ({
  onClose,
  onSubmit,
  articulos = [],
  paisesAsistentes = [],
  paises = [],
  initialArticuloId = null,
  initialRango = null
}) => {
  const { t } = useTranslation();
  const id = useId();
  const [selectedArticuloId, setSelectedArticuloId] = useState(initialArticuloId ?? articulos[0]?.id ?? '');
  const [paisProponente, setPaisProponente] = useState(paisesAsistentes[0]?.nombre || '');
  const [borrador, setBorrador] = useState(() => {
    if (!initialRango) return null;
    const fragmento = initialRango.texto.slice(initialRango.inicio, initialRango.fin);
    return { articuloId: initialArticuloId, tipo: 'modificacion', rangoTexto: initialRango, textoOriginal: fragmento, textoPropuesto: fragmento };
  });
  const [justificacion, setJustificacion] = useState('');

  const paisObj = paises.find(p => p.nombre?.toLowerCase() === paisProponente?.toLowerCase());
  const artTarget = articulos.find(a => a.id === selectedArticuloId);
  const lista = enmiendaLista(artTarget, borrador);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!lista) return;

    const num = artTarget ? artTarget.numero : (articulos.filter(a => !a.esPreambulo).length + 1);

    onSubmit({
      ...borrador,
      articuloId: artTarget?.id ?? null,
      articuloNumero: artTarget ? (artTarget.prefijo || t('ui.article3', { v0: artTarget.numero })) : t('ui.newArticle', { v0: num }),
      paisProponente: paisProponente.trim() || 'Delegación',
      justificacion: justificacion.trim()
    });

    onClose();
  };

  return (
    <div style={{
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.75)',
      backdropFilter: 'blur(5px)',
      zIndex: 140,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1rem'
    }}>
      <div style={{
        backgroundColor: 'var(--panel-color)',
        border: '1px solid var(--subborder-color)',
        borderRadius: '12px',
        padding: '1.25rem',
        width: '100%',
        maxWidth: '680px',
        maxHeight: '94%',
        overflowY: 'auto',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
        boxShadow: '0 20px 48px rgba(0,0,0,0.65)'
      }}>
        {/* Cabecera del modal */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.95rem', fontWeight: '800' }}>
            <FilePlus size={18} style={{ color: 'var(--accent-color)' }} />
            <span>{t('ui.proposeAmendmentToResolution')}</span>
          </div>
          <button
            aria-label={t('common.close')}
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--muted-text)',
              cursor: 'pointer',
              padding: '0.2rem',
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>
            <label htmlFor={`${id}-articulo`} style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--muted-text)', display: 'block', marginBottom: '0.25rem' }}>
              {t('ui.targetClauseSection')}
            </label>
            <select
              value={artTarget?.id ?? ''}
              id={`${id}-articulo`}
              onChange={e => {
                setSelectedArticuloId(e.target.value);
                setBorrador(null);
              }}
              style={{
                width: '100%',
                padding: '0.5rem 0.65rem',
                backgroundColor: 'var(--input-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                color: 'var(--text-color)',
                fontSize: '0.78rem',
                cursor: 'pointer'
              }}
            >
              <option value="" style={{ backgroundColor: 'var(--panel-color)', color: 'var(--text-color)' }}>
                {t('ui.generalClauseAddAtEndOfResolution')}
              </option>
              {articulos.map(art => (
                <option key={art.id} value={art.id} style={{ backgroundColor: 'var(--panel-color)', color: 'var(--text-color)' }}>
                  {art.prefijo || t('ui.article3', { v0: art.numero })} - {art.texto.substring(0, 90)}{art.texto.length > 90 ? '...' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Selector de Delegación Proponente con Bandera */}
          <div>
            <label htmlFor={`${id}-delegacion`} style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--muted-text)', display: 'block', marginBottom: '0.25rem' }}>
              {t('ui.proposingDelegation')}
            </label>
            {paisesAsistentes.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <CountryFlag country={paisObj} bandera={paisObj?.bandera} nombre={paisProponente} size="sm" />
                <select
                  id={`${id}-delegacion`}
                  value={paisProponente}
                  onChange={e => setPaisProponente(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '0.5rem 0.65rem',
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                    color: 'var(--text-color)',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    cursor: 'pointer'
                  }}
                >
                  {paisesAsistentes.map(p => (
                    <option key={p.id} value={p.nombre} style={{ backgroundColor: 'var(--panel-color)', color: 'var(--text-color)' }}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <input
                type="text"
                id={`${id}-delegacion`}
                value={paisProponente}
                onChange={e => setPaisProponente(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.65rem',
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  color: 'var(--text-color)',
                  fontSize: '0.78rem',
                }}
                placeholder={t('ui.delegationNameEGFrance')}
              />
            )}
          </div>

          <SeleccionEnmienda
            key={artTarget?.id ?? ''}
            articulo={artTarget}
            borrador={borrador}
            onChange={setBorrador}
          />

          {/* Motivación / Justificación */}
          <div>
            <label htmlFor={`${id}-justificacion`} style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--muted-text)', display: 'block', marginBottom: '0.2rem' }}>
              {t('ui.justificationMotivationOptional')}
            </label>
            <input
              type="text"
              id={`${id}-justificacion`}
              value={justificacion}
              onChange={e => setJustificacion(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.6rem',
                backgroundColor: 'var(--input-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                color: 'var(--text-color)',
                fontSize: '0.76rem'
              }}
              placeholder={t('ui.eGLegalHarmonizationWithGaResolutions')}
            />
          </div>

          {/* Botones de acción */}
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.4rem' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                flex: 1,
                padding: '0.5rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--subborder-color)',
                borderRadius: '6px',
                color: 'var(--text-color)',
                fontSize: '0.78rem',
                cursor: 'pointer'
              }}
            >
              {t('toast.cancelBtn')}
            </button>
            <button
              type="submit"
              disabled={!lista}
              style={{
                flex: 1,
                padding: '0.5rem',
                backgroundColor: 'var(--btn-bg)',
                border: 'none',
                borderRadius: '6px',
                color: 'var(--btn-text)',
                fontSize: '0.78rem',
                fontWeight: '700',
                cursor: lista ? 'pointer' : 'not-allowed',
                opacity: lista ? 1 : 0.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.3rem'
              }}
            >
              <Check size={13} />
              <span>{t('motions.addMotion')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ProponerEnmiendaModal;
