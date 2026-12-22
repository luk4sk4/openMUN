# OpenMUN UX/UI audit — November 2026

Reviewed on 27 November 2026 against `pruebas.openmun.app`, the code at commit `46ddd9e`, and the free MUN Command session app. Backend and realtime code were out of scope. The changes listed here are on branch `feat/ux-redesign`.

## What we took from MUN Command

MUN Command (mymun) keeps a chair's screen simple in four ways that OpenMUN can copy without losing features:

- **Live counts stay visible.** The present count and the simple and two-thirds majorities sit in a pill next to the current mode.
- **One main action per mode.** The timer and the current speaker dominate the screen, and the other controls are quieter.
- **Every empty state names the next step**, for example "No one is marked present yet → Conduct roll call".
- **Roll call uses compact P / PV / A buttons** for each country.

OpenMUN already does better in several places:

- Joining needs no account; a code or QR link is enough. MUN Command needs an emailed key and an account.
- Sessions save automatically.
- OpenMUN has a dark theme, accessibility settings, and secretariat, staff and backroom roles.

Sources:

- https://mymun.com/mun-command
- The app's public string catalogue at https://conference.muncommand.com/assets/i18n/en.json
- The session app at https://session.muncommand.com

## Page by page

Each page lists what was wrong, what this branch changed, and what remains.

### Landing page

- **Found:**
  - The chair's tabs (Comienzo, GSL, Debate…) and the customisation switch showed above the marketing hero.
  - The primary button always said "Iniciar Mesa", even when a committee was already loaded.
- **Changed:**
  - The landing header shows only the brand and the menu.
  - A browser with a loaded committee sees **"Continuar como Mesa · {comité} · N delegaciones"**.
- **Remains:**
  - The hero still repeats the logo.
  - The page is long: purpose, FAQ, community and footer.
  - Inline styles still use hard-coded control colours.

### Chair header and context bar (all chair tabs)

- **Found:**
  - Sharing the room, the most important live action, was hidden in the hamburger menu.
  - Unread notes and requests were invisible until the menu was opened.
  - Quorum and majorities were shown only on Comienzo and Info.
  - Reloading the page dropped the chair on the landing page.
- **Changed:**
  - **"Abrir sala"** sits in the header. Once live it shows the room code, the connected count and pending speaking requests.
  - The menu button carries a badge for unread items.
  - The context bar reads **"3/15 presentes · Simple 2 · 2/3 2"** on every tab except Comienzo, and prompts the chair to take roll call when nobody is present.
  - The active tab survives a reload.

### Accessibility dialog: interface density

- **Found:**
  - Compacta and Proyector, besides scaling the root font size, forced every button, input, header and nav in the app to a fixed size and weight with `!important`.
  - That burst the density buttons themselves ("Proye…" cut off), bolded every tab and control, and made the Debate header text overlap.
  - Most other density rules targeted class names the app no longer uses (`react-grid-item`, `timer-digits`).
- **Changed:**
  - Density now only scales the root font size (0.88 / 1 / 1.2 on top of the user's text size) and adjusts the chair workspace's spacing.
  - The three options sit in equal columns with the icon above the label, and the selected mode's description shows below them instead of only on hover.
  - On phones the language picker in the dialog shows its full name.
- **Remains:** At Proyector scale, the Debate header overlaps the speaker name in its narrow column. The realtime branch already has an uncommitted fix that makes the header wrap.

### Comienzo (setup and roll call)

- **Found:**
  - An empty committee showed zero statistics, an enabled roll-call button and a reset button.
  - The only way forward was a small "Añadir países" button at the bottom.
  - On phones the "Ausente" button was cut off on every row.
- **Changed:**
  - The empty state offers **"Elegir una plantilla"** and **"Importar lista o Excel"** and hides tools that have nothing to act on.
  - On phones, statuses become **P / PV / A** buttons with 40px targets and full accessible labels.
  - On phones, names truncate, and the grip, the edit pencil and inactive veto crowns are hidden. Tapping the name still opens the editor.

### Import countries dialog

- **Found:**
  - The dialog opened on file upload, the slowest path for a new chair.
  - Primary buttons were success-green.
- **Changed:**
  - It opens on **templates** for an empty committee and on single additions otherwise; the tabs follow that order.
  - Actions use the primary-button token.
  - "Cargar Inmediato" now reads **"Usar esta plantilla"**.

### GSL and Debate timers

- **Found:**
  - Five differently coloured buttons competed with each other: green Start, red Next, terracotta Yield, and red/green ±5s.
  - The add-speaker grid cut names ("Estad…", "Reino …").
  - The empty speaker slot read "Delegación en uso".
  - The fullscreen menu appeared twice.
  - **Bug:** "Siguiente orador" on an empty caucus queue logged a speech for the placeholder.
- **Changed:**
  - **Start is the only primary button**; the others are neutral.
  - The add list uses one readable column.
  - The empty slot reads "Sin orador en turno" in muted text.
  - The GSL timer shows the fullscreen menu only inside fullscreen.
  - The placeholder speech is no longer logged.
- **Remains:** The Debate header still truncates the current speaker's name in its narrow column.

### Votación, Enmiendas, Crisis

- **Found:**
  - These tabs are dense but internally consistent.
  - Votación gives half the screen to a world map, even before anyone votes.
  - Enmiendas opens with a large upload box.
- **Changed:** None (left as is).
- **Recommended:**
  - Shrink the map until votes exist.
  - On Enmiendas, lead with "Cargar resolución de ejemplo / Pegar texto".

### Info

- **Found:** A second copy of the attendance matrix squeezed the participation table, cutting off its last column.
- **Changed:** The history takes the full width. Attendance stays on Comienzo, and the context bar shows the quorum here.

### Go-live dialog (Sesión en vivo)

- **Found:**
  - Two "En desarrollo / Work in Progress" badges.
  - A large yellow donation panel between "Iniciar sala" and the room code.
  - Three terracotta buttons competing with each other.
  - Escape did nothing.
- **Changed:**
  - The badges are removed.
  - The room code sits right under Start.
  - The server-cost and donation note moves to the bottom in neutral styling with an outlined link.
  - The local Secretaría and Staff "Abrir" buttons are secondary.
  - **Escape closes the dialog** (it closes the fullscreen QR first), and the dialog is announced as a modal.
- **Remains:** The Ajustes tab re-implements `SecretariatSettingsModal`; merge the two.

### Join a live room

- **Found:**
  - A first-time delegate saw a random, real-looking code (`MUN-4643`) already typed in.
  - Role cards were clickable `div`s in four hard-coded colours.
  - Validation used `alert()`.
  - "Back" went to the chair panel.
- **Changed:**
  - The code is filled only from the link (`?room=`) or the last room joined on this device.
  - Roles are a keyboard radio group in the accent colour.
  - Labels are tied to their inputs.
  - Errors appear inline.
  - The card is flat with a 10px radius.
  - "Back" returns to the landing page.

### Delegate (phone)

- **Found:**
  - The speaking and motion buttons started below an announcements panel that opened expanded.
  - The live vote put "con reservas" above the four main choices.
  - The caucus card was titled just "Debate".
  - Colours were hard-coded.
- **Changed:**
  - Announcements start collapsed, with the count shown.
  - The vote shows the motion first, then four 48px choices with a tick on the chosen one, then the reservation options.
  - The card reads **"Caucus moderado · Pedir turno en el caucus"**.
  - Colours use state tokens.
- **Remains:**
  - About 120 hex colours and 19 shadows remain elsewhere in the view.
  - Enmiendas has two sub-tabs (Documento and Por cláusulas) that show the same clauses.
  - No status line tells the delegate their place in the queue (e.g. "Estás #3 en GSL").
  - There is no confirmation after raising a point.

### Secretaría (projection)

- **Found:** It is a full six-tab console, not a projection layout.
  - Three different sub-tab styles, some filled with the primary colour.
  - An amber submit button with a glow.
  - The announcement form is a copy of Staff's.
  - Fixed heights such as `calc(100vh - 160px)`.
- **Changed:** None yet; the file is being edited in another branch.
- **Recommended:**
  - Add a dedicated "Proyectar" layout with large current speaker, timer, motion and quorum, and fewer controls.
  - Unify the sub-tab style.
  - Share the announcement form with Staff.

### Staff

- **Found:**
  - A green primary button with a glow.
  - Hard-coded green selection.
  - Sub-tabs filled with the primary colour.
- **Changed:**
  - The primary-button token, without a shadow.
  - Selections use the accent border and soft background, with `aria-pressed`.

### Backroom

- **Found:**
  - **Bug:** after switching from Delegados to Chair, a message could still go to all delegations.
  - It is the only view without a back button.
  - The password is pre-filled with `crisis123`.
- **Changed:** The messaging panel resets per tab.
- **Remains:**
  - Add the back button.
  - Stop pre-filling the password.

### Create conference

- **Found:**
  - The ID rules lived only in hover tooltips, which never show on touch screens.
  - The field accepted more than 16 characters.
  - Suggested IDs dropped accented letters ("México" became "mxico").
- **Changed:**
  - The rule is visible under the field.
  - The field is capped at 16 characters.
  - Accents are stripped to the base letter.
- **Remains:**
  - About 20 other tooltip-only hints.
  - The access-PIN input has a placeholder but no label.

### Conference hub

- **Found:**
  - The "Unirse a una conferencia" form reused the creator's hints ("para que los delegados encuentren tu evento").
  - **Bug:** dropping a country file on the committee editor crashed it, because it rendered an object as text.
- **Changed:**
  - Hints written for someone joining.
  - The crash is fixed.
- **Remains:**
  - 54 hex colours.
  - Editor modals without Escape or `role="dialog"`.
  - Two primary buttons in the editor header.
  - The conference ID labelled "Sala".

## Next steps, by impact

Done in December 2026: points 1 (the room screen, `src/components/room/RoomScreen.jsx`), 2 (`RoomStatus.jsx`), 3 (`src/hooks/useDialog.js`) and 5 (activating a motion sets the caucus clock with its topic and times). Point 4 is done in the voting widgets only.

1. **Secretaría projection layout.** Large speaker, timer, motion and quorum for the room screen.
2. **Delegate status line.** Current mode, speaker, timer and "you are #N". It needs the shared state the other branch is consolidating.
3. **Shared dialog behaviour.** Escape, focus trap and `role="dialog"` through one `Dialog` component instead of per-modal code. `ConfirmModal` and `SecretariatSettingsModal` already handle Escape.
4. **Token sweep.** Replace the remaining hex colours and shadows in DelegateView, ConferenceView, SecretariatView and LiveSessionModal's QR screen.
5. **Motion to mode.** When a motion for a moderated caucus passes, start the caucus timer with its topic and times, as MUN Command does.

## How the changes were checked

- Every change was checked in the local dev build at 1440×900 in dark and light themes. The join form, attendance rows and delegate view were also checked at 375×812.
- The delegate view was previewed with a temporary local fixture, removed before committing.
- No live room was opened, because the local build points at the production API. The header's live state (room code and connected count) and the go-live flow after "Iniciar" were therefore checked in code only, not in the browser.
