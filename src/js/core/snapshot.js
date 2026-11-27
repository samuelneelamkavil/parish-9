/* ===== core/snapshot.js ===== */
/**
 * SAFETY COPIES
 * ---------------------------------------------------------------------------
 * Before anything risky (an import, a restore, "clear all", a data migration) the app stores a full copy of
 * the data inside the same database, under settings id "snapshot:<label>". One copy per label (the newest wins).
 * The copy is never part of a backup file and is kept when all data is cleared, so a mistake can be undone.
 */

const SNAPSHOT_PREFIX = 'snapshot:';
const SNAPSHOT_LABELS = {
    'before-import': 'before the last import',
    'before-restore': 'before the last restore',
    'before-merge': 'before the last smart merge',
    'before-retention': 'before retention cleanup',
    'before-clear': 'before data was cleared',
    'before-migration': 'before the last app update'
};

async function makeSnapshot(label) {
    const data = {};
    for (const name of BACKUP_STORES) {
        let rows = await dbGetAll(name);
        if (name === 'settings') rows = rows.filter(r => r.id !== 'appLock' && r.id.indexOf(SNAPSHOT_PREFIX) !== 0);
        data[name] = rows;
    }
    await dbPut('settings', { id: SNAPSHOT_PREFIX + label, value: { label: label, ts: Date.now(), counts: { children: data.children.length, attendance: data.attendance.length }, data: data } });
}

/** [{label, text, ts, counts}] newest first. */
async function listSnapshots() {
    const rows = (await dbGetAll('settings')).filter(r => r.id.indexOf(SNAPSHOT_PREFIX) === 0);
    return rows.map(r => ({ label: r.value.label, text: SNAPSHOT_LABELS[r.value.label] || r.value.label, ts: r.value.ts, counts: r.value.counts }))
        .sort((a, b) => b.ts - a.ts);
}

/** Put a safety copy back (one transaction). The current data is itself saved as "before-restore" first. */
async function restoreSnapshot(label) {
    const rec = (await dbGetAll('settings')).find(r => r.id === SNAPSHOT_PREFIX + label);
    if (!rec) throw new Error('Safety copy not found');
    await makeSnapshot('before-restore');
    const map = {};
    BACKUP_STORES.forEach(name => { map[name] = rec.value.data[name] || []; });
    const keep = (await dbGetAll('settings')).filter(r => r.id === 'appLock' || r.id.indexOf(SNAPSHOT_PREFIX) === 0);
    map.settings = (map.settings || []).concat(keep);
    await dbReplaceAll(map);
}

