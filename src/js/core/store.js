/* ===== core/store.js ===== */
/**
 * Settings, stable device ID, audit log and first-run data initialisation built on the database layer.
 */

let _deviceIdCache = '';

/** Stable per-device UUID stamped on records for future multi-device / online sync. */
function getDeviceId() {
    if (_deviceIdCache)
        return _deviceIdCache;
    try {
        let id = localStorage.getItem('parishDeviceId');
        if (!id) {
            id = (typeof uuid === 'function') ? uuid() : ('dev-' + Date.now());
            localStorage.setItem('parishDeviceId', id);
        }
        _deviceIdCache = id;
        return id;
    } catch (_) {
        _deviceIdCache = (typeof uuid === 'function') ? uuid() : ('dev-' + Date.now());
        return _deviceIdCache;
    }
}

/** Erase everything on this phone. Takes a safety copy first and clears all stores in ONE transaction. */
async function clearAllData() {
    if (!(await askConfirm('Delete ALL data permanently? A safety copy is kept on this phone.')))
        return;
    if (!(await askConfirm('Are you sure? All children and attendance will be removed.')))
        return;
    try {
        await makeSnapshot('before-clear');
        const empty = {};
        STORES.forEach(name => { empty[name] = []; });
        const kept = (await dbGetAll('settings')).filter(r => r.id === 'appLock' || r.id.indexOf('snapshot:') === 0);
        empty.settings = kept;
        await dbReplaceAll(empty);
        toast('All data cleared', 'info');
        setTimeout(() => location.reload(), 800);
    } catch (e) {
        toast('Could not clear data: ' + e.message, 'error');
    }
}

async function getSetting(key, fb = null) {
    try {
        const all = await dbGetAll('settings');
        const s = all.find(x => x.id === key);
        return s ? s.value : fb;
    } catch {
        return fb;
    }
}

async function setSetting(key, value) {
    try {
        await dbPut('settings', {
            id: key, value
        });
    } catch (e) {
        toast('Save error:' + e.message, 'error');
    }
}

async function auditLog(action, detail) {
    const logs = await dbGetAll('audit');
    logs.unshift({
        id: uuid(), ts: Date.now(), action, detail
    });
    if (logs.length > 300)
        logs.length = 300;
    await dbReplaceAll({
        audit: logs
    });
}

async function initData() {
    const init = await getSetting('initialized', false);
    if (init)
        return;
    await dbPut('masses', {
        id: 'default', data: DEFAULT_MASSES
    });
    await setSetting('initialized', true);
    await auditLog('INIT', 'System initialized');
    toast('Welcome! 🙏', 'success');
}

async function getMasses() {
    try {
        const all = await dbGetAll('masses');
        const rec = all.find(x => x.id === 'default');
        return (rec && rec.data) ? rec.data : DEFAULT_MASSES;
    } catch (e) {
        return DEFAULT_MASSES;
    }
}

