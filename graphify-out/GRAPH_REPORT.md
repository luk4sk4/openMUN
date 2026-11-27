# Graph Report - openMUN  (2026-11-27)

## Corpus Check
- 244 files · ~347,639 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 25 file(s) not represented in the graph (top: .css 14, .example 3, (none) 3)

## Summary
- 1089 nodes · 3320 edges · 52 communities (43 shown, 9 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 92 edges (avg confidence: 0.85)
- Token cost: 239,487 input · 0 output

## Community Hubs (Navigation)
- UI Shell & Contexts
- Conference Data Services
- P2P & LUAX Transport
- App Routing & Views
- Legacy Local Backend
- Country Management UI
- Speaker Notes & Reports
- Design System Docs
- Resolutions & Amendments
- LUAX Migration Docs
- Postgres Import & Migrate
- Committee State Relay
- Dashboard Banners
- Frontend Dependencies
- Socket Checklist & History
- Backend Auth Routes
- Backend Dependencies
- Widget Sidebar Catalog
- Frontend Check Scripts
- Widget Grid Layout
- Timers & Fullscreen
- Widget Registry
- LUAX Server Startup
- Note Relay Moderation
- Postgres Docker Compose
- Debate Timers & Audio
- Crisis Backroom
- Fixed Layout Tests
- Brand Icon Set
- Voting Widgets
- Interactive Whiteboard
- Country Flags
- Socket Server Tests
- Translation Tests
- Build Tooling
- Notices Module
- Root Error Boundary
- Speakers & Motions Widgets
- Widget Error Boundary
- Voting World Map
- Dashboard Tabs & Hotkeys
- Cutover Script
- Frontend npm Scripts
- Backend npm Scripts
- Debate Save Queue
- Rollback Script
- Legacy Notice Helpers
- Gavel Images
- Social Icon Sprite
- World Map SVG

## God Nodes (most connected - your core abstractions)
1. `react` - 114 edges
2. `react-i18next` - 84 edges
3. `lucide-react` - 75 edges
4. `useSession()` - 69 edges
5. `useAccessibility()` - 47 edges
6. `NetworkService` - 39 edges
7. `CountryFlag()` - 37 edges
8. `httpError()` - 32 edges
9. `useP2P()` - 31 edges
10. `SecretariatView()` - 29 edges

## Surprising Connections (you probably didn't know these)
- `Conference Backup 2.1 and historial-respaldo Endpoint` --semantically_similar_to--> `LocalStorage Persistence and JSON/XLSX Backup`  [INFERRED] [semantically similar]
  backend/luax/README.md → README.md
- `Server-Side Message Moderation by Persisted ID` --semantically_similar_to--> `Staff Note Moderation (pending/approved/rejected/delivered)`  [INFERRED] [semantically similar]
  backend/luax/README.md → docs/note-approval.md
- `Privacy-by-Design Claims (Local Storage, No Third Parties)` --conceptually_related_to--> `New Backend openmun-backend (127.0.0.1:3005)`  [AMBIGUOUS]
  index.html → docs/MIGRACION_LUAX.md
- `Security and Durability Requirements` --rationale_for--> `PIN Verifiers with PIN_PEPPER and rotate-pins`  [INFERRED]
  docs/MIGRACION_LUAX.md → backend/luax/README.md
- `Frontend Contract Compatibility Matrix` --conceptually_related_to--> `Staff Checklist API`  [INFERRED]
  docs/MIGRACION_LUAX.md → backend/luax/README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **OpenMUN Design System Enforcement** — agents_mandatory_design_check, _agents_skills_openmun_design_skill, _agents_skills_openmun_design_skill_pre_change_checklist, docs_guia_diseno, docs_guia_diseno_design_tokens, docs_guia_diseno_accent_vs_button, docs_guia_diseno_state_colors, docs_guia_diseno_flat_surfaces [EXTRACTED 1.00]
- **LUAX SQLite to PostgreSQL Cutover Flow** — docs_migracion_luax_backup_rehearsal, docs_migracion_luax_importer_rules, docs_migracion_luax_sequence_reset, docs_migracion_luax_cutover_procedure, docs_migracion_luax_rollback, docs_migracion_luax_legacy_backend, docs_migracion_luax_new_backend [EXTRACTED 1.00]
- **Public Privacy-First Positioning** — index_privacy_claims, readme_localstorage_persistence, public_humans, public_llms, readme_agplv3_license [INFERRED 0.75]
- **OpenMUN logo rendered at multiple icon sizes (favicons, PWA/Android, Apple touch)** — public_favicon_openmun_brand_logo, public_favicon_image, public_android_chrome_192x192_image, public_android_chrome_512x512_image, public_apple_touch_icon_image, public_favicon_144x144_image, public_favicon_16x16_image, public_favicon_32x32_image, public_favicon_48x48_image, public_favicon_96x96_image, public_logo_image [INFERRED 0.95]

## Communities (52 total, 9 thin omitted)

### Community 0 - "UI Shell & Contexts"
Cohesion: 0.09
Nodes (75): lucide-react, react, react-i18next, ConferenceBanner(), LanguageSelector(), OpenMunLogo(), ConsoleNavbar(), DashboardNavbar() (+67 more)

### Community 1 - "Conference Data Services"
Cohesion: 0.07
Nodes (53): CONFETTI_COLORS, ConfettiAnimation(), GavelAnimation(), exportarCsvEquipos(), formatTiempo(), getTeamPinsStorage(), RendimientoEquiposTab(), saveTeamPinsStorage() (+45 more)

### Community 2 - "P2P & LUAX Transport"
Cohesion: 0.07
Nodes (21): Isolated Backup and Rehearsal Procedure, createLuaxAccess(), authenticate(), current(), request(), LUAX_API_URL, luaxAccess, acknowledged() (+13 more)

### Community 3 - "App Routing & Views"
Cohesion: 0.07
Nodes (46): App(), AppContent(), BackroomView, ConferenceView, CreateConferenceView, Dashboard, DelegateView, JoinSessionView (+38 more)

### Community 4 - "Legacy Local Backend"
Cohesion: 0.04
Nodes (43): app, cors, express, http, { instrument }, io, nodemailer, noteRelay (+35 more)

### Community 5 - "Country Management UI"
Cohesion: 0.09
Nodes (27): VirtualizedList(), EditarPaisModal(), PAISES_POPULARES_ISO, autodetectarBanderaYVeto(), detectarColumnasTabla(), dividirLineaCSV(), esCeldaBandera(), esHeaderBandera() (+19 more)

### Community 6 - "Speaker Notes & Reports"
Cohesion: 0.10
Nodes (33): primera, restored, segunda, sesiones, state, tercera, SCORE_VALUES, SpeakerNotesPanel() (+25 more)

### Community 7 - "Design System Docs"
Cohesion: 0.08
Nodes (28): openmun-design Skill, Bolt Performance Journal, Conference Backup 2.1 and historial-respaldo Endpoint, Guía de diseño de OpenMUN, Comienzo Tab as Design Reference, Component Patterns (Buttons, Fields, Lists, Empty/Error States), Design Tokens (CSS Variables), 12-Column Fixed Grid and 4-32px Spacing Scale (+20 more)

### Community 8 - "Resolutions & Amendments"
Cohesion: 0.12
Nodes (26): ControladorEnmiendas(), ArticuloItem, BuzonPropuestasModal(), ConfiguradorApartadosModal(), EnmiendaCard, ProponerEnmiendaModal(), SeleccionEnmienda(), VistaConsolidadaOficial() (+18 more)

### Community 9 - "LUAX Migration Docs"
Cohesion: 0.11
Nodes (34): OpenMUN Agent Guidelines (AGENTS.md), LUAX Active Release Code Layout, LUAX New Backend README, Session Access Contract (Bearer token, PIN roles, BOOTSTRAP_TOKEN), Least-Privilege App Role (openmun_app, app-grants.sql), luax-join / luax-command / luax-snapshot Transport, Server-Side Message Moderation by Persisted ID, PIN Verifiers with PIN_PEPPER and rotate-pins (+26 more)

### Community 10 - "Postgres Import & Migrate"
Cohesion: 0.09
Nodes (22): databaseConfig(), { Pool }, { createHash }, date(), importSnapshot(), { readFileSync }, readSnapshot(), { spawnSync } (+14 more)

### Community 11 - "Committee State Relay"
Cohesion: 0.13
Nodes (22): ALLOWED_COMITE_COLUMNS, ALLOWED_CONF_COLUMNS, chairState(), cleanJson(), privateState(), publicKeys, publicState(), actions (+14 more)

### Community 12 - "Dashboard Banners"
Cohesion: 0.14
Nodes (20): LibreWidgetBanner(), CATEGORIAS, PermanentCrisisBanner(), FullscreenMenu(), AvisosModal(), useDashboardP2P(), useFullscreen(), useGlobalHotkeys() (+12 more)

### Community 13 - "Frontend Dependencies"
Cohesion: 0.11
Nodes (24): dependencies, docx@^9.7.1, jspdf@^4.2.1, lucide-react@^1.31.0, mammoth@^1.12.1, pdfjs-dist@^6.2.108, qrcode.react@^4.2.0, react@^19.2.8 (+16 more)

### Community 14 - "Socket Checklist & History"
Cohesion: 0.22
Nodes (18): registerChecklist(), taskId(), registerCommitteeHistory(), roles, validate(), routes(), registerManagement(), committee() (+10 more)

### Community 15 - "Backend Auth Routes"
Cohesion: 0.17
Nodes (17): committeeRoles, noteRoles, { Router }, { timingSafeEqual }, { randomUUID }, registerParticipants(), { createHash, createHmac, randomBytes, scrypt, timingSafeEqual }, createLoginLimiter() (+9 more)

### Community 16 - "Backend Dependencies"
Cohesion: 0.13
Nodes (18): author, dependencies, cors@^2.8.6, express@^5.3.0, pg@^8.23.1, socket.io@^4.8.4, socket.io-client@^4.8.4, description (+10 more)

### Community 17 - "Widget Sidebar Catalog"
Cohesion: 0.12
Nodes (10): CANONICAL_WIDGET_IDS, CATEGORY_LABEL_KEYS, DEFAULT_WIDGETS_BY_TAB, RECOMMENDED_BY_TAB, StylizedToggle(), WidgetSidebar(), ICON_MAP, PLANTILLAS_WIDGETS (+2 more)

### Community 18 - "Frontend Check Scripts"
Cohesion: 0.16
Nodes (7): react-dom@^19.2.8, react-dom, vite, agenda, approved, rejected, rejectedInput

### Community 19 - "Widget Grid Layout"
Cohesion: 0.20
Nodes (12): WidgetCard(), WidgetGridBoard(), WIDGET_METADATA, WidgetRegistry, useGridLayout(), FIXED_LAYOUTS, FULLSCREEN_LAYOUTS, COLS (+4 more)

### Community 20 - "Timers & Fullscreen"
Cohesion: 0.33
Nodes (9): FloatingPipTimer(), FullscreenButtonDropdown(), ExportSessionModal(), CronometroDual(), CronometroOnlyTime(), CronometroPrincipal(), useSession(), useDebateRunning() (+1 more)

### Community 21 - "Widget Registry"
Cohesion: 0.15
Nodes (15): AnadirPaises(), normalizar(), PRESETS_RAPIDOS, AnadirPaises, AnadirPaisesDebate(), AnadirPaisesGSL(), ControladorEnmiendas, CronometroDual (+7 more)

### Community 22 - "LUAX Server Startup"
Cohesion: 0.21
Nodes (10): cors, createServer(), express, http, runCleanup(), { Server }, cleanup(), createSessions() (+2 more)

### Community 23 - "Note Relay Moderation"
Cohesion: 0.14
Nodes (6): createNoteRelay(), { gunzipSync }, { createNoteRelay }, loadService(), setup(), source

### Community 24 - "Postgres Docker Compose"
Cohesion: 0.14
Nodes (13): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, container_name, environment, image, ports, restart (+5 more)

### Community 25 - "Debate Timers & Audio"
Cohesion: 0.25
Nodes (10): SecretariatDebateTimer(), PRESETS, PALETA_COLORES, SelectorAleatorio(), CronometroEnmiendas, SelectorAleatorio, getAudioContext(), playFanfareSound() (+2 more)

### Community 26 - "Crisis Backroom"
Cohesion: 0.24
Nodes (12): BackroomView(), CATEGORIAS_CRISIS, FOTOS_PRESET, GestorCrisis(), PLANTILLAS_CRISIS, CANALES_PRESET, CATEGORIAS, TeleNoticiasCrisis() (+4 more)

### Community 27 - "Fixed Layout Tests"
Cohesion: 0.15
Nodes (12): debateTimerOnlyCols, debateTimerOnlyIds, debateWithAdderCols, debateWithAdderIds, debateWithLeftCols, debateWithLeftIds, gslTimerOnlyCols, gslTimerOnlyIds (+4 more)

### Community 28 - "Brand Icon Set"
Cohesion: 0.17
Nodes (12): android-chrome-192x192.png (OpenMUN logo app icon), android-chrome-512x512.png (OpenMUN logo app icon), apple-touch-icon.png (OpenMUN logo iOS icon), favicon-144x144.png (OpenMUN logo), favicon-16x16.png (OpenMUN logo), favicon-32x32.png (OpenMUN logo), favicon-48x48.png (OpenMUN logo), favicon-96x96.png (OpenMUN logo) (+4 more)

### Community 29 - "Voting Widgets"
Cohesion: 0.29
Nodes (9): CronometroEnmiendas, MiniVotacion(), PanelEnmiendasVotacion(), BotonesConDerechos(), DURACIONES, ListaDerechos(), ListaDerechosContent(), MiniVotacion (+1 more)

### Community 30 - "Interactive Whiteboard"
Cohesion: 0.18
Nodes (8): BLACKBOARD_SVG, BRUSH_SIZES, PizarraInteractiva(), PRESET_BACKGROUNDS, PRESET_COLORS, TACTICAL_RADAR_SVG, WHITEBOARD_SVG, PizarraInteractiva

### Community 31 - "Country Flags"
Cohesion: 0.33
Nodes (8): CountryFlag(), SIZES, normalizar(), QuickAddCountryModal(), generarColorAvatar(), getFlagImageUrl(), isoToEmoji(), obtenerIniciales()

### Community 32 - "Socket Server Tests"
Cohesion: 0.22
Nodes (8): assert, env, { io }, member(), { once }, query(), request(), { test }

### Community 33 - "Translation Tests"
Cohesion: 0.24
Nodes (8): i18next@^26.3.6, i18next, dictionaries, flat, flatten(), read(), root, walk()

### Community 34 - "Build Tooling"
Cohesion: 0.22
Nodes (8): devDependencies, oxlint@^1.75.0, vite@^8.2.0, vite-plugin-pwa@^1.3.0, @vitejs/plugin-react@^6.0.4, oxlint, vite-plugin-pwa, @vitejs/plugin-react

### Community 35 - "Notices Module"
Cohesion: 0.39
Nodes (7): canReadNotice(), noticeTarget(), noticeView(), registerNotices(), modify(), assert, { test }

### Community 37 - "Speakers & Motions Widgets"
Cohesion: 0.39
Nodes (5): EmptyState(), ListaOradores(), PizarraMociones(), ListaOradores, PizarraMociones

### Community 39 - "Voting World Map"
Cohesion: 0.39
Nodes (7): MapaVotacion(), normalizar(), PARSED_WORLD_PATHS, resolvePathIso(), SVG_NAME_TO_ISO, MapaVotacion, DICCIONARIO_PAISES_ISO

### Community 40 - "Dashboard Tabs & Hotkeys"
Cohesion: 0.47
Nodes (3): DASHBOARD_TABS, TAB_CONFIG, TAB_TITLES

### Community 41 - "Cutover Script"
Cohesion: 0.50
Nodes (4): log(), MIGRATION_DB_PASSWORD, MIGRATION_DB_USER, cutover.sh script

### Community 42 - "Frontend npm Scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, lint, preview

### Community 43 - "Backend npm Scripts"
Cohesion: 0.50
Nodes (4): scripts, migrate, start, test

### Community 44 - "Debate Save Queue"
Cohesion: 0.67
Nodes (3): createDebateQueue(), flush(), schedule()

## Ambiguous Edges - Review These
- `New Backend openmun-backend (127.0.0.1:3005)` → `Privacy-by-Design Claims (Local Storage, No Third Parties)`  [AMBIGUOUS]
  index.html · relation: conceptually_related_to
- `Privacy-by-Design Claims (Local Storage, No Third Parties)` → `Cloudflare Web Analytics Beacon`  [AMBIGUOUS]
  index.html · relation: conceptually_related_to
- `Privacy-by-Design Claims (Local Storage, No Third Parties)` → `llms.txt`  [AMBIGUOUS]
  public/llms.txt · relation: conceptually_related_to

## Knowledge Gaps
- **23 isolated node(s):** `MIGRATION_DB_USER`, `MIGRATION_DB_PASSWORD`, `Bolt Performance Journal`, `Internationalization (react-i18next, es/en)`, `lucide-react Iconography` (+18 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 318 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `UI Shell & Contexts` to `Conference Data Services`, `App Routing & Views`, `Country Management UI`, `Speaker Notes & Reports`, `Resolutions & Amendments`, `Dashboard Banners`, `Frontend Dependencies`, `Widget Sidebar Catalog`, `Frontend Check Scripts`, `Widget Grid Layout`, `Timers & Fullscreen`, `Widget Registry`, `Debate Timers & Audio`, `Crisis Backroom`, `Voting Widgets`, `Interactive Whiteboard`, `Country Flags`, `Speakers & Motions Widgets`, `Voting World Map`, `Dashboard Tabs & Hotkeys`?**
  _High betweenness centrality (0.190) - this node is a cross-community bridge._
- **What connects `MIGRATION_DB_USER`, `MIGRATION_DB_PASSWORD`, `Bolt Performance Journal` to the rest of the system?**
  _23 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `UI Shell & Contexts` be split into smaller, more focused modules?**
  _Cohesion score 0.08585434173669468 - nodes in this community are weakly interconnected._
- **Why does `Staff Note Moderation (pending/approved/rejected/delivered)` connect `LUAX Migration Docs` to `UI Shell & Contexts`, `P2P & LUAX Transport`?**
  _High betweenness centrality (0.098) - this node is a cross-community bridge._
- **Should `Conference Data Services` be split into smaller, more focused modules?**
  _Cohesion score 0.06841046277665996 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `New Backend openmun-backend (127.0.0.1:3005)` and `Privacy-by-Design Claims (Local Storage, No Third Parties)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `Privacy-by-Design Claims (Local Storage, No Third Parties)` and `Cloudflare Web Analytics Beacon`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._