# BrickPull

Read a LEGO instruction PDF, list every brick it needs (part, color, quantity), and export the list with **LDraw part numbers** so you can pull each model in Mecabricks / any LDraw tool.

One web codebase, shipped as a **Windows program** (Electron) and an **Android APK** (Capacitor).

## How it finds the bricks

1. **Set number lookup (primary).** The set number is detected from the PDF (file name + first pages) and the official parts list is pulled from [Rebrickable](https://rebrickable.com/api/) (includes LDraw part IDs and colors).
2. **PDF fallback.** If the set isn't found, BrickPull reads element IDs + quantities from the PDF's parts pages (text layer first, OCR if the PDF has none) and resolves each element on Rebrickable. Quantities here are best-effort.

You need a free Rebrickable API key (Settings in the app). It is stored only on your device.

## Exports

- **Excel (.xlsx)** and **CSV**: LDraw #, Rebrickable #, name, color, LDraw color code, qty, spare flag, element ID, Mecabricks link.
- **LDraw (.ldr)**: one of every part/color laid out on a grid, importable in LDraw-compatible tools.

## Mecabricks

Mecabricks has no public API we could find, so BrickPull can't download models for you. What it does offer is **account connection through Mecabricks' own sign-in page** (Settings → Sign in to Mecabricks):

- **Windows:** opens an in-app Mecabricks window with its own saved session. Sign in once and the row buttons open pages in that signed-in window. Status is based on a stored session, not a verified login.
- **Android:** opens a Chrome Custom Tab (your browser's sign-in). The app can't see that session, so tap "I've signed in" to mark it connected.

BrickPull never sees or stores your Mecabricks password. Each row's **Mecabricks** button copies the LDraw number and opens Mecabricks; add a link template in Settings (with `{ldraw}`) if you know a part-page URL pattern.

## Develop

```bash
npm install
npm run dev            # browser
npm run electron:start # desktop window
npx vitest run         # logic tests
```

## Build

Builds run in GitHub Actions (`.github/workflows/build.yml`): push a tag like `v0.1.0` (or run the workflow manually) to get a Windows installer/portable `.exe` and a debug `.apk`.

Local: `npm run electron:dist` on Windows for the `.exe`; for the APK run `npm run cap:sync`, then build `android/` with Android Studio (or `./gradlew assembleDebug` with the Android SDK installed).

## Status

Tested: PDF set-number detection, element/quantity extraction (synthetic PDF), row merging, CSV/XLSX/LDR export, Electron window load. **Not yet tested:** live Rebrickable calls with a real key, real LEGO manuals, and the Windows/Android builds.
