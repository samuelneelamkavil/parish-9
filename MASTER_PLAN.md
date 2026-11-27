# MASTER PLAN — Pavaratty Parish Altar Boys app

(ചുരുക്കം: ഇതാണ് ആപ്പിന്റെ പ്ലാൻ. കോഡ് `src/` ഫോൾഡറിൽ. ഓരോ കുർബാനയ്ക്കും 3 ആൾ: പ്രയർ, ലേഖനം, ധൂപം.)

## 1. Goal
One offline Android app (APK) for the Altar Servers Ministry (~60 children): attendance, duties, leave, reports, WhatsApp messages. No internet needed, data stays on the phone.

## 2. Core rules (never break)
1. **`src/` is the only place code is edited.** `www/index.html` is *generated* by `node tools/build.mjs`; never edit it by hand.
2. **Keep appId `org.pavaratty.altarboys`** so a new APK updates the old app and keeps all data.
3. **Never lose data.** Safety copy before import / restore / clear / migration; every change to stored data goes through a migration.
4. Every delivery = a downloadable ZIP, tested (syntax check + rebuild check) before sending.
5. Malayalam by default for messages; English available.

## 3. The 3 duties of a Mass
Every Mass has exactly three duties, **one server for each**:

| Letter | Duty | Malayalam |
| --- | --- | --- |
| P | Prayer | പ്രയർ |
| L | Lekhanam (reading) | ലേഖനം |
| D | Dhoopam (incense) | ധൂപം |

So **every Mass needs at least 3 assigned servers**. The Duties screen shows a coverage list of all Masses (✓ / ⚠ "n more needed"), a warning on the selected Mass, and who does P / L / D at the next 4 Masses. The Attendance register uses the same rotation, so the screens always agree. Also every Mass should have one Experienced or Senior server.

## 4. Stages
| Stage | Content | State |
| --- | --- | --- |
| 1 | Source tree, design (dark mode, palettes), Home, Children, Calendar, Import, Messages, Data safety | Done |
| 2 | Single-file app packaged as APK (GitHub Actions) | Done |
| 3 | Duties: 3 duties per Mass, coverage + warnings; `src/` rebuilt from Stage 2 | Done |
| 4 | Attendance: whole-month grid with Undo bar and draft autosave | Done |
| 5 | Reports: Weekly / Monthly / Yearly, A4 Landscape Weekly Roster, multi-page Priest Summary PDF, duty fairness, 100 % list | Done |
| 6 | Duties: "on leave this Sunday" list, conflicts, share weekly list on WhatsApp | Done |
| 7 | Separate Settings & Leave screens, overhauled Data Centre (Import/Export/Blog/Backup + Smart Merge), clean Menu Bar, month-step arrows | Done |
| 8 | **SQLite adapter (`@capacitor-community/sqlite` + IndexedDB fallback), Consent Records report, Data Retention, GitHub Actions APK + Play Store AAB** | **Done** |

## 5. Folder map
```
src/index.html      page shell (HTML)
src/css/*.css       styles, in the order listed in src/manifest.json
src/js/core/        database, settings, utils, files, shell
src/js/domain/      rules: parish, Mass times, palettes, messages, CSV import
src/js/features/    one file per screen/feature (assignment.js = Duties)
tools/build.mjs     src -> www/index.html
android / .github   APK build (GitHub Actions "Build Android")
```

## 6. How to release a stage
1. Edit only `src/`. Run `node tools/build.mjs`.
2. Upload the project to GitHub (replace the old files), Actions → **Build Android** → download the APK artifact.
3. Install on the phone over the old app. Test the checklist in `docs/STATUS.md`.
