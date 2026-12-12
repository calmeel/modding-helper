const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
// No userscript, DOM, language helper, or bundled library is needed.
const scope = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../checks/metadata/gderTagCheck.js'), 'utf8'), scope);
const person = (role, name, changes = {}) => ({ role, userId: 42, names: [name], missingName: false, ...changes });
const check = (who, tags = '', rules = []) => scope.evaluateGderTags([who], tags, rules).results[0];
const plain = value => JSON.parse(JSON.stringify(value));

test('unregistered names generate role-specific required and optional tags', () => {
  const cases = [
    ['Host', [], []],
    ['Example Name', [], ['example_name']],
    ['-[M o c h a]-', ['-[m_o_c_h_a]-'], []],
    ['A B', ['a_b'], []],
    ['A Name', ['a_name'], []],
    ['Name X', ['name_x'], []],
    ['- sensei -', ['-_sensei_-'], []],
    ['- lenkon', ['-_lenkon'], []],
    ['Name - Name', ['name_-_name'], []],
  ];
  for (const [name, hostRequired, optional] of cases) {
    for (const role of ['host', 'guest']) {
      const result = check(person(role, name));
      const required = role === 'guest' && !hostRequired.length ? name.toLowerCase().split(' ') : hostRequired;
      assert.deepEqual(plain(result.missingRequired), required, `${role}: ${name}`);
      assert.deepEqual(plain(result.missingOptional), optional, `${role}: ${name}`);
      assert.equal(result.level, required.length ? 'error' : 'warn');
      const present = check(person(role, name), [...required, ...optional].join(' ').toUpperCase());
      assert.deepEqual(plain(present.missingRequired), []);
      assert.deepEqual(plain(present.missingOptional), []);
      assert.equal(present.level, 'warn', 'manual verification still remains');
    }
  }
});

test('spaces and underscores remain distinct, and tokens require whole matches', () => {
  assert.deepEqual(plain(check(person('guest', 'Example Name'), 'example_name').missingRequired), ['example', 'name']);
  assert.deepEqual(plain(check(person('guest', 'A B'), 'a b').missingRequired), ['a_b']);
  assert.deepEqual(plain(check(person('guest', 'Guest'), 'myguest').missingRequired), ['guest']);
});

test('conflicting, missing, and unverified identities do not produce automatic candidates', () => {
  for (const changes of [{ names: ['Guest', 'Other'] }, { missingName: true }, { names: [] }, { userId: null }]) {
    const result = check(person('guest', 'Guest', changes));
    assert.deepEqual(plain(result.fields), { required: [], optional: [] });
    assert.equal(result.level, 'warn');
  }
});

test('mismatched names use fallback; exact registered pairs use only library rules', () => {
  const empty = { text: '', tags: [] };
  const group = { required: { text: 'LibraryTag', tags: ['librarytag'] }, optional: empty };
  const rules = [{ userId: 42, username: 'Original', guestOnly: group, hostOrGuest: group }];
  const renamed = check(person('guest', '- New'), '', rules);
  assert.equal(renamed.reason, 'name-mismatch');
  assert.deepEqual(plain(renamed.missingRequired), ['-_new']);
  const registered = check(person('guest', 'Original'), 'LIBRARYTAG', rules);
  assert.equal(registered.level, 'ok');
  assert.equal(registered.fields.required[0].text, 'librarytag');
});
