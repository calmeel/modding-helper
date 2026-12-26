<div align="center">
  <img src="images/icon.png" alt="Modding Helper icon" width="120">

  <h1>Modding Helper</h1>

  <p>A lightweight modding support tool for osu!taiko.</p>

  <p>
    <a href="https://github.com/calmeel/modding-helper/releases/latest"><img src="https://img.shields.io/github/v/release/calmeel/modding-helper?label=release" alt="Latest release"></a>
    <a href="LICENSE-GPL.txt"><img src="https://img.shields.io/badge/license-GPLv3-blue" alt="GPLv3"></a>
    <a href="THIRD_PARTY_NOTICES.md"><img src="https://img.shields.io/badge/third--party-MIT%20%26%20others-lightgrey" alt="Third-party licenses"></a>
    <img src="https://img.shields.io/badge/platform-Web%20%7C%20Windows-1689c7" alt="Web and Windows">
  </p>
</div>

---

## Features

- Check notes, Kiai, SV, volume, metadata, and more
- Compare timing and settings across multiple difficulties
- Open `.osu` and `.osz` files
- Use the web app or the Windows desktop app
- Follow the current osu! stable beatmap and editor position in the Windows desktop app

## Usage

- **Web app (no installation required):** Open [Modding Helper](https://calmeel.github.io/modding-helper/)
- **Browser extension:** [Tampermonkey userscript](userscripts/README.md)
- **Desktop app:** Download from the [latest release](https://github.com/calmeel/modding-helper/releases/latest). Still in development; the web app is recommended.

After opening the app, load a `.osu` or `.osz` file and select the checks you want to run.

## Documentation

- [English documentation](https://calmeel.github.io/modding-helper/docs/docs-en.html)
- [Japanese documentation](https://calmeel.github.io/modding-helper/docs/docs.html)

## Development

Start with the [development guide and feature/test map](docs/development/README.md).
Detailed documentation is collected in [`docs/development/`](docs/development/).

Use Node.js 24.22.2 or newer (see `.node-version`).<br>
The desktop app uses its own Node.js runtime bundled with Electron.

```sh
# Install dependencies
npm ci

# Launch the desktop app
npm start

# Run source unit tests (without checking tracked-output freshness)
npm test

# Run userscript and related source tests
npm run test:userscript

# Verify userscript source UI in headless Chrome without generating a distribution
npm run test:userscript:browser

# Check tracked generated outputs without writing files
npm run test:artifacts

# Run all Electron smoke test suites
npm run test:electron

# Run one feature's screen tests (use -- --list to list suites)
npm run test:electron -- --suite preview

# Create the Windows installer
npm run build
```

## Feedback

If you find a bug or have a feature request, please let me know through [GitHub Issues](https://github.com/calmeel/modding-helper/issues) or Discord (id: vanity8).

## License

Copyright (c) 2026 calmeel.

Modding Helper is distributed under the [GNU GPL version 3 only](LICENSE-GPL.txt)
(`GPL-3.0-only`). The [MIT text](LICENSE-MIT.txt) preserves the project's earlier
MIT notice; it applies to code actually received under that grant and does not
provide an MIT alternative for the current application as a whole. Third-party
components retain their original licenses and copyright notices.

See [third-party notices](THIRD_PARTY_NOTICES.md) and the
[package-by-package license index](third-party-licenses/README.md).
The two root license texts describe different scopes, not a dual-license offer.
