/* ===== core/database.js ===== */
/**
 * Storage access layer with pluggable engine adapter (IndexedDB default; ready for SQLite / online sync).
 * Every multi-step write goes through ONE atomic transaction (dbReplaceAll / dbReplaceWhere / dbPutMany).
 * Entity writes automatically stamp createdAt, updatedAt, and deviceId for future multi-device sync.
 */

let db = null;
const SYNC_STAMP_STORES = ['children', 'assignments', 'attendance', 'events', 'masses'];

function stampRecord(store, rec) {
    if (!rec || typeof rec !== 'object' || SYNC_STAMP_STORES.indexOf(store) === -1)
        return rec;
    const now = Date.now();
    const dev = (typeof getDeviceId === 'function') ? getDeviceId() : '';
    const out = Object.assign({}, rec);
    if (!out.createdAt)
        out.createdAt = now;
    out.updatedAt = now;
    if (dev && !out.deviceId)
        out.deviceId = dev;
    return out;
}

const IndexedDBEngine = {
    name: 'indexeddb',
    open() {
        return new Promise((res, rej) => {
            const r = indexedDB.open(DB_NAME, DB_VER);
            r.onupgradeneeded = e => {
                const d = e.target.result;
                STORES.forEach(s => {
                    if (!d.objectStoreNames.contains(s))
                        d.createObjectStore(s, { keyPath: 'id' });
                });
            };
            r.onsuccess = e => {
                db = e.target.result;
                res(db);
            };
            r.onerror = e => rej(e.target.error);
        });
    },
    put(store, data) {
        return new Promise((res, rej) => {
            const tx = db.transaction(store, 'readwrite'), s = tx.objectStore(store);
            if (Array.isArray(data))
                data.forEach(d => s.put(stampRecord(store, d)));
            else
                s.put(stampRecord(store, data));
            tx.oncomplete = () => res();
            tx.onerror = e => rej(e.target.error);
        });
    },
    getAll(store) {
        return new Promise((res, rej) => {
            const tx = db.transaction(store, 'readonly'), r = tx.objectStore(store).getAll();
            r.onsuccess = () => res(r.result || []);
            r.onerror = e => rej(e.target.error);
        });
    },
    del(store, id) {
        return new Promise((res, rej) => {
            const tx = db.transaction(store, 'readwrite');
            tx.objectStore(store).delete(id);
            tx.oncomplete = () => res();
            tx.onerror = e => rej(e.target.error);
        });
    },
    replaceAll(map) {
        return new Promise((res, rej) => {
            const names = Object.keys(map), tx = db.transaction(names, 'readwrite');
            try {
                names.forEach(n => {
                    const st = tx.objectStore(n);
                    st.clear();
                    (map[n] || []).forEach(r => st.put(stampRecord(n, r)));
                });
            } catch (e) {
                try { tx.abort(); } catch (_) {}
                rej(e);
                return;
            }
            tx.oncomplete = () => res();
            tx.onerror = () => rej(tx.error);
            tx.onabort = () => rej(tx.error || new Error('Transaction aborted'));
        });
    },
    replaceWhere(store, shouldRemove, newRows) {
        return new Promise((res, rej) => {
            const tx = db.transaction(store, 'readwrite'), st = tx.objectStore(store), cur = st.openCursor();
            cur.onsuccess = e => {
                try {
                    const c = e.target.result;
                    if (c) {
                        if (shouldRemove(c.value))
                            c.delete();
                        c.continue();
                    } else {
                        (newRows || []).forEach(r => st.put(stampRecord(store, r)));
                    }
                } catch (err) {
                    try { tx.abort(); } catch (_) {}
                    rej(err);
                }
            };
            tx.oncomplete = () => res();
            tx.onerror = () => rej(tx.error);
            tx.onabort = () => rej(tx.error || new Error('Transaction aborted'));
        });
    },
    clear(store) {
        return new Promise((res, rej) => {
            const tx = db.transaction(store, 'readwrite');
            tx.objectStore(store).clear();
            tx.oncomplete = () => res();
            tx.onerror = e => rej(e.target.error);
        });
    },
    putMany(map) {
        return new Promise((res, rej) => {
            const names = Object.keys(map), tx = db.transaction(names, 'readwrite');
            try {
                names.forEach(n => {
                    const st = tx.objectStore(n);
                    (map[n] || []).forEach(r => st.put(stampRecord(n, r)));
                });
            } catch (e) {
                try { tx.abort(); } catch (_) {}
                rej(e);
                return;
            }
            tx.oncomplete = () => res();
            tx.onerror = () => rej(tx.error);
            tx.onabort = () => rej(tx.error || new Error('Aborted'));
        });
    }
};

let STORAGE_ENGINE = IndexedDBEngine;

/** Swap the active storage engine (e.g. SQLite or online sync adapter) without modifying any screens. */
function setStorageEngine(engine) {
    if (engine) STORAGE_ENGINE = engine;
}

function openDB() { return STORAGE_ENGINE.open(); }
function dbPut(store, data) { return STORAGE_ENGINE.put(store, data); }
function dbGetAll(store) { return STORAGE_ENGINE.getAll(store); }
function dbDelete(store, id) { return STORAGE_ENGINE.del(store, id); }
function dbReplaceAll(map) { return STORAGE_ENGINE.replaceAll(map); }
function dbReplaceWhere(store, shouldRemove, newRows) { return STORAGE_ENGINE.replaceWhere(store, shouldRemove, newRows); }
function dbClear(store) { return STORAGE_ENGINE.clear(store); }
function dbPutMany(map) { return STORAGE_ENGINE.putMany(map); }
