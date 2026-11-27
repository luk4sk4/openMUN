// Debounced, ordered writes per key (one committee's debate snapshot). Only the latest snapshot of
// each key is written, at most every `delay` ms. A write that fails is kept and tried again with a
// growing pause (`backoff`) until it is stored or a newer snapshot replaces it, so a database hiccup
// never loses the debate. A write refused as `permanent` (e.g. a 409: a newer revision is stored or
// the committee was deleted) is not retried; its promise rejects.
function createDebateQueue(write, delay = 3000, supersedes = () => true, {
  backoff = failures => Math.min(30_000, 500 * 2 ** failures),
  permanent = error => error?.status === 409,
  onRetry = () => {}
} = {}) {
  const entries = new Map();
  let draining = false;

  function schedule(key, entry) {
    if (entry.timer || entry.running) return;
    const wait = entry.failures ? backoff(entry.failures) : draining ? 0 : delay;
    if (wait <= 0) flush(key, entry);
    else entry.timer = setTimeout(() => flush(key, entry), wait);
  }

  function flush(key, entry) {
    clearTimeout(entry.timer);
    entry.timer = null;
    const pending = entry.pending;
    entry.pending = null;
    entry.running = Promise.resolve()
      .then(() => write(key, pending.snapshot))
      .then(persisted => {
        entry.failures = 0;
        entry.error = null;
        pending.resolve({ persisted });
      }, error => {
        if (permanent(error)) {
          pending.reject(error);
          return;
        }
        entry.failures++;
        entry.error = error;
        onRetry(key, error, entry.failures);
        // Keep the failed snapshot unless a newer one arrived while it was being written.
        if (entry.pending && supersedes(entry.pending.snapshot, pending.snapshot)) pending.resolve({ superseded: true });
        else {
          entry.pending?.resolve({ superseded: true });
          entry.pending = pending;
        }
      })
      .finally(() => {
        entry.running = null;
        if (entry.pending) schedule(key, entry);
        else entries.delete(key);
      });
  }

  // Write what is pending for one key now and wait for it. Throws (status 503) when the write fails;
  // the snapshot stays queued and keeps being retried.
  async function settle(key) {
    for (;;) {
      const entry = entries.get(key);
      if (!entry || (!entry.running && !entry.pending)) return;
      if (!entry.running) flush(key, entry);
      const failures = entry.failures;
      await entry.running;
      if (entry.failures > failures) {
        throw Object.assign(new Error('No se pudo guardar el estado del comité. Inténtalo de nuevo en unos segundos.'),
          { status: 503, public: true, cause: entry.error });
      }
    }
  }

  return {
    enqueue(key, snapshot) {
      let entry = entries.get(key);
      if (!entry) {
        entry = { timer: null, running: null, pending: null, failures: 0, error: null };
        entries.set(key, entry);
      }
      return new Promise((resolve, reject) => {
        if (entry.pending && !supersedes(snapshot, entry.pending.snapshot)) {
          resolve({ superseded: true });
          return;
        }
        entry.pending?.resolve({ superseded: true });
        entry.pending = { snapshot, resolve, reject };
        schedule(key, entry);
      });
    },
    settle,
    // True while a snapshot of this key is waiting or being written.
    pending: key => entries.has(key),
    // Shutting down: write everything now, retrying failures until `timeout` ms have passed. What
    // still fails then is rejected and returned, so the caller can report it.
    async drain({ timeout = 12_000 } = {}) {
      draining = true;
      const deadline = Date.now() + timeout;
      while (entries.size) {
        await Promise.all([...entries.keys()].map(key => settle(key).catch(() => {})));
        if (!entries.size) break;
        const left = deadline - Date.now();
        if (left <= 0) {
          const lost = [];
          for (const [key, entry] of entries) {
            clearTimeout(entry.timer);
            lost.push(key);
            entry.pending?.reject(Object.assign(new Error('Snapshot not stored before shutdown'), { cause: entry.error }));
          }
          entries.clear();
          return lost;
        }
        await new Promise(resolve => setTimeout(resolve, Math.min(left, 500)));
      }
      return [];
    }
  };
}

module.exports = { createDebateQueue };
