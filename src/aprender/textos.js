// Los textos de /aprender, aparte de src/languages: solo se descargan al abrir la página.
//
// Una sección lleva, en este orden y si los tiene: texto, pasos (numerados), lista, tabla, ejemplo, nota y enlaces.
// Las reglas de un MUN cambian de una conferencia a otra, y las fuentes no coinciden en quién puede interrumpir ni en
// qué mayorías hacen falta: aquí se cuenta lo más común y se dice que es lo más común.
//   Puntos y mociones: https://mun.fss.muni.cz/media/3805555/points-and-motions.pdf
//                      https://www.kennesaw.edu/conferences/high-school-model-united-nations-conference/docs/rules-of-procedure-2017.pdf
//                      https://munbu.bilkent.edu.tr/wp-content/uploads/2026/01/MUNBU26_ROP.pdf
//   Resoluciones:      https://www.valdosta.edu/academics/mun/documents/nmun-resolution-writting-handout.pdf
//                      https://education.cfr.org/learn/node/979/write-a-un-resolution
//   Debate académico:  https://cultura.uc3m.es/wp-content/uploads/2026/03/REGLAMENTO-XVI-TORNEO-NACIONAL-UC3M.docx.pdf
export const TEXTOS = {
  es: {
    titulo: 'Aprende MUN/Debate',
    tituloPagina: 'OpenMUN - Aprende MUN y debate: sesión, mociones, resoluciones y argumentos',
    descripcion: 'Guía para empezar en Modelos de Naciones Unidas y en debate de competición: cómo va una sesión, puntos y mociones, resoluciones, argumentos, refutación, glosario y un cuestionario. Sin cuenta.',
    entrada: 'Lo que necesitas para tu primera sesión o tu primer torneo, con ejemplos y un cuestionario para comprobarlo.',
    temas: 'Qué quieres aprender', indice: 'En esta página',
    cuestionario: 'Comprueba lo que sabes', cuestionarioTexto: 'Son situaciones que te puedes encontrar en una sala. Elige qué harías.', pregunta: 'Pregunta {n} de {total}', bien: 'Correcto.', mal: 'No es esa.', siguiente: 'Siguiente', verResultado: 'Ver resultado', resultado: 'Has acertado {n} de {total}.', repetir: 'Repetir',
    glosario: 'Glosario', buscar: 'Buscar una palabra', sinPalabras: 'No hay ninguna palabra así.', correcta: 'Respuesta correcta',
    pistas: {
      mun: {
        nombre: 'MUN',
        secciones: [
          { id: 'que-es', titulo: 'Qué es un MUN', texto: ['Un Modelo de Naciones Unidas es una simulación: cada persona representa a un país (o a un personaje) en un comité y negocia un texto con las demás. Defiendes la postura de tu delegación, aunque no sea la tuya.'],
            lista: ['La delegación habla, negocia y vota en nombre de su país.', 'La Mesa dirige: da la palabra, lleva el reloj y las votaciones.', 'La Secretaría y el Staff organizan la conferencia y pasan los mensajes.'],
            nota: 'Cada conferencia tiene su reglamento. Aquí tienes lo más común; antes de ir, lee el tuyo.' },
          { id: 'sesion', titulo: 'Una sesión, de principio a fin', pasos: ['Se pasa lista. Responde «presente»; en muchas conferencias, si dices «presente y votando» no podrás abstenerte en la votación final.', 'Se fija la agenda, es decir, qué tema va primero.', 'Se abre la lista de oradores y cada delegación explica su postura, normalmente en uno o dos minutos.', 'Se piden caucus: moderados para discutir un punto concreto, inmoderados para levantarse y redactar.', 'Los bloques presentan sus proyectos de resolución y se debaten las enmiendas.', 'Se cierra el debate y se vota.'] },
          { id: 'mociones', titulo: 'Puntos y mociones', texto: ['Un punto es una duda o una queja tuya. Una moción propone que el comité haga algo, y por eso se vota.'],
            tabla: { columnas: ['Nombre', 'Para qué sirve', 'Qué se dice', 'Lo habitual'], filas: [
              ['Punto de privilegio personal', 'Algo te impide seguir la sesión: no oyes, hace calor.', '«Punto de privilegio personal: no se oye a la delegación.»', 'Puede interrumpir si no se oye.'],
              ['Punto de orden', 'La Mesa o una delegación se ha saltado el reglamento.', '«Punto de orden: esa delegación ya había hablado.»', 'Decide la Mesa en el momento.'],
              ['Duda parlamentaria', 'No sabes cómo funciona algo del procedimiento.', '«Duda parlamentaria: ¿se puede enmendar ya?»', 'Entre discursos.'],
              ['Punto de información', 'Quieres preguntar a quien acaba de hablar.', '«¿Cómo piensa financiarlo su delegación?»', 'Solo si acepta preguntas.'],
              ['Caucus moderado', 'Discutir un punto concreto con turnos cortos.', '«Moción para un caucus moderado de 10 minutos, 45 segundos por orador, sobre la financiación.»', 'Mayoría simple.'],
              ['Caucus inmoderado', 'Levantarse a negociar y redactar.', '«Moción para un caucus inmoderado de 15 minutos.»', 'Mayoría simple.'],
              ['Cerrar el debate', 'Pasar a votar lo que hay sobre la mesa.', '«Moción para cerrar el debate.»', 'A menudo, dos tercios.'],
              ['Suspender la sesión', 'Parar hasta la siguiente sesión.', '«Moción para suspender la sesión.»', 'Mayoría simple.']
            ] } },
          { id: 'discurso', titulo: 'Tu primer discurso', texto: ['Con un minuto tienes sitio para tres ideas. Escríbelas, dilas en voz alta con un reloj y recorta lo que sobre.'],
            pasos: ['Engancha con un dato o un hecho del tema.', 'Di qué defiende tu país y qué ha hecho ya.', 'Propón algo concreto e invita a trabajarlo contigo.'],
            ejemplo: { titulo: 'Un discurso de 45 segundos', lineas: ['Gracias, Presidencia.', 'Una sequía no entiende de fronteras, y ríos como el Duero, el Tajo y el Guadiana tampoco.', 'España los comparte con Portugal y los gestiona con un convenio desde 1998: sabemos que compartir datos funciona.', 'Proponemos un registro común de caudales, abierto a todos los Estados ribereños.', 'Invitamos a las delegaciones interesadas a redactarlo en el próximo caucus. Gracias.'] },
            nota: 'En muchas conferencias se habla en tercera persona («la delegación de España propone…»). Si te sobra tiempo, puedes cederlo a otra delegación, a preguntas o a la Mesa.' },
          { id: 'postura', titulo: 'El documento de posición', texto: ['Es una página, más o menos, que se entrega antes de la conferencia. Le sirve a la Mesa para saber que te has preparado, y a ti para no improvisar.'],
            pasos: ['El tema: qué pasa y qué ha hecho ya la ONU.', 'Tu país: qué ha votado, qué ha firmado y qué le conviene.', 'Tus propuestas: dos o tres medidas que tu país apoyaría de verdad.'],
            lista: ['Busca primero en la web del ministerio de Exteriores de tu país y en las actas de la ONU.', 'Apunta la fuente de cada dato: alguien te la pedirá.', 'Mira también qué quieren tus aliados y qué línea no cruzará tu país.'] },
          { id: 'resolucion', titulo: 'Escribir una resolución', texto: ['Es una sola frase muy larga. Primero, el preámbulo explica por qué se actúa; después, las cláusulas operativas dicen qué se hace.'],
            ejemplo: { titulo: 'Un proyecto corto', lineas: ['La Asamblea General,', '*Recordando* el derecho humano al agua potable,', '*Preocupada* por la falta de datos compartidos entre Estados ribereños,', '1. *Pide* a los Estados Miembros que publiquen cada mes el caudal de sus ríos compartidos;', '2. *Recomienda* crear un fondo para que los Estados con menos recursos puedan medirlo;', '3. *Decide* seguir ocupándose de la cuestión.'] },
            lista: ['El preámbulo no lleva números y cada cláusula acaba en coma.', 'Las operativas van numeradas, empiezan por un verbo y acaban en punto y coma; la última, en punto.', 'Una enmienda añade, cambia o quita algo de una cláusula operativa.', 'Cuántas firmas hacen falta lo dice cada reglamento. Firmar suele significar que quieres debatirlo, no que lo apoyes.'] },
          { id: 'votar', titulo: 'Negociar y votar', lista: ['Busca bloques por intereses, no solo por continentes. Pregunta qué necesita la otra delegación para firmar.', 'En una mayoría simple ganan los síes si son más que los noes. Las abstenciones no suman a ningún lado.', 'En el Consejo de Seguridad hacen falta 9 votos de 15, y que ninguno de los cinco miembros permanentes vote en contra de un asunto de fondo.', 'Pide que se vote por partes si te gusta casi todo el texto y una cláusula no.'] },
          { id: 'especiales', titulo: 'Parlamentos y crisis', texto: ['No todos los comités son de la ONU. En un parlamento representas a un grupo y tu voto vale sus escaños: mandan los pactos. En una crisis eres un personaje con un cargo y unos poderes, y la situación cambia mientras hablas.'],
            lista: ['En una crisis se actúa con directivas: órdenes cortas que dicen quién hace qué, cuándo y con qué medios.', 'Usa los mensajes privados para pactar, y guarda tus poderes para cuando cambien algo.', 'En un parlamento, suma escaños antes de hablar: sabrás a quién tienes que convencer.'],
            nota: 'La Mesa puede montar su propia cámara o crisis en «Comienzo», sin plantilla: grupos, mayorías, personajes, poderes y recursos.' },
          { id: 'mesa', titulo: 'Si te toca la Mesa', lista: ['Pasa lista, di cuántas delegaciones hay y qué mayorías salen.', 'Pide mociones con frecuencia y vota primero la que más interrumpe.', 'Reparte la palabra: mira quién lleva rato sin hablar.', 'Corrige el procedimiento con amabilidad. Casi nadie se lo sabe el primer día.'], enlaces: [['Abrir la consola de la Mesa', '/']] }
        ],
        preguntas: [
          ['Estás en la última fila y no oyes a la delegación que habla. ¿Qué haces?', ['Punto de privilegio personal', 'Punto de orden', 'Moción para un caucus inmoderado'], 0, 'El privilegio personal es para lo que te impide seguir la sesión, y es de los pocos que suelen poder interrumpir.'],
          ['Tu bloque necesita levantarse y escribir juntas las cláusulas. ¿Qué pides?', ['Un caucus moderado', 'Un caucus inmoderado', 'Cerrar el debate'], 1, 'En el inmoderado no hay turnos ni reloj por orador: es para negociar y redactar.'],
          ['«Preocupada por la falta de datos compartidos,» ¿Dónde va esa frase?', ['En el preámbulo', 'En las cláusulas operativas', 'En una enmienda'], 0, 'Explica por qué se actúa, no manda hacer nada y acaba en coma: es preámbulo.'],
          ['Hay 20 votos a favor, 15 en contra y 10 abstenciones, con mayoría simple. ¿Qué pasa?', ['No se aprueba: faltan 23', 'Se aprueba', 'Hay que repetir la votación'], 1, 'En la mayoría simple cuentan los síes frente a los noes. Las abstenciones no suman a ninguno.'],
          ['En el Consejo de Seguridad hay 13 síes, 1 abstención y el no de Francia, en un asunto de fondo. ¿Qué pasa?', ['Se aprueba: pasa de 9', 'No se aprueba', 'Decide la presidencia'], 1, 'Francia es miembro permanente: su voto en contra es un veto. Su abstención no lo habría sido.'],
          ['No sabes si ya se pueden presentar enmiendas. ¿Qué usas?', ['Duda parlamentaria', 'Punto de información', 'Punto de orden'], 0, 'Preguntas a la Mesa por el procedimiento. El punto de información es para preguntar a quien ha hablado.'],
          ['Tu país vota siempre en contra de lo que tú piensas. ¿Qué defiendes?', ['Lo que piensas tú', 'La postura de tu país', 'Lo que diga la mayoría'], 1, 'Representas a tu delegación. Defender bien algo que no compartes es parte de lo que se aprende.']
        ],
        glosario: [
          ['Agenda', 'Los temas del comité y el orden en que se tratan.'], ['Backroom', 'El equipo que lleva una crisis por detrás: recibe las directivas y decide qué ocurre.'], ['Bloque', 'Delegaciones que trabajan juntas en un mismo texto.'], ['Caucus inmoderado', 'Tiempo sin turnos para negociar y escribir.'], ['Caucus moderado', 'Debate con turnos cortos sobre un punto concreto.'],
          ['Ceder el tiempo', 'Dar los segundos que te sobran a otra delegación, a preguntas o a la Mesa.'], ['Cláusula operativa', 'Parte numerada de la resolución que dice qué se hace.'], ['Cláusula preambulatoria', 'Parte de la resolución que explica por qué se actúa.'], ['Directiva', 'Orden que da un personaje o un comité en una crisis.'], ['Enmienda', 'Cambio que se propone en un proyecto de resolución.'],
          ['Lista de oradores', 'La cola para hablar del tema en general. En inglés, GSL.'], ['Observador', 'Delegación que habla pero no vota los asuntos de fondo.'], ['Presente y votando', 'Forma de responder a la lista con la que, en muchas conferencias, renuncias a abstenerte.'], ['Quórum', 'Cuántas delegaciones tienen que estar para empezar o para votar.'], ['Veto', 'El voto en contra de un miembro permanente del Consejo de Seguridad, que tumba un asunto de fondo.']
        ]
      },
      debate: {
        nombre: 'Debate',
        secciones: [
          { id: 'competicion', titulo: 'Qué es el debate de competición', texto: ['Dos o más equipos defienden lados contrarios de una moción, por turnos y con el tiempo contado. El lado suele tocar por sorteo, y un jurado decide quién ha convencido más.', 'Aquí no se negocia ni se busca un texto común: esa es la gran diferencia con un MUN.'] },
          { id: 'formatos', titulo: 'Los tres formatos de openMUN', tabla: { columnas: ['Formato', 'Equipos', 'Discursos', 'Preparación'], filas: [
              ['Académico', 'Dos: a favor y en contra.', 'Introducción, examen cruzado, dos refutaciones, refutación cruzada y conclusión.', 'El tema se sabe antes del torneo y se investiga.'],
              ['British Parliamentary', 'Cuatro parejas, dos por lado. Compites también con la pareja de tu mismo lado.', 'Ocho de 7 minutos, con puntos entre el minuto 1 y el 6.', '15 minutos desde que se lee la moción.'],
              ['World Schools', 'Dos, con tres personas que hablan.', 'Seis de 8 minutos y dos réplicas de 4.', 'Unas mociones se preparan en casa y otras en una hora.']
            ] }, nota: 'Los tiempos cambian de un torneo a otro. En Academic/BP puedes ajustarlos o escribir tu propio formato.', enlaces: [['Abrir Academic/BP', '/debates']] },
          { id: 'argumento', titulo: 'Construye un argumento', pasos: ['Afirma algo en una frase.', 'Explica por qué pasa, paso a paso, sin dar nada por supuesto.', 'Pon un ejemplo real que lo demuestre.', 'Di por qué importa y a quién afecta.'],
            ejemplo: { titulo: 'Esta casa haría gratuito el transporte público', lineas: ['*Afirmación.* El transporte gratuito ayuda más a quien menos tiene.', '*Por qué.* Un billete cuesta lo mismo para todo el mundo, así que pesa más en un sueldo bajo. Además, quien no puede pagar un coche depende del autobús para llegar al trabajo.', '*Ejemplo.* Luxemburgo lo hizo gratuito en todo el país en 2020.', '*Por qué importa.* Elegir trabajo o instituto deja de depender de lo que cueste llegar.'] } },
          { id: 'refutar', titulo: 'Responde a otro argumento', pasos: ['Repite su argumento en una frase, sin caricaturizarlo.', 'Di qué falla: no es verdad, no pasa casi nunca o no importa tanto.', 'Si es cierto, explica por qué el tuyo pesa más.'],
            ejemplo: { titulo: 'La respuesta', lineas: ['«Dicen que ayuda a quien menos tiene.', 'Pero en los pueblos sin autobús no cambia nada, y allí vive mucha de esa gente.', 'Con el mismo dinero, más líneas llegan a más personas que un billete a cero euros.»'] } },
          { id: 'puntos', titulo: 'Puntos de información e interpelaciones', lista: ['Son una pregunta o una objeción de 15 segundos como máximo.', 'Pide la palabra con un gesto; quien habla decide si la acepta.', 'Acepta uno o dos por discurso y contéstalos en el momento.', 'Haz preguntas que te sirvan después: lo que te respondan lo puedes usar en tu discurso.'] },
          { id: 'examen', titulo: 'El examen cruzado', texto: ['En el formato académico, después de cada introducción el otro equipo tiene dos minutos para preguntar a quien la ha hecho.'],
            lista: ['Pregunta en corto y de una en una.', 'Lleva preparado a dónde quieres llegar: tres preguntas que juntas demuestren algo.', 'Si respondes tú, contesta a lo que te preguntan y no regales terreno.'] },
          { id: 'jurado', titulo: 'Lo que mira el jurado', lista: ['Qué argumentos quedan en pie al final, más que cuántos has dado.', 'Si has contestado a lo mejor del otro lado.', 'Que se te entienda. Tu opinión real sobre la moción no cuenta.'] },
          { id: 'practicar', titulo: 'Practica, también a solas', pasos: ['Pide una moción en Academic/BP y sortea el lado con una moneda.', 'Prepárala antes de abrir internet: dos argumentos y la mejor respuesta que te darán.', 'Da el discurso con el reloj, grábate y escúchalo.', 'Da después el discurso del lado contrario.'], enlaces: [['Practicar con el reloj', '/debates']] }
        ],
        preguntas: [
          ['Te toca defender algo con lo que no estás de acuerdo. ¿Qué haces?', ['Lo defiendes lo mejor que puedas', 'Pides cambiar de lado', 'Dices al jurado que no estás de acuerdo'], 0, 'El lado se sortea y el jurado no puntúa tu opinión. Sirve para entender la otra parte.'],
          ['«El turismo es malo porque es malo para la gente.» ¿Qué le falta al argumento?', ['Un ejemplo', 'El porqué', 'Un tono más firme'], 1, 'Repite la afirmación con otras palabras. Falta explicar cómo se llega de una cosa a la otra; el ejemplo viene después.'],
          ['En British Parliamentary, ¿a los 20 segundos de un discurso se puede ofrecer un punto?', ['Sí, siempre', 'No: el primer minuto está protegido', 'Solo si lo permite el jurado'], 1, 'Los puntos se admiten entre el minuto 1 y el 6. El primero y el último están protegidos.'],
          ['El otro equipo da un dato cierto que te perjudica. ¿Qué respondes?', ['Que es mentira', 'Nada: esperas que no lo noten', 'Que es cierto, y por qué lo tuyo pesa más'], 2, 'Negar algo cierto te quita credibilidad, y callarlo lo deja en pie. Compara la importancia de las dos cosas.'],
          ['Estás en cámara baja y la cámara alta de tu lado ya ha dado tu mejor argumento. ¿Qué haces?', ['Lo repites mejor', 'Traes algo nuevo o un análisis más profundo', 'La contradices para distinguirte'], 1, 'Se llama extensión: aportas algo que faltaba sin contradecir a tu propio lado.'],
          ['Te quedan 40 segundos del último discurso y se te ocurre un argumento nuevo. ¿Lo das?', ['Sí, cuantos más mejor', 'No: comparas lo que ya se ha dicho'], 1, 'El otro equipo ya no puede contestarlo, así que el jurado no lo tendrá en cuenta. Usa ese tiempo para comparar.']
        ],
        glosario: [
          ['Cámara alta y cámara baja', 'En British Parliamentary, la primera y la segunda pareja de cada lado.'], ['Carga de la prueba', 'Lo que un equipo tiene que demostrar para ganar.'], ['Caso', 'El conjunto de argumentos de un equipo.'], ['Conclusión', 'Último discurso del debate académico: compara los dos lados, sin argumentos nuevos.'], ['Examen cruzado', 'Turno de preguntas a quien acaba de hacer la introducción.'],
          ['Extensión', 'Lo nuevo que aporta la cámara baja.'], ['Interpelación', 'En debate académico, la pregunta que se hace durante una refutación.'], ['Látigo', 'Quien cierra el debate por su lado en British Parliamentary.'], ['Línea argumental', 'Cada uno de los grandes argumentos de un equipo.'], ['Moción', 'Lo que se debate: «Esta casa…». En un MUN es otra cosa: una propuesta de procedimiento.'],
          ['Punto de choque', 'Cada desacuerdo de fondo entre los dos lados.'], ['Punto de información', 'Pregunta u objeción breve durante el discurso de otro equipo.'], ['Refutación', 'Responder a un argumento del otro lado.'], ['Réplica', 'Discurso corto de cierre en World Schools.'], ['Tiempo protegido', 'La parte del discurso en la que no se admiten puntos.']
        ]
      }
    }
  },
  en: {
    titulo: 'Learn MUN/Debate',
    tituloPagina: 'OpenMUN - Learn MUN and debate: sessions, motions, resolutions and arguments',
    descripcion: 'A guide to start in Model United Nations and competitive debate: how a session goes, points and motions, resolutions, arguments, rebuttal, a glossary and a quiz. No account.',
    entrada: 'What you need for your first session or your first tournament, with examples and a quiz to check it.',
    temas: 'What you want to learn', indice: 'On this page',
    cuestionario: 'Check what you know', cuestionarioTexto: 'These are situations you may find in a room. Choose what you would do.', pregunta: 'Question {n} of {total}', bien: 'Correct.', mal: 'Not that one.', siguiente: 'Next', verResultado: 'See the result', resultado: 'You got {n} out of {total}.', repetir: 'Try again',
    glosario: 'Glossary', buscar: 'Search for a word', sinPalabras: 'There is no such word.', correcta: 'Right answer',
    pistas: {
      mun: {
        nombre: 'MUN',
        secciones: [
          { id: 'que-es', titulo: 'What a MUN is', texto: ['A Model United Nations is a simulation: each person represents a country (or a character) in a committee and negotiates a text with the others. You defend the position of your delegation, even when it is not yours.'],
            lista: ['A delegation speaks, negotiates and votes for its country.', 'The chairs run the room: they give the floor and keep the clock and the votes.', 'The Secretariat and the staff organise the conference and carry the messages.'],
            nota: 'Every conference has its own rules. Here is what is most common; read yours before you go.' },
          { id: 'sesion', titulo: 'A session from start to finish', pasos: ['Roll call. Answer “present”; in many conferences, if you say “present and voting” you cannot abstain in the final vote.', 'The agenda is set: which topic goes first.', 'The speakers list opens and each delegation explains its position, usually in one or two minutes.', 'Caucuses are asked for: moderated ones to discuss one point, unmoderated ones to stand up and write.', 'The blocs introduce their draft resolutions and amendments are debated.', 'Debate closes and the committee votes.'] },
          { id: 'mociones', titulo: 'Points and motions', texto: ['A point is a doubt or a complaint of yours. A motion proposes that the committee do something, so it is voted on.'],
            tabla: { columnas: ['Name', 'What it is for', 'What you say', 'Usually'], filas: [
              ['Point of personal privilege', 'Something keeps you from following the session: you cannot hear, it is too hot.', '“Point of personal privilege: the delegate cannot be heard.”', 'May interrupt if you cannot hear.'],
              ['Point of order', 'The chairs or a delegation have broken the rules.', '“Point of order: that delegation had already spoken.”', 'The chairs decide on the spot.'],
              ['Parliamentary inquiry', 'You do not know how some procedure works.', '“Parliamentary inquiry: can we amend yet?”', 'Between speeches.'],
              ['Point of information', 'You want to question whoever has just spoken.', '“How does your delegation plan to pay for it?”', 'Only if they take questions.'],
              ['Moderated caucus', 'Discuss one point with short turns.', '“Motion for a 10-minute moderated caucus, 45 seconds per speaker, on funding.”', 'Simple majority.'],
              ['Unmoderated caucus', 'Stand up to negotiate and write.', '“Motion for a 15-minute unmoderated caucus.”', 'Simple majority.'],
              ['Close debate', 'Vote on what is on the table.', '“Motion to close debate.”', 'Often two thirds.'],
              ['Suspend the meeting', 'Stop until the next session.', '“Motion to suspend the meeting.”', 'Simple majority.']
            ] } },
          { id: 'discurso', titulo: 'Your first speech', texto: ['One minute has room for three ideas. Write them down, say them out loud with a clock and cut what is left over.'],
            pasos: ['Open with a figure or a fact about the topic.', 'Say what your country stands for and what it has already done.', 'Propose something concrete and invite others to work on it.'],
            ejemplo: { titulo: 'A 45-second speech', lineas: ['Thank you, Chair.', 'A drought knows no borders, and neither do rivers like the Douro, the Tagus and the Guadiana.', 'Spain shares them with Portugal and has managed them under a convention since 1998: we know that sharing data works.', 'We propose a common register of river flows, open to every riparian State.', 'We invite interested delegations to draft it in the next caucus. Thank you.'] },
            nota: 'Many conferences expect the third person (“the delegation of Spain proposes…”). If you have time left, you can yield it to another delegation, to questions or to the chair.' },
          { id: 'postura', titulo: 'The position paper', texto: ['About one page, handed in before the conference. It tells the chairs that you have prepared, and saves you from improvising.'],
            pasos: ['The topic: what is happening and what the UN has already done.', 'Your country: what it has voted for, what it has signed and what suits it.', 'Your proposals: two or three measures your country would really support.'],
            lista: ['Look first at your country’s foreign ministry and at UN records.', 'Write down the source of every figure: someone will ask for it.', 'Check what your allies want too, and which line your country will not cross.'] },
          { id: 'resolucion', titulo: 'Writing a resolution', texto: ['It is one very long sentence. First, the preamble explains why the committee acts; then the operative clauses say what is done.'],
            ejemplo: { titulo: 'A short draft', lineas: ['The General Assembly,', '*Recalling* the human right to safe drinking water,', '*Concerned* by the lack of data shared between riparian States,', '1. *Requests* Member States to publish the flow of their shared rivers every month;', '2. *Recommends* creating a fund so that States with fewer resources can measure it;', '3. *Decides* to remain seized of the matter.'] },
            lista: ['The preamble has no numbers and each clause ends in a comma.', 'Operative clauses are numbered, start with a verb and end in a semicolon; the last one, in a full stop.', 'An amendment adds, changes or removes something in an operative clause.', 'Each set of rules says how many signatures you need. Signing usually means you want to debate it, not that you support it.'] },
          { id: 'votar', titulo: 'Negotiating and voting', lista: ['Look for blocs by interests, not only by continent. Ask what the other delegation needs in order to sign.', 'With a simple majority the yes side wins if it has more votes than the no side. Abstentions count for neither.', 'The Security Council needs 9 votes out of 15, and none of the five permanent members voting against on a matter of substance.', 'Ask to vote clause by clause if you like almost all of the text but one clause.'] },
          { id: 'especiales', titulo: 'Parliaments and crises', texto: ['Not every committee belongs to the UN. In a parliament you represent a group and your vote is worth its seats: deals decide. In a crisis you are a character with a post and some powers, and the situation changes while you speak.'],
            lista: ['In a crisis you act through directives: short orders that say who does what, when and with what means.', 'Use private messages to make deals, and keep your powers for when they change something.', 'In a parliament, add up seats before you speak: you will know whom you have to convince.'],
            nota: 'The chairs can build their own chamber or crisis in “Setup”, without a template: groups, majorities, characters, powers and resources.' },
          { id: 'mesa', titulo: 'If you are the chair', lista: ['Take the roll, say how many delegations there are and what the majorities are.', 'Ask for motions often and vote first on the most disruptive one.', 'Share the floor: see who has been quiet for a while.', 'Correct the procedure kindly. Hardly anyone knows it on the first day.'], enlaces: [['Open the chair’s console', '/']] }
        ],
        preguntas: [
          ['You are in the back row and cannot hear the delegation speaking. What do you do?', ['Point of personal privilege', 'Point of order', 'Motion for an unmoderated caucus'], 0, 'Personal privilege is for whatever keeps you from following the session, and one of the few that can usually interrupt.'],
          ['Your bloc needs to stand up and write its clauses together. What do you ask for?', ['A moderated caucus', 'An unmoderated caucus', 'Closing debate'], 1, 'An unmoderated caucus has no turns and no speaker clock: it is for negotiating and writing.'],
          ['“Concerned by the lack of shared data,” Where does that phrase go?', ['In the preamble', 'In the operative clauses', 'In an amendment'], 0, 'It explains why the committee acts, orders nothing and ends in a comma: it is preamble.'],
          ['There are 20 votes in favour, 15 against and 10 abstentions, with a simple majority. What happens?', ['It fails: 23 were needed', 'It passes', 'The vote is repeated'], 1, 'A simple majority compares yes with no. Abstentions count for neither.'],
          ['In the Security Council there are 13 yes votes, 1 abstention and a no from France, on a matter of substance. What happens?', ['It passes: more than 9', 'It fails', 'The president decides'], 1, 'France is a permanent member: its vote against is a veto. Its abstention would not have been.'],
          ['You do not know whether amendments can be submitted yet. What do you use?', ['Parliamentary inquiry', 'Point of information', 'Point of order'], 0, 'You ask the chairs about procedure. A point of information is for questioning whoever has spoken.'],
          ['Your country always votes against what you think. What do you defend?', ['What you think', 'Your country’s position', 'Whatever the majority says'], 1, 'You represent your delegation. Defending well something you do not share is part of what you learn.']
        ],
        glosario: [
          ['Agenda', 'The topics of the committee and the order they are taken in.'], ['Backroom', 'The team that runs a crisis from behind: it receives the directives and decides what happens.'], ['Bloc', 'Delegations working together on one text.'], ['Unmoderated caucus', 'Time without turns, to negotiate and write.'], ['Moderated caucus', 'Debate with short turns on one point.'],
          ['Yield', 'Giving the seconds you have left to another delegation, to questions or to the chair.'], ['Operative clause', 'Numbered part of the resolution that says what is done.'], ['Preambulatory clause', 'Part of the resolution that explains why the committee acts.'], ['Directive', 'An order given by a character or a committee in a crisis.'], ['Amendment', 'A change proposed to a draft resolution.'],
          ['General speakers list', 'The queue to speak about the topic in general, or GSL.'], ['Observer', 'A delegation that speaks but does not vote on substance.'], ['Present and voting', 'A way to answer the roll call that, in many conferences, gives up abstaining.'], ['Quorum', 'How many delegations must be there to start or to vote.'], ['Veto', 'The vote against of a permanent member of the Security Council, which defeats a matter of substance.']
        ]
      },
      debate: {
        nombre: 'Debate',
        secciones: [
          { id: 'competicion', titulo: 'What competitive debate is', texto: ['Two or more teams defend opposite sides of a motion, in turns and against the clock. Sides are usually drawn, and judges decide who was more convincing.', 'Nobody negotiates or looks for a common text here: that is the big difference with a MUN.'] },
          { id: 'formatos', titulo: 'The three formats in openMUN', tabla: { columnas: ['Format', 'Teams', 'Speeches', 'Preparation'], filas: [
              ['Academic', 'Two: for and against.', 'Introduction, cross-examination, two rebuttals, crossed rebuttal and conclusion.', 'The topic is known before the tournament and is researched.'],
              ['British Parliamentary', 'Four pairs, two on each side. You also compete with the pair on your own side.', 'Eight of 7 minutes, with points between minute 1 and minute 6.', '15 minutes from when the motion is read.'],
              ['World Schools', 'Two, with three people speaking.', 'Six of 8 minutes and two replies of 4.', 'Some motions are prepared at home and others in one hour.']
            ] }, nota: 'Times change from one tournament to another. In Academic/BP you can adjust them or write your own format.', enlaces: [['Open Academic/BP', '/debates']] },
          { id: 'argumento', titulo: 'Build an argument', pasos: ['Claim something in one sentence.', 'Explain why it happens, step by step, taking nothing for granted.', 'Give a real example that proves it.', 'Say why it matters and who it affects.'],
            ejemplo: { titulo: 'This house would make public transport free', lineas: ['*Claim.* Free transport helps most those who have least.', '*Why.* A ticket costs everyone the same, so it weighs more on a low wage. And whoever cannot pay for a car depends on the bus to get to work.', '*Example.* Luxembourg made it free in the whole country in 2020.', '*Why it matters.* Choosing a job or a school stops depending on what it costs to get there.'] } },
          { id: 'refutar', titulo: 'Answer another argument', pasos: ['Repeat their argument in one sentence, without distorting it.', 'Say what fails: it is not true, it hardly ever happens, or it matters less.', 'If it is true, explain why yours weighs more.'],
            ejemplo: { titulo: 'The answer', lineas: ['“They say it helps those who have least.', 'But in villages without a bus it changes nothing, and many of those people live there.', 'With the same money, more lines reach more people than a ticket at zero euros.”'] } },
          { id: 'puntos', titulo: 'Points of information', lista: ['They are a question or an objection of 15 seconds at most.', 'Ask for the floor with a gesture; the speaker decides whether to take it.', 'Take one or two per speech and answer them on the spot.', 'Ask questions that help you later: you can use the answer in your own speech.'] },
          { id: 'examen', titulo: 'Cross-examination', texto: ['In the academic format, after each introduction the other team has two minutes to question the person who gave it.'],
            lista: ['Ask short questions, one at a time.', 'Know where you want to get: three questions that prove something together.', 'If you are answering, answer what you are asked and give nothing away.'] },
          { id: 'jurado', titulo: 'What judges look at', lista: ['Which arguments still stand at the end, more than how many you gave.', 'Whether you answered the best of the other side.', 'Whether you can be followed. Your real opinion on the motion does not count.'] },
          { id: 'practicar', titulo: 'Practise, also on your own', pasos: ['Ask for a motion in Academic/BP and toss a coin for the side.', 'Prepare it before you open the internet: two arguments and the best answer you will get.', 'Give the speech with the clock, record it and listen to it.', 'Then give the speech for the other side.'], enlaces: [['Practise with the clock', '/debates']] }
        ],
        preguntas: [
          ['You have to defend something you disagree with. What do you do?', ['Defend it as well as you can', 'Ask to change sides', 'Tell the judges you disagree'], 0, 'Sides are drawn and judges do not mark your opinion. It helps you understand the other part.'],
          ['“Tourism is bad because it is bad for people.” What is the argument missing?', ['An example', 'The why', 'A firmer tone'], 1, 'It repeats the claim in other words. It has to explain how one thing leads to the other; the example comes later.'],
          ['In British Parliamentary, can you offer a point 20 seconds into a speech?', ['Yes, always', 'No: the first minute is protected', 'Only if the judges allow it'], 1, 'Points are allowed between minute 1 and minute 6. The first and the last are protected.'],
          ['The other team gives a true fact that hurts you. What do you answer?', ['That it is a lie', 'Nothing: you hope nobody notices', 'That it is true, and why yours weighs more'], 2, 'Denying something true costs you credibility, and silence leaves it standing. Compare how much each thing matters.'],
          ['You are in the closing half and the opening team on your side has already given your best argument. What do you do?', ['Repeat it better', 'Bring something new or a deeper analysis', 'Contradict them to stand out'], 1, 'It is called an extension: you add what was missing without contradicting your own side.'],
          ['There are 40 seconds left of the last speech and you think of a new argument. Do you give it?', ['Yes, the more the better', 'No: you compare what has been said'], 1, 'The other team can no longer answer it, so the judges will not count it. Use that time to compare.']
        ],
        glosario: [
          ['Opening and closing half', 'In British Parliamentary, the first and the second pair on each side.'], ['Burden of proof', 'What a team has to prove to win.'], ['Case', 'All the arguments of a team.'], ['Conclusion', 'Last speech of an academic debate: it compares both sides, with no new arguments.'], ['Cross-examination', 'Time to question whoever has just given the introduction.'],
          ['Extension', 'What the closing half adds.'], ['Reply', 'Short closing speech in World Schools.'], ['Whip', 'Whoever closes the debate for a side in British Parliamentary.'], ['Line of argument', 'Each of the main arguments of a team.'], ['Motion', 'What is debated: “This house…”. In a MUN it is something else: a proposal about procedure.'],
          ['Clash', 'Each real disagreement between the two sides.'], ['Point of information', 'A short question or objection during another team’s speech.'], ['Rebuttal', 'Answering an argument of the other side.'], ['Set-up', 'How a team defines the motion and what it would do.'], ['Protected time', 'The part of a speech when no points are allowed.']
        ]
      }
    }
  }
};
