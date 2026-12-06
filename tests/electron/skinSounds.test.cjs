const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSkinSoundService } = require('../../electron/services/sounds');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'modding-skins-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const userData = path.join(root, 'profile');
  const osu = path.join(root, 'osu!');
  for (const name of ['日本語 skin', 'Empty']) await fs.mkdir(path.join(osu, 'Skins', name), { recursive: true });
  const service = createSkinSoundService(userData);
  const sample = (name, content = name) => fs.writeFile(path.join(osu, 'Skins', '日本語 skin', name), content);
  return { root, userData, osu, service, sample };
}
test('local skins list names without auto-selecting and persist the chosen folder/skin', async t => {
  const { userData, osu, service, sample } = await fixture(t);
  assert.equal((await service.getState()).status, 'no-folder');
  await sample('taiko-normal-hitnormal.wav', 'own wav');
  await sample('taiko-normal-hitnormal.ogg', 'own ogg');
  await sample('taiko-normal-hitnormal.mp3', 'own mp3');
  await sample('taiko-normal-hitclap.wav', 'kat');
  await sample('taiko-normal-hitfinish.wav', 'big don');
  await sample('taiko-normal-hitwhistle.wav', 'big kat');
  const initial = await service.setFolder(osu);
  assert.equal(initial.selectedSkin, null);
  assert.deepEqual(initial.sounds, {});
  assert.deepEqual(initial.skins.map(s => s.id).sort(), ['Empty', '日本語 skin'].sort());
  const state = await service.selectSkin('日本語 skin');
  assert.deepEqual(Object.keys(state.sounds), ['don', 'kat', 'donBig', 'katBig']);
  assert.deepEqual(state.sounds.don, ['data:audio/wav;base64,b3duIHdhdg==',
    'data:audio/ogg;base64,b3duIG9nZw==', 'data:audio/mpeg;base64,b3duIG1wMw==']);
  assert.deepEqual(await createSkinSoundService(userData).getState(), state);
  assert.deepEqual((await service.selectSkin('Empty')).sounds, {});
  assert.equal((await service.clear()).osuFolder, null);
  assert.equal((await createSkinSoundService(userData).getState()).selectedSkin, null);
});
test('invalid names/folders preserve settings; removed skins and roots retain recoverable selection', async t => {
  const { root, osu, service } = await fixture(t);
  await service.setFolder(osu);
  await service.selectSkin('Empty');
  for (const name of ['../Empty', '..', '.', 'a\\b', 'C:foo', 'absent', '', 1]) {
    await assert.rejects(service.selectSkin(name), /invalid-skin/);
  }
  await assert.rejects(service.setFolder(root), /invalid-folder/);
  assert.equal((await service.getState()).selectedSkin, 'Empty');
  await fs.rename(path.join(osu, 'Skins', 'Empty'), path.join(osu, 'Skins', 'Renamed'));
  assert.equal((await service.getState()).status, 'skin-missing');
  await fs.rename(osu, osu + '-moved');
  const missing = await service.getState();
  assert.equal(missing.status, 'folder-missing');
  assert.equal(missing.selectedSkin, 'Empty');
  assert.deepEqual(missing.sounds, {});
  await fs.rename(osu + '-moved', osu);
  await fs.rename(path.join(osu, 'Skins', 'Renamed'), path.join(osu, 'Skins', 'Empty'));
  assert.equal((await service.getState()).status, 'ready');
});
test('only selected audio is read; empty/oversized/unrelated files are ignored', async t => {
  const { osu, service, sample } = await fixture(t);
  await sample('taiko-normal-hitnormal.wav', Buffer.alloc(0));
  await sample('taiko-normal-hitclap.wav', 'too big');
  await fs.truncate(path.join(osu, 'Skins', '日本語 skin', 'taiko-normal-hitclap.wav'), 10 * 1024 * 1024 + 1);
  await sample('taiko-normal-hitfinish.ogg', 'own big sound');
  await sample('taiko-normal-hitnormal@2x.wav', 'unrelated');
  await service.setFolder(osu);
  assert.deepEqual((await service.selectSkin('Empty')).sounds, {});
  const state = await service.selectSkin('日本語 skin');
  assert.deepEqual(Object.keys(state.sounds), ['donBig']);
  assert.equal(state.sounds.donBig[0], 'data:audio/ogg;base64,' + Buffer.from('own big sound').toString('base64'));
});
test('serialized switches persist the latest selection, and broken JSON safely uses Default', async t => {
  const { userData, osu, service } = await fixture(t);
  await service.setFolder(osu);
  await Promise.all([service.selectSkin('Empty'), service.selectSkin('日本語 skin'), service.selectSkin(null)]);
  assert.equal((await createSkinSoundService(userData).getState()).selectedSkin, null);
  await fs.writeFile(path.join(userData, 'skin-sounds.json'), 'broken JSON');
  assert.equal((await createSkinSoundService(userData).getState()).status, 'no-folder');
});
test('directory links cannot read files outside the selected skin', async t => {
  const { root, osu, service } = await fixture(t);
  const outside = path.join(root, 'outside');
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, 'taiko-normal-hitnormal.wav'), 'outside');
  try {
    await fs.symlink(outside, path.join(osu, 'Skins', 'External'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) { t.skip('Directory links unavailable in this environment'); return; }
    throw error;
  }
  await service.setFolder(osu);
  // Directory symlinks are not listed as skins; junctions resolving outside are
  // rejected by the realpath boundary even on platforms reporting a directory.
  const state = await service.getState();
  if (state.skins.some(s => s.id === 'External')) {
    assert.equal((await service.selectSkin('External')).status, 'skin-missing');
  } else await assert.rejects(service.selectSkin('External'), /invalid-skin/);
});
