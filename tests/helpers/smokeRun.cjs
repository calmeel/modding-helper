const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Supervise the test so Chromium/Electron has exited and released its profile
// before deleting this run. A later pass must never remove an earlier failure.
function startSmokeRun({ output, executable = process.execPath }) {
  const script = path.resolve(process.argv[1]);
  const inherited = process.env.MODDING_HELPER_SMOKE_RUN;
  if (inherited) {
    const run = JSON.parse(inherited);
    if (run.script === script && run.parent === process.ppid) return run.directory;
  }
  if (process.versions.electron) {
    throw new Error(`Run this smoke test with Node.js: node "${script}"`);
  }

  const parent = path.resolve(output);
  fs.mkdirSync(parent, { recursive: true });
  const directory = fs.mkdtempSync(path.join(parent, 'run-'));
  let consoleTail = Buffer.alloc(0);
  let spawnError;
  const child = spawn(executable, [script, ...process.argv.slice(2)], {
    windowsHide: true,
    stdio: ['inherit', 'pipe', 'pipe'],
    env: { ...process.env, MODDING_HELPER_SMOKE_RUN: JSON.stringify({ script, directory, parent: process.pid }) },
  });
  for (const [stream, destination] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
    stream.on('data', data => {
      consoleTail = Buffer.concat([consoleTail, data]).subarray(-65536);
      destination.write(data);
    });
  }
  child.on('error', error => { spawnError = error.message; });
  const interrupt = () => child.kill();
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  child.on('close', (code, signal) => {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    let exitCode = code === 0 && !signal && !spawnError ? 0 : code || 1;
    let cleanupError;
    if (exitCode === 0) {
      try {
        // Only the fresh directory owned by this invocation may be removed.
        if (path.dirname(directory) !== parent || !path.basename(directory).startsWith('run-')) {
          throw new Error('Unexpected smoke cleanup directory');
        }
        fs.rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
        console.log('Removed successful smoke-test artifacts.');
      } catch (error) {
        console.error(`Could not remove smoke-test artifacts: ${directory}`, error);
        cleanupError = error.message;
        exitCode = 1;
      }
    }
    if (exitCode !== 0) {
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, 'process.json'), JSON.stringify({
        code, signal, error: spawnError, cleanupError, console: consoleTail.toString(),
      }, null, 2));
      console.error(`Retained failed smoke-test artifacts: ${directory}`);
    }
    process.exitCode = exitCode;
  });
  return null;
}

module.exports = { startSmokeRun };
