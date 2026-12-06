/* ===== features/csv-io.js ===== */


function downloadLeaveTemplate() {
    const csv = 'name,date,mass_time\n' +
        'Samuel K J,03-05-2026,5:30 am\n' +
        'Joslin P T,10-05-2026,7:30 am\n' +
        'Sanjo M V,17-05-2026,10:00 am\n';
    // Accepted date formats: DD-MM-YYYY or DD/MM/YYYY or YYYY-MM-DD
    // Accepted time formats: 5:30 am / 5.30 AM / 05:30 am / 7:30 am etc.
    const blob = new Blob([csv], {
        type: 'text/csv'
    });
    saveBlobFile(blob, 'leave_template.csv');
    toast('Template downloaded!', 'success');
}

async function exportSession() {
    const { day, mt, month, year } = regState;
    if (!day || !mt) {
        toast('Load a register first', 'warning');
        return;
    }
    const att = await dbGetAll('attendance');
    const sa = att.filter(a => a.type === 'mass' && a.day === day && a.mt === mt && a.month === month && a.year === year);
    const data = {
        day, mt, month, year, attendance: sa, _exportDate: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json'
    });
    await saveBlobFile(blob, 'session_' + day + '_' + mt.replace(/\s/g, '_') + '_' + MONTHS[month - 1] + '_' + year + '.json');
    toast('Session exported!', 'success');
}

async function exportAttendanceCSV() {
    const att = await dbGetAll('attendance'), ch = await dbGetAll('children');
    let csv = 'Name,Type,Date,Day,Mass Time,Status,Duty\n';
    att.forEach(a => {
        const c = ch.find(x => x.id === a.cid);
        csv += '"' + (c ? c.name : '?') + '","' + a.type + '","' + a.date + '","' + (a.day || '') + '","' + (a.mt || '') + '","' + a.status + '","' + (a.duty || '') + '"\n';
    });
    dlCSV(csv, 'attendance_export.csv');
}

async function exportAssignmentsCSV() {
    const as = await dbGetAll('assignments'), ch = await dbGetAll('children');
    let csv = 'Name,Day,Mass Time,Head Boy\n';
    as.forEach(a => {
        const c = ch.find(x => x.id === a.cid);
        csv += '"' + (c ? c.name : '?') + '","' + a.day + '","' + a.mt + '","' + (a.isHeadBoy ? 'Yes' : 'No') + '"\n';
    });
    dlCSV(csv, 'assignments_export.csv');
}

function dlCSV(c, n) {
    const b = new Blob(['\uFEFF' + c], {
        type: 'text/csv;charset=utf-8'
    });
    saveBlobFile(b, n).then(() => toast(n + ' saved', 'success')).catch(e => toast('Save failed: ' + e.message, 'error'));
}

/* ══════════════════════════════════════════════════════
   CSV TEMPLATES
══════════════════════════════════════════════════════ */
/* ══════════════════════════════════════════════════════
   ATTENDANCE CSV EXPORT
   Column order: child_name,date,type,mass_time,status,day,month,year
   + child profile columns appended for reference
   The import function reads this exact structure — no editing needed
══════════════════════════════════════════════════════ */
/* ══════════════════════════════════════════════════════
   CHILDREN CSV IMPORT
   Accepts the template format OR any CSV with a "child_name" or "name" column.
   After import, children appear immediately in the register (no extra step).
══════════════════════════════════════════════════════ */
/* ══════════════════════════════════════════════════════
   ATTENDANCE CSV IMPORT
   Accepts the file exported from the Export tab.
   Matches records by: child_name + date + mass_time + type
   Upserts — existing records updated, new ones added.
   Auto-marks attendance in the register on import.
══════════════════════════════════════════════════════ */
/* ══════════════════════════════════════════════════════
   ROBUST CSV PARSER — handles commas in values, quoted fields
══════════════════════════════════════════════════════ */
function parseCSV(text) {
    // Strip UTF-8 BOM if present
    if (text.charCodeAt(0) === 0xFEFF)
        text = text.slice(1);
    var result = [];
    // Normalise line endings
    var lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    for (var li = 0; li < lines.length; li++) {
        var line = lines[li];
        if (!line.trim())
            continue;
        var row = [], cur = '', inQ = false;
        for (var i = 0; i < line.length; i++) {
            var ch = line[i];
            if (ch === '"') {
                if (inQ && i + 1 < line.length && line[i + 1] === '"') {
                    // Escaped double-quote inside quoted field
                    cur += '"';
                    i++;
                } else {
                    inQ = !inQ;
                }
            } else if (ch === ',' && !inQ) {
                row.push(cur.trim());
                cur = '';
            } else {
                cur += ch;
            }
        }
        row.push(cur.trim());
        result.push(row);
    }
    return result;
}

function csvQuote(v) {
    if (v == null)
        v = '';
    v = String(v);
    // Escape double-quotes by doubling them
    var escaped = '';
    for (var i = 0; i < v.length; i++) {
        escaped += (v[i] === '"') ? '""' : v[i];
    }
    // Wrap in quotes if value contains comma, double-quote, newline, or carriage return
    if (escaped.indexOf(',') !== -1 || escaped.indexOf('"') !== -1 ||
        escaped.indexOf('\n') !== -1 || escaped.indexOf('\r') !== -1) {
        return '"' + escaped + '"';
    }
    return escaped;
}

function dlAttendanceTemplate() {
    var d = new Date();
    var today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var rows = [
        'child_name,date,type,mass_time,status,day,month,year',
        'Samuel Neelamkavil,' + today + ',mass,07:30 AM,present,' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] + ',' + (d.getMonth() + 1) + ',' + d.getFullYear(),
        'Thomas P A,' + today + ',mass,07:30 AM,absent,' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] + ',' + (d.getMonth() + 1) + ',' + d.getFullYear(),
        'John M B,' + today + ',mass,07:30 AM,late,' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] + ',' + (d.getMonth() + 1) + ',' + d.getFullYear(),
        'Samuel Neelamkavil,' + today + ',meeting,,present,' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] + ',' + (d.getMonth() + 1) + ',' + d.getFullYear()
    ].join('\n');
    triggerDownload(rows, 'attendance_template.csv');
    toast('Attendance template downloaded!', 'success');
}

/* ══════════════════════════════════════════════════════
   ATTENDANCE CSV EXPORT
   Structure: child_name,date,type,mass_time,status,day,month,year
   + profile columns appended for reference
   Import on another phone reads this exact file — no editing needed.
══════════════════════════════════════════════════════ */
async function exportAttCSV(type) {
    var month = parseInt(document.getElementById('expMonth').value);
    var year = parseInt(document.getElementById('expYear').value);
    var incP = document.getElementById('expPresent').checked;
    var incA = document.getElementById('expAbsent').checked;
    var incL = document.getElementById('expLate').checked;
    var incLv = document.getElementById('expLeave').checked;
    var result = document.getElementById('expAttResult');
    try {
        var children = await dbGetAll('children');
        var attendance = await dbGetAll('attendance');
        var childMap = {};
        children.forEach(function (c) {
            childMap[c.id] = c;
        });
        var recs = attendance.filter(function (a) {
            if (a.type !== type)
                return false;
            if (a.month !== month || a.year !== year)
                return false;
            if (a.status === 'present' && !incP)
                return false;
            if (a.status === 'absent' && !incA)
                return false;
            if (a.status === 'late' && !incL)
                return false;
            if (a.status === 'leave' && !incLv)
                return false;
            return true;
        }).sort(function (a, b) {
            if (a.date !== b.date)
                return a.date < b.date ? -1 : 1;
            var na = (childMap[a.cid] ? childMap[a.cid].name : '').toLowerCase();
            var nb = (childMap[b.cid] ? childMap[b.cid].name : '').toLowerCase();
            if (na !== nb)
                return na < nb ? -1 : 1;
            return (a.mt || '') < (b.mt || '') ? -1 : 1;
        });
        if (!recs.length) {
            result.innerHTML = '<div class="result-box result-warn">⚠️ No records found for the selected month/filters.</div>';
            return;
        }
        var headers = [
            'child_name', 'date', 'type', 'mass_time', 'status', 'day', 'month', 'year',
            'class', 'school', 'unit', 'father_name', 'mother_name', 'phone1', 'phone2', 'dob'
        ];
        var rows = [headers.map(csvQuote).join(',')];
        recs.forEach(function (a) {
            var c = childMap[a.cid] || {};
            rows.push([
                csvQuote(c.name || ''),
                csvQuote(a.date || ''),
                csvQuote(a.type || ''),
                csvQuote(a.mt || ''),
                csvQuote(a.status || ''),
                csvQuote(a.day || ''),
                csvQuote(String(a.month || '')),
                csvQuote(String(a.year || '')),
                csvQuote(c.class || ''),
                csvQuote(c.school || ''),
                csvQuote(c.unit || ''),
                csvQuote(c.fatherName || ''),
                csvQuote(c.motherName || ''),
                csvQuote(c.phone1 || ''),
                csvQuote(c.phone2 || ''),
                csvQuote(c.dob || '')
            ].join(','));
        });
        var typeLabel = type === 'mass' ? 'Mass' : 'Meeting';
        var mName = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][month - 1];
        triggerDownload(rows.join('\n'), 'Parish_' + typeLabel + '_' + mName + '_' + year + '.csv');
        await auditLog('CSV_EXPORT', typeLabel + ' ' + mName + ' ' + year + ' (' + recs.length + ' rows)');
        result.innerHTML = '<div class="result-box result-ok">✅ <b>' + recs.length + ' records exported</b> — Parish_' + typeLabel + '_' + mName + '_' + year + '.csv<br><span style="font-size:.72rem">Send this file to the other phone → Import tab → Choose Attendance CSV.</span></div>';
        toast(recs.length + ' records exported!', 'success');
    } catch (e) {
        result.innerHTML = '<div class="result-box result-err">❌ Export failed: ' + e.message + '</div>';
        toast('Export failed', 'error');
    }
}

/* ══════════════════════════════════════════════════════
   ATTENDANCE CSV IMPORT
   Accepts the exact file exported from Export tab.
   Matches: child_name + date + mass_time + type.
   Upserts — new records added, existing records updated.
   Register auto-refreshes if it is currently open.
══════════════════════════════════════════════════════ */
async function importAttendanceCSV(event) {
    var file = event.target.files[0];
    if (!file)
        return;
    event.target.value = '';
    var resultEl = document.getElementById('attImportResult');
    resultEl.innerHTML = '<div class="result-box result-info">⏳ Reading file…</div>';
    var reader = new FileReader();
    reader.onload = async function (ev) {
        try {
            var rows = parseCSV(ev.target.result);
            if (rows.length < 2) {
                resultEl.innerHTML = '<div class="result-box result-err">❌ File needs a header row and at least one data row.</div>';
                return;
            }
            // ── Map headers — exact match first, then partial ──
            var headers = rows[0].map(function (h) {
                return h.toLowerCase().replace(/[^a-z0-9_]/g, '');
            });
            function colIdx(exactKeys, partialKeys) {
                // Try exact matches first
                for (var i = 0; i < exactKeys.length; i++) {
                    var idx = headers.indexOf(exactKeys[i]);
                    if (idx !== -1)
                        return idx;
                }
                // Then partial matches
                if (partialKeys) {
                    for (var j = 0; j < partialKeys.length; j++) {
                        for (var k = 0; k < headers.length; k++) {
                            if (headers[k].indexOf(partialKeys[j]) !== -1)
                                return k;
                        }
                    }
                }
                return -1;
            }
            // 'mass_time' must NOT match 'type' — use exact keys only for mt
            var iName = colIdx(['child_name', 'childname'], ['name']);
            var iDate = colIdx(['date'], []);
            var iType = colIdx(['type'], []);
            var iMt = colIdx(['mass_time', 'masstime', 'mt'], []); // NO partial — avoids matching 'type'
            var iStatus = colIdx(['status'], []);
            if (iName < 0 || iDate < 0 || iStatus < 0) {
                resultEl.innerHTML = '<div class="result-box result-err">❌ CSV must have: <b>child_name</b>, <b>date</b>, <b>status</b>.<br>Download the template for the correct format.</div>';
                return;
            }
            // ── Build name → child lookup ──
            var children = await dbGetAll('children');
            var nameMap = {};
            children.forEach(function (c) {
                nameMap[c.name.toLowerCase().trim()] = c;
            });
            var existing = await dbGetAll('attendance');
            // Index existing records for O(1) lookup: key = cid|date|mt|type
            var existMap = {};
            existing.forEach(function (a, idx) {
                var key = a.cid + '|' + a.date + '|' + (a.mt || '') + '|' + a.type;
                existMap[key] = idx;
            });
            var VALID = {
                present: 1, absent: 1, late: 1, leave: 1
            };
            var DAY_ARR = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
            var added = 0, updated = 0, skipped = 0;
            var unknown = [], badStatus = [];
            rows.slice(1).forEach(function (row) {
                var name = (row[iName] || '').trim();
                var date = (row[iDate] || '').trim();
                var status = (row[iStatus] || '').trim().toLowerCase();
                var type = iType >= 0 ? (row[iType] || 'mass').trim().toLowerCase() : 'mass';
                var mt = iMt >= 0 ? (row[iMt] || '').trim() : '';
                // Basic validation
                if (!name || !date || !status) {
                    skipped++;
                    return;
                }
                if (!VALID[status]) {
                    badStatus.push(status);
                    skipped++;
                    return;
                }
                // Parse date safely — avoid timezone shifts by parsing parts manually
                var parts = date.split('-');
                if (parts.length !== 3) {
                    skipped++;
                    return;
                }
                var yr = parseInt(parts[0], 10);
                var mo = parseInt(parts[1], 10);
                var dy = parseInt(parts[2], 10);
                if (isNaN(yr) || isNaN(mo) || isNaN(dy)) {
                    skipped++;
                    return;
                }
                // Build date using local time to avoid timezone issues
                var d = new Date(yr, mo - 1, dy);
                var dayN = DAY_ARR[d.getDay()];
                // Match child by name
                var child = nameMap[name.toLowerCase()];
                if (!child) {
                    unknown.push(name);
                    skipped++;
                    return;
                }
                var key = child.id + '|' + date + '|' + mt + '|' + type;
                var exIdx = existMap.hasOwnProperty(key) ? existMap[key] : -1;
                var rec = {
                    id: exIdx > -1 ? existing[exIdx].id : uuid(),
                    cid: child.id,
                    type: type,
                    date: date,
                    mt: mt,
                    day: dayN,
                    month: mo,
                    year: yr,
                    status: status
                };
                if (exIdx > -1) {
                    existing[exIdx] = rec;
                    updated++;
                } else {
                    existing.push(rec);
                    existMap[key] = existing.length - 1;
                    added++;
                }
            });
            if (added === 0 && updated === 0 && skipped > 0) {
                var errMsg = '⚠️ All ' + skipped + ' rows were skipped.';
                if (unknown.length) {
                    var uqE = [];
                    unknown.forEach(function (n) {
                        if (uqE.indexOf(n) < 0)
                            uqE.push(n);
                    });
                    errMsg += ' Unrecognised names: ' + uqE.slice(0, 3).join(', ') + '. Import children first.';
                }
                resultEl.innerHTML = '<div class="result-box result-warn">' + errMsg + '</div>';
                return;
            }
            // ── Save atomically — one transaction ──
            await new Promise(function (resolve, reject) {
                var tx = db.transaction('attendance', 'readwrite');
                var store = tx.objectStore('attendance');
                store.clear();
                existing.forEach(function (r) {
                    store.put(r);
                });
                tx.oncomplete = resolve;
                tx.onerror = function (e) {
                    reject(e.target.error);
                };
            });
            await auditLog('ATT_IMPORT', 'Added:' + added + ' Updated:' + updated + ' Skipped:' + skipped);
            var msg = '✅ <b>' + (added + updated) + ' records imported</b>';
            if (added)
                msg += ' (' + added + ' new';
            if (updated)
                msg += (added ? ', ' : ' (') + updated + ' updated';
            if (added || updated)
                msg += ')';
            if (skipped)
                msg += ' · ' + skipped + ' skipped';
            msg += '<br><span style="font-size:.72rem">Open the Register tab to see the updated attendance.</span>';
            if (unknown.length) {
                var uq = [];
                unknown.forEach(function (n) {
                    if (uq.indexOf(n) < 0)
                        uq.push(n);
                });
                msg += '<br><span style="font-size:.7rem;color:#92400e">⚠️ ' + uq.length + ' unrecognised name(s): ' +
                    uq.slice(0, 4).join(', ') + (uq.length > 4 ? ' +' + (uq.length - 4) + ' more' : '') +
                    ' — import children first.</span>';
            }
            resultEl.innerHTML = '<div class="result-box result-ok">' + msg + '</div>';
            toast((added + updated) + ' attendance records imported!', 'success');
            // Reset file input so same file can be imported again
            var fInput = document.getElementById('fAttCSV');
            if (fInput)
                fInput.value = '';
        } catch (e) {
            resultEl.innerHTML = '<div class="result-box result-err">❌ Import failed: ' + e.message + '</div>';
            toast('Import failed: ' + e.message, 'error');
        }
    };
    reader.readAsText(file);
}

/* ── Children and year-plan export (same columns as the import templates, so a file can be edited and imported back) ── */

/** "Sun 07:30 am; Wed 07:00 am" for the Masses a child serves. */
function massesTextFor(childId, assignments) {
    return assignments.filter(a => a.cid === childId)
        .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || timeToMins(a.mt) - timeToMins(b.mt))
        .map(a => a.day.substring(0, 3) + ' ' + a.mt).join('; ');
}

async function exportChildrenCSV() {
    const children = (await dbGetAll('children')).map(normalizeChild), assignments = await dbGetAll('assignments');
    const fields = (typeof getChildrenImportSchema === 'function' ? getChildrenImportSchema() : CHILDREN_IMPORT).fields;
    const header = fields.map(f => f.label);
    const rows = children.map(c => fields.map(f => {
        if (f.custom) return (c.custom && c.custom[f.customKey] !== undefined) ? c.custom[f.customKey] : '';
        if (f.key === 'masses') return massesTextFor(c.id, assignments);
        if (f.key === 'nearUnits') return c.nearUnits.join('; ');
        if (f.key === 'consent') return c.consent.given ? 'yes' : 'no';
        if (f.key === 'heightCm') return c.heightCm || '';
        return c[f.key] === undefined ? '' : c[f.key];
    }));
    dlCSV(toCsv([header].concat(rows)), 'children_export.csv');
}

async function exportEventsCSV() {
    const events = (await dbGetAll('events')).sort((a, b) => a.date < b.date ? -1 : 1);
    dlCSV(toCsv([EVENTS_IMPORT.fields.map(f => f.label)].concat(events.map(e => EVENTS_IMPORT.fields.map(f => e[f.key] || '')))), 'year_plan_export.csv');
}

