# YTS Navigation Assistant

A minimal, zero-UI browser extension (Manifest V3) for Chrome/Chromium and Firefox that adds Left/Right arrow key pagination to YTS movie browse pages (`/browse-movies`).

---

## Features

- **ArrowLeft (`←`)**: Navigate to the previous page.
- **ArrowRight (`→`)**: Navigate to the next page.
- **Zero UI & Zero Permissions**: Content script only — no popup, no HUD overlay, no storage or network permissions.
- **Scoped to Browse Pages**: Runs only on `/browse-movies` and `/browse-movies/*` listing pages. Leaves movie detail pages (`/movies/*`), the homepage, and single-page results untouched.
- **Input & Modifier Guard**: Ignores arrow keys when modifier keys (`Ctrl`, `Alt`, `Meta`, `Shift`) are held or focus is inside search inputs, filter `<select>` dropdowns, textareas, or editable elements.
- **Official Domain Support**: Works across official YTS domains (`yts.pw`, `yts.gg`, `yts.bz`, `yts.lt`, `yts.mx`, `yts.am`, and `yts.ag`).
- **Cross-Browser**: Single Manifest V3 package for both Chrome/Chromium and Firefox (109+).

---

## Installation

### Chrome / Brave / Edge / Chromium

1. Open `chrome://extensions` (or `brave://extensions` / `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this directory (`YTS-Navigations-Assistant`).

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...** and select `manifest.json` in this directory.

---

## Project Structure

```text
YTS-Navigations-Assistant/
├── manifest.json            # Manifest V3 config (Chrome + Firefox gecko)
├── content/
│   ├── pagination.js        # Page eligibility, pagination discovery, and input guards
│   └── content.js           # Keydown listener and navigation trigger
├── icons/
│   ├── logo.svg             # Master vector icon
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   └── icon-128.png
├── scripts/
│   └── package.py           # Reproducible distribution packager (Chrome .zip & Firefox .xpi)
├── tests/
│   ├── pagination.test.cjs  # Dependency-free Node unit tests
│   └── fixtures/
│       └── browse.html      # Representative YTS browse-movies fixture
└── README.md
```

---

## Validation & Testing

Run the unit tests and manifest/syntax checks with Node.js and Python:

```sh
node --check content/pagination.js
node --check content/content.js
node --test tests/pagination.test.cjs
python3 -m json.tool manifest.json > /dev/null
```

For manual browser verification without contacting YTS, serve the repository locally (e.g. `python3 -m http.server 8765`) and open `http://localhost:8765/tests/fixtures/browse.html`.

---

## Packaging & Distribution

Build deterministic, store-ready distribution packages using Python 3 (no external dependencies):

```sh
python3 scripts/package.py
```

This validates `manifest.json` and referenced assets, excludes development/test files, and writes the following artifacts to `dist/`:

- `yts-navigation-assistant-v<version>-chrome.zip` — Ready for the Chrome Web Store, Microsoft Edge Add-ons, or unpacked sideloading (`browser_specific_settings` omitted to avoid Chromium manifest warnings).
- `yts-navigation-assistant-v<version>-firefox.xpi` — Ready for Firefox Add-ons (AMO) signing/submission or Firefox installation (retains `browser_specific_settings.gecko`).
- `SHA256SUMS.txt` — SHA-256 checksums for verifying release archives (`cd dist && shasum -a 256 -c SHA256SUMS.txt`).
