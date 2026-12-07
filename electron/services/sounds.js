// User-selected local skins only; no samples are copied into the application.
const fs = require('node:fs/promises');
const path = require('node:path');
const NAMES = { don: 'taiko-normal-hitnormal', kat: 'taiko-normal-hitclap',
  donBig: 'taiko-normal-hitfinish', katBig: 'taiko-normal-hitwhistle' };
const FORMATS = [['wav', 'audio/wav'], ['ogg', 'audio/ogg'], ['mp3', 'audio/mpeg']];
const MAX_SOUND_BYTES = 10 * 1024 * 1024;
function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative !== '' && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative);
}
function validName(name) {
  return typeof name === 'string' && name.length > 0 && name !== '.' && name !== '..' && !/[\\/\0:]/.test(name);
}
function createSkinSoundService(userData) {
  const settingsFile = path.join(userData, 'skin-sounds.json');
  let settings = { osuFolder: null, selectedSkin: null };
  const loaded = fs.readFile(settingsFile, 'utf8').then(text => {
    const saved = JSON.parse(text);
    if (typeof saved.osuFolder === 'string' && path.isAbsolute(saved.osuFolder)) settings.osuFolder = saved.osuFolder;
    if (validName(saved.selectedSkin)) settings.selectedSkin = saved.selectedSkin;
  }).catch(() => {});
  let queue = loaded;
  const serial = operation => {
    const result = queue.then(operation);
    queue = result.catch(() => {});
    return result;
  };
  async function save(next) {
    await fs.mkdir(userData, { recursive: true });
    await fs.writeFile(settingsFile + '.tmp', JSON.stringify(next, null, 2));
    await fs.rename(settingsFile + '.tmp', settingsFile);
    settings = next;
  }
  async function snapshot(includeSounds = true) {
    const result = { ...settings, skins: [], sounds: {}, status: 'no-folder' };
    if (!settings.osuFolder) return result;
    let skinsRoot;
    try {
      skinsRoot = await fs.realpath(path.join(settings.osuFolder, 'Skins'));
      const children = await fs.readdir(skinsRoot, { withFileTypes: true });
      result.skins = children.filter(entry => entry.isDirectory() && validName(entry.name))
        .map(entry => ({ id: entry.name, label: entry.name }))
        .sort((a, b) => a.label.localeCompare(b.label));
    } catch (_) { result.status = 'folder-missing'; return result; }
    result.status = 'ready';
    if (!includeSounds) return result;
    if (!settings.selectedSkin) return result;
    if (!result.skins.some(skin => skin.id === settings.selectedSkin)) {
      result.status = 'skin-missing'; return result;
    }
    let selected;
    try {
      selected = await fs.realpath(path.join(skinsRoot, settings.selectedSkin));
      if (!inside(skinsRoot, selected)) throw new Error('Skin outside Skins');
    } catch (_) { result.status = 'skin-missing'; return result; }
    for (const [key, name] of Object.entries(NAMES)) {
      const candidates = [];
      for (const [extension, mime] of FORMATS) {
        try {
          const file = await fs.realpath(path.join(selected, name + '.' + extension));
          if (!inside(selected, file)) continue;
          const handle = await fs.open(file, 'r');
          try {
            const stat = await handle.stat();
            if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_SOUND_BYTES) continue;
            const bytes = Buffer.alloc(stat.size);
            let offset = 0;
            while (offset < bytes.length) {
              const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
              if (!bytesRead) break;
              offset += bytesRead;
            }
            if (offset === bytes.length) candidates.push(`data:${mime};base64,${bytes.toString('base64')}`);
          } finally { await handle.close(); }
        } catch (_) { /* Missing candidates use the next format or default. */ }
      }
      if (candidates.length) result.sounds[key] = candidates;
    }
    return result;
  }
  return {
    getOsuFolder: () => serial(() => settings.osuFolder),
    getState: () => serial(() => snapshot()),
    setFolder: folder => serial(async () => {
      if (typeof folder !== 'string' || !path.isAbsolute(folder)) throw new Error('invalid-folder');
      try {
        if (!(await fs.stat(path.join(folder, 'Skins'))).isDirectory()) throw new Error('Not a directory');
      } catch (_) { throw new Error('invalid-folder'); }
      await save({ osuFolder: path.resolve(folder), selectedSkin: null });
      return snapshot();
    }),
    clear: () => serial(async () => { await save({ osuFolder: null, selectedSkin: null }); return snapshot(); }),
    selectSkin: name => serial(async () => {
      if (name !== null && !validName(name)) throw new Error('invalid-skin');
      const current = await snapshot(false);
      if (name !== null && !current.skins.some(skin => skin.id === name)) throw new Error('invalid-skin');
      await save({ ...settings, selectedSkin: name });
      return snapshot();
    }),
  };
}
module.exports = { createSkinSoundService };
