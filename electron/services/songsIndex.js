// Runs in a worker: disk traversal, metadata parsing and search never block the UI.
const fs = require('node:fs/promises');
const { watch } = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const normalize = value => String(value || '').normalize('NFKC').toLowerCase();
const validFolder = name => typeof name === 'string' && name && name !== '.' && name !== '..' && !/[\\/\0:]/.test(name);
function parseHeader(text) {
  const fields = {};
  let section = '';
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const heading = line.match(/^\s*\[([^\]]+)\]\s*$/);
    if (heading) { section = heading[1]; if (section === 'HitObjects') break; continue; }
    if (section !== 'General' && section !== 'Metadata') continue;
    const match = line.match(/^\s*(Mode|Artist|ArtistUnicode|Title|TitleUnicode|Creator)\s*:(.*)$/);
    if (match) fields[match[1]] = match[2].trim();
  }
  return fields;
}
async function header(file) {
  // Metadata precedes timing and hit objects. Do not read a whole large beatmap.
  const handle = await fs.open(file, 'r');
  try {
    const chunks = [];
    let length = 0;
    while (length < 1024 * 1024) {
      const bytes = Buffer.alloc(8192);
      const read = await handle.read(bytes, 0, bytes.length, length);
      if (!read.bytesRead) break;
      chunks.push(bytes.subarray(0, read.bytesRead)); length += read.bytesRead;
      if (/\[TimingPoints\]|\[HitObjects\]/.test(Buffer.concat(chunks).toString('utf8'))) break;
    }
    return parseHeader(Buffer.concat(chunks).toString('utf8'));
  } finally { await handle.close(); }
}

function createSongsIndex(cacheDirectory, { onState = () => {}, watchRoot = watch, interval = 300000, readHeader = header } = {}) {
  let root = null, folders = new Map(), searchRows = new Map(), generation = 0;
  let state = { phase: 'unconfigured', checked: 0, total: 0 };
  let watcher, timer, saveTimer, periodic, scanPromise, writeQueue = Promise.resolve();
  let configQueue = Promise.resolve(), pending = new Set(), changed = false;
  let publishedAt = 0;
  const report = (force = false) => {
    if (force || Date.now() - publishedAt > 400) { publishedAt = Date.now(); onState({ ...state }); }
  };
  function setRecord(name, record) {
    folders.set(name, record);
    if (record.meta) searchRows.set(name, { ...record.meta, search: normalize(record.meta.fields.join('\n')) });
    else searchRows.delete(name);
  }
  const cachePath = target => path.join(cacheDirectory, 'songs-' + createHash('sha256').update(target).digest('hex').slice(0, 16) + '.json');
  function flush() {
    clearTimeout(saveTimer);
    if (!root || !changed) return writeQueue;
    changed = false;
    const file = cachePath(root);
    const contents = JSON.stringify({ version: 1, root, complete: state.phase === 'ready', folders: [...folders] });
    writeQueue = writeQueue.catch(() => {}).then(async () => {
      await fs.mkdir(cacheDirectory, { recursive: true });
      await fs.writeFile(file + '.tmp', contents);
      await fs.rename(file + '.tmp', file);
    });
    return writeQueue;
  }
  function saveSoon() {
    changed = true; clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void flush().catch(() => { state.cacheError = true; report(true); }), 2000);
    saveTimer.unref?.();
  }
  async function updateFolder(name, token) {
    if (!validFolder(name) || token !== generation) return;
    const base = path.join(root, name);
    let entries, signatures, metadata;
    try {
      const stat = await fs.lstat(base);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw Object.assign(new Error(), { code: 'ENOENT' });
      entries = (await fs.readdir(base, { withFileTypes: true }))
        .filter(entry => entry.isFile() && /\.osu$/i.test(entry.name)).map(entry => entry.name).sort();
      signatures = [];
      for (const file of entries) {
        const stat = await fs.stat(path.join(base, file));
        signatures.push([file, stat.mtimeMs, stat.size]);
      }
      if (token !== generation) return;
      if (JSON.stringify(folders.get(name)?.files) === JSON.stringify(signatures)) return;
      metadata = [];
      for (const file of entries) metadata.push(await readHeader(path.join(base, file)));
    } catch (error) {
      if (token !== generation) return;
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
        folders.delete(name); searchRows.delete(name); saveSoon();
      } else { state.unreadable = (state.unreadable || 0) + 1; }
      return;
    }
    if (token !== generation) return;
    const taiko = metadata.find(meta => meta.Mode === '1');
    const meta = taiko ? {
      label: `${taiko.ArtistUnicode || taiko.Artist || ''} - ${taiko.TitleUnicode || taiko.Title || ''} (${taiko.Creator || ''})`,
      fields: [...new Set(metadata.flatMap(m => ['Artist', 'ArtistUnicode', 'Title', 'TitleUnicode', 'Creator'].map(key => m[key] || '')).filter(Boolean))]
    } : null;
    setRecord(name, { files: signatures, meta });
    saveSoon();
  }
  async function scan() {
    if (!root) return;
    if (scanPromise) return scanPromise;
    const token = generation;
    scanPromise = (async () => {
      let entries;
      try { entries = (await fs.readdir(root, { withFileTypes: true })).filter(e => e.isDirectory() && !e.isSymbolicLink()); }
      catch { state.phase = 'missing'; report(true); return; }
      if (token !== generation) return;
      state.checked = 0; state.total = entries.length; state.unreadable = 0;
      if (state.phase !== 'scanning') state.phase = 'updating';
      report(true);
      let next = 0;
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (next < entries.length && token === generation) {
          const entry = entries[next++];
          await updateFolder(entry.name, token);
          state.checked++; report();
        }
      }));
      if (token !== generation) return;
      const present = new Set(entries.map(e => e.name));
      for (const name of folders.keys()) if (!present.has(name)) { folders.delete(name); searchRows.delete(name); }
      // Drain notifications that arrived during reconciliation before declaring it ready.
      while (pending.size && token === generation) {
        const names = [...pending]; pending.clear();
        for (const name of names) await updateFolder(name, token);
      }
      state.phase = state.unreadable ? 'partial' : 'ready';
      changed = true; await flush().catch(() => { state.cacheError = true; }); report(true);
    })().finally(() => { scanPromise = null; });
    return scanPromise;
  }
  function queueChange(filename) {
    const name = filename && String(filename).split(/[\\/]/)[0];
    if (validFolder(name)) pending.add(name);
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (scanPromise) return; // scan drains pending notifications
      if (!name) { void scan(); return; }
      const names = [...pending]; pending.clear();
      const token = generation;
      for (const folder of names) await updateFolder(folder, token);
      report(true);
    }, 450);
    timer.unref?.();
  }
  async function configure(osuFolder) {
    const requested = osuFolder ? path.resolve(osuFolder, 'Songs') : null;
    if (root === requested && state.phase !== 'missing') return { ...state };
    generation++;
    watcher?.close(); clearTimeout(timer); clearInterval(periodic);
    if (scanPromise) await scanPromise;
    await flush().catch(() => {});
    root = requested; folders = new Map(); searchRows = new Map(); pending.clear();
    state = { phase: root ? 'scanning' : 'unconfigured', checked: 0, total: 0 };
    if (!root) { report(true); return { ...state }; }
    try {
      if (!(await fs.stat(root)).isDirectory()) throw new Error();
    } catch { state.phase = 'missing'; report(true); return { ...state }; }
    try {
      const saved = JSON.parse(await fs.readFile(cachePath(root), 'utf8'));
      if (saved.version === 1 && saved.root === root && Array.isArray(saved.folders)) {
        for (const [name, record] of saved.folders) {
          if (validFolder(name) && Array.isArray(record?.files) && (!record.meta ||
              typeof record.meta.label === 'string' && Array.isArray(record.meta.fields))) setRecord(name, record);
        }
        if (saved.complete) state.phase = 'updating';
      }
    } catch { /* Missing or invalid cache: rebuild from local beatmaps. */ }
    try {
      watcher = watchRoot(root, { recursive: true, persistent: false }, (_, file) => {
        queueChange(file);
      });
      watcher.on('error', () => { state.watchError = true; report(true); });
    } catch { state.watchError = true; }
    periodic = setInterval(() => void scan(), interval); periodic.unref?.();
    void scan(); report(true);
    return { ...state };
  }
  return {
    configure(folder) {
      const result = configQueue.then(() => configure(folder)); configQueue = result.catch(() => {}); return result;
    },
    search(query) {
      const words = normalize(query).trim().split(/\s+/).filter(Boolean).slice(0, 32);
      const results = [];
      if (words.length) for (const [id, row] of searchRows) {
        if (words.every(word => row.search.includes(word))) results.push({ id, label: row.label });
        if (results.length === 50) break;
      }
      return { ...state, results };
    },
    async resolve(id) {
      if (!root || !validFolder(id) || !searchRows.has(id)) return null;
      const base = await fs.realpath(root);
      const target = await fs.realpath(path.join(root, id)).catch(() => null);
      return target && path.dirname(target).toLowerCase() === base.toLowerCase() ? target : null;
    },
    reconcile: scan,
    async close() {
      await configQueue; generation++; watcher?.close(); clearTimeout(timer); clearInterval(periodic);
      if (scanPromise) await scanPromise;
      await flush();
    }
  };
}
module.exports = { createSongsIndex, parseHeader, normalize };
