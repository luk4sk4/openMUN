// Maintenance switch. The last window ran from 28 November to 6 December 2026, while production
// moved the Supabase cloud save into the LUAX backend; it was lifted on 6 December. While MAINTENANCE is true, every address except /admin shows
// MaintenancePage (src/main.jsx). On LUAX, api.openmun.app answers 503 at the same time
// (backend/luax/deploy/mantenimiento-api.nginx.conf), so old cached builds cannot write either.
// To start a window: set MAINTENANCE_DEFAULT to true, install the Nginx snippets and set the dates
// below. The page does not reopen by itself on the end date: set MAINTENANCE_DEFAULT back to false
// and remove the snippets to end it. Builds made with VITE_MAINTENANCE=false (pruebas, via
// scripts/deploy-frontend.sh) never show it, so the test site stays usable during the window.
const MAINTENANCE_DEFAULT = false;
export const MAINTENANCE = import.meta.env.VITE_MAINTENANCE === 'false' ? false : MAINTENANCE_DEFAULT;
export const MAINTENANCE_UNTIL = '2026-12-05';
export const MAINTENANCE_CONTACT = 'contacto@openmun.app';
