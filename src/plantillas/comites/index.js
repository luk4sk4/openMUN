import securityCouncil from './security_council.json';
import oit from './oit.json';
import aiib from './aiib.json';
import otan from './otan.json';
import unodc from './unodc.json';
import unesco from './unesco.json';
import disec from './disec.json';
import oms from './oms.json';
import ecofin from './ecofin.json';
import asambleaGeneral from './asamblea_general.json';
import g20 from './g20.json';
import celac from './celac.json';
import ue from './ue.json';
import crisis from './crisis.json';

export const PLANTILLAS_COMITES = [
  securityCouncil,
  asambleaGeneral,
  disec,
  ecofin,
  oms,
  unesco,
  unodc,
  oit,
  otan,
  aiib,
  g20,
  celac,
  ue,
  crisis
];

// Las delegaciones de una plantilla, listas para la lista del comité.
export const paisesDePlantilla = plantilla => plantilla.paises.map((p, i) => ({
  id: `preset_${plantilla.id}_${i}_${Date.now()}`,
  nombre: p.nombre,
  bandera: p.bandera,
  veto: Boolean(p.veto),
  estatus: 'Ausente'
}));

export default PLANTILLAS_COMITES;
