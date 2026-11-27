# Architecture

The app is plain HTML + CSS + JavaScript (no framework, no external services) so it runs fully offline in an Android WebView.

```
src/
  index.html           page shell (includes the partials)
  partials/            HTML fragments: header, nav, one file per screen (views/), dialogs
  css/                 tokens -> base -> layout -> components -> per-screen files -> motion
  js/
    core/              constants, database (IndexedDB), settings store, utilities, files, app shell
    domain/            business rules with no screen code: parish & Mass schedules, palettes, appearance, normalisers
    features/          one file per feature (dashboard, children, attendance, leave, reports, csv-io, backup ...)
    app.js             start-up order
  assets/fonts/        Inter + Lora (open licence)
tools/build.mjs        node tools/build.mjs  ->  www/index.html (ONE file). Edit src/, never www/.
```

Rules
1. Colours, sizes and timings come from `css/tokens.css` only. Light and dark themes are defined there.
2. Every multi-step database write is one transaction (`core/database.js`).
3. Features talk to the database only through `core/` functions, so the storage engine can be replaced later (SQLite on the phone, a server database online) without touching screens.
4. After any change run `node tools/build.mjs`.

## Layers (current)
- `core/`    database (IndexedDB), settings, safety copies (`snapshot.js`), migrations, files, shell/router
- `domain/`  pure rules with no screen code: `children.js`, `calendar.js`, `messages.js`, `csv-import.js`, `palettes.js`, `appearance.js`, `parish.js`
- `features/` screens: dashboard, children, calendar, import-hub, messages, assignment, attendance, leave, reports, backup, settings cards
- `db/schema.sql` the relational schema for the SQLite / PostgreSQL step; `tools/backup-to-sql.mjs` migrates a backup file into it; `node tools/test-sql.mjs` tests both.

Moving to SQL: add a storage engine that implements the same functions as `core/database.js` (get all, put, replace in one transaction), run `backup-to-sql` once at first start (safety copy first), keep the old data until the counts match.
