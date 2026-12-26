# Puntuar delegaciones: contrato técnico y de interfaz

Estado: **fases 1 (motor, servidor, datos y exportación) y 2 (interfaz) hechas**. Dónde está cada cosa: [7.1](#71-lo-que-la-fase-2-encuentra-hecho) y [7.2](#72-dónde-está-la-interfaz). Base: `main` en `53391ae`. Las cifras de tamaño y coste marcadas «medido» salen de un script de usar y tirar contra `committeeState.js` y `debate.mjs` de esa versión, en un portátil; el resto son decisiones o estimaciones.

## 1. Qué se construye

La Mesa puntúa cada delegación con dos cosas y ve una nota final que se explica sola:

- **Rúbrica**: criterios sobre 10, editables, por delegación y sesión de debate. Cada miembro de la Mesa pone los suyos.
- **Ticks**: un toque por hecho (POI, ROI, réplica, amonestación…). Lo que openMUN ya sabe (discursos, mociones, enmiendas) se cuenta solo.

Cuatro reglas mandan sobre todo lo demás:

1. **Sin nota no es 0.** Un hueco se dice, nunca se rellena.
2. **Un hecho cuenta una vez**, y siempre se ve si es automático o puesto a mano.
3. **La aplicación propone y la Mesa decide**: ni desempata ni concede premios sola.
4. **Solo la Mesa y la organización** (`chair`, `org`) reciben puntuación, en pantalla y en red.

**Vocabulario.** *Marca*: un tick guardado. *Hoja*: las notas y comentarios de un evaluador sobre una delegación. *Hecho automático*: algo calculado de los registros, nunca guardado. *Sesión*: cada inicio de `agendaSesion.sesionesDebate`; `0` significa «sin sesión».

**Referencias.** Las bandas y los pesos de las plantillas por tipo de comité parten de la tabla de criterios de MyMUN. La interfaz reutiliza patrones que ya están en openMUN: los botones 1–10 de `SpeakerNotesPanel`, el buscador de `QuickAddCountryModal`, `useDialog`, `VirtualizedList`, `EmptyState` y `ToastNotification`. No hace falta ninguna dependencia nueva: `jspdf` y `xlsx` ya están.

## 2. Modelo de datos

### 2.1 Dónde vive

Dos claves nuevas en `CHAIR_ONLY_KEYS` (`backend/luax/src/shared/debate.mjs`):

| Clave | Tipo | Para qué |
|---|---|---|
| `puntuacion` | objeto | Configuración, marcas y hojas |
| `historicoEnmiendas` | lista | Enmiendas que ya no están en el controlador (ver 5.2) |

**Sin migración de base de datos.** Van dentro de `comites.private_state` (jsonb), que ya se guarda con `private_state || $5`. Una versión anterior del servidor ignora las claves y las conserva, así que volver atrás no pierde datos.

En el navegador: `openmun_puntuacion` y `openmun_historico_enmiendas`, dentro de `SESSION_STORAGE_KEYS`, para que se borren al salir o cambiar de sala. Quién puntúa desde ese navegador va aparte (`openmun__asiento_puntuacion`): sirve en todos sus comités, no viaja en ninguna copia y solo lo borra «Eliminar sesión».

### 2.2 Forma

```js
puntuacion = {
  v: 1,
  ajustes: {
    pesoRubrica: 75,      // 0–100. La participación pesa 100 − pesoRubrica
    objetivo: 8,          // puntos por sesión que valen un 10 de participación (1–50)
    ciego: true,          // no ver las notas ajenas hasta poner la propia (solo interfaz)
    cerrada: null         // o { a, h }: evaluación cerrada, no admite cambios
  },
  criterios: [{ id, n?, p, d?, u?, x? }],
  tipos:     [{ id, n?, p, tope, auto?, x? }],
  premios:   [{ id, n?, c?, d?, m?, x? }],
  evaluadores: [{ id, n }],
  marcas: { [hex16]: { d, t, a, h, m?, x? } },
  hojas:  { [hex16]: { d, a, s: [{ s, v: [[criterio, nota]], c?, f? }] } },
  bajas?: [{ d, n }]      // delegaciones puntuadas que ya no están en la lista, con el nombre que tenían
}
```

| Campo | Significado y límites |
|---|---|
| `id` | Criterio, tipo o premio. `/^[a-z0-9]{2,16}$/`. Los de serie son cortos (`ora`, `poi`) |
| `n` | Nombre propio, 1–60 caracteres. Si falta, sale de i18n: los de serie se traducen solos |
| `p` | Criterio: peso 0–100. Tipo: puntos de −10 a 10, de 0,5 en 0,5 |
| `d` | En criterio, descripción (máx. 200). En marca, hoja y premio, **id** de delegación |
| `u` | Criterio de nota única (p. ej. *position paper*): se guarda en la sesión `0` |
| `x` | En configuración, archivado. En marca, referencia del hecho automático que descarta |
| `tope` | Máximo que puntúa por delegación y sesión; `0`, sin tope |
| `auto` | `discurso`, `mocion`, `mocionAprobada`, `enmienda` o `enmiendaAceptada` |
| `c` | En premio, criterio que lo ordena (si falta, la nota final). En hoja, comentario (máx. 500) |
| premio `d` | Ausente: sin decidir. `''`: desierto. Id: concedido. `m`: motivo (máx. 200) |
| `a`, `h` | Evaluador y hora (ms) |
| nota | De 0 a 10, de 0,5 en 0,5 |
| `f` | `1`: la delegación no asistió a esa sesión, que no cuenta en su participación |

El orden de `criterios`, `tipos` y `premios` es el orden en pantalla. `evaluadores`, las sesiones de una hoja y las notas de una sesión se guardan ordenadas por id u hora: así el resultado no depende de quién llegó antes. Una hoja sin nada se borra. Máximo 60 sesiones por hoja. Las delegaciones de comités antiguos sin `id` se puntúan por su nombre, como sus votos. Si `puntuacion` no existe se usan los valores de serie del código; el primer cambio escribe la configuración completa.

**Por qué mapas con claves hexadecimales.** `diffOps` compara objetos hasta tres niveles: con `['puntuacion','marcas',clave]` un tick viaja como una sola operación de unos 80 bytes (medido), no como la lista entera. Las claves son siempre nuestras (`/^[0-9a-f]{16}$/`) porque `cleanJson` borra en silencio cualquier clave que contenga `pin`, `token` o `secret`: con 200.000 claves hexadecimales no borró ninguna (medido). Los ids de delegación, criterio o tipo **son siempre valores, nunca claves**.

- Marca: 8 bytes aleatorios de `crypto.getRandomValues`. No sirve `nuevoIdAccion`, cuya alternativa no es hexadecimal.
- Hoja: hash determinista de `delegación + '|' + evaluador` (cyrb53, relleno a 16). Dos dispositivos del mismo evaluador llegan a la misma hoja. Si la clave ya pertenece a otra pareja, la acción se rechaza.

### 2.3 Valores de serie

**Criterios (plantilla General)**, todos con peso 1: `ora` Oratoria, `con` Conocimiento y política exterior, `dip` Diplomacia e inclusión, `lid` Liderazgo y negociación, `red` Redacción, `pro` Procedimiento y decoro, `pp` *Position paper* (de nota única). Si el comité no pide *position paper* se archiva y deja de contar. Los comités que ya puntuaban con la General anterior siguen con sus seis criterios: su ficha ofrece «Añadir position paper».

**Otras plantillas** (pesos en ese orden; `pp`, *position paper*, es de nota única):

| Plantilla | Pesos |
|---|---|
| Asamblea | ora 20, lid 20, red 20, dip 15, pp 15, pro 10 |
| Consejo de Seguridad | ora 15, lid 15, red 20, dip 25, pp 15, pro 10 |
| Crisis | ora 15, lid 10, red 35, dip 15, pp 15, pro 10 |
| Rápida | ora 1, con 1, dip 1 |

Ayuda visible al puntuar: 1–2 muy flojo, 3–4 flojo, 5–6 correcto, 7–8 bueno, 9–10 excepcional.

**Tipos de tick:**

| id | Nombre | Puntos | Tope por sesión | Origen |
|---|---|---|---|---|
| `disc` | Discurso | 2 | 3 | automático |
| `moc` | Moción presentada | 1 | 3 | automático |
| `mocok` | Moción aprobada (se suma) | 1 | 3 | automático |
| `enm` | Enmienda presentada | 2 | 3 | automático |
| `enmok` | Enmienda aceptada (se suma) | 1 | 3 | automático |
| `poi` | POI hecho | 1 | 3 | a mano |
| `poir` | POI respondido | 1 | 3 | a mano |
| `roi` | ROI | 1 | 3 | a mano |
| `rep` | Repregunta | 1 | 3 | a mano |
| `patro` | Patrocinio de resolución | 3 | 2 | a mano |
| `firma` | Firma de resolución | 1 | 2 | a mano |
| `repl` | Derecho de réplica | 0 | 0 | a mano, solo registro |
| `orden` | Punto de orden | 0 | 0 | a mano, solo registro |
| `amon` | Amonestación (pide motivo, opcional) | −2 | 0 | a mano |

El tiempo hablado se muestra, pero **no da puntos**: premiaría hablar más.

**Premios:** Mejor delegación, Delegación destacada, Mención honorífica.

### 2.4 Tamaño

`private_state` admite 1 MB. Medido con seis criterios por sesión y un comentario de 120 caracteres por hoja:

| Delegaciones × sesiones × evaluadores | Marcas a mano | `puntuacion` |
|---|---|---|
| 30 × 4 × 2 (normal) | 600 | 91 KB |
| 60 × 5 × 3 | 1.200 | 235 KB |
| 200 × 5 × 2 | 3.000 | 556 KB |
| 200 × 5 × 3, todo relleno (peor caso) | 3.000 | 691 KB |

**Decisión: tope propio de 700 KB para `puntuacion`.** Una acción que lo supere se rechaza con 413 y su mensaje; las que no aumentan el tamaño (deshacer, corregir) siempre entran. **Nunca se recorta sola.** Quedan 324 KB para los registros: unas 1.400 intervenciones (150 bytes cada una, medido) y 300 mociones. Si se llenan, `fitLogs` recorta los registros más antiguos, como hoy; eso también quitaría hechos automáticos antiguos, y solo es alcanzable cerca del peor caso.

Coste por tick en el servidor: 10 ms de mediana y 14 ms de p95 con 200 delegaciones, tres evaluadores y 520 KB (medido sobre `step` ya implementado, sin red ni base de datos). El tamaño de la clave se mide una vez, no dos.

Límites que ya existen y hay que respetar:

- **Mensaje Socket.IO: 2 MB** (`server.js`). Caben ambas partes.
- **Importar un respaldo**: hoy se exige que todo quepa en 1 MB, así que un respaldo con 700 KB de puntuación y 500 KB de lo demás no volvería a entrar. Se cambia a 1 MB para la parte pública y 1 MB para la privada, con el total acotado por los 2 MB del transporte.
- **Copia en la nube: 1,5 MB**. Si no cabe, se dice; no se guarda sin puntuación en silencio.

### 2.5 Compatibilidad

| Origen | Qué pasa |
|---|---|
| Respaldo antiguo sin `puntuacion` | Se carga con la puntuación vacía; un archivo que no trae un comité (solo el diseño) no la toca. Si había notas o marcas, la confirmación dice cuántas se sustituyen y descarga antes un respaldo; al cargar una copia de la nube, lo dice la confirmación que ya había |
| Respaldo nuevo | Pasa por `normalizarPuntuacion`: descarta lo inválido, acota números y textos, conserva autores |
| Edición del comité desde la organización | La puntuación del servidor **se conserva**. Solo se sustituye si `datos_json` trae la clave (con `null`, se vacía), y el editor nunca la envía: tendría la que leyó al abrirse |
| Autoguardado tardío (`backupOnly`) | No la pisa: `backupState` excluye `CHAIR_ONLY_KEYS` |
| Local → Online | `comiteDeEsteNavegador` omite hoy los registros. Debe incluir `puntuacion`, `historicoEnmiendas`, `registroIntervenciones` e `historicoMociones`; si no, al abrir la sala se perderían los hechos automáticos |
| JSON con solo una lista de delegaciones | Cambia la lista y nada más: el comité, la agenda y la puntuación siguen. Un archivo de comité entero sí los sustituye, con la confirmación de arriba |
| Volver a importar la lista | Las delegaciones que ya estaban conservan su id (por nombre), y con él sus notas y ticks |
| Un respaldo cargado por una Mesa en la sala | Las notas firmadas con el perfil personal de otra persona no se pueden cambiar así: se quedan las del servidor |
| `v` mayor que la conocida | Se rechaza la importación con mensaje; no se degrada |

`normalizarPuntuacion(valor)` es pura, vive en el módulo compartido y se usa al importar, al leer `localStorage` y al crear la sala.

## 3. Acciones compartidas

### 3.1 Dónde

Módulo nuevo `backend/luax/src/shared/puntuacion.mjs`: valores de serie, normalización y `reducePuntuacion(puntuacion, action, { paises })`. `debate.mjs` lo llama desde `reduceDebate` y añade sus acciones a `SESSION_ACTIONS`. Exporta además `PUNTUACION_ACTIONS` para los permisos. Así Local y Online usan exactamente la misma regla, y la copia optimista y el registro de acciones funcionan sin código nuevo.

**Envío.** La cola sin conexión de siempre guarda 200 acciones y descarta las más antiguas, y una conexión solo puede enviar 20 por segundo: con ticks rápidos se perderían. Las de puntuar tienen su propia cola en `luaxRealtime.js`: van de una en una y en orden, y se repiten tras un corte o un 429 hasta que el servidor responde. Repetirlas no cuenta dos veces.

La cola se guarda además en el navegador (`src/services/colaPuntuacion.js`), por comité y por quien puntúa: sobrevive a una recarga, y lo que se puntúa en Local tras salir de una sala llega a esa sala al volver. No pasa de un comité a otro. Lo que espera de un perfil no sale con otro: sigue en ese navegador hasta que vuelve esa persona, y a los 7 días el servidor ya no lo admite. El servidor recuerda las últimas 500 acciones de cada comité para que un reenvío no devuelva un tick ya quitado; esa memoria se pierde si se reinicia o el comité queda inactivo. Van de una en una esperando respuesta, así que una cola larga tarda: medido en un portátil, 90 ticks seguidos entre 4 y 14 segundos.

### 3.2 Lista

Todas reciben `a` (evaluador) sellado, ver 3.4.

| Acción | Datos | Regla |
|---|---|---|
| `puntuarMarca` | `{ id, d, t, h?, m?, x? }` | Añade. Si `id` existe, no cambia nada |
| `quitarMarca` | `{ id }` | Borra. Si no existe, no cambia nada. Cualquier Mesa puede quitar cualquier marca |
| `puntuarNota` | `{ d, s, c, v }` | Pone la nota `v` del criterio `c`; `null` la quita. Solo en la hoja de `a` |
| `anotarHoja` | `{ d, s, c?, f? }` | Comentario o «no asistió». Con `s: 0`, el comentario es el general de la delegación. Solo en la hoja de `a` |
| `guardarElementoPuntuacion` | `{ lista, id, cambios, antesDe? }` | Crea o edita **solo los campos enviados**. `lista`: `criterios`, `tipos` o `premios`. `antesDe` recoloca (`null`: al final). Archivar es `cambios: { x: true }` |
| `ajustarPuntuacion` | `{ cambios }` | Mezcla campos de `ajustes` |
| `aplicarPlantillaPuntuacion` | `{ criterios, tipos?, ajustes? }` | Añade o actualiza por id y archiva los criterios ausentes. No borra notas |
| `nombrarEvaluador` | `{ n }` | Nombre visible del propio asiento |

**Nada se borra de la configuración, solo se archiva.** Un criterio archivado no pesa ni se ofrece, y vuelve con sus notas. Máximo 40 elementos por lista, archivados incluidos, y 24 evaluadores.

Una acción rechazada responde **409 con su motivo**, y el navegador deja de mostrarla. Los motivos están en `MOTIVOS_PUNTUACION` y sus traducciones en `scoring.errors.*`.

La hora la pone el servidor. `h` del cliente solo se acepta si está entre 7 días antes y 1 minuto después: un tick hecho sin conexión cae en su sesión al reconectar. Lo puntuado en las 12 horas anteriores a abrir la primera sesión pasa a ella, salvo lo que no es de ninguna: los criterios de nota única y el comentario general.

Se rechaza sin cambiar nada: delegación que no está en `paises`, tipo o criterio desconocido, número fuera de rango o evaluación cerrada (excepto reabrirla con `ajustarPuntuacion`).

### 3.3 Dos Mesas a la vez

| Caso | Resultado |
|---|---|
| Dos ticks distintos | Se suman, en cualquier orden |
| Dos Mesas marcan el mismo hecho | Son dos marcas: la aplicación no puede saber si hubo un POI o dos. La segunda ve «Ana marcó POI hace 3 s» junto a Deshacer |
| Reenvío tras un corte | Mismo `id`, una sola marca |
| Dos evaluadores puntúan a la misma delegación | Hojas distintas, nunca se pisan |
| Dos dispositivos del mismo evaluador, criterios distintos | Se conservan ambos: la acción lleva un criterio, no la hoja |
| Una Mesa edita el peso y otra el nombre | Se conservan ambos |
| Mismo campo a la vez | Vale el último que llega al servidor y ambas pantallas acaban igual |
| Puntuar un criterio que otra Mesa acaba de archivar | La nota se guarda y queda archivada con él |

Las acciones que tocan registros o campos distintos conmutan. Cerrar la evaluación no conmuta por definición: manda el orden del servidor.

### 3.4 Quién evalúa

La identidad **la pone el servidor** y sobrescribe lo que mande el cliente:

- **Perfil personal** → `p` + 12 hexadecimales de sha256(`profileId`). Nombre del perfil. No se puede suplantar.
- **PIN compartido** → `m` + *asiento*, 12 hexadecimales aleatorios que guarda el navegador (`openmun__asiento_puntuacion`), y el nombre que escriba. El servidor comprueba el formato y nunca le deja usar un id `p…`.
- **Local** → igual que con PIN.

**Límite que hay que decir:** todas las Mesas con PIN comparten el mismo `userId`, así que el servidor no puede distinguirlas de verdad. Quien tiene el PIN podría usar el asiento de otra Mesa con PIN. Es la confianza que ya da ese PIN; para autoría firme hacen falta perfiles personales. Lo explica una línea en la configuración.

La primera vez que alguien puntúa, el panel pide su nombre en una línea, sin bloquear: hasta entonces aparece como «Mesa». «Evalúa: Ana ▾» permite cambiar de persona en el mismo portátil o continuar como un asiento existente en otro dispositivo. `committee.join` devuelve a `chair` y `org` su `evaluador`, para que la copia optimista coincida con la del servidor. Lo que alguien puntúa en Local con un asiento y está en la cola se firma con su perfil al entrar con él.

### 3.5 Permisos y privacidad

| Rol | Envía | Recibe |
|---|---|---|
| `chair`, `org`, `secretariat` (Mesa privada) | sí | sí |
| `delegate`, `observer`, `staff`, `faculty`, Backroom, pantalla de sala | no | no |

`secretariat` es «Mesa privada», la segunda pantalla de los chairs, que no se proyecta. Quién puntúa está en `SCORERS` (`services/policy.js`), y `handlers/committee.js` lo comprueba antes de aplicar.

**Por qué no sale nada**, salida por salida:

| Salida | Qué la protege | Cambio |
|---|---|---|
| Envíos en vivo | `flush` separa las operaciones cuya raíz es solo de Mesa | Ninguno |
| Entrar y resincronizar | `stateFor` añade `entry.private` solo a `chair` y `org` | Ninguno |
| `committee.get` | Los demás roles reciben la vista pública | Ninguno |
| Carga desde la base | `chairOnlyState` solo acepta listas | Aceptar el objeto `puntuacion`, normalizado |
| `teams.performance` (faculty) | Devuelve una lista blanca, pero lee todas las `CHAIR_ONLY_KEYS` | Lista explícita: ni siquiera lee la puntuación |
| `paises` públicos | **Fuga actual**: `mediaNotas` está permitida; al importar un respaldo antiguo, la nota media del orador llegaría a todos | Quitarla de la lista pública. Nadie la lee de ahí |
| Aviso de cambios | Quien no es Mesa recibe un envío vacío con el número de revisión, como ya pasa con las intervenciones: sabe que algo cambió, no qué | Ninguno |
| `ajustesHistorico` | Solo de la Mesa y la organización, como la puntuación (`CHAIR_ONLY_KEYS`). Cada corrección viaja como un cambio (+1, −15 s), así que dos Mesas a la vez no se pisan | — |

En pantalla: `RoomScreen`, los modos de presentación a pantalla completa y la ventana flotante no importan nada de puntuación. `RoomScreen` se dibuja desde el navegador de la Mesa, donde los datos sí están, y por eso la prueba mira también su contenido. El portátil de la Mesa se proyecta a menudo: el panel nunca se abre solo, se oculta al entrar en presentación y tiene «Ocultar notas».

El modo ciego es una ayuda contra el sesgo, **no una protección**: las notas de otra Mesa sí llegan al navegador de cada Mesa.

Los respaldos JSON contienen notas y comentarios sobre personas, a menudo menores. El botón de respaldo lo avisa y la política de privacidad (es y en) añade las valoraciones a lo que se guarda.

## 4. Nota final

### 4.1 Fórmula

`calcularPuntuacion(estado)`, pura, en `src/utils/puntuacion.js`. No se guarda nada calculado.

```
nota(criterio, sesión)  = media de los evaluadores que han puntuado
C(criterio)             = media de las sesiones con nota
R  (rúbrica)            = Σ peso·C / Σ peso        solo criterios con nota y peso > 0
cobertura               = Σ peso con nota / Σ peso total

puntos(sesión)          = Σ tipo: puntos × min(cantidad, tope)
P(sesión)               = acotar(10 × puntos / objetivo, 0, 10)
P  (participación)      = media de P(sesión)

FINAL                   = (pesoRubrica·R + (100 − pesoRubrica)·P) / 100
```

- Los tipos con puntos negativos no tienen tope.
- La **discrepancia** se señala si dos evaluadores difieren 2 puntos o más en el mismo criterio y sesión. Informa, no corrige.
- `P` cuenta las sesiones en las que el comité registró al menos un hecho que puntúa. Callar en una de ellas sí es un 0 de participación, porque es un dato y no un hueco. Una sesión con `f` no cuenta para esa delegación; openMUN no guarda la asistencia de sesiones pasadas y no puede deducirlo.
- Los criterios de nota única usan solo la sesión `0`: una nota por evaluador.
- Si ningún criterio tiene peso, nadie tiene nota final, y se dice en Criterios y en la Clasificación.

### 4.2 Cuando falta algo

| Situación | Nota | Estado |
|---|---|---|
| Sin ninguna nota de rúbrica | «—» | **Sin evaluar**. Fuera de la clasificación; se muestra su participación aparte |
| Cobertura menor del 50 % | Se muestra | **Provisional**. Fuera de la clasificación |
| Cobertura del 50 % o más, incompleta | Se muestra | En la clasificación, con «4 de 6 criterios» |
| El comité no tiene ningún hecho | Solo `R` | En la clasificación, y se dice «sin datos de participación» |
| `pesoRubrica` = 0 | Solo `P` | En la clasificación sin exigir cobertura, por decisión de la Mesa |

### 4.3 Ejemplo

Tres criterios: Oratoria (peso 2), Diplomacia (1) y Redacción (1). Francia, dos sesiones, evaluadoras Ana y Bea, ajustes de serie.

| | Sesión 1 | Sesión 2 | C |
|---|---|---|---|
| Oratoria | Ana 8, Bea 6 → 7 (discrepancia) | Ana 9 → 9 | 8,00 |
| Diplomacia | Ana 7 → 7 | sin nota | 7,00 |
| Redacción | sin nota | sin nota | — |

`R = (2·8 + 1·7) / 3 = 7,667`, con cobertura 3/4 = 75 %. Redacción **no** baja la nota.

| Sesión | Hechos | Puntos | P |
|---|---|---|---|
| 1 | 4 discursos (cuentan 3) = 6; moción presentada 1 y aprobada 1; 2 POI = 2 | 10 | 12,5 → **10** |
| 2 | 1 discurso = 2; 1 POI = 1; amonestación = −2 | 1 | **1,25** |

`P = 5,625` · `FINAL = 0,75 · 7,667 + 0,25 · 5,625 = 7,156` → **7,16**

**No gana quien más habla:** solo con discursos se llega como mucho a 6 puntos, un 7,5 de participación, que aporta 1,88 a la nota final.

### 4.4 Clasificación, empates y premios

- Se compara la nota redondeada a dos decimales, la misma que se ve. Iguales significa empate: «2=», «2=», «4».
- El desglose muestra los datos que ayudan a decidir (rúbrica, discrepancia, comentarios) **sin aplicar ningún desempate**.
- El premio *n* propone el puesto *n*. Con `c`, propone a la mejor en ese criterio. Quien ya tiene un premio general no se propone para otro; un premio por criterio («Mejor oratoria») es aparte y no la descarta. Un premio desierto no gasta puesto.
- Si un empate afecta al puesto no hay propuesta: «Empate entre Chile y Perú: decide la Mesa».
- La Mesa acepta, elige otra (con motivo opcional) o lo deja desierto. Si las notas cambian después, el premio decidido no se mueve y se avisa: «Ya no coincide con la propuesta».
- Antes de cerrar se muestra quién falta por evaluar y un recordatorio: «¿Influye el país asignado o cuánto ha hablado?».

## 5. Hechos automáticos

### 5.1 De dónde salen

| Hecho | Fuente | Referencia |
|---|---|---|
| Discurso | `registroIntervenciones` | `disc:<id>` |
| Moción presentada | `historicoMociones` ∪ `mociones`, unidas por `id` | `moc:<id>` |
| Moción aprobada | La misma, con estado `Aprobada` | `mocok:<id>` |
| Enmienda presentada | `historicoEnmiendas` ∪ `enmiendasSesion.enmiendas`, unidas por `id` | `enm:<id>` |
| Enmienda aceptada | La misma, con estado `aceptada` | `enmok:<id>` |

Se **calculan al mostrar y no se guardan**: por eso no pueden duplicarse ni quedarse atrás si una moción cambia de resultado. En una unión manda la copia viva sobre la del histórico. Las propuestas de delegados aún sin aceptar no cuentan.

Dos registros se enseñan y **no puntúan**: un discurso con 0 segundos de reloj («no habló»: se pasó de orador) y una moción borrada mientras estaba pendiente («retirada»). Consecuencia: una Mesa que nunca pone en marcha el reloj no suma discursos sola, y tiene que añadirlos a mano desde el desglose; y una moción que se vota y cae debe marcarse Fallida, no borrarse. La sesión sale de la fecha, con `sesionDelRegistro`, igual para hechos y marcas.

El desglose separa siempre los orígenes: «Mociones: 3 automáticas + 1 a mano − 1 descartada».

**Corregir un automático.** «No contar», en el desglose y en la línea de automáticos del panel rápido, crea una marca con `x: 'moc:<id>'`, que anula solo ese hecho y se deshace igual que cualquier tick. Si el hecho ya no existe, la marca no tiene efecto; dos descartes del mismo hecho cuentan como uno. Los botones de tipos automáticos no están en el panel rápido, para no contar dos veces; se añaden a mano desde el desglose, con el texto «openMUN ya cuenta estas».

### 5.2 Enmiendas que hoy desaparecen

Al abrir otro borrador, `useResolucionesComite.abrir` reemplaza `enmiendasSesion` con `enmiendas: []`. Las anteriores se pierden y sus autores perderían puntos. Se corrige en el origen: al final de `reduceDebate`, si cambió `enmiendasSesion.enmiendas`, sus elementos se copian por `id` a `historicoEnmiendas` (`{ id, paisProponente, estado, fecha }`, máximo `MAX_LIST`). Es el mismo patrón que `historicoMociones`.

### 5.3 Nombres

Los registros guardan el **nombre** de la delegación, no su id; las marcas y hojas guardan el **id**.

| Caso | Comportamiento |
|---|---|
| Renombrar | Marcas y hojas no se enteran. Los registros se corrigen en `reduceDebate`: cuando cambia `paises`, el nombre nuevo se escribe en intervenciones, históricos, mociones, enmiendas, propuestas y listas de oradores. Usa la regla de `renamedDelegations`, que pasa al módulo compartido. Arregla también el Histórico |
| Intercambiar dos nombres | La regla actual no mueve nada en ese caso; se avisa y se resuelve renombrando en dos pasos |
| Borrar | Sus datos se conservan y aparece con su nombre en «Delegaciones eliminadas», fuera de la clasificación. Si vuelve con el mismo id o el mismo nombre, los recupera |
| Dos con el mismo nombre | Sus hechos automáticos no se asignan a **ninguna** y se avisa: «Hay dos "Francia": cambia un nombre para contar sus mociones». Ticks y notas sí funcionan |
| Nombre de un registro que no está en la lista | Aparece en el aviso «Sin delegación» y no puntúa |

### 5.4 Lo que ya existe

- **Histórico de delegaciones.** El +/− de preguntas pasa a ser compartido: `+` crea una marca `poi` y `−` quita la última. Los ajustes antiguos (`preguntasExtra`) se siguen sumando en el Histórico, y `−` los descuenta cuando ya no quedan marcas. No puntúan, porque no tienen autor ni hora; el desglose lo dice. Los ajustes de discursos y tiempo no cambian y tampoco puntúan.
- **Notas de orador 1–10** (`speakerNotes`). Son otra cosa: impresiones sobre un discurso, de versiones anteriores de Mesa privada, que ya no las pide: ahora puntúa. Se muestran como contexto en la ficha («Notas de orador: 7,5 de media, 4 notas») y un botón propone ese valor en Oratoria. **Nunca se cuentan solas.**

## 6. Interfaz

### 6.1 Dónde vive

**Ninguna pestaña nueva**: la barra ya está al límite. Son dos piezas, ambas cargadas aparte con `lazyWithRetry` para respetar los 420 KB de primera carga:

1. **Panel rápido**, para moderar. Se abre con `P`, con «Puntuar» en la franja de contexto de escritorio, en el menú Herramientas y en la paleta de comandos.
2. **Vista completa**, en la pestaña Info: un selector `Histórico | Puntuación`. En modo modular es el widget `puntuacion`, registrado en `WidgetRegistry` y `WidgetSidebar`. Tiene tres partes: Delegaciones, Clasificación y premios, Criterios y ticks.

### 6.2 Panel rápido

Escritorio: lateral derecho de 360 px. Móvil: hoja inferior de hasta 60 dvh con los botones abajo, al alcance del pulgar. En pantallas de 769 px o más el tablero se estrecha para que no tape nada. Con el teclado del móvil abierto, o con menos de 500 px de alto, quedan solo la delegación y lo que se está usando, por encima de la cabecera. **No es modal**: el reloj, la cola y los atajos siguen funcionando.

```
┌ Puntuar ──────────── Evalúa: Ana ▾  [ojo] [×] ┐
│ [Francia · habla] [Chile · antes] [Perú · sig.]│
│ Buscar delegación…                             │
├────────────────────────────────────────────────┤
│ Puntúas a                                      │
│ Francia              7,16 · 4 de 6 criterios   │
│ Hoy: 2 discursos · 1 moción aprobada (auto)    │
│ [POI 2] [POI resp.] [ROI] [Repregunta]         │
│ [Patrocinio] [Réplica] [Orden] [Amonestar]     │
│ ▸ Rúbrica · Sesión 2                           │
│   Oratoria   1 2 3 4 5 6 7 [8] 9 10   +½       │
├────────────────────────────────────────────────┤
│ POI para Francia · Deshacer                    │
└────────────────────────────────────────────────┘
```

**Flujo en vivo:**

1. Se abre con quien tiene la palabra ya seleccionada, seguida de la anterior y la siguiente. Quién es lo decide `useDebateEnUso`, la misma regla que los atajos: el reloj que corre; si ninguno corre, el que está en pantalla; si no hay ninguno, el debate en curso. En Enmiendas es la delegación elegida en su cronómetro, y no se dice que «habla».
2. **Un tick, un toque.** El contador sube al instante y aparece «Deshacer», que quita en orden todo lo hecho desde que se abrió el panel, también las notas (vuelve la que había). Lo de antes, o lo de otra Mesa, se quita en la ficha.
3. **Un POI suele hacerlo otra delegación, no la que habla.** Tocar otra tarjeta o buscarla la selecciona sin cambiar el debate. Puesto el tick, el panel vuelve a quien habla y ofrece «Seguir con Chile».
4. Al cambiar de orador, el panel sigue al nuevo **si no hay nada a medias**. Con una nota ya puesta se queda y ofrece «Ahora habla Chile», hasta que es esta Mesa quien pasa de orador. Con un comentario o un motivo a medio escribir, se queda siempre. Si el cambio lo hace otra Mesa, un toque en los 600 ms siguientes no cuenta, y se dice: iba a quien hablaba antes.
5. Una nota de rúbrica es un toque; tocarla otra vez la quita. `+½` añade medio punto. La nota va a la sesión actual, que se ve y se puede cambiar.
6. «Siguiente sin evaluar» recorre las pendientes de esa Mesa.

Se muestran los ocho primeros tipos manuales activos, en el orden configurado; el resto, en «Más». En modo ciego, las notas ajenas aparecen como «Bea ya ha puntuado» hasta que está la propia.

### 6.3 Teclado

| Tecla | Acción |
|---|---|
| `P` | Abrir o cerrar |
| `/` | Buscar; `↑` `↓` y `Intro` eligen |
| `1`–`8` | Tick con ese número, visible en el botón |
| `U` | Deshacer lo último hecho en este panel, tick o nota |
| `C` | Ir al primer criterio, y al siguiente |
| `←` `→` y `1`–`9`, `0` | Dentro de un criterio: mover y poner nota (`0` es 10) |
| `Esc` | Salir del buscador o del criterio; después, cerrar |

Todas pasan por `atajoPermitido` (nada mientras se escribe ni detrás de un diálogo). `P` vale siempre; las demás, con el panel abierto, esté donde esté el foco. Espacio, `N`, `R`, `A`, `M` y `V` siguen siendo del debate.

**Trampa a evitar:** tras pulsar un tick con el ratón el foco quedaría en el botón y Espacio, que es el reloj, pondría otro tick. Los botones no toman el foco con el puntero, solo con el teclado. La excepción es la nota de un criterio: al tocarla, el criterio se queda con el foco y se resalta, para que el número siguiente corrija esa nota y no ponga un tick; Espacio sigue siendo el reloj.

Los criterios son `radiogroup` con nombre; los contadores se anuncian con `aria-live="polite"`; nada depende solo del color.

### 6.4 Vista completa

**Delegaciones.** Tabla con delegación, final, rúbrica, participación, criterios evaluados, quién ha puntuado y avisos. Filtros: Todas, Sin evaluar, Me faltan, Con discrepancia y Sin nota de position paper (las que aún no ha puntuado quien mira). Al abrir una fila: notas por criterio, sesión y evaluador; participación con cuentas, topes y origen; notas de orador; comentarios; y la operación completa, «0,75 × 7,67 + 0,25 × 5,63 = 7,16». En móvil es una lista, sin desplazamiento horizontal. Las filas fuera de la vista no se pintan (`content-visibility: auto`), sin lista virtual: así el buscador del navegador y los lectores las encuentran.

**Comentarios.** Los de todas las delegaciones, agrupados por delegación, con quién lo escribió y si es general o de qué sesión. Se filtran por sesión y por persona y se buscan por texto o delegación; tocar una delegación abre su ficha. Con las notas ocultas, tampoco se ven.

**De ninguna sesión.** Bajo la rúbrica de la sesión, en la ficha y en el panel, van aparte los criterios de nota única (*position paper*) y el comentario general.

**Clasificación y premios.** Puestos con empates, el bloque «Falta por evaluar», premios con Aceptar, Cambiar y Desierto, y «Cerrar evaluación».

**Criterios y ticks.** Peso con su porcentaje resultante, orden con botones Subir y Bajar (sirven con teclado y móvil), archivar y recuperar, plantillas, puntos y topes, peso rúbrica/participación y puntos objetivo. Aplicar una plantilla enseña antes qué se añade y qué se archiva. «Descargar criterios» y «Cargar criterios» llevan la misma rúbrica a otros comités, sin notas ni nombres.

### 6.5 Estados

| Estado | Qué se ve |
|---|---|
| Sin delegaciones | «Añade delegaciones para puntuarlas» y botón a Comienzo |
| Sin notas | Lista con «—», nunca 0, y «Empieza por quien habla» |
| Sin sesión abierta | Las notas van a «Sin sesión», y se dice |
| Sin conexión | Se puede seguir; «3 cambios por enviar» |
| Acción rechazada | Vuelve al valor anterior y un aviso explica por qué |
| Cerrada | Todo en solo lectura: «Cerrada por Ana» y «Reabrir» |
| Espacio lleno | «La puntuación ha llegado a su tamaño máximo. Exporta y acorta comentarios.» |
| Fallo del panel | `WidgetErrorBoundary`: el debate no se ve afectado |

### 6.6 Exportar

Todo se genera en el navegador, también en Local.

- **CSV**: una fila por delegación con puesto, nota, estado, rúbrica, participación, cobertura, cada criterio, cada tipo (automáticos y a mano), premio y comentarios. UTF-8 con BOM; las celdas que empiezan por `=`, `+`, `-`, `@`, tabulador o retorno se neutralizan si son texto.
- **Excel**: Resumen, Notas por sesión y evaluador, Ticks (hora, autor, motivo) y Criterios con sus pesos. Una celda de Excel admite 32.767 caracteres: si los comentarios no caben, se cortan con un aviso y van enteros en la hoja Comentarios.
- **PDF**: una página de resumen y una ficha por delegación, con el estilo de `committeeReportGenerator`.

Opciones: con o sin nombres de evaluadores, y «Solo comentarios» para devolver a los delegados una ficha sin notas ni puestos. Los pesos usados van siempre incluidos. Los archivos se marcan «Confidencial, solo Mesa y organización», salvo esa ficha.

## 7. Fases y aceptación

### Fase 1: motor y servidor

Archivos: `shared/puntuacion.mjs` (nuevo), `shared/debate.mjs`, `services/committeeState.js`, `services/documents.js`, `realtime/{debate,live}.js`, `realtime/handlers/{committee,conference,teams}.js`, ruta de sala rápida, `src/services/liveRoom.js`, `src/context/SessionContext.jsx`, `src/utils/{sessionValidator,puntuacion}.js`.

Se da por buena cuando hay pruebas que demuestran:

1. **Idempotencia**: cada acción repetida deja el mismo estado.
2. **Conmutación** (fast-check): cualquier orden de acciones sobre registros o campos distintos da el mismo resultado, y `applyOps(antes, diffOps(antes, después))` es igual a `después`.
3. **Dos Mesas reales** por socket, puntuando a la vez, acaban con el mismo estado y sin perder nada; también tras un corte y reenvío.
4. **Identidad**: un cliente con PIN que envía `a: 'p…'` queda registrado con su `m…`; un perfil no puede escribir en la hoja de otro.
5. **Permisos**: `staff`, `delegate`, `observer` y `faculty` reciben 403 en cada `PUNTUACION_ACTIONS`.
6. **Privacidad**: con un texto único en un comentario, se capturan todos los mensajes de cada rol sin permiso (entrar, resincronizar, envíos, importación, `committee.get`, `teams.performance`, Backroom) y no aparece. Lo mismo para `mediaNotas` y `ajustesHistorico`, y las Mesas siguen recibiéndolos.
7. **Persistencia**: parar y arrancar el servidor conserva todo, incluidas las acciones aún no volcadas.
8. **Tamaño**: el caso 200 × 5 × 3 se guarda, exporta e importa; por encima de 700 KB se rechaza sin perder nada y deshacer sigue funcionando.
9. **Fórmula**: el ejemplo de 4.3 da 7,16; una prueba por cada fila de 4.2; empates.
10. **Automáticos**: renombrar, borrar y recuperar, nombres iguales, descartar un hecho, cambiar el resultado de una moción y abrir otro borrador de resolución.
11. **Compatibilidad**: un respaldo de `main` se carga igual; ida y vuelta sin pérdida; Local → Online conserva notas y hechos.
12. `npm run verify` y `npm --prefix backend/luax run test:load` pasan.

### 7.1 Lo que la fase 2 encuentra hecho

- `useSession()`: `puntuacion` (o `null` si nadie ha puntuado), `historicoEnmiendas` y `puntuador`, con `evaluador`, `puntuarMarca`, `quitarMarca`, `puntuarNota`, `anotarHoja`, `guardarElementoPuntuacion`, `ajustarPuntuacion`, `aplicarPlantillaPuntuacion`, `nombrarEvaluador` y `usarAsiento` (`src/hooks/usePuntuador.js`). Cada función devuelve `{ ok, motivo? }`, y el texto del motivo es `scoring.errors.<motivo>`. `liveRoom.luaxScoring.length` son los cambios por enviar.
- `src/utils/puntuacion.js`: `calcularPuntuacion`, `proponerPremios`, `pendientesDe`, `ultimaMarcaDe`, `nombreElemento`.
- `src/utils/puntuacionExport.js`: `puntuacionCSV`, `puntuacionExcel`, `criteriosParaCompartir`, `leerCriterios`. El PDF es de la fase 2: `src/utils/puntuacionPdf.js`.
- Textos de serie en `scoring.*`, en español e inglés.
- `scripts/scoring.browser.mjs`: dos Mesas reales y el resto de roles en Chromium.

**Límite conocido.** Lo puntuado sin conexión sobrevive a una recarga (3.1). Si el navegador borra sus datos, o en una ventana privada que se cierra, se pierde lo que aún no se había enviado.

### 7.2 Dónde está la interfaz

- `src/components/scoring/`: `PanelRapido`, `VistaPuntuacion` (con `Comentarios`, `FichaDelegacion`, `ClasificacionPremios`, `CriteriosTicks` y `Exportar`), y lo común: `Rubrica`, `Evaluador`, `usePuntuacion` (un solo cálculo para todos) y `scoring.css`. Se descarga al abrir el panel o la vista.
- `src/hooks/usePuntuarUi.js`: si las notas están ocultas y qué se ve en Info. `Dashboard` abre el panel y lo cierra al presentar.
- `HistoricoYPuntuacion` es el widget de Info de la Mesa. Mesa privada usa `HistoricoDelegaciones` y `VistaPuntuacion` en pestañas distintas, y `PanelRapido` fijo junto al debate. Ahí el panel solo enseña a quien habla, sin buscador ni otras delegaciones: si cambia el orador, cambia con él, salvo que se esté escribiendo un comentario o un motivo. A las demás se las puntúa en la pestaña Puntuación.
- En el Histórico, + y − ponen y quitan un tick de POI. Con el filtro en otro día o sesión, son un ajuste del Histórico que no puntúa, y se suman a los ticks. Los ajustes (`ajustesHistorico`, acción `ajustarHistorico`) son del comité: el servidor los guarda y los reparte solo a la Mesa y la organización.
- `src/hooks/useConfirmarSustitucion.js`: la confirmación, con respaldo previo, antes de que un archivo sustituya la puntuación.
- `scripts/scoring-panel.browser.mjs` recorre todo como lo haría una Mesa; `scripts/scoring-comments.browser.mjs`, los comentarios y el *position paper*.

### Fase 2: interfaz

Panel rápido, vista completa, configuración, premios, PDF y botones de exportar, +/− del Histórico, textos es/en y política de privacidad. Depende de la fase 1.

Se da por buena cuando:

1. Con el panel abierto, un tick a quien habla es **1 toque**; a otra delegación, **2**, o buscar y 1. Una nota de rúbrica, 1 toque con la rúbrica desplegada.
2. A 375 × 812 el panel lleva el reloj en su cabecera (tapa el del tablero), no hay desplazamiento horizontal y los botones miden al menos 44 px.
3. Con 10, 60 y 200 delegaciones, el contador cambia en menos de 100 ms y la lista se desplaza sin saltos.
4. Los atajos del debate funcionan con el panel abierto y Espacio nunca pone un tick.
5. Los ocho estados de 6.5 se ven bien en claro y oscuro, en español e inglés, a 1440 y 375 px.
6. Todo se puede hacer con teclado, con foco visible y nombres accesibles.
7. Abierta la pantalla de sala y los modos de presentación, su contenido no incluye ninguna nota ni tick.
8. CSV, Excel y PDF se abren, coinciden con la pantalla y resisten un país llamado `=1+1`.
9. `navbar-layout`, `phone-layout`, `room-screen` y `first-load` siguen pasando, y hay una prueba de navegador nueva con dos Mesas puntuando.

## 8. Descartado

- **Tablas nuevas en PostgreSQL**: exigirían migración y otra vía de sincronización para lo que cabe en el estado privado.
- **Guardar los hechos automáticos como marcas**: habría que mantenerlos al día y se duplicarían.
- **Normalizar notas entre evaluadores**: con dos o tres Mesas distorsiona y no se puede explicar. Se enseña la discrepancia.
- **Mostrar notas a delegados**: queda fuera; existe la ficha de comentarios.

## 9. Pregunta para el propietario

**¿Qué es un ROI en tus comités?** openMUN no lo define en ningún sitio y se usa de varias formas. Se entrega como tick «ROI», 1 punto, con nombre y puntos editables, así que no bloquea nada.
