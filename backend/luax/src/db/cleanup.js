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
  crisisImages: removeUnusedCrisisImages,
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

// Crisis images uploaded more than an hour ago that no event or prepared event shows: a dialog closed
// without publishing, or an event that is gone. Left alone, they would fill the committee's image limit.
//
// An image in use is never removed. The references are read from the stored crisis with its row
// locked, and whoever is about to use an image touches that row first (realtime/crisis.js,
// imageExists): either the touch is seen here and the committee is skipped, or it waits for this and
// then finds the image gone. A crisis changed in the last minutes is skipped too, which covers the
// moment «Deshacer» can bring an event back.
//   committeeId: only that committee.
//   keep: the images its crisis uses in memory, or may bring back. With them there is no need to skip
//   a crisis in use.
async function removeUnusedCrisisImages(db, { committeeId = null, keep = null } = {}) {
  // Every committee with old images has a row to lock.
  await db.query(`INSERT INTO comites_crisis(comite_id,estado,actualizado_en)
    SELECT DISTINCT comite_id,'{}'::jsonb,'epoch'::timestamptz FROM crisis_imagenes
    WHERE creado_en < now() - INTERVAL '1 hour' AND ($1::text IS NULL OR comite_id=$1::text)
    ON CONFLICT (comite_id) DO NOTHING`, [committeeId]);
  const removed = await db.query(`
    WITH crisis AS (
      SELECT comite_id,estado FROM comites_crisis c
      WHERE ($1::text IS NULL OR comite_id=$1::text)
        AND ($2::text[] IS NOT NULL OR actualizado_en < now() - INTERVAL '5 minutes')
        AND EXISTS (SELECT 1 FROM crisis_imagenes i WHERE i.comite_id=c.comite_id AND i.creado_en < now() - INTERVAL '1 hour')
      FOR UPDATE
    ), used AS (
      -- The image of every item of every list in the state (events, prepared).
      SELECT image #>> '{}' AS id FROM crisis, jsonb_path_query(crisis.estado, '$.*[*].image') AS image
      UNION ALL SELECT unnest($2::text[])
    )
    DELETE FROM crisis_imagenes i USING crisis
    WHERE i.comite_id=crisis.comite_id AND i.creado_en < now() - INTERVAL '1 hour'
      AND NOT EXISTS (SELECT 1 FROM used WHERE used.id=i.id::text)
  `, [committeeId, keep]);
  return removed.rowCount;
}

// Runs every step, whatever happens to the others: data past its retention never stays because an
// unrelated statement failed. Returns how many rows each one removed; the steps that failed are
// logged, count 0 and are named in `failed` (absent when all of them ran). The next run tries again.
async function cleanup(db) {
  const result = {};
  const failed = [];
  for (const [name, step] of Object.entries(steps)) {
    try {
      result[name] = typeof step === 'function' ? await step(db) : (await db.query(step)).rowCount;
    } catch (error) {
      console.error('Retention cleanup step ' + name + ' failed:', error.code || error.name);
      result[name] = 0;
      failed.push(name);
    }
  }
  return failed.length ? { ...result, failed } : result;
}

module.exports = { cleanup, removeUnusedCrisisImages };
