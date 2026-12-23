# Mistrel Profile Maker

A professional, responsive front-end profile manager for Family, Friends, Work, and custom groups. The app runs entirely in the browser with no backend or build step.

## Features

- Add, view, edit, and delete profiles with contact details, occupation, address, notes, and photos.
- Default **Family**, **Friends**, and **Work** categories, plus custom category colors and deletion safeguards.
- Exact age calculation from date of birth in years, months, and days.
- Profile photo upload with automatic resizing and an interactive zoom viewer with mouse-wheel support.
- Search, category filters, age/name/recent sorting, and grid/list layouts.
- Dashboard statistics for total profiles, categories, photos, and birthdays in the current month.
- JSON export and import with **merge** or **replace** modes.
- Light mode by default, a persistent dark mode, and a responsive mobile layout.
- Browser local storage for automatic persistence between visits.

## Run the app

No installation or build is required. Open `index.html` in a modern browser, or serve the folder locally:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Data and privacy

Profiles, categories, theme preferences, and photos are stored only in the current browser's `localStorage`. The app makes no network requests and has no analytics or backend.

Export a JSON backup regularly. Clearing browser site data will remove locally saved profiles, and imported JSON files include photos as Base64 data.

## Project structure

- `index.html` — application layout, forms, dialogs, and SVG icons.
- `styles.css` — responsive light/dark themes and component styling.
- `app.js` — state, storage, CRUD, categories, age calculation, image handling, import/export, and interactions.
- `README.md` — project documentation.
- `scripts/smoke-test.js` — dependency-free helper, reference, and initialization checks.
- `.github/workflows/ci.yml` — GitHub Actions workflow for pull requests and pushes to `main`.

## Local and CI checks

```bash
node --check app.js
node scripts/smoke-test.js
```

GitHub Actions runs both commands on pull requests and pushes to `main`.
