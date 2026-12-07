const { parentPort, workerData } = require('node:worker_threads');
const { createSongsIndex } = require('./songsIndex');
const index = createSongsIndex(workerData.cacheDirectory, {
  onState: state => parentPort.postMessage({ state })
});
parentPort.on('message', async ({ id, method, value }) => {
  try {
    const result = await index[method](value);
    parentPort.postMessage({ id, result });
  } catch (error) { parentPort.postMessage({ id, error: error.message }); }
});
