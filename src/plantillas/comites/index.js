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
import congresoEspana from './parlamentos/congreso_espana.json';
import senadoEspana from './parlamentos/senado_espana.json';
import parlamentoEuropeo from './parlamentos/parlamento_europeo.json';
import camaraComunes from './parlamentos/camara_comunes.json';
import camaraRepresentantes from './parlamentos/camara_representantes.json';
import senadoEeuu from './parlamentos/senado_eeuu.json';
import europaFederalCamara from './parlamentos/europa_federal_camara.json';
import europaFederalSenado from './parlamentos/europa_federal_senado.json';
import excomm1962 from './historicas/excomm_1962.json';
import malvinas1982 from './historicas/malvinas_1982.json';
import cachemira1967 from './historicas/cachemira_1967.json';
import transicion1975 from './historicas/transicion_1975.json';
import yalta1945 from './historicas/yalta_1945.json';
import segundaRepublica1936 from './historicas/segunda_republica_1936.json';
import pazParis1919 from './historicas/paz_paris_1919.json';
import primeraCruzada1095 from './historicas/primera_cruzada_1095.json';
import wizengamot from './fantasia/wizengamot.json';
import concilioElrond from './fantasia/concilio_elrond.json';
import danzaDragones from './fantasia/danza_dragones.json';
import arrakis from './fantasia/arrakis.json';
import nuevaRepublica from './fantasia/nueva_republica.json';
import broteZombi from './fantasia/brote_zombi.json';

// The groups of the template picker, in the order they are shown. README.md explains the format.
const GRUPOS = {
  organismos: [
    securityCouncil, asambleaGeneral, disec, ecofin, oms, unesco, unodc, oit, otan, aiib, g20, celac, ue
  ],
  parlamentos: [
    congresoEspana, senadoEspana, parlamentoEuropeo, camaraComunes, camaraRepresentantes, senadoEeuu, europaFederalCamara, europaFederalSenado
  ],
  historicas: [
    crisis, excomm1962, malvinas1982, cachemira1967, transicion1975, yalta1945, segundaRepublica1936, pazParis1919, primeraCruzada1095
  ],
  fantasia: [
    wizengamot, concilioElrond, danzaDragones, arrakis, nuevaRepublica, broteZombi
  ]
};

export const PLANTILLAS_COMITES = Object.entries(GRUPOS).flatMap(([grupo, plantillas]) =>
  plantillas.map(plantilla => ({ ...plantilla, grupo })));

// Las delegaciones de una plantilla, listas para la lista del comité.
export const paisesDePlantilla = plantilla => plantilla.paises.map((p, i) => ({
  id: `preset_${plantilla.id}_${i}_${Date.now()}`,
  nombre: p.nombre,
  bandera: p.bandera,
  veto: Boolean(p.veto),
  estatus: 'Ausente'
}));

export default PLANTILLAS_COMITES;
