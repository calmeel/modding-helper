const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const root = path.resolve(__dirname, '../..');
const scope = vm.createContext({ label: (ja, en) => en });
vm.runInContext(fs.readFileSync(path.join(root, 'checks/metadata/data/gderTagRules.js'), 'utf8'), scope);
vm.runInContext(fs.readFileSync(path.join(root, 'checks/metadata/gderTagCheck.js'), 'utf8'), scope);
vm.runInContext(fs.readFileSync(path.join(root, 'userscripts/src/gderTags.js'), 'utf8'), scope);
const field = text => ({ text, tags: [...new Set(text.toLowerCase().split(/\s+/).filter(Boolean))] });
const rule = (userId, username = 'Guest') => ({ userId, username, diffNamePrefixes: ["Guest's"],
  guestOnly: { required: field('guest_tag'), optional: field('GuestOptional') },
  hostOrGuest: { required: field('shared_tag'), optional: field('SharedOptional') } });
const map = (changes = {}) => ({ id: 100, version: 'Oni', mode: 'taiko', owners: [{ id: 1, username: 'Host' }], ...changes });
const set = (changes = {}) => ({ id: 20, user_id: 1, user: { id: 1, username: 'Host' },
  creator: 'Old Host Name', tags: '', beatmaps: [map()], ...changes });
const check = (data, rules = [rule(1, 'Host'), rule(2)]) => scope.checkGderTags(data, rules);
const array = items => Array.from(items);

test('hosts use shared rules; all-mode guests use both groups and are deduplicated by ID', () => {
  const result = check(set({ beatmaps: ['osu', 'taiko', 'fruits', 'mania'].map((mode, i) =>
    map({ id: 100 + i, mode, version: mode, owners: [{ id: 1, username: 'Host' }, { id: 2, username: 'Guest' }] })) }));
  assert.equal(result.results.length, 2);
  assert.equal(result.results[0].role, 'host');
  assert.deepEqual(array(result.results[0].missingRequired), ['shared_tag']);
  assert.equal(result.results[1].role, 'guest');
  assert.deepEqual(array(result.results[1].missingRequired), ['guest_tag', 'shared_tag']);
  assert.deepEqual(array(result.results[1].diffs), ['osu', 'taiko', 'fruits', 'mania']);
  assert.equal(result.level, 'error');
});

test('required omissions are red, any missing optional candidate warns, complete rules pass', () => {
  assert.equal(check(set()).level, 'error');
  assert.equal(check(set({ tags: 'SHARED_TAG' })).level, 'warn');
  assert.equal(check(set({ tags: 'shared_tag SHAREDOPTIONAL' })).level, 'ok');
  const custom = rule(1, 'Host'); custom.hostOrGuest.optional = field('one two');
  const report = check(set({ tags: 'shared_tag ONE' }), [custom]);
  assert.equal(report.level, 'warn');
  assert.deepEqual(array(report.results[0].missingOptional), ['two']);
});

test('renamed guests use observed names without applying outdated library tags', () => {
  for (const username of ['New Name', 'guest']) {
    const report = check(set({ tags: 'shared_tag sharedoptional', beatmaps: [map({ owners: [{ id: 2, username }] })] }));
    const guest = report.results[1];
    assert.equal(report.level, 'error');
    assert.equal(guest.reason, 'name-mismatch');
    assert.equal(guest.registeredUsername, 'Guest');
    assert.equal(guest.username, username);
    assert.deepEqual(array(guest.missingRequired), username.toLowerCase().split(' '));
    assert.equal(guest.fields.required[0].text, username.toLowerCase());
  }
  const host = check(set({ user: { id: 1, username: 'New Host' }, beatmaps: [] })).results[0];
  assert.equal(host.reason, 'name-mismatch');
  assert.equal(host.level, 'warn');
});

test('unregistered guests use observed names; unavailable identities do not generate tags', () => {
  const report = check(set({ tags: 'shared_tag sharedoptional', beatmaps: [map({
    version: "Guest's Oni", owners: [{ id: 99, username: 'Guest' }],
  })] }));
  assert.equal(report.level, 'error');
  assert.equal(report.results[1].reason, 'unregistered');
  assert.equal(report.results[1].userId, 99);
  assert.deepEqual(array(report.results[1].missingRequired), ['guest']);
  for (const owner of [{ id: 2 }, { id: 2, username: '[deleted user]' }, { username: 'Guest' }, null]) {
    const unknown = check(set({ beatmaps: [map({ owners: [owner] })] })).results[1];
    assert.ok(unknown.reason);
    assert.equal(unknown.level, 'warn');
  }
  const noOwners = check(set({ beatmaps: [map({ owners: [], user_id: undefined })] })).results[1];
  assert.equal(noOwners.reason, 'unregistered');
});

test('prefixes never infer a guest when web ownership identifies someone else', () => {
  const report = check(set({ tags: 'shared_tag sharedoptional', beatmaps: [map({ version: "Guest's Oni" })] }));
  assert.equal(report.results.length, 1);
  assert.equal(report.level, 'ok');
});

test('deleted guests require manual verification without generating library or placeholder tags', () => {
  for (const id of [2, 99]) {
    const report = check(set({ tags: 'shared_tag sharedoptional',
      related_users: [{ id, username: 'Guest', is_deleted: true }],
      beatmaps: [map({ owners: [{ id, username: 'Guest' }] })] }));
    const guest = report.results[1];
    assert.equal(report.level, 'warn');
    assert.equal(guest.reason, 'deleted-account');
    assert.equal(guest.level, 'warn');
    for (const kind of ['required', 'optional']) assert.deepEqual(array(guest.fields[kind]), []);
    assert.deepEqual(array(guest.missingRequired), []);
    assert.deepEqual(array(guest.missingOptional), []);
  }
});

test('explicit deletion flags take priority over placeholder names for hosts and guests', () => {
  const username = 'DeletedUser_2';
  const guest = check(set({ related_users: [{ id: 2, username, is_deleted: false }],
    beatmaps: [map({ owners: [{ id: 2, username }] })] })).results[1];
  assert.equal(guest.isDeleted, false);
  assert.notEqual(guest.reason, 'deleted-account');
  assert.deepEqual(array(guest.missingRequired), ['deleteduser_2']);
  const host = check(set({ user: { id: 1, username: 'Host', is_deleted: true }, beatmaps: [] })).results[0];
  assert.equal(host.reason, 'deleted-account');
  assert.equal(host.level, 'warn');
  const relatedHost = check(set({ related_users: [{ id: 1, is_deleted: true }], beatmaps: [] })).results[0];
  assert.equal(relatedHost.reason, 'deleted-account');
});

test('missing deletion flags fall back only to the complete DeletedUser_numeric format', () => {
  for (const username of ['DeletedUser_19901680', 'deleteduser_12337864']) {
    const guest = check(set({ beatmaps: [map({ owners: [{ id: 99, username }] })] })).results[1];
    assert.equal(guest.reason, 'deleted-account');
    assert.equal(guest.level, 'warn');
    assert.deepEqual(array(guest.fields.required), []);
  }
  for (const username of ['DeletedUser_', 'DeletedUser_example', 'DeletedUser_123_extra', 'XDeletedUser_123']) {
    const guest = check(set({ beatmaps: [map({ owners: [{ id: 99, username }] })] })).results[1];
    assert.equal(guest.reason, 'unregistered');
  }
  const fallback = check(set({ related_users: [{ id: 99, username: 'DeletedUser_99' }],
    beatmaps: [map({ owners: [], user_id: 99 })] })).results[1];
  assert.equal(fallback.reason, 'deleted-account');
});

test('related users can resolve names when owner details are omitted; creator alone cannot', () => {
  const report = check(set({ related_users: [{ id: 2, username: 'Guest' }],
    beatmaps: [map({ owners: [], user_id: 2 })] }));
  assert.equal(report.results[1].reason, null);
  const host = check(set({ user: undefined, beatmaps: [] })).results[0];
  assert.equal(host.reason, 'missing-name');
  assert.equal(host.level, 'warn');
  const sameHost = check(set({ beatmaps: [map({ owners: undefined, user_id: 1 })] })).results[0];
  assert.equal(sameHost.reason, null);
});

test('inconsistent observed names for the same ID cannot silently pass', () => {
  const report = check(set({ beatmaps: [map({ owners: [{ id: 2, username: 'Guest' }] }),
    map({ id: 101, owners: [{ id: 2, username: 'Renamed' }] })] }));
  assert.equal(report.results.length, 2);
  assert.equal(report.results[1].reason, 'name-mismatch');
});

test('token presence ignores case and repeats without conflating i/l or spaces/underscores', () => {
  const custom = rule(1, 'Host');
  custom.hostOrGuest = { required: field('chairIess g_g_g_g_g ][ -gh- ]['), optional: field('chairless') };
  const result = check(set({ tags: 'CHAIRIESS g g g g g ][ -GH-' }), [custom]).results[0];
  assert.deepEqual(array(result.missingRequired), ['g_g_g_g_g']);
  assert.deepEqual(array(result.missingOptional), ['chairless']);
  assert.equal(result.fields.required[0].text, 'chairiess g_g_g_g_g ][ -gh- ][');
});

test('actual bundled data works for a non-taiko set, without an Excel dependency', () => {
  const result = scope.checkGderTags(set({ user_id: 13894938,
    user: { id: 13894938, username: '- Lenkon' }, tags: '-_lenkon lenkon',
    beatmaps: [map({ mode: 'mania', owners: [{ id: 13894938, username: '- Lenkon' }] })] }));
  assert.equal(result.results[0].username, '- Lenkon');
  assert.equal(result.level, 'ok');
});

test('invalid tag/map metadata cannot be mistaken for a clean result', () => {
  for (const changes of [{ tags: undefined }, { beatmaps: null }]) {
    assert.throws(() => check(set(changes)), /Could not read/);
  }
  assert.equal(check(set({ user_id: undefined, beatmaps: [] })).level, 'warn');
});
