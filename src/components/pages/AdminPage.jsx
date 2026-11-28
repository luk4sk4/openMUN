import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, LogOut, Moon, Pause, Play, RefreshCw, Sun } from 'lucide-react';
import { useAccessibility } from '../../context/AccessibilityContext';
import { LUAX_API_URL } from '../../services/luaxAccess';
import { navigateTo } from '../../utils/router';
import './AdminPage.css';

// The server owner's panel: load, memory, disk, realtime connections and database tables of the
// LUAX backend (GET /api/admin/estado). The token lives in this tab only and lasts 30 minutes.
const storageKey = 'openmun_admin_token';
const REFRESH_MS = 5000;

const readToken = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    return saved && saved.expiresAt > Date.now() ? saved : null;
  } catch {
    return null;
  }
};
const saveToken = value => {
  try {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
  } catch { /* storage blocked: the session lasts until reload */ }
};

const bytes = value => {
  if (value == null) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
  return size.toLocaleString('es-ES', { maximumFractionDigits: size < 10 && unit ? 1 : 0 }) + ' ' + units[unit];
};
const count = value => value == null ? '—' : Number(value).toLocaleString('es-ES');
const duration = seconds => {
  const s = Math.floor(seconds || 0);
  const d = Math.floor(s / 86400);
  const h = Math.floor(s % 86400 / 3600);
  const m = Math.floor(s % 3600 / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
};
const when = value => value ? new Date(value).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const percent = (part, total) => total ? Math.round(part / total * 100) : null;
const ago = (from, to) => {
  const seconds = Math.max(0, Math.round((to - from) / 1000));
  return seconds < 60 ? `hace ${seconds} s` : seconds < 3600 ? `hace ${Math.floor(seconds / 60)} min` : `hace ${Math.floor(seconds / 3600)} h`;
};
// A table counts as active while it received writes in the last 5 minutes the panel watched.
const ACTIVE_WINDOW = 5 * 60 * 1000;

// The level a figure is at, always shown with its words, never colour alone.
const level = (value, warn, danger) => value == null ? null : value >= danger ? 'danger' : value >= warn ? 'warning' : 'success';
const levelText = { success: 'Normal', warning: 'Alto', danger: 'Crítico' };

function Meter({ label, value, detail, warn = 70, danger = 90 }) {
  const state = level(value, warn, danger);
  return (
    <div className="admin-meter">
      <div className="admin-meter-head">
        <span>{label}</span>
        <strong>{value == null ? '—' : value + ' %'}</strong>
      </div>
      <div className="admin-meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={value ?? undefined} aria-valuetext={value == null ? 'Sin datos' : `${value} %, ${levelText[state]}`}>
        <div className={'admin-meter-fill is-' + (state || 'none')} style={{ width: Math.min(100, value || 0) + '%' }} />
      </div>
      <div className="admin-meter-detail">
        {state && <span className={'admin-state is-' + state}><i aria-hidden="true" />{levelText[state]}</span>}
        <span>{detail}</span>
      </div>
    </div>
  );
}

function Figure({ label, value, hint }) {
  return (
    <div className="admin-figure">
      <dt>{label}</dt>
      <dd>{value}</dd>
      {hint && <dd className="admin-figure-hint">{hint}</dd>}
    </div>
  );
}

function SignIn({ onSignedIn }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(LUAX_API_URL + '/api/admin/acceso', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password })
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 404) throw new Error('El panel está desactivado: define ADMIN_PASSWORD (12 caracteres o más) en el .env del servidor.');
      if (!response.ok) throw new Error(data.error || 'No se pudo iniciar sesión');
      setPassword('');
      onSignedIn(data);
    } catch (failure) {
      setError(failure.message === 'Failed to fetch' ? 'No se puede contactar con el servidor.' : failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="admin-signin" onSubmit={submit}>
      <h1>Administración del servidor</h1>
      <p>Introduce la contraseña de administración para ver el estado del servidor.</p>
      <label htmlFor="admin-password">Contraseña</label>
      <input id="admin-password" type="password" autoComplete="current-password" required autoFocus
        value={password} onChange={event => setPassword(event.target.value)} />
      {error && <p className="admin-error" role="alert">{error}</p>}
      <button type="submit" className="admin-primary" disabled={busy || !password}>{busy ? 'Entrando…' : 'Entrar'}</button>
    </form>
  );
}

function Dashboard({ data, previous, writes }) {
  const { machine, process: node, realtime, database } = data;
  const usedMemory = machine.memory.total - machine.memory.free;
  // Windows has no load average (always 0); the Linux server reports it.
  const noLoad = machine.platform.startsWith('win32');
  const load = machine.loadavg.map(value => Math.round(value / machine.cpus * 100));
  const at = new Date(data.at).getTime();
  return (
    <>
      <section className="admin-section" aria-labelledby="admin-load">
        <h2 id="admin-load">Carga y recursos</h2>
        <div className="admin-meters">
          <Meter label="Carga (1 min)" value={noLoad ? null : load[0]}
            detail={noLoad ? 'No disponible en Windows' : `${machine.loadavg.map(value => value.toFixed(2)).join(' · ')} en ${machine.cpus} núcleos (1 · 5 · 15 min)`} />
          <Meter label="CPU del backend" value={node.cpuPercent}
            detail={`de un núcleo · bucle de eventos p99 ${node.eventLoopMs.p99.toFixed(0)} ms`} />
          <Meter label="Memoria RAM" value={percent(usedMemory, machine.memory.total)}
            detail={`${bytes(usedMemory)} de ${bytes(machine.memory.total)} · libres ${bytes(machine.memory.free)}`} warn={80} />
          {machine.disks.map(disk => (
            <Meter key={disk.path} label={'Disco · ' + disk.label}
              value={disk.total ? percent(disk.total - disk.free, disk.total) : null} warn={80}
              detail={disk.total ? `${bytes(disk.total - disk.free)} de ${bytes(disk.total)} · libres ${bytes(disk.free)}` : 'No disponible en ' + disk.path} />
          ))}
        </div>
      </section>

      <section className="admin-section" aria-labelledby="admin-process">
        <h2 id="admin-process">Servidor y conexiones</h2>
        <dl className="admin-figures">
          <Figure label="Personas conectadas" value={count(realtime.sockets)} hint="sockets en vivo" />
          <Figure label="Sesiones en memoria" value={count(realtime.sessions)} />
          <Figure label="Comités en memoria" value={count(realtime.committeesLoaded)} />
          <Figure label="Memoria del backend" value={bytes(node.memory.rss)} hint={`heap ${bytes(node.memory.heapUsed)} de ${bytes(node.memory.heapTotal)}`} />
          <Figure label="Backend activo desde hace" value={duration(node.uptime)} hint={`Node ${node.node} · PID ${node.pid}`} />
          <Figure label="Máquina encendida desde hace" value={duration(machine.uptime)} hint={machine.hostname} />
        </dl>
        <p className="admin-note">{machine.platform} · {machine.cpuModel}</p>
      </section>

      <section className="admin-section" aria-labelledby="admin-db">
        <h2 id="admin-db">Base de datos</h2>
        <dl className="admin-figures">
          <Figure label="Tamaño" value={bytes(database.bytes)} hint={database.name} />
          <Figure label="Conexiones" value={count(database.connections.total)}
            hint={`${count(database.connections.active)} ejecutando` + (database.pool ? ` · pool ${database.pool.total} (${database.pool.idle} libres, ${database.pool.waiting} en espera)` : '')} />
          <Figure label="Conferencias" value={count(database.counts.conferences)}
            hint={`${count(database.counts.conferences_day)} con cambios hoy · ${count(database.counts.conferences_month)} en 30 días`} />
          <Figure label="Comités" value={count(database.counts.committees)} />
          <Figure label="Perfiles activos" value={count(database.counts.profiles)} hint={`${count(database.counts.sessions)} sesiones vigentes`} />
          <Figure label="Documentos" value={count(database.counts.documents)} hint={bytes(database.counts.document_bytes)} />
        </dl>
        <p className="admin-note">{database.version}</p>
      </section>

      <section className="admin-section" aria-labelledby="admin-tables">
        <h2 id="admin-tables">Tablas <span className="admin-count">{database.tables.length}</span></h2>
        <p className="admin-note">
          Solo tamaños y actividad, nunca el contenido. «Activa»: la tabla recibió escrituras (altas, cambios o borrados) en los
          últimos 5 minutos mientras este panel estaba abierto. Las filas son una estimación de PostgreSQL.
        </p>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Tabla</th>
                <th scope="col">Estado</th>
                <th scope="col" className="num">Filas</th>
                <th scope="col" className="num">Tamaño</th>
                <th scope="col" className="num">Lecturas</th>
                <th scope="col" className="num">Escrituras</th>
                <th scope="col" className="num">Filas muertas</th>
                <th scope="col">Último vacuum</th>
              </tr>
            </thead>
            <tbody>
              {database.tables.map(table => {
                const last = writes.get(table.name);
                const active = last != null && at - last <= ACTIVE_WINDOW;
                return (
                  <tr key={table.name}>
                    <th scope="row">{table.name}</th>
                    <td>
                      {!previous ? <span className="admin-muted">Midiendo…</span> : (
                        <span className={'admin-state is-' + (active ? 'success' : 'idle')}>
                          <i aria-hidden="true" />{active ? 'Activa · ' + ago(last, at) : last ? 'En reposo · ' + ago(last, at) : 'En reposo'}
                        </span>
                      )}
                    </td>
                    <td className="num">{count(table.rows)}</td>
                    <td className="num">{bytes(table.bytes)}</td>
                    <td className="num">{count(table.reads)}</td>
                    <td className="num">{count(table.writes)}</td>
                    <td className="num">{count(table.dead)}</td>
                    <td>{when(table.vacuumed)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="admin-note">Lecturas y escrituras se cuentan desde el último reinicio de estadísticas de PostgreSQL.</p>
      </section>
    </>
  );
}

export default function AdminPage() {
  const { isLight, toggleThemeMode } = useAccessibility();
  const [session, setSession] = useState(readToken);
  const [data, setData] = useState(null);
  const [previous, setPrevious] = useState(null);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(false);
  const latest = useRef(null);
  // Table name → time its write counter last moved, while this panel has been open.
  const writes = useRef(new Map());

  useEffect(() => { document.title = 'OpenMUN · Administración'; }, []);

  const signOut = useCallback(async (notify = true) => {
    const token = session?.token;
    saveToken(null);
    setSession(null);
    setData(null);
    setPrevious(null);
    latest.current = null;
    writes.current = new Map();
    if (notify && token) {
      fetch(LUAX_API_URL + '/api/admin/salir', { method: 'POST', headers: { Authorization: 'Bearer ' + token } }).catch(() => {});
    }
  }, [session]);

  const refresh = useCallback(async () => {
    if (!session) return;
    if (session.expiresAt <= Date.now()) return signOut(false);
    setLoading(true);
    try {
      const response = await fetch(LUAX_API_URL + '/api/admin/estado', { headers: { Authorization: 'Bearer ' + session.token } });
      if (response.status === 401) return signOut(false);
      if (!response.ok) throw new Error('El servidor respondió ' + response.status);
      const next = await response.json();
      const before = new Map((latest.current?.database.tables || []).map(table => [table.name, table.writes]));
      for (const table of next.database.tables) {
        if (before.has(table.name) && table.writes !== before.get(table.name)) writes.current.set(table.name, new Date(next.at).getTime());
      }
      setPrevious(latest.current);
      latest.current = next;
      setData(next);
      setError('');
    } catch (failure) {
      setError(failure.message === 'Failed to fetch' ? 'No se puede contactar con el servidor. Se reintentará.' : failure.message);
    } finally {
      setLoading(false);
    }
  }, [session, signOut]);

  useEffect(() => {
    if (!session) return undefined;
    refresh();
    if (paused) return undefined;
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [session, paused, refresh]);

  const signedIn = value => {
    saveToken(value);
    setSession(value);
  };

  return (
    <div className="admin-page">
      <header className="admin-header">
        <button type="button" className="admin-icon-btn" onClick={() => navigateTo('/')} aria-label="Volver al inicio">
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <span className="admin-brand">OpenMUN <span>Admin</span></span>
        <div className="admin-actions">
          {session && (
            <>
              <span className="admin-updated" aria-live="polite">
                {data ? 'Actualizado ' + new Date(data.at).toLocaleTimeString('es-ES') : 'Cargando…'}
              </span>
              <button type="button" className="admin-icon-btn" onClick={() => setPaused(value => !value)}
                aria-pressed={paused} aria-label={paused ? 'Reanudar actualización automática' : 'Pausar actualización automática'}
                title={paused ? 'Reanudar' : 'Pausar (cada 5 s)'}>
                {paused ? <Play size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />}
              </button>
              <button type="button" className="admin-icon-btn" onClick={refresh} disabled={loading} aria-label="Actualizar ahora" title="Actualizar ahora">
                <RefreshCw size={18} aria-hidden="true" className={loading ? 'is-spinning' : ''} />
              </button>
            </>
          )}
          <button type="button" className="admin-icon-btn" onClick={toggleThemeMode} aria-label={isLight ? 'Tema oscuro' : 'Tema claro'}>
            {isLight ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
          </button>
          {session && (
            <button type="button" className="admin-text-btn" onClick={() => signOut()}>
              <LogOut size={16} aria-hidden="true" /> Salir
            </button>
          )}
        </div>
      </header>
      <main className="admin-main">
        {!LUAX_API_URL ? (
          <p className="admin-error" role="alert">Esta versión no tiene servidor configurado (VITE_LUAX_API_URL).</p>
        ) : !session ? (
          <SignIn onSignedIn={signedIn} />
        ) : (
          <>
            {error && <p className="admin-error" role="alert">{error}</p>}
            {data ? <Dashboard data={data} previous={previous} writes={writes.current} /> : !error && <p className="admin-muted">Cargando el estado del servidor…</p>}
          </>
        )}
      </main>
    </div>
  );
}
