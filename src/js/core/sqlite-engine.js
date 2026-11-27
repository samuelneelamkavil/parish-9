/* ===== core/sqlite-engine.js ===== */
/**
 * Native Android SQLite Storage Engine (@capacitor-community/sqlite) with automatic IndexedDB fallback.
 *
 * How it works:
 *   1. On Android native (CapacitorSQLite plugin present): opens local SQLite DB in WAL mode,
 *      creates the indexed kv_records table with sync metadata (created_at, updated_at, deleted_at, device_id),
 *      and runs a one-time atomic migration from IndexedDB if SQLite is empty (verifying exact row counts).
 *   2. In browsers or if native SQLite is unavailable: stays on IndexedDBEngine seamlessly.
 *   3. All screens talk only to dbGetAll / dbPut / dbReplaceAll / etc. — zero screen code changes.
 */

const SQLITE_DB_NAME = 'pavaratty_parish';

function getNativeSQLitePlugin() {
    const cap = window.Capacitor;
    if (!cap || !cap.isNativePlatform || !cap.isNativePlatform())
        return null;
    return (cap.Plugins && cap.Plugins.CapacitorSQLite) ? cap.Plugins.CapacitorSQLite : null;
}

const SQLiteEngine = {
    name: 'sqlite',
    _plugin: null,

    async _exec(statements) {
        return await this._plugin.execute({ database: SQLITE_DB_NAME, statements: statements, transaction: false });
    },

    async _run(statement, values) {
        return await this._plugin.run({ database: SQLITE_DB_NAME, statement: statement, values: values || [], transaction: false });
    },

    async _query(statement, values) {
        const res = await this._plugin.query({ database: SQLITE_DB_NAME, statement: statement, values: values || [] });
        return (res && res.values) ? res.values : [];
    },

    async _inTx(fn) {
        await this._exec('BEGIN IMMEDIATE;');
        try {
            const out = await fn();
            await this._exec('COMMIT;');
            return out;
        } catch (err) {
            try { await this._exec('ROLLBACK;'); } catch (_) {}
            throw err;
        }
    },

    async open() {
        const plugin = getNativeSQLitePlugin();
        if (!plugin)
            throw new Error('CapacitorSQLite plugin unavailable');
        this._plugin = plugin;

        // Hardware-backed Android Keystore SQLCipher encryption (zero hardcoded keys in JS)
        const connCheck = await plugin.isConnection({ database: SQLITE_DB_NAME, readonly: false });
        if (!connCheck || !connCheck.result) {
            let mode = 'secret';
            try {
                const encStatus = await plugin.isDatabaseEncrypted({ database: SQLITE_DB_NAME });
                const exists = await plugin.isDatabase({ database: SQLITE_DB_NAME });
                if (exists && exists.result && encStatus && !encStatus.result)
                    mode = 'encryption'; // One-time upgrade of an existing unencrypted test DB to SQLCipher
            } catch (_) {
                mode = 'secret';
            }
            await plugin.createConnection({
                database: SQLITE_DB_NAME,
                version: 1,
                encrypted: true,
                mode: mode,
                readonly: false
            });
        }
        await plugin.open({ database: SQLITE_DB_NAME, readonly: false });
        await this._exec(
            'PRAGMA journal_mode = WAL;\n' +
            'PRAGMA synchronous = NORMAL;\n' +
            'PRAGMA foreign_keys = ON;\n' +
            'CREATE TABLE IF NOT EXISTS kv_records (\n' +
            '  store TEXT NOT NULL,\n' +
            '  id TEXT NOT NULL,\n' +
            '  data TEXT NOT NULL,\n' +
            '  created_at INTEGER NOT NULL,\n' +
            '  updated_at INTEGER NOT NULL,\n' +
            '  deleted_at INTEGER,\n' +
            '  device_id TEXT,\n' +
            '  PRIMARY KEY (store, id)\n' +
            ');\n' +
            'CREATE INDEX IF NOT EXISTS idx_kv_store ON kv_records (store);\n' +
            'CREATE INDEX IF NOT EXISTS idx_kv_store_updated ON kv_records (store, updated_at);'
        );
        return true;
    },

    async _upsertOne(store, rec) {
        const stamped = stampRecord(store, rec);
        const now = Date.now();
        const id = String(stamped.id);
        const created = stamped.createdAt || now;
        const updated = stamped.updatedAt || now;
        const dev = stamped.deviceId || ((typeof getDeviceId === 'function') ? getDeviceId() : '');
        await this._run(
            'INSERT OR REPLACE INTO kv_records (store, id, data, created_at, updated_at, deleted_at, device_id) VALUES (?, ?, ?, ?, ?, NULL, ?)',
            [store, id, JSON.stringify(stamped), created, updated, dev]
        );
    },

    async getAll(store) {
        const rows = await this._query('SELECT data FROM kv_records WHERE store = ? AND deleted_at IS NULL', [store]);
        const out = [];
        for (let i = 0; i < rows.length; i++) {
            try { out.push(JSON.parse(rows[i].data)); } catch (_) {}
        }
        return out;
    },

    async put(store, data) {
        const list = Array.isArray(data) ? data : [data];
        if (!list.length) return;
        await this._inTx(async () => {
            for (let i = 0; i < list.length; i++)
                await this._upsertOne(store, list[i]);
        });
    },

    async del(store, id) {
        await this._run('DELETE FROM kv_records WHERE store = ? AND id = ?', [store, String(id)]);
    },

    async clear(store) {
        await this._run('DELETE FROM kv_records WHERE store = ?', [store]);
    },

    async replaceAll(map) {
        const names = Object.keys(map);
        await this._inTx(async () => {
            for (let i = 0; i < names.length; i++) {
                const s = names[i];
                await this._run('DELETE FROM kv_records WHERE store = ?', [s]);
                const rows = map[s] || [];
                for (let k = 0; k < rows.length; k++)
                    await this._upsertOne(s, rows[k]);
            }
        });
    },

    async replaceWhere(store, shouldRemove, newRows) {
        const existing = await this.getAll(store);
        const toDelete = existing.filter(shouldRemove).map(r => r.id);
        await this._inTx(async () => {
            for (let i = 0; i < toDelete.length; i++)
                await this._run('DELETE FROM kv_records WHERE store = ? AND id = ?', [store, String(toDelete[i])]);
            const rows = newRows || [];
            for (let k = 0; k < rows.length; k++)
                await this._upsertOne(store, rows[k]);
        });
    },

    async putMany(map) {
        const names = Object.keys(map);
        await this._inTx(async () => {
            for (let i = 0; i < names.length; i++) {
                const s = names[i];
                const rows = map[s] || [];
                for (let k = 0; k < rows.length; k++)
                    await this._upsertOne(s, rows[k]);
            }
        });
    }
};

/**
 * Initialise best available storage engine.
 * On Android native with CapacitorSQLite: migrates existing IndexedDB data atomically on first run,
 * verifies exact row counts, and switches to SQLiteEngine. Falls back to IndexedDBEngine on any error.
 */
async function initStorageEngine() {
    if (!getNativeSQLitePlugin()) {
        setStorageEngine(IndexedDBEngine);
        await openDB();
        return 'indexeddb';
    }
    try {
        await SQLiteEngine.open();
        const existingSettings = await SQLiteEngine.getAll('settings');
        const alreadyMigrated = existingSettings.some(r => r.id === 'sqliteMigrated' && r.value === true);

        if (!alreadyMigrated && window.indexedDB) {
            try {
                await IndexedDBEngine.open();
                const idbMap = {};
                let idbTotal = 0;
                for (let i = 0; i < STORES.length; i++) {
                    const s = STORES[i];
                    const rows = await IndexedDBEngine.getAll(s);
                    idbMap[s] = rows;
                    idbTotal += rows.length;
                }
                if (idbTotal > 0) {
                    await SQLiteEngine.replaceAll(idbMap);
                    // Verify counts match 100% before marking migration complete
                    for (let i = 0; i < STORES.length; i++) {
                        const s = STORES[i];
                        const sqlRows = await SQLiteEngine.getAll(s);
                        if (sqlRows.length !== idbMap[s].length)
                            throw new Error('Count mismatch in ' + s);
                    }
                }
            } catch (migErr) {
                console.warn('IndexedDB -> SQLite migration failed, falling back to IndexedDB:', migErr);
                setStorageEngine(IndexedDBEngine);
                await openDB();
                return 'indexeddb';
            }
            await SQLiteEngine.put('settings', { id: 'sqliteMigrated', value: true });
        }
        setStorageEngine(SQLiteEngine);
        return 'sqlite';
    } catch (err) {
        console.warn('SQLite unavailable, falling back to IndexedDB:', err);
        setStorageEngine(IndexedDBEngine);
        await openDB();
        return 'indexeddb';
    }
}

function getStorageEngineName() {
    return (STORAGE_ENGINE && STORAGE_ENGINE.name === 'sqlite') ? 'SQLite + SQLCipher (Encrypted)' : 'IndexedDB (Local)';
}
