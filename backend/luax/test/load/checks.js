// Leak check shared by the load workers and test/load-checks.test.js. An event has the shape
// test/support/harness.js connect() records: { event, data }, where a 'conf-event' wraps its body
// as data.data. A push is foreign when it names another conference, or a committee outside the
// person's scope (conference-wide people own every committee of their conference).

// Notices carry their target code in comite_id ('GLOBAL', 'STAFF_COMITE_K1-C01'), not a committee.
const committeeOf = (event, data, body) => body.comiteId ??
  (event === 'conf-event' && !String(data.type).startsWith('notice.') ? body.comite_id : undefined);

function scopeOf({ event, data }) {
  const body = (event === 'conf-event' ? data?.data : data) ?? {};
  return { conference: body.confId ?? body.conferenciaId ?? body.conferencia_id, committee: committeeOf(event, data ?? {}, body) };
}

function foreignEvents(events, own) {
  return events.filter(entry => {
    const { conference, committee } = scopeOf(entry);
    return (conference != null && conference !== own.conferenceId) || (committee != null && !own.committeeIds.has(committee));
  });
}

module.exports = { foreignEvents };
