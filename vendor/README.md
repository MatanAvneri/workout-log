Copied unchanged from npm so the app needs no build step and works offline:

- `preact.mjs`: preact 11.3.0, `dist/preact.mjs` (MIT, https://github.com/preactjs/preact)
- `htm.mjs`: htm 3.1.1, `dist/htm.mjs` (Apache-2.0, https://github.com/developit/htm)

The `.d.mts` files are minimal hand-written types for the type check. To update, copy the same files
from a newer version and bump the cache name in sw.js.
