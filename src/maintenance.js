// Maintenance window: 28 November to 5 December 2026, while production moves the Supabase cloud
// save into the LUAX backend. While MAINTENANCE is true, every address except /admin shows
// MaintenancePage (src/main.jsx). On LUAX, api.openmun.app answers 503 at the same time
// (backend/luax/deploy/mantenimiento-api.nginx.conf), so old cached builds cannot write either.
// The page does not reopen by itself on the end date: revert the commit that added this file
// and remove the Nginx include to end the maintenance.
export const MAINTENANCE = true;
export const MAINTENANCE_UNTIL = '2026-12-05';
export const MAINTENANCE_CONTACT = 'contacto@openmun.app';
