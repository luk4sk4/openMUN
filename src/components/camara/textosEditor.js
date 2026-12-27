// Los textos del editor de la cámara. Van con él y no en languages/*.json: solo se descargan al abrirlo.
export const TEXTOS = {
  es: {
    titulo: 'Tu cámara', tituloCrisis: 'Tu crisis', ayuda: 'Todo se guarda de una vez. Ctrl+Z lo deshace.',
    secciones: 'Partes del editor', general: 'General', grupos: 'Grupos', personajes: 'Personajes', mayorias: 'Mayorías', fases: 'Fases', estados: 'Estados y recursos',
    pestanas: 'Qué tendrá el comité', conCamara: 'Cámara', conCamaraAyuda: 'Escaños, votación y pactos', conPersonajes: 'Personajes', conPersonajesAyuda: 'Poderes, estados y recursos',
    disposicion: 'Cómo se sientan', hemiciclo: 'Hemiciclo', enfrentada: 'Enfrentados', circulo: 'Mesa redonda', aula: 'En filas', enfrentadaAyuda: 'El bloque del primer grupo se sienta enfrente de los demás.',
    voto: 'El voto', favor: 'Votar a favor se llama', contra: 'Votar en contra se llama', favorEj: 'A favor, Aye, Sim…', contraEj: 'En contra, No, Não…', abstencion: 'Se puede votar abstención', desempate: 'Quién decide un empate', desempateEj: 'La presidencia',
    partida: 'La situación de partida', inicio: 'Fecha o época', inicioEj: '16 de octubre de 1962, Año 3019…', apertura: 'Lo que ha pasado', aperturaEj: 'Lo leen todas las personas de la sala en «Personajes».',
    anadirGrupo: 'Añadir grupo', anadirPersonaje: 'Añadir personaje', pegar: 'Pegar una lista', ordenar: 'Ordenar por escaños',
    pegarAyuda: 'Un grupo por línea. Sirve copiar las columnas de una hoja de cálculo o separarlas con punto y coma.', pegarAyudaPersonajes: 'Un personaje por línea: nombre, cargo y bando, separados con punto y coma o copiados de una hoja de cálculo.',
    pegarEj: 'Partido Liberal; PL; 99; Oposición\nPartido de los Trabajadores; PT; 67; Gobierno', pegarEjPersonajes: 'Leonor de Aquitania; Reina; Corte\nEl mensajero; Espía; Rebeldes', pegarAnadir: 'Añadir a la lista', pegarNada: 'No se entiende ninguna línea.',
    nombre: 'Nombre', siglas: 'Siglas', escanos: 'Escaños', votos: 'Votos', bloque: 'Bloque', bando: 'Bando', cargo: 'Cargo', color: 'Color', observa: 'Observa, sin voto',
    de: '{{campo}} de {{nombre}}', sinNombre: 'fila {{n}}', subir: 'Subir', bajar: 'Bajar', quitar: 'Quitar', detalles: 'Cargo y poderes',
    total_grupos: '{{total}} escaños en {{n}} grupos', total_personajes: 'Personajes: {{n}}', quitados: 'Al guardar salen del comité: {{lista}}.', volver: 'Devolverlos',
    poderes: 'Poderes', poder: 'Poder {{n}}', poderEj: 'Puede leer un mensaje privado de otro personaje', usos: 'Usos', usosAyuda: 'Sin número de usos, se puede usar siempre.', anadirPoder: 'Añadir poder', recursosDe: 'Recursos', sinRecursos: 'Crea recursos (oro, tropas, influencia…) en «Estados y recursos».',
    mayoriasAyuda: 'La primera es la que se usa al empezar. Las que son una parte del total siguen a los escaños.', anadirMayoria: 'Añadir mayoría', clase: 'Regla', minimo: 'Mínimo de votos a favor', minimoOpcional: 'Mínimo (opcional)',
    clase_mas_si_que_no: 'Más síes que noes', clase_mitad: 'Mitad más uno del total', clase_tres_quintos: 'Tres quintos del total', clase_dos_tercios: 'Dos tercios del total', clase_tres_cuartos: 'Tres cuartos del total', clase_dos_tercios_emitidos: 'Dos tercios de los votos emitidos', clase_unanimidad_bloques: 'Unanimidad', clase_fija: 'Un número fijo',
    nombre_mas_si_que_no: 'Simple', nombre_mitad: 'Absoluta', nombre_tres_quintos: 'Tres quintos', nombre_dos_tercios: 'Dos tercios', nombre_tres_cuartos: 'Tres cuartos', nombre_dos_tercios_emitidos: 'Dos tercios de los votos', nombre_unanimidad_bloques: 'Unanimidad', nombre_fija: 'Mayoría',
    votosNecesarios: '{{n}} votos', sinMayorias: 'Sin mayorías propias, se vota por mayoría simple de quienes están.',
    fasesAyuda: 'Los momentos de la sesión, en orden. Cada uno pone su tiempo en el reloj; sin minutos, no hay límite.', anadirFase: 'Añadir fase', minutos: 'Minutos', nota: 'Nota', faseEj: 'Turno de portavoces', notaEj: 'Sin réplica', sinFases: 'Aún no hay fases.',
    estadosAyuda: 'Lo que le puede pasar a un personaje. «En juego» existe siempre.', anadirEstado: 'Añadir estado', estadoEj: 'Herido, exiliado, hechizado…', vota: 'Sigue votando', sinEstados: 'Todos los personajes están siempre en juego.',
    recursosAyuda: 'Contadores que la Mesa sube y baja durante la sesión. Los ve toda la sala.', anadirRecurso: 'Añadir recurso', recursoEj: 'Oro, tropas, influencia…', sinRecursosAun: 'Aún no hay recursos.',
    detenido: 'Detenido', fuera: 'Fuera de juego',
    guardar: 'Guardar', cancelar: 'Cancelar', cerrar: 'Cerrar', quitarCamara: 'Quitar las reglas', quitarTitulo: '¿Quitar las reglas propias?', quitarMensaje: 'Las delegaciones se quedan. Desaparecen las pestañas propias, las mayorías y las fases. Puedes deshacerlo con Ctrl+Z.', quitarSi: 'Quitar',
    descartarTitulo: '¿Cerrar sin guardar?', descartarMensaje: 'Perderás lo que has cambiado en este editor.', descartarSi: 'Cerrar sin guardar', descartarNo: 'Seguir editando',
    plantilla: 'Guardar como plantilla', plantillaNombre: 'Nombre de la plantilla', plantillaGuardar: 'Guardar plantilla', plantillaLista: 'Plantilla guardada en este navegador. La tienes en Comienzo, en «Mías».', plantillaRepetida: 'Ya tienes una con ese nombre: se sustituirá.', plantillaSinNombre: 'Ponle un nombre.', plantillaNoCabe: 'No cabe en este navegador. Borra alguna plantilla tuya o quita imágenes.',
    guardada: 'Listo: {{n}} en el comité.', revisa: 'Hay algo que revisar:',
    errorTipo: 'Elige cámara, personajes o las dos cosas.', errorNombre: 'Falta el nombre.', errorRepetido: 'Ese nombre ya está en la lista.', errorEscanos: 'Los votos van de 1 a 1000.', errorUsos: 'Los usos van de 0 a 99.', errorRecurso: 'Un recurso es un número entero.', errorSinGrupos: 'Añade al menos un grupo.', errorSinPersonajes: 'Añade al menos un personaje.', errorVotos: 'Escribe cuántos votos hacen falta.', errorMinutos: 'Pon entre 0 y 120 minutos.'
  },
  en: {
    titulo: 'Your chamber', tituloCrisis: 'Your crisis', ayuda: 'Everything is saved at once. Ctrl+Z undoes it.',
    secciones: 'Parts of the editor', general: 'General', grupos: 'Groups', personajes: 'Characters', mayorias: 'Majorities', fases: 'Phases', estados: 'Statuses and resources',
    pestanas: 'What the committee will have', conCamara: 'Chamber', conCamaraAyuda: 'Seats, voting and coalitions', conPersonajes: 'Characters', conPersonajesAyuda: 'Powers, statuses and resources',
    disposicion: 'How they sit', hemiciclo: 'Hemicycle', enfrentada: 'Facing benches', circulo: 'Round table', aula: 'In rows', enfrentadaAyuda: 'The bloc of the first group sits opposite everyone else.',
    voto: 'The vote', favor: 'A vote in favour is called', contra: 'A vote against is called', favorEj: 'In favour, Aye, Sim…', contraEj: 'Against, No, Não…', abstencion: 'Abstaining is allowed', desempate: 'Who breaks a tie', desempateEj: 'The Speaker',
    partida: 'The opening situation', inicio: 'Date or era', inicioEj: '16 October 1962, Year 3019…', apertura: 'What has happened', aperturaEj: 'Everyone in the room reads it under “Characters”.',
    anadirGrupo: 'Add group', anadirPersonaje: 'Add character', pegar: 'Paste a list', ordenar: 'Sort by seats',
    pegarAyuda: 'One group per line. Copy the columns of a spreadsheet or separate them with semicolons.', pegarAyudaPersonajes: 'One character per line: name, role and side, separated with semicolons or copied from a spreadsheet.',
    pegarEj: 'Liberal Party; PL; 99; Opposition\nWorkers’ Party; PT; 67; Government', pegarEjPersonajes: 'Eleanor of Aquitaine; Queen; Court\nThe messenger; Spy; Rebels', pegarAnadir: 'Add to the list', pegarNada: 'No line could be read.',
    nombre: 'Name', siglas: 'Initials', escanos: 'Seats', votos: 'Votes', bloque: 'Bloc', bando: 'Side', cargo: 'Role', color: 'Colour', observa: 'Observes, no vote',
    de: '{{campo}} of {{nombre}}', sinNombre: 'row {{n}}', subir: 'Move up', bajar: 'Move down', quitar: 'Remove', detalles: 'Role and powers',
    total_grupos: '{{total}} seats in {{n}} groups', total_personajes: 'Characters: {{n}}', quitados: 'Leaving the committee when you save: {{lista}}.', volver: 'Bring them back',
    poderes: 'Powers', poder: 'Power {{n}}', poderEj: 'May read a private message of another character', usos: 'Uses', usosAyuda: 'Without a number of uses, it can always be used.', anadirPoder: 'Add power', recursosDe: 'Resources', sinRecursos: 'Create resources (gold, troops, influence…) under “Statuses and resources”.',
    mayoriasAyuda: 'The first one is used at the start. Those that are a share of the total follow the seats.', anadirMayoria: 'Add majority', clase: 'Rule', minimo: 'Votes in favour needed', minimoOpcional: 'Minimum (optional)',
    clase_mas_si_que_no: 'More ayes than noes', clase_mitad: 'Half plus one of the total', clase_tres_quintos: 'Three fifths of the total', clase_dos_tercios: 'Two thirds of the total', clase_tres_cuartos: 'Three quarters of the total', clase_dos_tercios_emitidos: 'Two thirds of the votes cast', clase_unanimidad_bloques: 'Unanimity', clase_fija: 'A fixed number',
    nombre_mas_si_que_no: 'Simple', nombre_mitad: 'Absolute', nombre_tres_quintos: 'Three fifths', nombre_dos_tercios: 'Two thirds', nombre_tres_cuartos: 'Three quarters', nombre_dos_tercios_emitidos: 'Two thirds of the votes', nombre_unanimidad_bloques: 'Unanimity', nombre_fija: 'Majority',
    votosNecesarios: '{{n}} votes', sinMayorias: 'Without majorities of its own, it votes by simple majority of those present.',
    fasesAyuda: 'The moments of the session, in order. Each puts its time on the clock; without minutes there is no limit.', anadirFase: 'Add phase', minutos: 'Minutes', nota: 'Note', faseEj: 'Leaders’ speeches', notaEj: 'No reply', sinFases: 'No phases yet.',
    estadosAyuda: 'What can happen to a character. “In play” always exists.', anadirEstado: 'Add status', estadoEj: 'Wounded, exiled, enchanted…', vota: 'Still votes', sinEstados: 'Every character is always in play.',
    recursosAyuda: 'Counters the chairs raise and lower during the session. The whole room sees them.', anadirRecurso: 'Add resource', recursoEj: 'Gold, troops, influence…', sinRecursosAun: 'No resources yet.',
    detenido: 'Arrested', fuera: 'Out of play',
    guardar: 'Save', cancelar: 'Cancel', cerrar: 'Close', quitarCamara: 'Remove the rules', quitarTitulo: 'Remove the rules of this chamber?', quitarMensaje: 'The delegations stay. Its own tabs, majorities and phases go. You can undo it with Ctrl+Z.', quitarSi: 'Remove',
    descartarTitulo: 'Close without saving?', descartarMensaje: 'You will lose what you changed in this editor.', descartarSi: 'Close without saving', descartarNo: 'Keep editing',
    plantilla: 'Save as template', plantillaNombre: 'Template name', plantillaGuardar: 'Save template', plantillaLista: 'Template saved in this browser. Find it in Setup, under “Mine”.', plantillaRepetida: 'You already have one with that name: it will be replaced.', plantillaSinNombre: 'Give it a name.', plantillaNoCabe: 'It does not fit in this browser. Delete one of your templates or remove images.',
    guardada: 'Done: {{n}} in the committee.', revisa: 'Something needs a look:',
    errorTipo: 'Choose chamber, characters or both.', errorNombre: 'The name is missing.', errorRepetido: 'That name is already on the list.', errorEscanos: 'Votes go from 1 to 1000.', errorUsos: 'Uses go from 0 to 99.', errorRecurso: 'A resource is a whole number.', errorSinGrupos: 'Add at least one group.', errorSinPersonajes: 'Add at least one character.', errorVotos: 'Write how many votes are needed.', errorMinutos: 'Enter between 0 and 120 minutes.'
  }
};

export const textosEditor = idioma => {
  const textos = TEXTOS[String(idioma).startsWith('en') ? 'en' : 'es'];
  return (clave, datos = {}) => (textos[clave] ?? clave).replace(/\{\{(\w+)\}\}/g, (_, dato) => datos[dato] ?? '');
};
