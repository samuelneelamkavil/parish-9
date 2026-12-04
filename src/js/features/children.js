/* ===== features/children.js ===== */
/**
 * CHILDREN: list, add/edit form and profile card.
 * Record rules live in domain/children.js; this file only builds screens and saves.
 */

const CHILD_STATUS_LABEL = { active: 'Active', inactive: 'Inactive', retired: 'Alumni', archived: 'Archived' };

/* ── List ──────────────────────────────────────────────────────────────── */

/** { childId: { present, total, pct } } over all recorded Mass attendance. */
function massAttendanceByChild(attendance) {
    const out = {};
    attendance.filter(a => a.type === 'mass').forEach(a => {
        const row = out[a.cid] || (out[a.cid] = { present: 0, total: 0, pct: null });
        row.total++;
        if (a.status === 'present') row.present++;
    });
    Object.keys(out).forEach(id => { out[id].pct = Math.round(out[id].present / out[id].total * 100); });
    return out;
}

function attendanceDotClass(pct) {
    return pct === null || pct === undefined ? 'none' : pct >= 75 ? 'good' : pct >= 50 ? 'fair' : 'poor';
}

function childSortValue(c, mode, stats) {
    if (mode === 'age') return c.dob || '9999';                                  /* oldest first */
    if (mode === 'seniority') return c.joinedOn || (c.joinedUnder ? '5000' : '9999') + c.name;
    if (mode === 'attendance') return stats[c.id] ? String(stats[c.id].pct).padStart(3, '0') : '999';
    return c.name.toLowerCase();
}

function fillFilterOptions(selectId, values, allLabel) {
    const el = document.getElementById(selectId), keep = el.value;
    el.innerHTML = '<option value="all">' + allLabel + '</option>' + values.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('');
    el.value = values.includes(keep) ? keep : 'all';
}

function childRowHTML(c, stat) {
    const age = getAge(c.dob);
    const size = sizeFromHeight(c.heightCm);
    const sub = [c.class ? 'Class ' + c.class : '', c.unit, size ? 'Size ' + size : ''].filter(Boolean).join(' · ');
    return '<div class="child-row" onclick="openProfile(\'' + c.id + '\')">' +
        '<div class="avatar">' + esc(childInitials(c.name)) + '</div>' +
        '<div class="child-main"><div class="child-name">' + esc(c.name) + ' <span class="chip chip-id">' + esc(c.serverId || '—') + '</span>' + (age !== null ? ' <span class="chip ' + ageChipClass(age) + '">' + age + 'y</span>' : '') + '</div>' +
        '<div class="child-sub">' + esc(sub || '—') + '</div></div>' +
        '<span class="att-dot ' + attendanceDotClass(stat && stat.pct) + '" title="' + (stat ? stat.pct + '% Mass attendance' : 'No attendance yet') + '"></span>' +
        '<button class="icon-btn" aria-label="Mark leave for ' + esc(c.name) + '" onclick="event.stopPropagation();openLeaveFor(\'' + c.id + '\')"><svg class="ic" viewBox="0 0 24 24"><use href="#i-leave"/></svg></button></div>';
}

async function renderChildrenTable() {
    const children = (await dbGetAll('children')).map(normalizeChild);
    const stats = massAttendanceByChild(await dbGetAll('attendance'));
    fillFilterOptions('childUnitFilter', [...new Set(children.map(c => c.unit).filter(Boolean))].sort(), 'All units');
    fillFilterOptions('childClassFilter', [...new Set(children.map(c => c.class).filter(Boolean))].sort((a, b) => (parseInt(a) || 0) - (parseInt(b) || 0)), 'All classes');
    const q = document.getElementById('childSearch').value.toLowerCase().trim();
    const status = document.getElementById('childStatusFilter').value, unit = document.getElementById('childUnitFilter').value;
    const klass = document.getElementById('childClassFilter').value, mode = document.getElementById('childSort').value;
    const list = children.filter(c =>
        (status === 'all' || c.status === status) && (unit === 'all' || c.unit === unit) && (klass === 'all' || c.class === klass) &&
        (!q || [c.name, c.fatherName, c.motherName, c.phone1, c.phone2, c.school, c.unit, c.class].join(' ').toLowerCase().includes(q)));
    list.sort((a, b) => childSortValue(a, mode, stats) < childSortValue(b, mode, stats) ? -1 : 1);
    document.getElementById('childCount').textContent = list.length + (list.length === 1 ? ' child' : ' children');
    document.getElementById('childrenList').innerHTML = list.length
        ? list.map(c => childRowHTML(c, stats[c.id])).join('')
        : '<div class="empty-state"><div class="empty-icon"><svg class="ic" viewBox="0 0 24 24"><use href="#i-user"/></svg></div>' +
          '<div>' + (children.length ? 'No child matches these filters' : 'No children yet') + '</div>' +
          (children.length ? '' : '<button class="btn btn-sm btn-primary mt-12" onclick="openChildModal()">+ Add the first child</button>' +
          '<button class="btn btn-sm btn-secondary mt-12" onclick="openImportHub()">Import from CSV</button>') + '</div>';
}

/* ── Add / edit form ───────────────────────────────────────────────────── */

function formGroup(id, label, inner, hint) {
    return '<div class="form-group"><label class="form-label" for="' + id + '">' + label + '</label>' + inner + (hint ? '<div class="form-hint">' + hint + '</div>' : '') + '</div>';
}

function textInput(id, value, attrs) {
    return '<input class="form-input" id="' + id + '" value="' + esc(value || '') + '" ' + (attrs || '') + '>';
}

function childFormBody(c) {
    const v = c || { status: 'active', level: 'experienced', nearUnits: [], consent: { given: false, date: '' } };
    const levelOptions = LEVELS.map(l => '<option value="' + l[0] + '"' + (v.level === l[0] ? ' selected' : '') + '>' + l[1] + '</option>').join('');
    const statusOptions = STATUS_LIST.map(s => '<option value="' + s + '"' + (v.status === s ? ' selected' : '') + '>' + CHILD_STATUS_LABEL[s] + '</option>').join('');
    return '<div class="form-section">Child</div>' +
        formGroup('cf_serverId', 'Server ID (used in the leave request form)', textInput('cf_serverId', v.serverId, 'autocomplete="off" style="text-transform:uppercase"'), 'Each child needs a unique ID, e.g. AB07. Settings → Online Leave Requests has a button to fill these in for everyone at once.') +
        formGroup('cf_name', 'Name *', textInput('cf_name', v.name, 'autocomplete="off"')) +
        formGroup('cf_dob', 'Date of birth', textInput('cf_dob', v.dob, 'type="date"')) +
        formGroup('cf_class', 'Class', textInput('cf_class', v.class, 'inputmode="numeric"')) +
        formGroup('cf_school', 'School', textInput('cf_school', v.school)) +
        '<div class="form-section">Family</div>' +
        formGroup('cf_phone1', 'Parent phone (WhatsApp) *', textInput('cf_phone1', v.phone1, 'type="tel" inputmode="tel"')) +
        formGroup('cf_phone2', 'Second phone (emergency)', textInput('cf_phone2', v.phone2, 'type="tel" inputmode="tel"')) +
        formGroup('cf_fatherName', 'Father\'s name', textInput('cf_fatherName', v.fatherName)) +
        formGroup('cf_motherName', 'Mother\'s name', textInput('cf_motherName', v.motherName)) +
        '<div class="form-section">Parish</div>' +
        formGroup('cf_unit', 'Unit', textInput('cf_unit', v.unit)) +
        formGroup('cf_nearUnits', 'Nearby units', textInput('cf_nearUnits', (v.nearUnits || []).join(', ')), 'Up to 3, separated by commas. Used for field-work planning.') +
        formGroup('cf_joinedUnder', 'Joined during the time of (parish priest)', textInput('cf_joinedUnder', v.joinedUnder), 'Gives seniority.') +
        formGroup('cf_joinedOn', 'Joined on', textInput('cf_joinedOn', v.joinedOn, 'type="date"')) +
        '<div class="form-section">Serving</div>' +
        formGroup('cf_level', 'Level', '<select class="form-select" id="cf_level">' + levelOptions + '</select>', 'Each Mass should have at least one Experienced or Senior server.') +
        formGroup('cf_heightCm', 'Height (cm)', '<div class="flex gap-8" style="align-items:center">' + textInput('cf_heightCm', v.heightCm, 'type="number" inputmode="decimal" min="50" max="220" oninput="updateSizePreview()" style="flex:1"') + '<span class="size-pill" id="cf_sizePreview">' + esc(sizeFromHeight(v.heightCm) || '—') + '</span></div>', 'The uniform size (XS, S, M, L) is worked out from the height.') +
        formGroup('cf_status', 'Status', '<select class="form-select" id="cf_status">' + statusOptions + '</select>') +
        '<div class="form-section">Consent and notes</div>' +
        '<label class="check-row"><input type="checkbox" id="cf_consent"' + (v.consent && v.consent.given ? ' checked' : '') + '> Parent / guardian has agreed to the parish keeping these details' +
        (v.consent && v.consent.date ? ' <span class="text-muted">(' + esc(v.consent.date) + ')</span>' : '') + '</label>' +
        formGroup('cf_notes', 'Notes', '<textarea class="form-textarea" id="cf_notes">' + esc(v.notes || '') + '</textarea>', 'Please do not write medical or other sensitive details here.');
}

function updateSizePreview() {
    document.getElementById('cf_sizePreview').textContent = sizeFromHeight(document.getElementById('cf_heightCm').value) || '—';
}

async function openChildModal(editId) {
    const existing = editId ? (await dbGetAll('children')).find(x => x.id === editId) : null;
    openModal(existing ? 'Edit child' : 'Add child', childFormBody(existing ? normalizeChild(existing) : null),
        '<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveChild(' + (editId ? '\'' + editId + '\'' : '') + ')">Save</button>');
}

const FORM_TEXT_FIELDS = ['serverId', 'name', 'dob', 'class', 'school', 'phone1', 'phone2', 'fatherName', 'motherName', 'unit', 'joinedUnder', 'joinedOn', 'notes', 'level', 'status'];

/** Read the form into a record. Returns { data, error }. */
function readChildForm(previous) {
    const data = {};
    FORM_TEXT_FIELDS.forEach(f => { data[f] = document.getElementById('cf_' + f).value.trim(); });
    data.nearUnits = document.getElementById('cf_nearUnits').value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 3);
    data.heightCm = document.getElementById('cf_heightCm').value;
    const given = document.getElementById('cf_consent').checked, was = previous && previous.consent;
    data.consent = { given: given, date: given ? (was && was.given && was.date ? was.date : fmtDateISO(new Date())) : '' };
    data.serverId = data.serverId.toUpperCase();
    if (!data.name) return { error: 'Please enter the name' };
    if (!data.phone1) return { error: 'Please enter the parent\'s phone number' };
    if (!/^[+\d][\d\s-]{7,}$/.test(data.phone1)) return { error: 'The phone number does not look right' };
    if (data.dob && !/^\d{4}-\d{2}-\d{2}$/.test(data.dob)) return { error: 'Please check the date of birth' };
    return { data: data };
}

async function saveChild(editId) {
    const children = await dbGetAll('children');
    const previous = editId ? children.find(c => c.id === editId) : null;
    const result = readChildForm(previous && normalizeChild(previous));
    if (result.error) { toast(result.error, 'error'); return; }
    if (result.data.serverId && children.some(c => c.id !== editId && normalizeChild(c).serverId === result.data.serverId)) { toast('Server ID ' + result.data.serverId + ' is already used by another child', 'error'); return; }
    const record = normalizeChild(Object.assign({}, previous || { id: uuid(), createdAt: Date.now() }, result.data));
    await dbPut('children', record);                       /* a single put is atomic */
    await auditLog(editId ? 'EDIT_CHILD' : 'ADD_CHILD', (editId ? 'Updated ' : 'Added ') + record.name);
    toast(record.name + (editId ? ' updated' : ' added'), 'success');
    closeModal();
    renderChildrenTable();
}

/* ── Profile card ──────────────────────────────────────────────────────── */

function monthlyMassPercentages(attendance, childId, months) {
    const now = new Date(), out = [];
    for (let i = months - 1; i >= 0; i--) {
        let m = now.getMonth() + 1 - i, y = now.getFullYear();
        if (m <= 0) { m += 12; y--; }
        const rows = attendance.filter(a => a.cid === childId && a.type === 'mass' && a.month === m && a.year === y);
        out.push({ label: MONTHS[m - 1].substring(0, 3), pct: rows.length ? Math.round(rows.filter(a => a.status === 'present').length / rows.length * 100) : 0 });
    }
    return out;
}

/** Current run of consecutive recorded Masses attended, newest first. */
function presentStreak(attendance, childId) {
    const rows = attendance.filter(a => a.cid === childId && a.type === 'mass' && a.status !== 'leave').sort((a, b) => b.date < a.date ? -1 : 1);
    let n = 0;
    for (const r of rows) { if (r.status === 'present') n++; else break; }
    return n;
}

function profileRow(label, value) {
    return value ? '<div class="profile-row"><span class="plabel">' + esc(label) + '</span><span class="pval">' + esc(value) + '</span></div>' : '';
}

function profileSection(title, rows) {
    const body = rows.join('');
    return body ? '<div class="profile-section"><div class="ps-title">' + title + '</div>' + body + '</div>' : '';
}

async function openProfile(id) {
    const raw = (await dbGetAll('children')).find(x => x.id === id);
    if (!raw) return;
    const c = normalizeChild(raw), attendance = await dbGetAll('attendance');
    const age = getAge(c.dob), mass = attendance.filter(a => a.cid === id && a.type === 'mass'), meet = attendance.filter(a => a.cid === id && a.type === 'meeting');
    const massPresent = mass.filter(a => a.status === 'present').length, meetPresent = meet.filter(a => a.status === 'present').length;
    const bars = monthlyMassPercentages(attendance, id, 6).map(s => {
        const h = Math.max(2, s.pct / 100 * 28), col = s.pct >= 75 ? 'var(--present)' : s.pct >= 50 ? 'var(--late)' : 'var(--absent)';
        return '<div class="spark-col"><div class="sbar" style="height:' + h + 'px;background:' + col + '"></div><span>' + s.label + '</span></div>';
    }).join('');
    const size = sizeFromHeight(c.heightCm), birthday = nextBirthday(c.dob, new Date());
    const phone = esc(c.phone1);
    const body =
        '<div class="profile-hero"><div class="avatar avatar-lg">' + esc(childInitials(c.name)) + '</div><div class="profile-hero-name">' + esc(c.name) + '</div>' +
        '<div class="profile-hero-chips"><span class="chip chip-id">' + esc(c.serverId || '—') + '</span>' + (age !== null ? '<span class="chip ' + ageChipClass(age) + '">' + age + ' years</span>' : '') +
        (c.class ? '<span class="chip chip-gray">Class ' + esc(c.class) + '</span>' : '') + '<span class="chip ' + statusChipClass(c.status) + '">' + CHILD_STATUS_LABEL[c.status] + '</span></div></div>' +
        '<div class="profile-stat-row"><div class="psb"><div class="psb-val">' + (mass.length ? Math.round(massPresent / mass.length * 100) + '%' : '—') + '</div><div class="psb-label">Mass attendance</div></div>' +
        '<div class="psb"><div class="psb-val">' + presentStreak(attendance, id) + '</div><div class="psb-label">In a row</div></div>' +
        '<div class="psb"><div class="psb-val">' + (meet.length ? Math.round(meetPresent / meet.length * 100) + '%' : '—') + '</div><div class="psb-label">Meetings</div></div></div>' +
        '<div class="sparkline">' + bars + '</div>' +
        '<div class="profile-actions">' + (phone ? '<a class="btn btn-sm btn-secondary" href="tel:' + phone + '">Call</a><button class="btn btn-sm btn-secondary" onclick="openMessagePicker(\'' + id + '\')">WhatsApp</button>' : '') +
        '<button class="btn btn-sm btn-secondary" onclick="openLeaveFor(\'' + id + '\')">Leave</button><button class="btn btn-sm btn-primary" onclick="closeModal();openChildModal(\'' + id + '\')">Edit</button></div>' +
        profileSection('Contact', [profileRow('Parent phone', c.phone1), profileRow('Second phone', c.phone2), profileRow('Father', c.fatherName), profileRow('Mother', c.motherName)]) +
        profileSection('Personal', [profileRow('Date of birth', formatDate(c.dob)), birthday ? profileRow('Next birthday', daysLabel(birthday.days) + ' (turns ' + birthday.turning + ')') : '', profileRow('School', c.school)]) +
        profileSection('Parish', [profileRow('Unit', c.unit), profileRow('Nearby units', c.nearUnits.join(', ')), profileRow('Joined during', c.joinedUnder), profileRow('Joined on', formatDate(c.joinedOn)), profileRow('Level', (LEVELS.find(l => l[0] === c.level) || [])[1])]) +
        profileSection('Uniform', [profileRow('Height', c.heightCm ? c.heightCm + ' cm' : ''), profileRow('Size', size)]) +
        profileSection('Consent', [profileRow('Guardian consent', c.consent.given ? 'Yes' + (c.consent.date ? ' (' + c.consent.date + ')' : '') : 'Not recorded')]) +
        profileSection('Notes', [profileRow('', c.notes)]) +
        '<div class="divider"></div><button type="button" class="hold-delete-btn" id="holdDelBtn" onpointerdown="startHoldDel(event,\'' + id + '\')" onpointerup="cancelHoldDel()" onpointerleave="cancelHoldDel()" onpointercancel="cancelHoldDel()" oncontextmenu="return false"><span class="hold-prog"></span><span class="hold-label" id="holdDelLbl">Hold 3s to delete</span></button>';
    openModal('Child profile', body);
}

/** Open the dedicated Leave screen with this child already selected. */
async function openLeaveFor(id) {
    closeModal();
    navTo('leave');
    await lvInit();
    lvSelectChild(id);
}

/* ── Delete (hold 3 seconds) ───────────────────────────────────────────── */

let holdT = null, holdInt = null, holdActive = false;

function startHoldDel(ev, id) {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (holdActive) return;
    const btn = document.getElementById('holdDelBtn');
    const lbl = document.getElementById('holdDelLbl');
    if (!btn) return;
    holdActive = true;
    if (navigator.vibrate) navigator.vibrate(20);
    btn.classList.remove('holding');
    void btn.offsetWidth;
    btn.classList.add('holding');
    let secs = 3;
    if (lbl) lbl.textContent = 'Keep holding… ' + secs + 's';
    holdInt = setInterval(() => {
        secs--;
        if (lbl && secs > 0) lbl.textContent = 'Keep holding… ' + secs + 's';
    }, 1000);
    holdT = setTimeout(async () => {
        clearInterval(holdInt);
        holdInt = null;
        if (lbl) lbl.textContent = 'Deleting…';
        if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
        try {
            const children = await dbGetAll('children'), child = children.find(x => x.id === id);
            const assignments = (await dbGetAll('assignments')).filter(x => x.cid !== id);
            await dbReplaceAll({ children: children.filter(x => x.id !== id), assignments: assignments });
            await auditLog('DELETE', 'Deleted ' + (child ? child.name : 'child'));
            toast((child ? child.name : 'Child') + ' deleted', 'warning');
            holdActive = false;
            closeModal();
            renderChildrenTable();
        } catch (e) {
            holdActive = false;
            cancelHoldDel();
            toast('Delete failed: ' + e.message, 'error');
        }
    }, 3000);
}

function cancelHoldDel() {
    clearTimeout(holdT);
    clearInterval(holdInt);
    holdT = null;
    holdInt = null;
    holdActive = false;
    const button = document.getElementById('holdDelBtn');
    const lbl = document.getElementById('holdDelLbl');
    if (button) button.classList.remove('holding');
    if (lbl) lbl.textContent = 'Hold 3s to delete';
}

