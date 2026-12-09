# Modding Helper Userscript

Adds a **modding helper** button to osu! beatmapset pages to open all taiko difficulties in Modding Helper in a new tab.

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Install [the userscript](https://calmeel.github.io/modding-helper/userscripts/modding-helper.user.js).

## Notes

- Only taiko `.osu` files are loaded.
- Audio, BG images, videos, and other assets are not fetched.
- Original file and folder names are unavailable, so file and folder name checks are skipped.

## Development

Edit the files in `src/`, then run these commands from the repository root:

```sh
npm run build:userscript
npm run check:userscript
node --test tests/files/websiteImport.test.cjs tests/userscripts/build.test.cjs
```

The build uses Node.js without additional dependencies. `build.cjs` lists the
source files in execution order and combines them into one shared scope inside
an immediately invoked function. Add new fragments to that list as needed;
`main.js` starts the script after its dependencies are initialized.

- `src/header.txt`: userscript metadata, including the userscript version.
- `src/common.js`: settings and language helpers.
- `src/transfer.js`: expired transfer cleanup and the Web app DOM bridge.
- `src/requests.js`: request queue and rate limiting.
- `src/ui/button.js`: beatmapset button and import action.
- `src/main.js`: startup and page navigation handling.

`modding-helper.user.js` is the generated installation file. Keep it in Git
alongside source changes so the installation URL serves the current build.
Edit its version in `src/header.txt`; the app and userscript have separate
versions. `check:userscript` checks for missing or outdated output without
writing files, and `npm test` includes this check. Line endings may be LF or CRLF.

For the existing real-browser integration checks, run:

```sh
node tests/smoke/browser-smoke.cjs
```

This uses Chrome by default; an absolute Chrome or Edge executable path can be
passed as its first argument.
