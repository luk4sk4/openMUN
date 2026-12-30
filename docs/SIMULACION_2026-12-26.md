# Simulación de dos conferencias a la vez (26 de diciembre de 2026)

Dos conferencias abiertas a la vez en local, con la base de datos en memoria, sobre la rama `mejora/nueva-sesion-manual` (`fab4d6c`, encima de `feat/ambicion`). No se tocó ni pruebas ni producción.

- **Madrid**: Consejo de Seguridad, 16 delegaciones pegadas a mano, con faltas y un país repetido a propósito.
- **Sevilla**: Asamblea General, 50 delegaciones de la plantilla.
- **Personas**: 2 organizaciones, 3 Mesas (dos en la misma sala de Sevilla) y 6 móviles de delegación, uno con el navegador en inglés. Los votos de las demás delegaciones los apuntó la Mesa.
- **Duración**: unos 20 minutos con relojes reales. Las intervenciones fueron cortas, de segundos; un caucus de 5 minutos se agotó entero.

Cada fallo lleva entre paréntesis dónde estaba la causa, si se localizó en el código.

**Estado: corregidos los 38**, y también los 87 que salieron al repetirla (ver «Segunda y tercera vuelta»). Las líneas de código citadas son las de antes de corregir. Todo está en la rama `mejora/nueva-sesion-manual`, sin fusionar ni publicar.

## Graves: cambian un resultado o echan a alguien

1. **La primera votación de un comité nuevo pasa sola a «Procedimental».** La pantalla muestra «Sustantiva» y «Veto P5: ON»; al pulsar «Abrir votación» cambia, y dejan de valer el veto y las abstenciones. Pasó en las dos conferencias. En Madrid, el veto de EEUU no habría contado: 11–1, aprobada. (El navegador arranca en `substantive`, `src/context/SessionContext.jsx:91`; el servidor, en `procedural`, `backend/luax/src/shared/debate.mjs:153` y `:159`.)
2. **Una enmienda aprobada se queda «Pendiente» y no cambia el texto.** Pasó con 44–0 y la votación cerrada. El botón que la aplica solo está en la ventana «Veredicto», que se abre sola tras el roll call pero no al cerrar una votación normal. (`src/components/widgets/MiniVotacion.jsx:911`)
3. **Se aceptan países repetidos sin avisar.** «Francia» dos veces son dos votos, dos en el quórum y dos turnos, y su tiempo hablado se suma dos veces. Solo avisa la pantalla de Puntuación. (`src/components/widgets/ImportarPaises.jsx:1003`: «reemplazar» no compara nada, y «añadir» compara con la lista ya cargada pero no dentro de lo pegado.)
4. **Buscar un país que ya está en la lista y pulsar Enter lo quita**, aunque esté hablando. España perdió la palabra así. (`src/components/widgets/AnadirPaises.jsx:80`)
5. **Hay plantillas con veto donde no existe**: Asamblea General, DISEC y G20 (5 países), OTAN (3) y AIIB (1). En una votación sustantiva, uno de ellos la tumba. (`src/plantillas/comites/*.json`)
6. **Si la conferencia tiene PIN de acceso y el delegado no lo pone, lee «Campo de texto inválido»** en lugar de que le falta el PIN. (`backend/luax/src/routes/index.js:131`)
7. **La dirección `openmun.app/conf/<id>` que se enseña al crear una conferencia lleva a la portada.** Esa ruta no existe. (`src/components/views/CreateConferenceView.jsx:269` y `:568`; `src/App.jsx:119`)
8. **El acta oficial en PDF siempre dice «Comité General».** También en el nombre del archivo. (`src/components/widgets/HistoricoDelegaciones.jsx:486` lee `comiteConfig`, que el contexto ya no ofrece; el dato es `nombreComite`.)

## Medios: confunden a la Mesa o a las delegaciones

9. **Al finalizar un caucus o un tour de table se quedan su lista y su título.** Una delegación que entra después lee «En la lista: 13 delegaciones antes que tú» en un caucus que ya no existe. (`setCaucusActivo`, `backend/luax/src/shared/debate.mjs:1041`, no vacía `oradoresCaucus`.)
10. **Todas las notas dicen «Aprobada por staff y entregada»** aunque la revisión esté apagada, y además sale como aviso a quien la envía. (`backend/luax/src/realtime/handlers/committee.js:14` convierte «entregada» en «aprobada».)
11. **El número de Mensajería cuenta todas las notas, también las enviadas, y no baja al leerlas.** (`src/components/views/DelegateView.jsx:456`)
12. **Pasar a la siguiente delegación sin arrancar el reloj cuenta como un discurso de 0 segundos.** (`pasarSiguienteOrador`, `debate.mjs:802`)
13. **Una moción que la Mesa acepta para la pizarra le llega a la delegación como «Aceptada»**, y sigue así aunque luego se repruebe.
14. **Las mociones pendientes no se ven en la «Pizarra de Mociones»**, que dice que está vacía. Hay que ir a menú → Solicitudes.
15. **El reloj de la lista general no se ve desde otras pestañas.** Francia se pasó 29 segundos mientras la Mesa estaba en «Debate».
16. **Se puede dar la palabra a una delegación ausente** sin aviso ni marca. En el acta, Austria sale «Ausente» con un discurso.
17. **«Explicaciones de voto» sale dos veces en Votación, con relojes distintos**, y vuelve a salir en Enmiendas como «0 de 1» ya terminada.
18. **Ceder el tiempo «A Preguntas del Pleno» no cambia nada en pantalla**, y el reloj sigue corriendo mientras se elige a quién ceder.
19. **«Eliminar todos» vacía la lista de oradores sin preguntar.** Se recupera con Ctrl+Z, pero nada lo dice.
20. **La confirmación de «Eliminar sesión» es un aviso flotante** que no se cierra con Escape, se queda arriba a la derecha y tapa el menú. Es la acción más destructiva de la app.
21. **Los avisos tapan la barra de estado, deshacer, Puntuar y el menú** durante segundos, y se apilan. Al perder la conexión salen dos a la vez que dicen casi lo mismo y tapan el aviso de la organización.
22. **El estado sigue en «Formal» durante un caucus**, salvo que la Mesa lo cambie a mano.
23. **El tiempo «Exacto» cambia el reloj con cada tecla, y un número demasiado grande se convierte en 60 segundos.** (`src/components/widgets/CronometroPrincipal.jsx:244`; `set_preset` en `debate.mjs:468`)

## Leves: textos, aspecto y teclado

24. Acta: «Paje 1 de 3» en vez de «Página» (la clave `ui.page` es también la nota de tipo Paje), «0m 24s» junto a «0 min 00 s», «1 mociones», «Presente y Votando» pegado a la columna siguiente y numeración arriba y abajo.
25. La ventana «Debatir» de la agenda se abre en medio panel: título e instrucciones cortados, banderas sin nombre, «30s» ilegible al pasar el ratón, «Pausar» con el reloj a 00:00. Las delegaciones no ven ese debate.
26. «Añadir país a la cola…» no responde a Enter, y ni sus sugerencias ni las tarjetas de países se alcanzan con el teclado (son `div`).
27. La primera de la lista ya sale «HABLANDO» y su móvil dice «Tienes la palabra» antes de arrancar el reloj.
28. Los formularios de moción, punto y enmienda de la delegación usan colores fijos fuera de la guía, cortan etiquetas («Caucus M…») y no explican por qué el botón está apagado.
29. Los avisos llaman «turno» a mociones y puntos: «EEUU ha solicitado turno (moción)».
30. Un caucus no moderado enseña lista de oradores, «Sin oradores en debate» y «Añadir Países».
31. En Enmiendas, el panel de voto dice «En curso» sin votación abierta, y al cargar otra resolución conserva el título de la anterior.
32. Crear conferencia: el PIN de acceso no se puede copiar, el identificador se corta a 16 letras sin avisar, los globos de ayuda tapan su etiqueta, el contador de temas no sube hasta guardar y hay textos técnicos («sesion_activa.json»).
33. Importar países reconoce la bandera de «Alemaña» o «brasil», pero deja el nombre mal escrito.
34. La Mesa en móvil: la cabecera ocupa casi la mitad de la pantalla, y las flechas de «Exacto» salen estiradas.
35. La app no mira el idioma del navegador: siempre empieza en español. (`src/languages/index.js`)
36. Con la sesión de la Mesa caducada, pulsar «Online» repite el mismo mensaje largo tres veces.
37. Recuentos que no cuadran: la delegación ve «5 cláusulas / artículos» y la Mesa «4 artículos • preámbulo»; «1 pendientes», «1 Comités».
38. «Propuesta de … aprobada e incorporada» y «Lista actualizada: … delegaciones» están escritos en español en el código y no se traducen.

## Segunda y tercera vuelta (el mismo día, con lo anterior ya corregido)

La segunda añadió lo que faltaba por probar: Staff, Mesa privada, Backroom, profesorado, perfiles con código, configuración, copias, crisis y un comité en inglés. La tercera repasó lo corregido, y las últimas pegas salieron al grabar el vídeo de presentación. En total, 87 más: 55, 17 y 15. Los que cambiaban un resultado o dejaban a alguien fuera:

- **«Todos a favor» pisaba sin preguntar los votos ya emitidos desde los móviles.** Un veto de Francia acabó en «Aprobada», 13–0.
- **Una delegación que estaba en otra pestaña no se enteraba de que se abría una votación.**
- **Una lista en CSV exportada desde Google Sheets rompía los acentos** y creaba la delegación «JapÃ³n».
- **La Mesa que entraba con su código personal se quedaba en Local sin saberlo**, y al pasar a Online perdía la lista pasada y la agenda.
- **Al finalizar un caucus con alguien hablando, esa intervención se perdía**, y el balance del debate siempre daba 0 % a los caucus.
- **En el móvil, el recuadro de un aviso no enseñaba el texto.**
- Un suceso de crisis para «Toda la sala» no salía en la pantalla de sala.
- El panel de la organización nunca mostraba el tema que debatía cada comité.
- Las mociones no aprobadas contaban como pendientes en los gráficos, y la nota media del histórico no leía la de Puntuación.
- Una bandera pedida sin red se quedaba en iniciales para siempre.

El resto son textos, aspecto, teclado y lectores de pantalla: avisos que tapaban botones, emojis que en Windows salían como letras, la letra para dislexia, que no cabía en las barras, o la mitad de los botones en Arial. Los arreglos van en 62 commits, y los fallos de lógica llevan una prueba que fallaba antes.

## Por decidir

- En el roll call de una votación, una delegación puede votar desde el móvil antes de que le toque. El voto cuenta y la llamada sigue donde estaba. Si vota la delegación a la que se está llamando, la llamada avanza sola.

## Lo que funcionó

- **Cortes de red**: la Mesa siguió trabajando sin conexión y, al volver, los relojes de la Mesa y de la delegación coincidían. Tardó unos 4 segundos.
- **Recargar la página**, en la Mesa y en el móvil: vuelve a la sala con la lista y el reloj donde estaban.
- **Dos Mesas a la vez**: añadir países a la vez conserva los dos, y pulsar «Siguiente» a la vez pasa solo a una.
- **Privacidad**: un suceso de crisis privado para España no apareció en el móvil de México.
- Aislamiento entre conferencias, voto desde el móvil, veto cuando la votación es sustantiva, pase de lista, firmas de una resolución, rechazo de un PDF falso, deshacer, «Nueva sesión», pantalla de sala, código personal y ninguna vista más ancha que la pantalla a 375 y 768 px.

## Lo que no se probó

La ventana flotante del reloj (PiP), el sonido y móviles de verdad. Las 5.192 personas conectadas a la vez se comprueban con `npm --prefix backend/luax run test:load`.
