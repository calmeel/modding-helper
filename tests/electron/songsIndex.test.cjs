const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { createSongsIndex, parseHeader } = require('../../electron/services/songsIndex');
const { createSongsLibrary } = require('../../electron/services/songsLibrary');
const { waitFor } = require('../helpers/wait.cjs');
function beatmap({ mode = 1, artist = 'Artist', artistUnicode = '作曲者', title = 'Title', titleUnicode = '曲名', creator = 'Mapper' } = {}) {
  return `osu file format v14\n[General]\nMode:${mode}\n[Metadata]\nArtist:${artist}\nArtistUnicode:${artistUnicode}\nTitle:${title}\nTitleUnicode:${titleUnicode}\nCreator:${creator}\n[TimingPoints]\n0,500,4,1,0,100,1,0\n[HitObjects]\n`;
}
async function fixture(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'modding-helper-songs-'));
  const osu = path.join(base, 'osu'), songs = path.join(osu, 'Songs'), cache = path.join(base, 'cache');
  await fs.mkdir(songs, { recursive: true });
  const instances = [];
  t.after(async () => { for (const instance of instances) await instance.close(); await fs.rm(base, { recursive: true, force: true }); });
  return { base, osu, songs, cache,
    async write(folder, file, options) {
      await fs.mkdir(path.join(songs, folder), { recursive: true });
      await fs.writeFile(path.join(songs, folder, file), beatmap(options));
    },
    index(options = {}) {
      let notify;
      const instance = createSongsIndex(cache, { watchRoot: (_, __, fn) => {
        notify = fn; const watcher = new EventEmitter(); watcher.close = () => {}; return watcher;
      }, ...options });
      instances.push(instance); return { instance, notify: file => notify('rename', file) };
    },
    library() { const lib = createSongsLibrary(cache, () => {}); instances.push(lib); return lib; }
  };
}
const ready = index => waitFor(() => index.search('').phase === 'ready', 'Songs index ready');

test('indexes only taiko sets, searches all metadata variants, deduplicates difficulties and limits candidates', async t => {
  const f = await fixture(t);
  await f.write('one', 'taiko.osu');
  await f.write('one', 'other.osu', { mode: 0, artist: 'Alternate spelling', creator: 'Second Mapper' });
  await f.write('standard', 'map.osu', { mode: 0, title: 'Only standard' });
  const { instance } = f.index();
  await instance.configure(f.osu); await ready(instance);
  assert.deepEqual(instance.search('作曲者 曲名 mapper').results, [{ id: 'one', label: '作曲者 - 曲名 (Mapper)' }]);
  for (const query of ['ＡＲＴＩＳＴ title', 'second alternate', 'Artist 曲名']) assert.equal(instance.search(query).results.length, 1);
  assert.equal(instance.search('Only standard').results.length, 0);
  assert.equal(instance.search('Artist missing').results.length, 0);
  assert.equal(instance.search('').results.length, 0);
  assert.equal(await instance.resolve('../one'), null);
  assert.equal(await instance.resolve('standard'), null);
  assert.equal(await instance.resolve('one'), await fs.realpath(path.join(f.songs, 'one')));
  const files = await fs.readdir(f.cache);
  const saved = JSON.parse(await fs.readFile(path.join(f.cache, files[0]), 'utf8'));
  assert.equal(saved.folders.find(([id]) => id === 'standard')[1].meta, null);
  assert.equal(JSON.stringify(saved).includes('Only standard'), false);
  for (let i = 0; i < 55; i++) await f.write('limit' + i, 'map.osu', {});
  await instance.reconcile();
  assert.equal(instance.search('Mapper').results.length, 50);
});

test('cached signatures skip metadata reads; edits, additions, deletion, renames and non-taiko conversions reconcile', async t => {
  const f = await fixture(t);
  await f.write('one', 'map.osu');
  await f.write('standard', 'map.osu', { mode: 0 });
  let reads = 0;
  const options = { readHeader: async file => { reads++; return parseHeader(await fs.readFile(file, 'utf8')); } };
  const first = f.index(options).instance;
  await first.configure(f.osu); await ready(first); assert.equal(reads, 2);
  await first.close();
  const { instance } = f.index(options);
  await instance.configure(f.osu); await ready(instance); assert.equal(reads, 2);
  await f.write('one', 'map.osu', { titleUnicode: '変更したタイトル' });
  await f.write('standard', 'map.osu', { mode: 1, titleUnicode: 'Converted taiko' });
  await f.write('added', 'map.osu', { titleUnicode: 'Added set' });
  await instance.reconcile(); assert.equal(reads, 5);
  assert.equal(instance.search('変更したタイトル').results[0].id, 'one');
  assert.equal(instance.search('Converted taiko').results[0].id, 'standard');
  await fs.rename(path.join(f.songs, 'added'), path.join(f.songs, 'renamed'));
  await fs.unlink(path.join(f.songs, 'one', 'map.osu'));
  await instance.reconcile();
  assert.equal(instance.search('変更したタイトル').results.length, 0);
  assert.equal(instance.search('Added set').results[0].id, 'renamed');
});

test('live notifications coalesce edits and discover folders with dots; root switches clear old results', async t => {
  const f = await fixture(t);
  const { instance, notify } = f.index();
  assert.equal((await instance.configure(null)).phase, 'unconfigured');
  await instance.configure(f.osu); await ready(instance);
  await f.write('new.folder', 'map.osu', { titleUnicode: 'Live import' });
  notify(path.join('new.folder', 'map.osu')); notify('new.folder');
  await waitFor(() => instance.search('Live import').results.length, 'live added folder');
  await f.write('new.folder', 'map.osu', { titleUnicode: 'Edited metadata' });
  notify(path.join('new.folder', 'map.osu'));
  await waitFor(() => instance.search('Edited metadata').results.length, 'live metadata change');
  assert.equal(instance.search('Live import').results.length, 0);
  const other = path.join(f.base, 'other'); await fs.mkdir(path.join(other, 'Songs'), { recursive: true });
  await instance.configure(other); await ready(instance);
  assert.equal(instance.search('Edited metadata').results.length, 0);
  assert.equal((await instance.configure(path.join(f.base, 'missing'))).phase, 'missing');
});

test('worker RPC persists and restores a usable index', async t => {
  const f = await fixture(t);
  await f.write('worker', 'map.osu', { artistUnicode: '', titleUnicode: '' });
  const library = f.library();
  await library.configure(f.osu);
  await waitFor(async () => (await library.search('Title')).phase === 'ready', 'worker indexed Songs');
  assert.deepEqual((await library.search('Artist')).results, [{ id: 'worker', label: 'Artist - Title (Mapper)' }]);
  await library.close();
});
