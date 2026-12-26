# 🌐 openMUN

**The Modern, Modular & Real-Time Model United Nations Chairing Platform**

[![React](https://img.shields.io/badge/React-19.x-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.x-010101?logo=socketdotio&logoColor=white)](https://socket.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![i18next](https://img.shields.io/badge/i18n-react--i18next-26A69A?logo=i18next&logoColor=white)](https://react.i18next.com/)
[![License: GNU AGPLv3](https://img.shields.io/badge/License-AGPLv3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

*Una plataforma integral, modular y en tiempo real para mesas directivas (Chairs), delegaciones y gabinetes de crisis en Modelos de Naciones Unidas.*

**[Abrir openMUN → openmun.app](https://openmun.app)**

[Características](#características-principales) •
[Vistas y Roles](#-vistas-y-roles-multidispositivo) •
[Módulos y Widgets](#-módulos-y-widgets-disponibles) •
[Sincronización y Nube](#-sincronización-en-tiempo-real-y-nube) •
[Accesibilidad e Idiomas](#-accesibilidad-e-internacionalización) •
[Instalación](#-instalación-y-despliegue) •
[Estructura](#-estructura-del-proyecto) •
[Licencia](#-licencia)

---

## 📌 Descripción

**openMUN** es una suite moderna para la gestión y proyección en vivo de comités de Model United Nations (MUN). Diseñada para optimizar el flujo de trabajo parlamentario, openMUN combina un sistema de **widgets modulares y arrastrables**, salas en vivo en las que cada persona participa desde su dispositivo, una **pantalla de sala** para el proyector, soporte para **múltiples idiomas**, simulación de **crisis en tiempo real** y herramientas avanzadas de votación, cronómetros y control de quórum.

---

## Características Principales

- ⏱️ **Cronómetros Dinámicos y Precisos**:
  - Cronómetro Principal con alertas sonoras y visuales.
  - Cronómetro Dual para debates moderados e inmoderados (tiempo total de debate + tiempo por orador).
  - Cronómetro Minimalista flotante / sólo tiempo.
- 📋 **Lista General de Oradores (GSL)**:
  - Cola dinámica de oradores con gestión de cesiones (*yields* a mesa, a otra delegación o a preguntas).
  - Búsqueda instantánea y adición de delegaciones.
- 🏛️ **Gestión de Quórum y Asistencia**:
  - Matriz de países con estados: *Presente*, *Presente y Votando* y *Ausente*.
  - Cálculo automático y en tiempo real de mayorías (Simple, 2/3, Mayoría Cualificada).
- 🗳️ **Sistema Oficial de Votaciones y Mapas**:
  - Modos de votación Procedimental y Sustantiva, con pase de lista, mano alzada o voto desde el móvil.
  - Las reglas las pone la Mesa: mínimo de votos, observadores, veto y la última palabra sobre el resultado.
  - Cada votación queda registrada, con quién votó qué, en Info y en el acta.
  - Opciones de *A favor*, *En contra*, *Abstención* y *Pase* con registro de segundas rondas.
  - Visualización gráfica de resultados y Mapa de Votación interactivo.
- 💡 **Pizarra de Mociones**:
  - Registro de mociones de debate moderado, inmoderado, suspensión de sesión, etc.
  - Ordenación automática por jerarquía parlamentaria y flujo de votación.
- 🚨 **Gabinete y Módulo de Crisis**:
  - Gestor de eventos de crisis con publicaciones programadas o inmediatas.
  - Widget de Telenoticias / Noticiero TV (*Breaking News*) y cintillo permanente de noticias.
- 💾 **Almacenamiento Seguro y Respaldo Local**:
  - En modo **Local**, la sesión se guarda solo en el navegador (LocalStorage), sin servidor.
  - En modo **Online**, el estado de la sala se guarda en el servidor de openMUN (PostgreSQL).
  - Exportación e importación completa en formato JSON y plantillas Excel (`.xlsx`).
- 🔄 **Salas en vivo**:
  - Se entra con un código QR o el código de la sala; el servidor guarda el estado y todos ven lo mismo.
  - Un solo reloj por comité: una recarga, otra pestaña u otra Mesa muestran siempre el mismo tiempo.
- 📵 **Móviles opcionales**:
  - La Mesa puede llevar el comité entero desde su ordenador, sin sala ni móviles: apunta a quien levanta la placa, anota las mociones y cuenta los votos.
  - Con sala, decide si se puede pedir la palabra, proponer mociones, votar o mandar notas desde ellos.
- 📽️ **Pantalla de sala**:
  - Una segunda ventana para el proyector con quién habla, el tiempo, los siguientes y la votación, mientras la Mesa sigue en su panel.
- 🌐 **Internacionalización (i18n)**:
  - Soporte completo para múltiples idiomas (Español e Inglés) con conmutación dinámica.
- ♿ **Accesibilidad Integral**:
  - Soporte para tipografía **OpenDyslexic**.
  - Modos de corrección cromática para daltonismo (Protanopia, Deuteranopia, Tritanopia).
  - Modos Claro y Oscuro de alto contraste optimizados para proyectores.

---

## 👥 Vistas y Roles Multidispositivo

openMUN se adapta a cada participante del debate:

| Rol / Vista | Descripción |
| :--- | :--- |
| **Mesa Directiva (Chair)** | Panel de control integral con sistema drag-and-drop para gestionar tiempos, listas, mociones y votaciones. |
| **Mesa privada** | La segunda pantalla de los chairs: llevan el debate, puntúan y, con sala, atienden los mensajes del comité y de la conferencia mientras la principal se proyecta. |
| **Delegación (Delegate View)** | Pantalla para delegados con información en vivo del orador actual, tiempos restantes, mociones activas y alertas. |
| **Gabinete de Crisis (Backroom)** | Entorno especializado para el equipo de crisis para redactar actualizaciones, enviar alertas y gestionar noticias. |

---

## 🧩 Módulos y Widgets Disponibles

El dashboard modular permite organizar el espacio de trabajo con una cuadrícula adaptable:

- **Establecer Agenda**: Configuración del comité, tema, orden del día e información general.
- **Importar Países**: Carga masiva mediante plantillas Excel (`.xlsx`) o configuración manual.
- **Lista de Oradores (GSL)**: Turnos de oradores, alertas de tiempo y cesiones.
- **Cronómetro Dual**: Control coordinado de debates moderados e inmoderados.
- **Cronómetro Principal & Minimalista**: Temporizadores versátiles para cualquier intervención o caucus.
- **Pizarra de Mociones**: Gestión, orden jerárquico y votación de mociones.
- **Votación Oficial & Mapa de Votos**: Votaciones nominales o a mano alzada con cálculo de mayorías y vista de mapa.
- **Matriz de Países**: Panel en vivo de asistencia, quórum y estados de voto.
- **Histórico de Delegaciones**: Estadísticas y registro de intervenciones por país.
- **Selector Aleatorio**: Ruleta / generador aleatorio para turnos de preguntas o intervenciones sorpresivas.
- **Gestor de Crisis & Noticiero TV**: Emisión de comunicados, alertas urgentes y cintillos estilo telediario.
- **Pizarra Interactiva**: Espacio de notas, acuerdos y lluvia de ideas en vivo.

---

## 📡 Sincronización en Tiempo Real y Nube

### 1. Salas en vivo
1. En la barra superior, pasa de **Local** a **Online**.
2. Comparte el código **QR** o el **código de la sala** con delegaciones, Staff y Backroom.
3. Todos los cambios (oradores, cronómetros, votaciones, crisis) llegan al momento. Cómo funciona: [docs/COMUNICACION_EN_VIVO.md](docs/COMUNICACION_EN_VIVO.md).

### 2. Cómo viajan los datos
- Todos los dispositivos hablan con un único servidor (Node.js, Express y Socket.IO); no hay conexiones directas entre navegadores.
- El servidor comprueba los permisos de cada rol, guarda la acción en PostgreSQL y después la reparte a toda la sala.
- **Guardar en la nube** conserva las sesiones de la Mesa en esa misma base de datos.

### 3. Respaldo y Restauración de Sesiones
- Guarda copias de seguridad de las sesiones activas descargando el archivo `.json` de debate con un solo clic.
- Carga sesiones previas desde cualquier equipo importando el archivo sin perder configuraciones ni historiales de comités.

---

## 🎨 Accesibilidad e Internacionalización

openMUN prioriza la inclusión en el entorno académico y de debate:
- **Idiomas**: Alterna entre Español e Inglés desde el selector de idioma en la barra de navegación.
- **Filtros de Visión**: Ajustes dedicados para acromatopsia, protanopia, deuteranopia y tritanopia.
- **Tipografía OpenDyslexic**: Facilita la lectura a usuarios con dislexia.
- **Temas Visuales**: Paletas de alto contraste Claro y Oscuro para salones con luz directa o baja iluminación.

---

## 🚀 Instalación y Despliegue

### Requisitos Previos
- [Node.js](https://nodejs.org/) (v22.12 o superior)
- Gestor de paquetes: `npm`, `pnpm` o `yarn`

### Pasos de Instalación

1. **Clonar el repositorio:**
   ```bash
   git clone https://github.com/luk4sk4/openMUN.git
   cd openMUN
   ```

2. **Instalar dependencias:**
   ```bash
   npm install
   ```

3. **Iniciar el entorno de desarrollo:**
   ```bash
   npm run dev
   ```
   Abre tu navegador en `http://localhost:5173`. Sin servidor, la Mesa funciona en modo Local.

4. **Compilar para producción:**
   ```bash
   npm run build
   ```

5. **Previsualizar la compilación:**
   ```bash
   npm run preview
   ```

### Con salas en vivo (servidor de desarrollo)

El servidor de `backend/luax` arranca con una base de datos en memoria, así que no hace falta instalar PostgreSQL. Los datos se pierden al cerrarlo.

1. Instala sus dependencias y arráncalo en `http://127.0.0.1:3005`:
   ```bash
   npm --prefix backend/luax install
   node backend/luax/scripts/dev.js
   ```
2. Crea un archivo `.env.local` en la raíz con esta línea:
   ```text
   VITE_LUAX_API_URL=http://127.0.0.1:3005
   ```
3. En otra terminal, ejecuta `npm run dev`.

Para desplegarlo con PostgreSQL, consulta [backend/luax/README.md](backend/luax/README.md).

---

## 📂 Estructura del Proyecto

```text
openMUN/
├── backend/luax/           # Servidor: Express, Socket.IO y PostgreSQL
├── docs/                   # Guías de comunicación en vivo, diseño y despliegue
├── public/                 # Recursos públicos, plantillas y assets estáticos
├── src/
│   ├── assets/             # Banderas, iconos y recursos multimedia
│   ├── components/
│   │   ├── common/         # Componentes transversales (Logo, Selector Idioma, Banners)
│   │   ├── modals/         # Ventanas (sala en vivo, nube, accesibilidad, edición)
│   │   ├── room/           # Pantalla de sala y línea de estado de la delegación
│   │   ├── pages/          # Páginas principales (HomePage, etc.)
│   │   ├── panels/         # Barras laterales y paneles de configuración
│   │   ├── views/          # Vistas por rol (Delegate, Secretariat, Backroom, Join)
│   │   └── widgets/        # Widgets modulares de debate, votación y crisis
│   ├── config/             # Layouts maestros y configuraciones predeterminadas
│   ├── context/            # Contextos React (sesión, sala en vivo, accesibilidad, etc.)
│   ├── languages/          # Archivos de traducción i18n (es.json, en.json)
│   ├── layouts/            # Sistema de cuadrícula y layout Dashboard
│   ├── plantillas/         # Plantillas de importación de comités
│   ├── services/           # Conexión con el servidor, almacenamiento y sincronización
│   ├── utils/              # Utilidades de cálculo, quórum y formato
│   ├── App.jsx             # Enrutador de vistas y punto principal de la app
│   └── main.jsx            # Entrada de inicialización e i18n
├── package.json
└── README.md
```

---

## 📄 Licencia

Este proyecto está licenciado bajo los términos de la **GNU Affero General Public License v3.0 (AGPLv3)**. Consulta el archivo `LICENSE` para más detalles.
