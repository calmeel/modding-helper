# Local skin hit sounds (Electron)

The settings screen lets users select an osu! folder via a native folder dialog.
It must contain `Skins`; direct child directory names populate the preview's
hit-sound dropdown. Nothing is selected automatically. The first option is
**Default** (Japanese: **デフォルト**), backed by the existing Web Audio synth.
The default waveform is a pair of short clicks generated from fixed-frequency
tones and a filtered-noise attack, cached per AudioContext. Don has a rounded,
wood-like click; kat has a brighter, noisier click. Both use a 0.5 ms attack
envelope, rapid decay, and no pitch sweep or low drum body.
Don ends at 60 ms and kat at 45 ms, with a final 6 ms fade. This keeps
successive hits separate at 240 BPM sixteenth-note spacing (62.5 ms).
Each waveform is peak-normalized to 0.98 before kit volume. It contains no
recorded samples. Reference recordings were inspected for broad loudness and
decay characteristics, without copying their waveform data into the synth.
Note images, `skin.ini`, samplesets and beatmap custom samples are outside this feature.

| Preview sound | Local file basename |
|---|---|
| Don | `taiko-normal-hitnormal` |
| Kat | `taiko-normal-hitclap` |
| Big don | `taiko-normal-hitfinish` |
| Big kat | `taiko-normal-hitwhistle` |

For each name, decoding tries `.wav`, `.ogg`, then `.mp3`. Missing or corrupt
candidates are skipped. Missing big sounds use the corresponding normal sound
at big-note volume; otherwise the corresponding Default sound is used. A status
message identifies Default, skin sounds, or partial Default supplementation.

`electron/services/sounds.js` saves the folder and selected directory name in
Electron's `userData/skin-sounds.json`, independently of the game-monitoring
folder. Missing folders/skins use Default while retaining the selection for
recovery; Refresh list retries. Invalid folder choices retain the previous
setting. Users can choose Default to stop using skin sounds. Old bundled-set preferences
are not migrated to arbitrary local skins.

Main-frame-only IPC handles folder selection, listing, clearing and selection.
The renderer cannot pass arbitrary file paths to an audio-reading endpoint.
The service resolves real paths and rejects traversal outside the selected skin.
Only the selected skin's four filenames (up to three format candidates each)
are read, with a 10 MiB limit per file. Data URLs are held in memory and files
are never copied into the repository, application or export files.

The controller stops the previous kit's queued sounds immediately on a switch,
uses Default while decoding, then swaps in the latest kit. Both request and
decode revisions reject stale completions. Disposing a kit disconnects its
master gain and stops its sources without closing the music's shared context.
Volume and timing-adjustment controls still apply to skin and Default sounds.

Former bundled skin recordings were removed. Packaging excludes `electron/sounds`
and the post-pack check rejects any files from that directory in `app.asar`.
Do not add user skins to the repository or installer.
