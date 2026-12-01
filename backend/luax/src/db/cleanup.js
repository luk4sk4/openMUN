async function cleanup(db) {
  const messages = await db.query(`
    DELETE FROM mensajes
    WHERE (creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' <= statement_timestamp() AT TIME ZONE 'UTC'
  `);
  // A delegation's reply to a crisis event is a message: it goes a calendar month after it was sent.
  const crisisReplies = await db.query(`
    DELETE FROM crisis_respuestas
    WHERE (creado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' <= statement_timestamp() AT TIME ZONE 'UTC'
  `);
  const conferences = await db.query(`
    DELETE FROM conferencias
    WHERE (COALESCE(ultimo_cambio, creado_en) AT TIME ZONE 'UTC') + INTERVAL '1 year'
      <= statement_timestamp() AT TIME ZONE 'UTC'
  `);
  // Resolution drafts go one calendar month after their last change; the approved resolution stays
  // with its committee. Their files go with the next document sweep (services/documents.js).
  const drafts = await db.query(`
    DELETE FROM documentos WHERE tipo='resolucion' AND estado='borrador'
      AND (actualizado_en AT TIME ZONE 'UTC') + INTERVAL '1 month' <= statement_timestamp() AT TIME ZONE 'UTC'
  `);
  // Cloud saves go one calendar year after their last save, like conferences. An account goes once it
  // holds no saves and nothing has changed in it for a year (its sessions go with it).
  const cloudSaves = await db.query(`
    DELETE FROM comites_nube
    WHERE (actualizado_en AT TIME ZONE 'UTC') + INTERVAL '1 year' <= statement_timestamp() AT TIME ZONE 'UTC'
  `);
  const cloudAccounts = await db.query(`
    DELETE FROM cuentas_nube c
    WHERE (c.ultimo_cambio AT TIME ZONE 'UTC') + INTERVAL '1 year' <= statement_timestamp() AT TIME ZONE 'UTC'
      AND NOT EXISTS (SELECT 1 FROM comites_nube k WHERE k.cuenta_id = c.id)
  `);
  return {
    messages: messages.rowCount, crisisReplies: crisisReplies.rowCount, conferences: conferences.rowCount, drafts: drafts.rowCount,
    cloudSaves: cloudSaves.rowCount, cloudAccounts: cloudAccounts.rowCount,
  };
}

module.exports = { cleanup };
