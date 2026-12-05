// Local skin selection UI. Filesystem access stays in the main process.
function setupElectronSkinSounds({ folderHost, skinHost, text, onSoundsChanged }) {
  const api = window.electronAPI;
  const folder = document.createElement('div');
  folder.className = 'etb-sfx-settings';
  const label = document.createElement('label');
  label.htmlFor = 'etb-osu-folder-path';
  label.className = 'etb-sfx-settings-title';
  const input = document.createElement('input');
  input.id = 'etb-osu-folder-path'; input.type = 'text'; input.readOnly = true;
  const choose = document.createElement('button'); choose.id = 'etb-osu-folder-choose';
  choose.className = 'doc-btn';
  const folderRow = document.createElement('div'); folderRow.className = 'etb-skin-folder-row';
  folderRow.append(input, choose); folder.append(label, folderRow);
  (folderHost || skinHost).prepend(folder);
  const row = document.createElement('div'); row.className = 'etb-skin-folder-row';
  const select = document.createElement('select'); select.id = 'etb-sound-skin';
  const refresh = document.createElement('button'); refresh.id = 'etb-sound-skin-refresh';
  refresh.className = 'doc-btn';
  const status = document.createElement('div'); status.id = 'etb-sound-skin-status';
  status.className = 'etb-sfx-none'; status.setAttribute('role', 'status');
  row.append(select, refresh); skinHost.append(row, status);
  let state = null, serial = 0, busy = false, errorKey = null, audioStatus = 'default';
  function translate() {
    label.textContent = text('electronOsuFolder');
    input.placeholder = text('electronOsuFolderUnset');
    choose.textContent = text('electronChooseFolder');
    refresh.textContent = text('electronRefreshSkins');
    select.setAttribute('aria-label', text('electronHitSoundSet'));
    if (select.options.length) select.options[0].textContent = text('electronSoundDefault');
    const missing = select.querySelector('[data-missing]');
    if (missing) missing.textContent = (state.selectedSkin || '') + ' (' + text('electronSkinMissingLabel') + ')';
    const key = errorKey || (busy ? 'electronSkinLoading' :
      state && state.status === 'folder-missing' ? 'electronSkinFolderMissing' :
      state && state.status === 'skin-missing' ? 'electronSkinMissing' :
      audioStatus === 'loading' ? 'electronSkinLoading' :
      audioStatus === 'skin' ? 'electronSkinUsing' :
      audioStatus === 'partial' ? 'electronSkinPartial' : 'electronSkinUsingDefault');
    status.textContent = text(key);
    choose.disabled = busy;
    refresh.disabled = busy || !state || !state.osuFolder;
    select.disabled = !state || !state.osuFolder || state.status === 'folder-missing';
  }
  async function request(operation) {
    const token = ++serial;
    busy = true; errorKey = null; translate();
    // Immediately cancel pending sample decodes/queued hits during a switch.
    onSoundsChanged(null, () => {});
    try {
      const result = await operation();
      if (token !== serial) return;
      if (result.cancelled) {
        if (state) apply(state, token);
        return;
      }
      if (result.error) throw new Error(result.error);
      apply(result, token);
    } catch (error) {
      if (token !== serial) return;
      if (state) apply(state, token);
      errorKey = error.message === 'invalid-folder' ? 'electronSkinInvalidFolder' : 'electronSkinReadError';
    } finally {
      if (token === serial) { busy = false; translate(); }
    }
  }
  function apply(result, token) {
    state = result;
    input.value = result.osuFolder || ''; input.title = input.value;
    select.replaceChildren(new Option(text('electronSoundDefault'), ''));
    for (const skin of result.skins) select.add(new Option(skin.label, skin.id));
    if (result.selectedSkin && !result.skins.some(skin => skin.id === result.selectedSkin)) {
      const missing = new Option(result.selectedSkin, result.selectedSkin);
      missing.disabled = true; missing.dataset.missing = '1'; select.add(missing);
    }
    select.value = result.selectedSkin || '';
    audioStatus = result.selectedSkin && result.status === 'ready' ? 'loading' : 'default';
    onSoundsChanged(result.sounds, value => {
      if (token !== serial) return;
      audioStatus = value; translate();
    });
    translate();
  }
  choose.addEventListener('click', () => request(() => api.chooseSkinOsuFolder()));
  refresh.addEventListener('click', () => request(() => api.getSkinSounds()));
  select.addEventListener('change', () => request(() => api.selectSoundSkin(select.value || null)));
  translate();
  if (api && api.getSkinSounds) void request(() => api.getSkinSounds());
  return { translate };
}
