# Modding Helper Userscript

Adds a **modding helper** button to osu! beatmapset pages to open all taiko difficulties in Modding Helper in a new tab.
Adds a circular **GDer Tag check** icon beside **Mapper tags**. Click it to open a table of the host and guest mappers, with links to their profiles.
The dialog also links to the searchable [GDer tag library](https://calmeel.github.io/modding-helper/docs/gderTagLibrary.html), which lists registered users and their required and optional tags.

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Install [the userscript](https://calmeel.github.io/modding-helper/userscripts/modding-helper.user.js).

## Notes

- Only taiko `.osu` files are loaded.
- Audio, BG images, videos, and other assets are not fetched.
- Original file and folder names are unavailable, so file and folder name checks are skipped.

## Development

See [Userscript development](../docs/development/userscripts.md) for source organization, build commands, and testing.
