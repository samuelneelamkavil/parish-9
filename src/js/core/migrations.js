/* ===== core/migrations.js ===== */
/**
 * DATA MIGRATIONS
 * ---------------------------------------------------------------------------
 * Each migration upgrades stored data from schema N-1 to N. They run once, in order, at start-up, after a
 * safety copy ("before-migration") is taken. A migration must be repeatable (safe to run twice) and must never
 * delete information the person entered.
 *
 *   2: children get the current record shape (see domain/children.js); old field names are renamed, not lost.
 */

const SCHEMA_VERSION = 2;

const MIGRATIONS = {
    2: async function () {
        const children = (await dbGetAll('children')).map(normalizeChild);
        await dbReplaceAll({ children: children });
    }
};

async function runMigrations() {
    let current = await getSetting('schemaVersion', 1);
    if (current >= SCHEMA_VERSION) return;
    const hasData = (await dbGetAll('children')).length > 0;
    if (hasData) await makeSnapshot('before-migration');
    for (let v = current + 1; v <= SCHEMA_VERSION; v++) {
        await MIGRATIONS[v]();
        await setSetting('schemaVersion', v);
    }
}

