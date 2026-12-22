// What the hourly cleanup removes, one independent statement each, in this order.
const steps = {
  messages: `
    DELETE FROM mensajes
    WHERE (creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' <= statement_timestamp() AT TIME ZONE 'UTC'
  `,
  // A delegation's reply to a crisis event is a message: it goes a calendar month after it was sent.
  crisisReplies: `
    DELETE FROM crisis_respuestas
    WHERE (creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' <= statement_timestamp() AT TIME ZONE 'UTC'
  `,
  conferences: `
    DELETE FROM conferencias
    WHERE (COALESCE(ultimo_cambio, creado_en) AT TIME ZONE 'UTC') + INTERVAL '1 year'
      <= statement_timestamp() AT TIME ZONE 'UTC'
  `,
  // Resolution drafts go one calendar month after their last change; the approved resolution stays
  // with its committee. Their files go with the next document sweep (services/documents.js).
  drafts: `
    DELETE FROM documentos WHERE tipo='resolucion' AND estado='borrador'
      AND (actualizado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' <= statement_timestamp() AT TIME ZONE 'UTC'
  `,
  // Cloud saves go one calendar year after their last save, like conferences. An account goes once it
  // holds no saves and nothing has changed in it for a year (its sessions go with it).
  cloudSaves: `
    DELETE FROM comites_nube
    WHERE (actualizado_en AT TIME ZONE 'UTC') + INTERVAL '1 year' <= statement_timestamp() AT TIME ZONE 'UTC'
  `,
  cloudAccounts: `
    DELETE FROM cuentas_nube c
    WHERE (c.ultimo_cambio AT TIME ZONE 'UTC') + INTERVAL '1 year' <= statement_timestamp() AT TIME ZONE 'UTC'
      AND NOT EXISTS (SELECT 1 FROM comites_nube k WHERE k.cuenta_id = c.id)
  `
};

// Runs every step, whatever happens to the others: data past its retention never stays because an
// unrelated statement failed. Returns how many rows each one removed; the steps that failed are
// logged, count 0 and are named in `failed` (absent when all of them ran). The next run tries again.
async function cleanup(db) {
  const result = {};
  const failed = [];
  for (const [name, sql] of Object.entries(steps)) {
    try {
      result[name] = (await db.query(sql)).rowCount;
    } catch (error) {
      console.error('Retention cleanup step ' + name + ' failed:', error.code || error.name);
      result[name] = 0;
      failed.push(name);
    }
  }
  return failed.length ? { ...result, failed } : result;
}

module.exports = { cleanup };
