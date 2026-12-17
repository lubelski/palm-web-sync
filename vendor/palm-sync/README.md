# Vendored palm-sync

[palm-sync](https://github.com/jichu4n/palm-sync) speaks the HotSync protocol
(DLP over USB and serial) and runs in Chromium browsers through WebUSB and Web
Serial. palm-web-sync uses it for every conversation with the handheld.

Why it is vendored, not installed:

- It is not on the npm registry.
- A git dependency would install its Node-only native modules (`usb`,
  `serialport`) and run its `prepack`, which lints, builds and runs its tests.
- A pinned, prebuilt browser bundle is reproducible and keeps the app's install
  small and free of native builds.

Files:

- `palm-sync.browser.js`: the bundle. Do not edit it by hand.
- `index.d.ts`: types for the part of the API we use, written by hand.
- `SOURCE.txt`: the upstream commit it was built from.
- `LICENSE`, `NOTICE`, `THIRD_PARTY_LICENSES.txt`: licenses.

To rebuild, or move to a newer commit:

```sh
scripts/vendor-palm-sync.sh <commit>
```
