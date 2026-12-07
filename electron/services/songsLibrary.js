const { Worker } = require('node:worker_threads');
const path = require('node:path');
function createSongsLibrary(cacheDirectory, onState) {
  let worker, nextId = 0;
  const pending = new Map();
  function request(method, value) {
    if (!worker) {
      worker = new Worker(path.join(__dirname, 'songsWorker.js'), { workerData: { cacheDirectory } });
      const current = worker;
      worker.on('message', message => {
        if (message.state) { onState(message.state); return; }
        const promise = pending.get(message.id); pending.delete(message.id);
        if (message.error) promise?.reject(new Error(message.error)); else promise?.resolve(message.result);
      });
      const fail = error => {
        if (worker !== current) return;
        for (const p of pending.values()) p.reject(error);
        pending.clear(); worker = null; onState({ phase: 'error' });
      };
      worker.on('error', fail);
      worker.on('exit', code => { if (code) fail(new Error('Songs index worker exited')); });
    }
    return new Promise((resolve, reject) => { const id = ++nextId; pending.set(id, { resolve, reject }); worker.postMessage({ id, method, value }); });
  }
  return {
    configure: folder => request('configure', folder),
    search: query => request('search', query),
    resolve: id => request('resolve', id),
    async close() {
      if (!worker) return;
      const current = worker;
      try { await request('close'); } finally { if (worker === current) worker = null; await current.terminate(); }
    }
  };
}
module.exports = { createSongsLibrary };
