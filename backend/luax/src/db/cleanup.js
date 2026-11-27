async function cleanup(db) {
  const messages = await db.query(`
    DELETE FROM mensajes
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
  return { messages: messages.rowCount, conferences: conferences.rowCount, drafts: drafts.rowCount };
}

module.exports = { cleanup };
