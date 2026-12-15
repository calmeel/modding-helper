const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readSheet } = require('read-excel-file/node');
const { renderGderTagLibrary } = require('./render-gder-tag-library.cjs');

const dataDirectory = __dirname;
const defaultInput = path.join(dataDirectory, 'GDer_tag.xlsx');
const defaultOutput = path.join(dataDirectory, 'gderTagRules.js');
const defaultHtmlOutput = path.resolve(dataDirectory, '../../../docs/gderTagLibrary.html');
const defaultEnglishHtmlOutput = path.resolve(dataDirectory, '../../../docs/gderTagLibrary.en.html');
// Only these columns become runtime rules. Reference, maybe and
// Tags (should delete) are workbook notes and are never emitted.
const columns = {
  username: 'username',
  link: 'link',
  prefixes: 'Diff name prefix',
  guestRequired: 'Tags (must add when gd)',
  guestOptional: 'Tags (can add when gd)',
  sharedRequired: 'Tags (must add when host / gd)',
  sharedOptional: 'Tags (can add when host / gd)',
};

function columnLetter(index) {
  let result = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    result = String.fromCharCode(65 + (n - 1) % 26) + result;
  }
  return result;
}

function cellText(value, location) {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  // Excel can store all-numeric names/tags as numbers. Keep them as text in JS.
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  throw new Error(`${location}: expected text or a safe integer.`);
}

function userIdFromLink(link, location) {
  let url;
  try { url = new URL(link); } catch (_) { /* Report the cell below. */ }
  const match = url?.pathname.match(/^\/users\/([1-9]\d*)(?:\/(?:osu|taiko|fruits|mania))?\/?$/);
  const userId = Number(match?.[1]);
  if (url?.origin !== 'https://osu.ppy.sh' || url.username || url.password ||
      !match || !Number.isSafeInteger(userId)) {
    throw new Error(`${location}: expected an osu! user profile URL with a positive integer user ID.`);
  }
  return userId;
}

function splitPrefixes(text, location) {
  const prefixes = [];
  let remaining = text;
  while (remaining) {
    // Names can contain spaces; apostrophe endings separate the alternatives.
    const match = remaining.match(/^(.+?'s?)(?:\s+|$)/i);
    if (!match) throw new Error(`${location}: each Diff name prefix must end with an apostrophe or 's.`);
    prefixes.push(match[1]);
    remaining = remaining.slice(match[0].length);
  }
  return prefixes.filter((prefix, index) =>
    prefixes.findIndex(other => other.toLowerCase() === prefix.toLowerCase()) === index);
}

function tagField(text) {
  return {
    text,
    // Preserve display text, but presence checks need each distinct tag only once.
    tags: [...new Set(text.toLowerCase().split(/\s+/).filter(Boolean))],
  };
}

function buildRules(rows) {
  const header = rows[0] || [];
  const indexes = {};
  for (const [key, name] of Object.entries(columns)) {
    const matches = header.flatMap((value, index) => value === name ? [index] : []);
    if (matches.length !== 1) throw new Error(`GDer!1: expected exactly one column named "${name}".`);
    indexes[key] = matches[0];
  }
  const records = new Map();
  const warnings = [];
  for (let index = 1; index < rows.length; index++) {
    const row = rows[index];
    if (Object.values(indexes).every(column => row[column] == null || row[column] === '')) continue;
    const location = key => `GDer!${columnLetter(indexes[key])}${index + 1}`;
    const values = Object.fromEntries(Object.keys(columns).map(key =>
      [key, cellText(row[indexes[key]], location(key))]));
    if (!values.username) throw new Error(`${location('username')}: username is required.`);
    const rule = {
      userId: userIdFromLink(values.link, location('link')),
      username: values.username,
      diffNamePrefixes: splitPrefixes(values.prefixes, location('prefixes')),
      guestOnly: {
        required: tagField(values.guestRequired),
        optional: tagField(values.guestOptional),
      },
      hostOrGuest: {
        required: tagField(values.sharedRequired),
        optional: tagField(values.sharedOptional),
      },
    };
    const previous = records.get(rule.userId);
    if (previous) {
      if (JSON.stringify(previous.rule) !== JSON.stringify(rule)) {
        throw new Error(`GDer!${index + 1}: conflicting rules for user ID ${rule.userId} (first defined on row ${previous.row}).`);
      }
      warnings.push(`GDer!${index + 1}: duplicate user ID ${rule.userId}; keeping row ${previous.row}.`);
    } else {
      records.set(rule.userId, { rule, row: index + 1 });
    }
  }
  if (!records.size) throw new Error('GDer: no user rules found.');
  return { rules: [...records.values()].map(record => record.rule), warnings };
}

function renderRules(rules) {
  const script = '// Generated from GDer_tag.xlsx (GDer sheet). Do not edit directly.\n' +
    '// Regenerate: npm run generate:gder-tags\n' +
    '// text preserves display spelling; tags contains lowercase, distinct whitespace-separated tokens.\n' +
    '// Guests use guestOnly + hostOrGuest; hosts use hostOrGuest.\n' +
    `const GDER_TAG_RULES = ${JSON.stringify(rules, null, 2)};\n`;
  new vm.Script(script, { filename: 'gderTagRules.js' });
  return script;
}

async function generate({ input = defaultInput, output = defaultOutput,
  htmlOutput = defaultHtmlOutput, englishHtmlOutput = defaultEnglishHtmlOutput, check = false } = {}) {
  const rows = await readSheet(input, { sheet: 'GDer', trim: false, worker: false });
  const { rules, warnings } = buildRules(rows);
  const artifacts = [[output, renderRules(rules)], [htmlOutput, renderGderTagLibrary(rules)],
    [englishHtmlOutput, renderGderTagLibrary(rules, 'en')]];
  if (check) {
    for (const [file, content] of artifacts) {
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== content) {
        throw new Error(`GDer tag rules or library HTML are out of date (${path.basename(file)}). Run npm run generate:gder-tags.`);
      }
    }
  } else {
    for (const [file, content] of artifacts) fs.writeFileSync(file, content);
  }
  return { rules, warnings };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--check')) {
    console.error('Usage: node checks/metadata/data/generate-gder-tag-rules.cjs [--check]');
    process.exitCode = 1;
  } else {
    generate({ check: args[0] === '--check' }).then(({ rules, warnings }) => {
      for (const warning of warnings) console.warn(warning);
      console.log(`${args[0] === '--check' ? 'Checked' : 'Generated'} GDer tag rules: ${rules.length} users.`);
    }).catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}

module.exports = { buildRules, generate };
