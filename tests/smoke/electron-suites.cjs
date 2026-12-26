const suites = [
  ['startup', 'Startup, sandbox, native file loading, clipboard and UI fonts'],
  ['skins', 'Skin folder selection, fallback, recovery and clearing'],
  ['preview', 'Preview drawing, audio, waveform, spectrum, input and settings'],
  ['spectrogram', 'Spectrogram decoding, channels, resizing, DPI and FFmpeg IPC'],
  ['windows', 'Window controls, external links, timing/chart popouts and metadata'],
  ['sources', 'Multiple-audio loading policy, saved settings and reload'],
  ['songs', 'Songs indexing, search, compact layout and live mapset updates'],
  ['notepad', 'Browser-style loading and standalone notepad rendering/input'],
];

function parseSmokeArgs(args) {
  const requested = [];
  let list = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--list') {
      list = true;
      continue;
    }
    const value = arg === '--suite' ? args[++i]
      : arg.startsWith('--suite=') ? arg.slice('--suite='.length) : null;
    if (!value || value.startsWith('--')) throw new Error(`Invalid smoke argument: ${arg}. Use --list or --suite name[,name].`);
    for (const name of value.split(',')) {
      if (name !== 'all' && !suites.some(([id]) => id === name)) {
        throw new Error(`Unknown Electron smoke suite: ${name || '(empty)'}. Use --list.`);
      }
      requested.push(name);
    }
  }
  if (list && requested.length) throw new Error('Use --list separately from --suite.');
  const selected = suites.map(([id]) => id).filter(id =>
    requested.length === 0 || requested.includes('all') || requested.includes(id));
  return { list, selected };
}

module.exports = { suites, parseSmokeArgs };
