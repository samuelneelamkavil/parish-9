/* ===== features/backup.js ===== */
/**
 * Data Centre tab switching + Full JSON Backup, Restore & Smart Device-to-Device Merge.
 */

function switchDataTab(tab) {
    var allowed = ['import', 'export', 'blog', 'backup'];
    if (allowed.indexOf(tab) === -1)
        tab = 'import';
    document.querySelectorAll('#dataTabs .tab-btn').forEach(function (b) {
        b.classList.remove('active');
    });
    document.querySelectorAll('[id^="dataTab-"]').forEach(function (p) {
        p.classList.remove('active');
    });
    var panel = document.getElementById('dataTab-' + tab);
    if (panel)
        panel.classList.add('active');
    document.querySelectorAll('#dataTabs .tab-btn').forEach(function (b) {
        var oc = b.getAttribute('onclick') || '';
        if (oc.indexOf("'" + tab + "'") !== -1)
            b.classList.add('active');
    });
    var now = new Date();
    var m = now.getMonth() + 1;
    var y = now.getFullYear();
    if (tab === 'export') {
        populateMonthSel('expMonth', m);
        populateYearSel('expYear', y);
    }
    if (tab === 'blog') {
        populateMonthSel('blogMonth', m);
        populateYearSel('blogYear', y);
    }
    if (tab === 'backup') {
        updateStorage();
        updateBackupInfo();
        if (typeof refreshSnapshotCard === 'function')
            refreshSnapshotCard();
    }
}

async function updateStorage() {
    try {
        const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
        if (est) {
            const used = est.usage || 0, total = est.quota || 50 * 1024 * 1024, pct = Math.min(100, Math.round(used / total * 100));
            document.getElementById('storageBar').style.width = pct + '%';
            document.getElementById('storageText').textContent = (used / 1024).toFixed(1) + ' KB / ' + (total / 1024 / 1024).toFixed(0) + ' MB (' + pct + '%)';
        } else
            document.getElementById('storageText').textContent = 'Storage info unavailable';
    } catch {
        document.getElementById('storageText').textContent = 'Storage estimate failed';
    }
}

async function updateBackupInfo() {
    try {
        var children = await dbGetAll('children');
        var attendance = await dbGetAll('attendance');
        var assignments = await dbGetAll('assignments');
        var events = await dbGetAll('events');
        var last = await getSetting('lastBackup', null);
        var el = document.getElementById('backupInfo');
        if (el) {
            el.innerHTML =
                '<div class="data-stat-strip">' +
                    '<span><b>' + children.length + '</b> Children</span>' +
                    '<span><b>' + assignments.length + '</b> Duties</span>' +
                    '<span><b>' + attendance.length + '</b> Attendance</span>' +
                    '<span><b>' + events.length + '</b> Events</span>' +
                '</div>' +
                '<div class="text-sm text-muted mt-8">' +
                    'Engine: <b>' + ((typeof getStorageEngineName === 'function') ? getStorageEngineName() : 'IndexedDB') + '</b> · ' +
                    (last
                        ? 'Last backup: <b>' + new Date(last).toLocaleString() + '</b>'
                        : 'No backup downloaded yet') +
                '</div>';
        }
    } catch (e) {
    }
}

async function downloadBackup() {
    try {
        var data = {
            _version: '3.1',
            _schemaVersion: DB_VER,
            _exportDate: new Date().toISOString(),
            _appName: PNG(),
            _stores: BACKUP_STORES,
            children: await dbGetAll('children'),
            assignments: await dbGetAll('assignments'),
            attendance: await dbGetAll('attendance'),
            masses: await dbGetAll('masses'),
            events: await dbGetAll('events'),
            audit: await dbGetAll('audit'),
            settings: (await dbGetAll('settings')).filter(function (r) {
                return r.id !== 'appLock' && r.id.indexOf(SNAPSHOT_PREFIX) !== 0;
            })
        };
        var json = JSON.stringify(data, null, 2);
        var blob = new Blob([json], {
            type: 'application/json'
        });
        await saveBlobFile(blob, PSLUG() + '_Backup_' + new Date().toISOString().slice(0, 10) + '.json');
        await setSetting('lastBackup', Date.now());
        await auditLog('BACKUP', 'Full backup downloaded — ' +
            data.children.length + ' children, ' + data.attendance.length + ' records');
        toast('Backup downloaded! Keep it safe.', 'success');
        updateBackupInfo();
    } catch (e) {
        toast('Backup failed: ' + e.message, 'error');
    }
}

async function handleRestore(event) {
    var file = event.target.files[0];
    if (!file)
        return;
    event.target.value = '';
    if (!(await askConfirm('⚠️ This will REPLACE all your current data with the backup. A safety copy will be saved first. Continue?')))
        return;
    if (!(await askConfirm('⚠️ Final confirmation — replace all current data with this backup?')))
        return;
    var result = document.getElementById('backupInfo');
    if (result)
        result.textContent = '⏳ Restoring…';
    var reader = new FileReader();
    reader.onload = async function (ev) {
        try {
            var d = JSON.parse(ev.target.result);
            if (!d.children && !d.attendance) {
                toast('Invalid backup file — missing data', 'error');
                return;
            }
            var stores = BACKUP_STORES;
            var map = {};
            for (var i = 0; i < stores.length; i++) {
                var s = stores[i];
                if (d[s] !== undefined && !Array.isArray(d[s])) {
                    toast('Invalid backup file — corrupted section: ' + s, 'error');
                    return;
                }
                var rows = d[s] || [];
                if (s === 'settings')
                    rows = rows.filter(function (r) {
                        return r && r.id !== 'appLock' && String(r.id).indexOf(SNAPSHOT_PREFIX) !== 0;
                    });
                if (s !== 'settings') {
                    for (var k = 0; k < rows.length; k++) {
                        if (!rows[k] || !rows[k].id) {
                            toast('Invalid backup file — record without id in ' + s, 'error');
                            return;
                        }
                    }
                }
                map[s] = rows;
            }
            await makeSnapshot('before-restore');
            var keepLock = (await dbGetAll('settings')).filter(function (r) {
                return r.id === 'appLock' || r.id.indexOf(SNAPSHOT_PREFIX) === 0;
            });
            map.settings = map.settings.concat(keepLock);
            await dbReplaceAll(map);
            await auditLog('RESTORE', 'Full restore from backup');
            toast('Restore complete! Reloading app…', 'success');
            setTimeout(function () {
                location.reload();
            }, 1200);
        } catch (err) {
            toast('Restore failed — invalid file: ' + err.message, 'error');
            if (result)
                result.textContent = '❌ Restore failed: ' + err.message;
        }
    };
    reader.readAsText(file);
}

/** Semantic key for deduplicating device-to-device merges across phones. */
function mergeSemanticKey(store, rec) {
    if (!rec) return '';
    if (store === 'attendance')
        return [rec.type || '', rec.cid || '', rec.date || '', (rec.mt || '').trim().toLowerCase()].join('|');
    if (store === 'assignments')
        return [rec.cid || '', rec.day || '', (rec.mt || '').trim().toLowerCase()].join('|');
    if (store === 'events')
        return [rec.date || '', (rec.title || '').trim().toLowerCase()].join('|');
    if (store === 'children')
        return [(rec.name || '').trim().toLowerCase(), rec.dob || ''].join('|');
    return '';
}

async function handleMerge(event) {
    var file = event.target.files[0];
    if (!file)
        return;
    event.target.value = '';
    if (!(await askConfirm('Smart Merge this backup? New records will be added without duplicating existing ones. A safety copy is taken first.')))
        return;
    var result = document.getElementById('backupInfo');
    if (result)
        result.textContent = '⏳ Merging…';
    var reader = new FileReader();
    reader.onload = async function (ev) {
        try {
            var d = JSON.parse(ev.target.result);
            if (!d.children && !d.attendance && !d.events && !d.assignments) {
                toast('Invalid backup file', 'error');
                return;
            }
            var totalAdded = 0;
            var skippedDup = 0;
            var toPut = {};
            var stores = ['children', 'assignments', 'attendance', 'events'];
            for (var i = 0; i < stores.length; i++) {
                var s = stores[i];
                if (!Array.isArray(d[s]) || !d[s].length)
                    continue;
                var existing = await dbGetAll(s);
                var ids = {}, sem = {};
                existing.forEach(function (x) {
                    ids[x.id] = true;
                    var sk = mergeSemanticKey(s, x);
                    if (sk) sem[sk] = true;
                });
                var newItems = [];
                d[s].forEach(function (x) {
                    if (!x || !x.id) return;
                    var sk = mergeSemanticKey(s, x);
                    if (ids[x.id] || (sk && sem[sk])) {
                        skippedDup++;
                        return;
                    }
                    ids[x.id] = true;
                    if (sk) sem[sk] = true;
                    newItems.push(x);
                });
                if (newItems.length) {
                    toPut[s] = newItems;
                    totalAdded += newItems.length;
                }
            }
            if (totalAdded > 0) {
                await makeSnapshot('before-merge');
                await dbPutMany(toPut);
            }
            await auditLog('MERGE', 'Smart merged ' + totalAdded + ' new records (' + skippedDup + ' duplicates skipped)');
            toast(totalAdded + ' new records merged' + (skippedDup ? ' (' + skippedDup + ' already present)' : ''), 'success');
            updateBackupInfo();
            if (typeof refreshSnapshotCard === 'function')
                refreshSnapshotCard();
            renderDashboard();
        } catch (err) {
            toast('Merge failed: ' + err.message, 'error');
            if (result)
                result.textContent = '❌ Merge failed: ' + err.message;
        }
    };
    reader.readAsText(file);
}
