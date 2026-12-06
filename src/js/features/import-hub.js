/* ===== features/import-hub.js ===== */
/**
 * IMPORT CENTRE
 * ---------------------------------------------------------------------------
 *   choose what to import -> download the template (optional) -> choose the file -> check the plan (errors,
 *   warnings, what will be added / updated / skipped) -> import -> result with "Undo this import".
 *
 * All rules are in domain/csv-import.js. Here: screens, and the commit, which writes everything in ONE transaction
 * after a safety copy, and records enough to undo it. Only the latest import can be undone.
 */

const IMPORT_SCHEMAS = { children: CHILDREN_IMPORT, events: EVENTS_IMPORT };
const getImportSchema = kind => (kind === 'children' && typeof getChildrenImportSchema === 'function') ? getChildrenImportSchema() : IMPORT_SCHEMAS[kind];
const IMPORT_BLURB = {
    children: 'Names, parents\' phones, unit, level, height and the Masses each child serves (they are assigned automatically).',
    events: 'Feasts, meetings, trainings and retreats with their dates. They appear on Home and in Calendar.'
};

let importState = { kind: '', table: null, plan: null, fileName: '', onDuplicate: 'merge', mapping: {}, dateOrder: 'auto' };

async function openImportHub(kind) {
    importState = { kind: kind || '', table: null, plan: null, fileName: '', onDuplicate: 'merge', mapping: {}, dateOrder: 'auto' };
    await renderImportHub();
}

async function renderImportHub() {
    const batch = (await dbGetAll('imports'))[0];
    const cards = Object.keys(IMPORT_SCHEMAS).map(k =>
        '<div class="hub-card"><div class="hub-title">' + IMPORT_SCHEMAS[k].title + '</div><div class="hub-text">' + IMPORT_BLURB[k] + '</div>' +
        '<div class="hub-actions"><button class="btn btn-sm btn-secondary" onclick="downloadImportTemplate(\'' + k + '\')">Template</button>' +
        '<button class="btn btn-sm btn-primary" onclick="importPickFile(\'' + k + '\')">Choose file</button></div></div>').join('');
    const undo = batch ? '<div class="hub-card hub-undo"><div class="hub-title">Last import</div><div class="hub-text">' + esc(describeBatch(batch)) +
        '</div><div class="hub-actions"><button class="btn btn-sm btn-secondary" style="color:var(--absent)" onclick="undoLastImport()">Undo this import</button></div></div>' : '';
    openModal('Import', '<input type="file" id="importFile" accept=".csv,text/csv,text/plain" style="display:none" onchange="importFileChosen(event)">' +
        '<div class="text-sm text-muted mb-12">Save your spreadsheet as CSV (UTF-8) and choose it here. You then match your columns to the app\'s fields, so any layout works. Nothing is changed until you press Import.</div>' + cards + undo);
}

function importPickFile(kind) {
    importState.kind = kind;
    const input = document.getElementById('importFile');
    input.value = '';
    input.click();
}

function downloadImportTemplate(kind) {
    const blob = new Blob(['\uFEFF' + toCsv(templateRows(getImportSchema(kind)))], { type: 'text/csv;charset=utf-8' });
    saveBlobFile(blob, kind === 'events' ? 'year_plan_template.csv' : 'children_template.csv').catch(e => toast('Could not save: ' + e.message, 'error'));
}

async function importFileChosen(event) {
    const file = event.target.files[0];
    if (!file) return;
    try {
        const text = await file.text();
        importState.table = parseCsvText(text);
        importState.fileName = file.name;
        if (!importState.table.length) { toast('The file is empty', 'warning'); return; }
        const schema = getImportSchema(importState.kind), header = importState.table[0];
        const saved = await getSetting('importMap_' + importState.kind, null);       /* same layout as last time: reuse it */
        if (saved && saved.sig === importSignature(header)) { importState.mapping = saved.mapping; importState.dateOrder = saved.dateOrder || 'auto'; }
        else { importState.mapping = autoMapColumns(header, schema); importState.dateOrder = 'auto'; }
        renderImportMapping();
    } catch (e) {
        toast('Could not read the file: ' + e.message, 'error');
    }
}

/* ── Match columns: the person decides which column of THEIR file feeds each field ───────── */

const IMPORT_FIELD_TITLES = {
    name: 'Full Name', serverId: 'Server ID (e.g. AB01)', dob: 'Date of birth', phone1: 'Phone (parent / WhatsApp)', phone2: 'Second phone', class: 'Class', school: 'School',
    unit: 'Prayer unit', fatherName: 'Father\'s name', fatherJob: 'Father\'s job / profession', motherName: 'Mother\'s name', motherJob: 'Mother\'s job / profession', joinedUnder: 'Joined during (parish priest)',
    joinedOn: 'Joined on (date)', nearUnits: 'Nearby units', heightCm: 'Height (cm)', level: 'Level (beginner / experienced / senior)',
    consent: 'Parent consent (yes / no)', masses: 'Masses served (e.g. Sunday 7:00 AM, Monday 6:30 AM)', status: 'Status', notes: 'Notes',
    date: 'Date', title: 'Title', type: 'Type', time: 'Time'
};
const importFieldTitle = f => IMPORT_FIELD_TITLES[f.key] || f.label;
const importSignature = header => header.map(headerKey).join('|');
const importDateFields = schema => schema.fields.filter(f => f.read === readDate || f.key === 'date' || f.key === 'dob' || f.key === 'joinedOn');

function importColumnValues(index) {
    return importState.table.slice(1).map(r => r[index]).filter(v => String(v === undefined ? '' : v).trim());
}

function resolveImportDateOrder() {
    if (importState.dateOrder === 'dmy' || importState.dateOrder === 'mdy') return importState.dateOrder;
    const schema = getImportSchema(importState.kind);
    let values = [];
    importDateFields(schema).forEach(f => (importState.mapping[f.key] || []).forEach(i => { values = values.concat(importColumnValues(i)); }));
    return detectDateOrder(values);
}

function niceDate(iso) {
    return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function updateMapHint(key) {
    const el = document.getElementById('maphint_' + key);
    if (!el) return;
    const schema = getImportSchema(importState.kind), field = schema.fields.find(f => f.key === key);
    const cols = importState.mapping[key] || [];
    if (!cols.length) { el.className = 'map-hint'; el.textContent = field.required ? 'Needed — choose the column' : ''; return; }
    const vals = importColumnValues(cols[0]).slice(0, 3);
    let html = '', bad = false;
    if (importDateFields(schema).includes(field)) {
        const order = resolveImportDateOrder();
        html = vals.map(v => { const iso = parseFlexibleDate(v, order); if (!iso) bad = true; return esc(String(v).trim()) + ' → ' + (iso ? niceDate(iso) : '⚠ not understood'); }).join('<br>');
    } else {
        html = vals.length ? 'e.g. ' + vals.map(v => esc(String(v).trim().slice(0, 40))).join(' · ') : 'This column is empty';
    }
    if (cols.length > 1) html += '<br>+ ' + (cols.length - 1) + ' more column' + (cols.length > 2 ? 's' : '') + ' joined';
    el.className = 'map-hint' + (bad ? ' bad' : '');
    el.innerHTML = html;
}

function setImportMap(key, value) {
    importState.mapping[key] = value === '' ? [] : [parseInt(value, 10)];
    updateMapHint(key);
}

function setImportDateOrder(value) {
    importState.dateOrder = value;
    importDateFields(getImportSchema(importState.kind)).forEach(f => updateMapHint(f.key));
}

function renderImportMapping() {
    const schema = getImportSchema(importState.kind), header = importState.table[0], rows = importState.table.slice(1);
    const sample = i => { const r = rows.find(row => String(row[i] === undefined ? '' : row[i]).trim()); return r ? String(r[i]).trim() : ''; };
    const rowsHtml = schema.fields.map(f => {
        const chosen = (importState.mapping[f.key] || [])[0];
        const opts = '<option value="">— not in my file —</option>' + header.map((h, i) => {
            const smp = sample(i), label = (String(h).trim() || 'Column ' + (i + 1)) + (smp ? '   (' + smp.slice(0, 22) + ')' : '');
            return '<option value="' + i + '"' + (chosen === i ? ' selected' : '') + '>' + esc(label) + '</option>';
        }).join('');
        return '<div class="map-row"><label class="map-label" for="map_' + f.key + '">' + esc(importFieldTitle(f)) + (f.required ? ' <span class="map-req">*</span>' : '') + '</label>' +
            '<select class="form-select" id="map_' + f.key + '" onchange="setImportMap(\'' + f.key + '\',this.value)">' + opts + '</select><div class="map-hint" id="maphint_' + f.key + '"></div></div>';
    }).join('');
    const detected = detectDateOrder(importDateFields(schema).reduce((all, f) => all.concat((importState.mapping[f.key] || []).reduce((v, i) => v.concat(importColumnValues(i)), [])), []));
    const dateRow = '<div class="map-row"><label class="map-label" for="mapDateOrder">Dates in your file are written as</label><select class="form-select" id="mapDateOrder" onchange="setImportDateOrder(this.value)">' +
        '<option value="auto"' + (importState.dateOrder === 'auto' ? ' selected' : '') + '>Detect automatically (now: ' + (detected === 'mdy' ? 'month/day/year' : 'day/month/year') + ')</option>' +
        '<option value="dmy"' + (importState.dateOrder === 'dmy' ? ' selected' : '') + '>Day / Month / Year  (14/05/2012)</option>' +
        '<option value="mdy"' + (importState.dateOrder === 'mdy' ? ' selected' : '') + '>Month / Day / Year  (05/14/2012)</option></select></div>';
    const body = '<div class="text-sm text-muted mb-12">' + esc(importState.fileName) + ' · ' + Math.max(rows.length, 0) + ' rows. For each item on the left, choose the column of your file that holds it. Choose "not in my file" for anything you do not have. * = needed.</div>' +
        dateRow + rowsHtml;
    openModal('Match your columns', body,
        '<button class="btn btn-secondary" onclick="renderImportHub()">Cancel</button><button class="btn btn-primary" onclick="applyImportMapping()">Check file</button>');
    schema.fields.forEach(f => updateMapHint(f.key));
}

async function applyImportMapping() {
    const schema = getImportSchema(importState.kind);
    const missing = schema.fields.filter(f => f.required && !(importState.mapping[f.key] || []).length).map(importFieldTitle);
    if (missing.length) { toast('Choose the column for: ' + missing.join(', '), 'warning'); return; }
    await setSetting('importMap_' + importState.kind, { sig: importSignature(importState.table[0]), mapping: importState.mapping, dateOrder: importState.dateOrder });
    await replanImport();
}

async function replanImport() {
    const schema = getImportSchema(importState.kind);
    importDateOrder = resolveImportDateOrder();
    importState.plan = planImport(schema, importState.table, {
        masses: await getMasses(), children: (await dbGetAll('children')).map(normalizeChild),
        events: await dbGetAll('events'), onDuplicate: importState.onDuplicate, mapping: importState.mapping
    });
    renderImportPlan();
}

function describeItem(item, kind) {
    if (kind === 'events') return item.data.date + ' · ' + item.data.title;
    const slots = item.slots.map(s => s.day.substring(0, 3) + ' ' + s.time).join(', ');
    return item.data.name + (slots ? ' · ' + slots : '');
}

function renderImportPlan() {
    const plan = importState.plan, kind = importState.kind, schema = IMPORT_SCHEMAS[kind];
    if (plan.fatal) {
        openModal('Import ' + schema.title.toLowerCase(), '<div class="hub-error">' + esc(plan.fatal) + '</div>',
            '<button class="btn btn-secondary" onclick="renderImportHub()">Cancel</button><button class="btn btn-primary" onclick="renderImportMapping()">Match columns</button>');
        return;
    }
    const sum = summarisePlan(plan);
    const chip = (n, label, cls) => '<div class="plan-chip ' + cls + '"><b>' + n + '</b><span>' + label + '</span></div>';
    const errors = plan.errors.slice(0, 12).map(e => '<li>Row ' + e.rowNo + ' · ' + esc(e.column) + ': ' + esc(e.message) + '</li>').join('') +
        (plan.errors.length > 12 ? '<li>… and ' + (plan.errors.length - 12) + ' more</li>' : '');
    const warnings = plan.items.filter(i => i.warnings.length).slice(0, 8).map(i => '<li>Row ' + i.rowNo + ': ' + esc(i.warnings.join('; ')) + '</li>').join('');
    const preview = plan.items.filter(i => i.action !== 'skip').slice(0, 5).map(i => '<li>' + esc(describeItem(i, kind)) + '</li>').join('');
    const dup = kind === 'children' ? '<div class="form-group"><label class="form-label" for="dupMode">When a child matches by Server ID or Full Name</label><select class="form-select" id="dupMode" onchange="importState.onDuplicate=this.value;replanImport()">' +
        '<option value="merge"' + (importState.onDuplicate === 'merge' ? ' selected' : '') + '>Merge &amp; update existing (fill blanks + update changed)</option>' +
        '<option value="update"' + (importState.onDuplicate === 'update' ? ' selected' : '') + '>Fill missing details only</option>' +
        '<option value="skip"' + (importState.onDuplicate === 'skip' ? ' selected' : '') + '>Skip matching rows</option></select></div>' : '';
    const doable = sum.add + sum.update;
    const body = '<div class="text-sm text-muted mb-8">' + esc(importState.fileName) + ' · ' + plan.rowCount + ' rows</div>' +
        '<div class="plan-chips">' + chip(sum.add, 'to add', 'ok') + (kind === 'children' ? chip(sum.update, 'to update', 'ok') : '') + chip(sum.skip, 'already there', 'neutral') + chip(sum.errors, 'errors', sum.errors ? 'bad' : 'neutral') + '</div>' +
        dup + (preview ? '<div class="plan-h">Preview</div><ul class="plan-list">' + preview + '</ul>' : '') +
        (errors ? '<div class="plan-h bad">These rows cannot be imported</div><ul class="plan-list bad">' + errors + '</ul>' : '') +
        (warnings ? '<div class="plan-h warn">Imported, but check</div><ul class="plan-list warn">' + warnings + '</ul>' : '') +
        (plan.unknownColumns.length ? '<div class="text-sm text-muted mt-12">Ignored columns: ' + esc(plan.unknownColumns.join(', ')) + '</div>' : '');
    openModal('Import ' + schema.title.toLowerCase(), body,
        '<button class="btn btn-secondary" onclick="renderImportMapping()">Change columns</button><button class="btn btn-primary" ' + (doable ? '' : 'disabled') + ' onclick="commitImport()">' +
        (doable ? 'Import ' + doable : 'Nothing to import') + '</button>');
}

/* ── Commit and undo ───────────────────────────────────────────────────── */

const clone = x => JSON.parse(JSON.stringify(x));

/** Values from a CSV row -> child fields (including dynamic custom:* fields). Empty cells never overwrite what is already stored. */
function childFieldsFromImport(data) {
    const out = {};
    Object.keys(data).forEach(k => {
        const v = data[k];
        if (v === '' || (Array.isArray(v) && !v.length) || v === undefined) return;
        if (k.startsWith('custom:')) {
            if (!out.custom) out.custom = {};
            out.custom[k.slice(7)] = v;
        } else if (k === 'consent') out.consent = { given: v === 'yes', date: v === 'yes' ? fmtDateISO(new Date()) : '' };
        else if (k === 'heightCm') out.heightCm = v;
        else out[k] = v;
    });
    return out;
}

function addSlots(assignments, batch, childId, slots) {
    slots.forEach(s => {
        if (assignments.some(a => a.cid === childId && a.day === s.day && a.mt === s.time)) return;
        const rec = { id: uuid(), day: s.day, mt: s.time, cid: childId, isHeadBoy: false };
        assignments.push(rec);
        batch.addedAssignmentIds.push(rec.id);
    });
}

async function commitImport() {
    const plan = importState.plan, kind = importState.kind;
    const batch = { id: uuid(), type: kind, ts: Date.now(), fileName: importState.fileName, addedChildIds: [], addedAssignmentIds: [], addedEventIds: [], updated: [] };
    try {
        await makeSnapshot('before-import');
        const children = (await dbGetAll('children')).map(normalizeChild), assignments = await dbGetAll('assignments'), events = await dbGetAll('events');
        plan.items.forEach(item => {
            if (item.action === 'skip') return;
            if (kind === 'events') {
                const rec = normalizeEvent(Object.assign({ id: uuid() }, item.data));
                events.push(rec); batch.addedEventIds.push(rec.id);
            } else if (item.action === 'add') {
                const rec = normalizeChild(Object.assign({ id: uuid(), createdAt: Date.now() }, childFieldsFromImport(item.data)));
                children.push(rec); batch.addedChildIds.push(rec.id);
                addSlots(assignments, batch, rec.id, item.slots);
            } else {
                const index = children.findIndex(c => c.id === item.existingId);
                if (index < 0) return;
                batch.updated.push({ id: item.existingId, before: clone(children[index]) });
                const fields = childFieldsFromImport(item.data);
                Object.keys(fields).forEach(k => {
                    if (k === 'custom') {
                        children[index].custom = Object.assign({}, children[index].custom || {});
                        Object.keys(fields.custom).forEach(ck => {
                            if (item.action === 'merge' || !children[index].custom[ck]) children[index].custom[ck] = fields.custom[ck];
                        });
                    } else if (item.action === 'merge') {
                        /* Dynamic merge: update non-empty fields; never blank out existing data */
                        if (k === 'serverId' && children[index].serverId) return;
                        children[index][k] = fields[k];
                    } else if (k === 'nearUnits' || !children[index][k] || children[index][k] === '') {
                        children[index][k] = fields[k];
                    }
                });
                children[index] = normalizeChild(children[index]);
                addSlots(assignments, batch, item.existingId, item.slots);
            }
        });
        await dbReplaceAll({ children: children, assignments: assignments, events: events, imports: [batch] });
        if (kind === 'children' && typeof assignServerIds === 'function') await assignServerIds();
        await auditLog('IMPORT', describeBatch(batch));
        showImportResult(batch);
    } catch (e) {
        toast('Import failed. Nothing was changed. ' + e.message, 'error');
    }
}

function describeBatch(b) {
    const parts = [];
    if (b.addedChildIds.length) parts.push(b.addedChildIds.length + ' children added');
    if (b.updated.length) parts.push(b.updated.length + ' updated');
    if (b.addedAssignmentIds.length) parts.push(b.addedAssignmentIds.length + ' Mass duties assigned');
    if (b.addedEventIds.length) parts.push(b.addedEventIds.length + ' events added');
    return (parts.join(', ') || 'No changes') + ' (' + b.fileName + ', ' + new Date(b.ts).toLocaleString() + ')';
}

function showImportResult(batch) {
    openModal('Import finished', '<div class="hub-ok"><div class="hub-ok-ic"><svg class="ic" viewBox="0 0 24 24"><use href="#i-check"/></svg></div><div>' + esc(describeBatch(batch)) + '</div></div>' +
        '<div class="text-sm text-muted mt-12">A safety copy of your data from before this import is kept on this phone.</div>',
        '<button class="btn btn-secondary" style="color:var(--absent)" onclick="undoLastImport()">Undo this import</button><button class="btn btn-primary" onclick="closeModal();navTo(\'' + (batch.type === 'events' ? 'events' : 'children') + '\')">Done</button>');
}

async function undoLastImport() {
    const batch = (await dbGetAll('imports'))[0];
    if (!batch) return;
    if (!(await askConfirm('Undo this import?\n\n' + describeBatch(batch) + '\n\nAnything you changed on these records since will be lost.'))) return;
    let children = await dbGetAll('children'), assignments = await dbGetAll('assignments'), events = await dbGetAll('events');
    children = children.filter(c => !batch.addedChildIds.includes(c.id));
    batch.updated.forEach(u => { const i = children.findIndex(c => c.id === u.id); if (i >= 0) children[i] = u.before; });
    assignments = assignments.filter(a => !batch.addedAssignmentIds.includes(a.id));
    events = events.filter(e => !batch.addedEventIds.includes(e.id));
    await dbReplaceAll({ children: children, assignments: assignments, events: events, imports: [] });
    await auditLog('IMPORT_UNDO', 'Undid import of ' + batch.fileName);
    toast('Import undone', 'success');
    closeModal();
    if (currentView === 'children') renderChildrenTable();
    if (currentView === 'events') renderEvents();
}

/* ── Safety copies card (Data > Backup tab) ─────────────────────────────── */

async function refreshSnapshotCard() {
    const host = document.getElementById('snapshotList');
    if (!host) return;
    const list = await listSnapshots();
    host.innerHTML = list.length
        ? list.map(s => '<div class="snap-row"><div><b>' + esc(s.text.charAt(0).toUpperCase() + s.text.slice(1)) + '</b><small>' + new Date(s.ts).toLocaleString() + ' · ' + s.counts.children + ' children, ' + s.counts.attendance + ' attendance records</small></div>' +
            '<button class="btn btn-sm btn-secondary" onclick="restoreSafetyCopy(\'' + s.label + '\')">Restore</button></div>').join('')
        : '<div class="text-muted text-sm">None yet. A copy is made automatically before an import, a restore or clearing data.</div>';
}

async function restoreSafetyCopy(label) {
    if (!(await askConfirm('Replace the current data with this safety copy?\nThe current data is saved as another safety copy first.'))) return;
    try {
        await restoreSnapshot(label);
        toast('Safety copy restored', 'success');
        setTimeout(() => location.reload(), 700);
    } catch (e) {
        toast('Could not restore: ' + e.message, 'error');
    }
}

