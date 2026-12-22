const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Fragments share one scope inside the generated IIFE. Keep startup last.
const sourceFiles = [
  'common.js',
  'transfer.js',
  'requests.js',
  '../../checks/metadata/data/gderTagRules.js',
  '../../checks/metadata/gderTagCheck.js',
  'gderTags.js',
  '../../checks/metadata/data/genreLanguageTagRules.js',
  '../../checks/metadata/genreLanguageTagCheck.js',
  'ui/genreLanguageTags.js',
  'faTags.js',
  'ui/faTags.js',
  'ui/mapperTagHighlights.js',
  'ui/gderTags.js',
  'ui/button.js',
  'main.js',
];
const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const readSource = file => read(path.join(__dirname, 'src', file)).trimEnd();
const body = sourceFiles.map(readSource).join('\n\n');
const indented = body.split('\n').map(line => line ? '  ' + line : '').join('\n');
const script = `${readSource('header.txt')}\n\n(() => {\n  "use strict";\n${indented}\n})();\n`;
const output = path.join(__dirname, 'modding-helper.user.js');

// Validate the complete program before writing or checking the artifact.
new vm.Script(script, { filename: output });
const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--check')) {
  console.error('Usage: node userscripts/build.cjs [--check]');
  process.exitCode = 1;
} else if (args[0] === '--check') {
  if (!fs.existsSync(output) || read(output) !== script) {
    console.error('Userscript is out of date. Run npm run build:userscript.');
    process.exitCode = 1;
  } else {
    console.log('Userscript is up to date.');
  }
} else {
  fs.writeFileSync(output, script);
  console.log('Generated userscripts/modding-helper.user.js');
}
