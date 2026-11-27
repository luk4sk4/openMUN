// Group commit: while one batch is being written, new items wait and go out together in the next
// statement. When the server is quiet an item is written at once, so batching adds no delay; in a
// storm (a roll-call vote, a whole venue signing in) hundreds of rows share one round trip and one
// commit. If a batch fails, its items are retried one by one so one bad row fails only itself.
function createBatcher(run, { limit = 500 } = {}) {
  let queue = [];
  let running = null;

  async function write(items) {
    try {
      const results = await run(items.map(item => item.value));
      items.forEach((item, index) => item.resolve(results[index]));
    } catch (error) {
      if (items.length === 1) return items[0].reject(error);
      for (const item of items) {
        try {
          item.resolve((await run([item.value]))[0]);
        } catch (single) {
          item.reject(single);
        }
      }
    }
  }

  function pump() {
    if (running || !queue.length) return;
    const items = queue.slice(0, limit);
    queue = queue.slice(limit);
    running = write(items).finally(() => {
      running = null;
      pump();
    });
  }

  return {
    add(value) {
      return new Promise((resolve, reject) => {
        queue.push({ value, resolve, reject });
        pump();
      });
    },
    async drain() {
      while (running) await running;
    }
  };
}

module.exports = { createBatcher };
