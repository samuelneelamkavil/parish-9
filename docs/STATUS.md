# Build status  (updated with every delivery)

## Done and tested
| Area | What |
| --- | --- |
| Code | Organised source tree (`src/`), one build command, single-file `dist/index.html` |
| Design | Dark mode (Auto/Light/Dark), text size, 8 palettes (readable in both themes), 44 px+ tap targets, line icons, 12 px minimum text |
| Navigation | 5 tabs (Home, Children, Duties, Attendance, Reports) + gear menu (Calendar, Meeting attendance, Leave, Messages, Import, Export and backup, Settings) |
| Home | Greeting card with parish photo or drawing, "Next up" (year-plan event + birthday today / next birthday with days left), Today's Masses with "Take attendance", 3 key numbers, follow-up list, top attendees |
| Children | Row list with search, filters (status, unit, class), sort (name, age, seniority, attendance); new fields (level, height -> size XS/S/M/L, joined during, nearby units, guardian consent); profile with attendance %, streak, 6-month bars, Call / WhatsApp / Leave; leave icon on every row |
| Calendar | Year plan (add, edit, delete, CSV import/export), birthdays with one-tap wish |
| Import centre | Children (with a `masses` column: Masses are assigned automatically) and year plan; template download, column matching, row-level errors, warnings, preview, atomic import, Undo of the last import, safety copy first |
| Messages | 6 WhatsApp templates, Malayalam by default (English available), editable, opens WhatsApp ready to send; no group list of absent children |
| Duties | Weekly count next to each name, "needs an Experienced/Senior server" warning |
| Data safety | Safety copies before import / restore / clear / migration (restorable), data migration framework, atomic writes, backups exclude safety copies and PIN |
| SQL foundation | `db/schema.sql` (+ `tools/backup-to-sql.mjs`), tested with a real SQLite engine: constraints, cascade, soft delete, loss-free migration of a backup file |
| Fixes found on the way | Old time parser turned "7 am" into "07:am am"; clear-all referenced a store that does not exist; author line covered the tab labels |

## Stage 8 (this delivery — all roadmap stages complete)
- Native SQLite adapter (`src/js/core/sqlite-engine.js`) wired to `@capacitor-community/sqlite` with WAL mode, atomic one-time IndexedDB→SQLite migration + row-count verification, and automatic IndexedDB fallback in browsers
- Relational schema (`db/schema.sql`) upgraded with WAL pragmas, `attendance.duty` column, and `children` status/consent indexes (30/30 SQL tests passing)
- Guardian Consent Records Report (Signed vs Pending filter, 1-tap Mark Signed, CSV export) and Data Retention cleanup (with automatic `before-retention` safety snapshot)
- GitHub Actions (`build-android.yml`) upgraded to run SQL tests and build both Debug APK (`debug-apk`) and Google Play Store Release AAB (`release-aab`)

## Future extensions
- Optional in-app backup/duty reminders & parallel DB reads (`Promise.all`)
- Online PostgreSQL backend sync using the stamped `createdAt` / `updatedAt` / `deviceId` metadata and `db/schema.sql`
