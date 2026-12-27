import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../context/ConfirmContext';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';
import { avanzarPaseLista, listaPaseLista, PASE_INICIAL, puedeVotar, resultadoVotacion, VOTACION_INICIAL } from '../utils/votacion';

const objeto = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

// Qué pasó con la enmienda al cerrar su votación.
const AVISO_ENMIENDA = { aceptada: 'ui.amendmentAcceptedAndIncorporatedIntoTheText', rechazada: 'ui.amendmentRejected2',
  texto: 'ui.amendmentConflictText', posterior: 'ui.amendmentConflictLater' };

// Lo que comparten los paneles de votación de la Mesa (lista, mapa y rápida): quién vota, el recuento, el
// pase de lista y abrir o cerrar la votación. Todo sale de la sala, así que cambiar de pestaña no pierde
// el pase de lista y dos presidentes ven lo mismo.
export function useVotacion() {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { addToast } = useToast();
  const { paises: rawPaises, votacionSesion, tipoSesion, registrarVotoPais, configurarVotacion, contarManos, resetearVotacion,
    abrirVotacion, cerrarVotacion, irASiguienteTema } = useSession();

  const paises = useMemo(() => (Array.isArray(rawPaises) ? rawPaises.filter(Boolean) : []), [rawPaises]);
  const sesion = objeto(votacionSesion);
  const { tipoVotacion, tipoMayoria, aplicarVeto } = { ...VOTACION_INICIAL, ...sesion };
  const votantes = useMemo(() => paises.filter(p => puedeVotar(p, votacionSesion)), [paises, votacionSesion]);
  const resultado = useMemo(() => resultadoVotacion(paises, votacionSesion), [paises, votacionSesion]);
  const abierta = tipoSesion === 'votacion';

  const pase = sesion.pase || PASE_INICIAL;
  const ronda = useMemo(() => listaPaseLista(votantes, pase), [votantes, pase]);
  const paseAbierto = Boolean(sesion.pase) && !sesion.cerrada;
  // Si alguien sale de la sala en mitad del pase, la lista se acorta: se sigue por quien quede.
  const enTurno = paseAbierto && !pase.terminado ? ronda[pase.indice] || ronda.at(-1) || null : null;

  const textoRequerido = tipoMayoria === 'relativa' && !resultado.porMinimo ? t('voting.requiredRelative')
    : resultado.porMinimo ? t('voting.requiredMinimum', { v0: resultado.requeridos })
    : tipoMayoria === 'consensus' ? t('ui.0VotesAgainst100ConsensusOfDelegations', { v0: votantes.length })
    : resultado.base < resultado.asistentes
      ? t(tipoMayoria === '2/3' ? 'voting.required23Voting' : 'voting.requiredHalfVoting', { votes: resultado.requeridos, voting: resultado.base })
      : resultado.porEscanos ? t(tipoMayoria === '2/3' ? 'voting.required23Share' : 'voting.requiredHalfShare', { votes: resultado.requeridos, total: resultado.asistentes })
      : t(tipoMayoria === '2/3' ? 'ui.votesInFavor23OfDelegations' : 'ui.votesInFavor501OfDelegations', { v0: resultado.requeridos, v1: resultado.asistentes });

  return {
    paises, votantes, resultado, abierta, textoRequerido, sesion, tipoVotacion, tipoMayoria, aplicarVeto,
    votos: objeto(sesion.votos),
    cerrada: Boolean(sesion.cerrada),
    terminada: resultado.finalizada || resultado.vetada,
    // El veto solo cuenta en una votación sustantiva y si alguien en la sala lo tiene.
    hayVeto: tipoVotacion === 'substantive' && votantes.some(p => p.veto),
    paseAbierto, pase, ronda, enTurno,

    abrir: abrirVotacion,
    async cerrar() {
      const { emitidos, sinVotar, finalizada, vetada } = resultado;
      if (emitidos > 0 && !finalizada && !vetada && !(await confirm({
        title: t('voting.closeEarlyTitle'), message: t('voting.closeEarlyMessage', { count: sinVotar }),
        confirmText: t('voting.close'), cancelText: t('common.cancel'), type: 'warning'
      }))) return;
      const enmienda = cerrarVotacion();
      if (enmienda) addToast(t(AVISO_ENMIENDA[enmienda.conflicto || enmienda.estado]), enmienda.conflicto ? 'error' : 'success');
    },
    // A mano alzada se cuentan manos, no delegaciones: nadie queda apuntado con un voto que no se ha visto.
    // Los votos con nombre que ya hubiera (los de los móviles, un veto) se pierden, así que se avisa antes.
    async contarManos(voto, cambio) {
      const conNombre = sesion.cerrada ? 0 : Object.values(objeto(sesion.votos)).filter(v => v && v !== 'pasar').length;
      if (conNombre && !(await confirm({
        title: t('voting.handsTitle'), message: t('voting.handsMessage', { count: conNombre }),
        confirmText: t('voting.handsConfirm'), cancelText: t('common.cancel'), type: 'warning'
      }))) return;
      contarManos(voto, cambio);
    },
    async reiniciar() {
      if (resultado.emitidos > 0 && !sesion.cerrada && !(await confirm({
        title: t('voting.confirmResetTitle'), message: t('voting.confirmResetVoting'),
        confirmText: t('voting.reset'), cancelText: t('common.cancel'), type: 'danger'
      }))) return false;
      resetearVotacion();
      return true;
    },
    siguienteTema() {
      const siguiente = irASiguienteTema()?.siguienteTema;
      addToast(siguiente
        ? { title: t('voting.nextTopicActivatedTitle'), description: t('voting.nextTopicActivatedDesc', { topic: siguiente }), type: 'success' }
        : { title: t('voting.agendaCompletedTitle'), description: t('voting.allTopicsCompletedDesc'), type: 'info' });
    },

    // Llamar una a una es votar: se abre la votación para que la sala vea a quién le toca.
    empezarPase() {
      if (!abierta || sesion.cerrada) abrirVotacion();
      configurarVotacion({ pase: PASE_INICIAL });
    },
    dejarPase: () => configurarVotacion({ pase: null }),
    // Devuelve si con este voto termina el pase.
    votarEnTurno(voto) {
      if (!enTurno) return false;
      const siguiente = avanzarPaseLista({ ...pase, indice: ronda.indexOf(enTurno) }, enTurno.id, voto, ronda.length);
      if (voto === 'pasar') configurarVotacion({ pase: siguiente });
      else registrarVotoPais(enTurno.id, voto, siguiente);
      return siguiente.terminado;
    },
    irA(indice) {
      if (indice >= 0 && indice < ronda.length) configurarVotacion({ pase: { ...pase, indice, terminado: false } });
    }
  };
}
