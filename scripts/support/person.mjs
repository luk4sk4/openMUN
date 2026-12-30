// A person using the app, for the checks of the scoring (scripts/scoring*.browser.mjs): a page of their
// own, the session it holds, everything the server sends to it and a switch to cut its connection.
const NOW = Date.now();
export const COUNTRIES = ['Chile', 'España', 'Kenia'].map((nombre, i) => ({ id: `p${i}`, nombre, bandera: '', estatus: 'Presente' }));
export const LOCAL = { openmun_paises: COUNTRIES, openmun_comite: 'Consejo', openmun_agenda: { establecida: true, temaActual: 'Agua', temasPropuestos: [], sesionesDebate: [NOW - 60_000] },
  openmun_intervenciones: [{ id: NOW - 1000, pais: 'Chile', tiempoHablado: 30, fecha: new Date(NOW - 1000).toISOString() }],
  openmun_historico_mociones: [{ id: 'm1', proponente: 'Chile', estado: 'Aprobada', fecha: new Date(NOW - 900).toISOString() }] };

export async function openPerson(app, data = {}, options = {}) {
  const context = await app.browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-ES', ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(Number(process.env.BROWSER_TIMEOUT) || 15_000); // shorter while writing a check
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.addInitScript(values => { // in every tab of this person
    if (!localStorage.getItem('openmun_legal_accepted_v1')) {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    }
    // The value of useSession(), read from the tree React keeps.
    window.sesion = () => {
      const root = document.getElementById('root');
      const stack = [root[Object.keys(root).find(key => key.startsWith('__reactContainer$'))]?.stateNode?.current];
      while (stack.length) {
        const fiber = stack.pop();
        if (!fiber) continue;
        if (fiber.memoizedProps?.value?.puntuador) return fiber.memoizedProps.value;
        stack.push(fiber.sibling, fiber.child);
      }
      return null;
    };
  }, { ...data, openmun_legal_accepted_v1: 'true' });
  // The wire: everything the server sends to this page, and a switch to cut it.
  const wire = { received: '', cut: false, sockets: new Set() };
  await page.routeWebSocket(/socket\.io/, socket => {
    if (wire.cut) return void socket.close();
    const server = socket.connectToServer();
    wire.sockets.add(socket);
    server.onMessage(message => { wire.received += message; socket.send(message); });
  });
  await page.goto(app.url + '/');
  await page.waitForFunction(() => window.sesion?.());
  const person = {
    page, wire, errors, close: () => context.close(),
    // person.score('puntuarNota', 'p0', 0, 'ora', 8) → { ok, motivo? }
    score: (name, ...args) => page.evaluate(([n, a]) => window.sesion().puntuador[n](...a), [name, args]),
    scoring: () => page.evaluate(() => window.sesion().puntuacion),
    until: (test, arg, options) => page.waitForFunction(test, arg, options),
    cut: async () => { wire.cut = true; for (const socket of wire.sockets) await socket.close(); wire.sockets.clear(); }
  };
  return person;
}
export const live = (person, body, arg) => person.page.evaluate(`(async () => {
  const { default: room } = await import('/src/services/liveRoom.js');
  const { luaxAccess } = await import('/src/services/luaxAccess.js');
  return (${body})(room, luaxAccess, ${JSON.stringify(arg ?? null)});
})()`);
