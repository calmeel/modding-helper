const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');

// Callers own the context, globals and dependency order. Never share a runtime
// or silently add browser mocks between unrelated tests.
function loadScripts(scope, files) {
  for (const file of Array.isArray(files) ? files : [files]) {
    vm.runInContext(fs.readFileSync(path.resolve(root, file), 'utf8'), scope,
      { filename: file });
  }
}

module.exports = { loadScripts };
