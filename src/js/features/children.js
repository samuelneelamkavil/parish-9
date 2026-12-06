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
    const sidHtml = c.serverId ? '<span class="chip chip-id">' + esc(c.serverId) + '</span>' : '';
    const ageHtml = age !== null ? '<span class="chip ' + ageChipClass(age) + '">' + age + 'y</span>' : '';
    return '<div class="child-row" onclick="openProfile(\'' + c.id + '\')">' +
        '<div class="avatar">' + esc(childInitials(c.name)) + '</div>' +
        '<div class="child-main"><div class="child-name"><span class="child-name-txt">' + esc(c.name) + '</span>' + sidHtml + ageHtml + '</div>' +
        '<div class="child-sub">' + esc(sub || '—') + '</div></div>' +
        '<span class="att-dot ' + attendanceDotClass(stat && stat.pct) + '" title="' + (stat ? stat.pct + '% Mass attendance' : 'No attendance yet') + '"></span>' +
        '<button class="icon-btn" aria-label="Mark leave for ' + esc(c.name) + '" onclick="event.stopPropagation();openLeaveFor(\'' + c.id + '\')"><svg class="ic" viewBox="0 0 24 24"><use href="#i-leave"/></svg></button></div>';
}

async function renderChildrenTable() {
    const children = (await dbGetAll('children')).map(normalizeChild);
    const stats = massAttendanceByChild(await dbGetAll('attendance'));
    populateChildFilterDropdowns(children);
    const st = readChildFilterState();
    const list = applyChildrenFilters(children, stats, st);
    syncChildrenFilterUI(children, list, st);
    document.getElementById('childrenList').innerHTML = list.length
        ? list.map(c => childRowHTML(c, stats[c.id])).join('')
        : '<div class="empty-state"><div class="empty-icon"><svg class="ic" viewBox="0 0 24 24"><use href="#i-user"/></svg></div>' +
          '<div>' + (children.length ? 'No child matches these filters' : 'No children yet') + '</div>' +
          (children.length ? '<button class="btn btn-sm btn-secondary mt-12" onclick="resetChildFilters()">Reset Filters</button>' : '<button class="btn btn-sm btn-primary mt-12" onclick="openChildModal()">+ Add the first child</button>' +
          '<button class="btn btn-sm btn-secondary mt-12" onclick="openImportHub()">Import from CSV</button>') + '</div>';
}

/* ── Add / edit form ───────────────────────────────────────────────────── */

function formGroup(id, label, inner, hint) {
    return '<div class="form-group"><label class="form-label" for="' + id + '">' + label + '</label>' + inner + (hint ? '<div class="form-hint">' + hint + '</div>' : '') + '</div>';
}

function textInput(id, value, attrs) {
    return '<input class="form-input" id="' + id + '" value="' + esc(value || '') + '" ' + (attrs || '') + '>';
}

let _activeChildFormSec = 'child';
let _childModalCtx = { editId: '', templateMode: false, draft: null, cfg: null };

function switchChildFormSec(sec) {
    _activeChildFormSec = sec || 'child';
    if (_childModalCtx.templateMode) {
        renderChildModalView();
        return;
    }
    document.querySelectorAll('#cfSecTabs button[data-sec]').forEach(b => b.classList.toggle('on', b.dataset.sec === _activeChildFormSec));
    document.querySelectorAll('.cf-sec-pane').forEach(el => {
        el.style.display = (el.dataset.sec === _activeChildFormSec) ? 'block' : 'none';
    });
}

function renderBuiltInFieldHTML(key, v) {
    const levelOptions = LEVELS.map(l => '<option value="' + l[0] + '"' + (v.level === l[0] ? ' selected' : '') + '>' + l[1] + '</option>').join('');
    const statusOptions = STATUS_LIST.map(s => '<option value="' + s + '"' + (v.status === s ? ' selected' : '') + '>' + CHILD_STATUS_LABEL[s] + '</option>').join('');
    switch (key) {
        case 'serverId': return formGroup('cf_serverId', 'Server ID (used in leave form)', textInput('cf_serverId', v.serverId, 'autocomplete="off" style="text-transform:uppercase"'), 'Unique ID, e.g. AB07.');
        case 'name': return formGroup('cf_name', 'Full Name *', textInput('cf_name', v.name, 'autocomplete="off"'));
        case 'dob': return formGroup('cf_dob', 'Date of birth', textInput('cf_dob', v.dob, 'type="date"'));
        case 'class': return formGroup('cf_class', 'Class', textInput('cf_class', v.class, 'inputmode="numeric"'));
        case 'school': return formGroup('cf_school', 'School', textInput('cf_school', v.school));
        case 'phone1': return formGroup('cf_phone1', 'Parent phone (WhatsApp) *', textInput('cf_phone1', v.phone1, 'type="tel" inputmode="tel"'));
        case 'phone2': return formGroup('cf_phone2', 'Second phone (emergency)', textInput('cf_phone2', v.phone2, 'type="tel" inputmode="tel"'));
        case 'fatherName': return formGroup('cf_fatherName', 'Father\'s name', textInput('cf_fatherName', v.fatherName));
        case 'fatherJob': return formGroup('cf_fatherJob', 'Father\'s job / profession', textInput('cf_fatherJob', v.fatherJob, 'placeholder="e.g. Business, Engineer, Farmer"'));
        case 'motherName': return formGroup('cf_motherName', 'Mother\'s name', textInput('cf_motherName', v.motherName));
        case 'motherJob': return formGroup('cf_motherJob', 'Mother\'s job / profession', textInput('cf_motherJob', v.motherJob, 'placeholder="e.g. Teacher, Nurse, Homemaker"'));
        case 'unit': return formGroup('cf_unit', 'Prayer Unit', textInput('cf_unit', v.unit));
        case 'nearUnits': return formGroup('cf_nearUnits', 'Nearby units', textInput('cf_nearUnits', (v.nearUnits || []).join(', ')), 'Up to 3, separated by commas.');
        case 'joinedUnder': return formGroup('cf_joinedUnder', 'Joined during (parish priest)', textInput('cf_joinedUnder', v.joinedUnder));
        case 'joinedOn': return formGroup('cf_joinedOn', 'Joined on', textInput('cf_joinedOn', v.joinedOn, 'type="date"'));
        case 'level': return formGroup('cf_level', 'Level', '<select class="form-select" id="cf_level">' + levelOptions + '</select>', 'Each Mass needs at least one Experienced or Senior server.');
        case 'heightCm': return formGroup('cf_heightCm', 'Height (cm)', '<div class="flex gap-8" style="align-items:center">' + textInput('cf_heightCm', v.heightCm, 'type="number" inputmode="decimal" min="50" max="220" oninput="updateSizePreview()" style="flex:1"') + '<span class="size-pill" id="cf_sizePreview">' + esc(sizeFromHeight(v.heightCm) || '—') + '</span></div>', 'Uniform size (XS, S, M, L) is calculated automatically.');
        case 'status': return formGroup('cf_status', 'Status', '<select class="form-select" id="cf_status">' + statusOptions + '</select>');
        case 'notes': return formGroup('cf_notes', 'Notes', '<textarea class="form-textarea" id="cf_notes">' + esc(v.notes || '') + '</textarea>');
        default: return '';
    }
}

function renderCustomFieldHTML(field, v) {
    const val = (v.custom && v.custom[field.key] !== undefined) ? v.custom[field.key] : '';
    const attrs = field.type === 'date' ? 'type="date"' : field.type === 'number' ? 'type="number" inputmode="decimal"' : field.type === 'tel' ? 'type="tel" inputmode="tel"' : 'autocomplete="off"';
    return formGroup('cf_custom_' + field.key, esc(field.label), textInput('cf_custom_' + field.key, val, attrs));
}

function snapshotChildFormDraft() {
    const base = Object.assign({ status: 'active', level: 'experienced', nearUnits: [], custom: {} }, _childModalCtx.draft || {});
    base.custom = Object.assign({}, base.custom || {});
    FORM_TEXT_FIELDS.forEach(f => {
        const el = document.getElementById('cf_' + f);
        if (el) base[f] = el.value.trim();
    });
    const nu = document.getElementById('cf_nearUnits');
    if (nu) base.nearUnits = nu.value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 3);
    const ht = document.getElementById('cf_heightCm');
    if (ht) base.heightCm = ht.value;
    getActiveCustomFields(_childModalCtx.cfg).forEach(cf => {
        const el = document.getElementById('cf_custom_' + cf.key);
        if (el) base.custom[cf.key] = el.value.trim();
    });
    _childModalCtx.draft = base;
    return base;
}

function childFormBody(v, cfg) {
    const sections = getVisibleSections(cfg);
    if (!sections.some(s => s.id === _activeChildFormSec)) _activeChildFormSec = sections[0].id;
    const tabsHtml = '<div class="cf-sec-tabs" id="cfSecTabs" role="tablist">' +
        sections.map(s => '<button type="button" class="' + (s.id === _activeChildFormSec ? 'on' : '') + '" data-sec="' + esc(s.id) + '" onclick="switchChildFormSec(\'' + esc(s.id) + '\')">' + esc(s.label) + '</button>').join('') +
        '</div>';
    const panesHtml = sections.map(s => {
        const fields = getFieldsForSection(s.id, cfg, false);
        const inner = fields.length
            ? fields.map(f => f.custom ? renderCustomFieldHTML(f, v) : renderBuiltInFieldHTML(f.key, v)).join('')
            : '<div class="text-sm text-muted" style="text-align:center;padding:24px 0">No visible fields in this section. Tap <b>Edit</b> below to add or restore fields.</div>';
        return '<div class="cf-sec-pane" data-sec="' + esc(s.id) + '" style="display:' + (s.id === _activeChildFormSec ? 'block' : 'none') + '">' + inner + '</div>';
    }).join('');
    return tabsHtml + panesHtml;
}

function childTemplateEditorBody(cfg) {
    const sections = getVisibleSections(cfg);
    if (!sections.some(s => s.id === _activeChildFormSec)) _activeChildFormSec = sections[0].id;
    const activeSecObj = sections.find(s => s.id === _activeChildFormSec) || sections[0];

    const tabsHtml = '<div class="cf-sec-tabs is-edit" id="cfSecTabs" role="tablist">' +
        sections.map(s => '<button type="button" class="' + (s.id === _activeChildFormSec ? 'on' : '') + '" data-sec="' + esc(s.id) + '" onclick="switchChildFormSec(\'' + esc(s.id) + '\')">' + esc(s.label) + '</button>').join('') +
        '<button type="button" class="cf-add-sec-btn" onclick="cfShowAddSectionRow()" title="Add new section" aria-label="Add new section">+</button>' +
        '</div>';

    const addSecRow = '<div id="cfAddSecWrap" class="ar-card" style="display:none;padding:10px;margin-bottom:10px">' +
        '<div class="ar-card-hdr" style="margin-bottom:6px">New Section Tab</div>' +
        '<div class="ar-add-row">' +
          '<input class="form-input" id="cfNewSecName" placeholder="e.g. Medical, Sacraments…" style="flex:1;min-width:0">' +
          '<button type="button" class="btn btn-sm btn-primary" onclick="cfAddSection()">Add</button>' +
        '</div></div>';

    const fields = getFieldsForSection(activeSecObj.id, cfg, false);
    const secHeader = !activeSecObj.builtIn
        ? '<div class="flex-between mb-8"><span class="text-sm fw-700">' + esc(activeSecObj.label) + ' Section</span><button type="button" class="btn btn-ghost btn-xs" style="color:var(--absent)" onclick="cfHideSection(\'' + esc(activeSecObj.id) + '\')">Hide Section</button></div>'
        : '';

    const rowsHtml = fields.length
        ? fields.map(f =>
            '<div class="ar-rule-row cf-drag-row" data-key="' + esc(f.key) + '">' +
              '<span class="cf-drag-handle" onpointerdown="cfStartFieldDrag(event,this)" aria-label="Drag to reorder" title="Hold and drag to reorder">' +
                '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>' +
              '</span>' +
              '<div style="min-width:0;flex:1"><span class="ar-rule-txt"><b>' + esc(f.label.replace(/\s*\*$/, '')) + '</b> <span class="text-muted" style="font-size:10.5px">· ' + esc(f.type) + '</span></span></div>' +
              '<div class="cf-tpl-acts">' +
                (f.locked
                    ? '<span class="cf-lock-tag" title="Mandatory core field">Locked</span>'
                    : '<button type="button" class="cf-hide-btn" onclick="cfHideField(\'' + esc(f.key) + '\')">Hide</button>') +
              '</div>' +
            '</div>'
        ).join('')
        : '<div class="ar-rule-empty mb-8">No visible fields in this section. Add a field below.</div>';

    const addFieldCard = '<div class="ar-card mt-12" style="padding:10px">' +
        '<div class="ar-card-hdr" style="margin-bottom:6px">+ Add Field to ' + esc(activeSecObj.label) + '</div>' +
        '<div class="ar-add-row">' +
          '<input class="form-input" id="cfNewFieldLabel" placeholder="Field name (e.g. Blood Group)" style="flex:1.4;min-width:0">' +
          '<select class="form-select" id="cfNewFieldType" style="width:92px"><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option><option value="tel">Phone</option></select>' +
          '<button type="button" class="btn btn-sm btn-primary" onclick="cfAddField()">+ Add</button>' +
        '</div></div>';

    const hidFields = getHiddenFields(cfg);
    const hidSecs = getHiddenSections(cfg);
    const totalHid = hidFields.length + hidSecs.length;
    let hiddenCard = '';
    if (totalHid > 0) {
        hiddenCard = '<details class="ar-card" style="padding:10px;margin-bottom:0"><summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--t2);display:flex;justify-content:space-between;list-style:none"><span>Hidden Fields &amp; Sections (' + totalHid + ')</span><span>▾</span></summary><div class="ar-list">' +
            hidSecs.map(s => '<div class="ar-rule-row"><span class="ar-rule-txt">Section: <b>' + esc(s.label) + '</b></span><button type="button" class="btn btn-ghost btn-xs" onclick="cfRestoreSection(\'' + esc(s.id) + '\')">Restore</button></div>').join('') +
            hidFields.map(f => '<div class="ar-rule-row"><span class="ar-rule-txt">' + esc(f.label) + ' <span class="text-muted">(' + esc(f.section) + ')</span></span><button type="button" class="btn btn-ghost btn-xs" onclick="cfRestoreField(\'' + esc(f.key) + '\')">Restore</button></div>').join('') +
            '</div></details>';
    }

    return '<div class="cf-tpl-banner">Editing Form Template · Hold ≡ handle to reorder, add sections/fields, or hide.</div>' +
        tabsHtml + addSecRow + secHeader +
        '<div class="ar-list" id="cfFieldList" style="margin-top:0">' + rowsHtml + '</div>' +
        addFieldCard + hiddenCard;
}

function renderChildModalView() {
    const cfg = _childModalCtx.cfg || getChildSchemaSync();
    if (_childModalCtx.templateMode) {
        openModal('Customize Form Fields', childTemplateEditorBody(cfg),
            '<button type="button" class="btn btn-primary btn-block" onclick="finishChildTemplateEdit()">Done</button>');
        return;
    }
    const isEdit = !!_childModalCtx.editId;
    openModal(isEdit ? 'Edit child' : 'Add child', childFormBody(_childModalCtx.draft, cfg),
        '<button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>' +
        '<button type="button" class="btn btn-ghost" onclick="enterChildTemplateEdit()">Edit</button>' +
        '<button type="button" class="btn btn-primary" onclick="saveChild(' + (isEdit ? '\'' + _childModalCtx.editId + '\'' : '') + ')">Save</button>');
}

function enterChildTemplateEdit() {
    snapshotChildFormDraft();
    _childModalCtx.cfg = normalizeChildSchema(getChildSchemaSync());
    _childModalCtx.templateMode = true;
    renderChildModalView();
}

async function finishChildTemplateEdit() {
    await saveChildSchemaConfig(_childModalCtx.cfg);
    _childModalCtx.templateMode = false;
    toast('Form template saved', 'success');
    renderChildModalView();
}

function cfShowAddSectionRow() {
    const el = document.getElementById('cfAddSecWrap');
    if (!el) return;
    el.style.display = (el.style.display === 'none' || !el.style.display) ? 'block' : 'none';
    const inp = document.getElementById('cfNewSecName');
    if (el.style.display === 'block' && inp) inp.focus();
}

function cfAddSection() {
    const inp = document.getElementById('cfNewSecName');
    const res = addCustomSectionToCfg(_childModalCtx.cfg, inp ? inp.value : '');
    if (res.error) { toast(res.error, 'warning'); return; }
    _childModalCtx.cfg = res.cfg;
    _activeChildFormSec = res.id;
    renderChildModalView();
}

function cfAddField() {
    const lbl = document.getElementById('cfNewFieldLabel');
    const typ = document.getElementById('cfNewFieldType');
    const res = addCustomFieldToCfg(_childModalCtx.cfg, _activeChildFormSec, lbl ? lbl.value : '', typ ? typ.value : 'text');
    if (res.error) { toast(res.error, 'warning'); return; }
    _childModalCtx.cfg = res.cfg;
    renderChildModalView();
}

let _cfDragActive = false;

function cfStartFieldDrag(ev, handleEl) {
    if (_cfDragActive || !handleEl || (ev.button !== undefined && ev.button !== 0)) return;
    const row = handleEl.closest('.cf-drag-row');
    const list = document.getElementById('cfFieldList');
    if (!row || !list) return;

    ev.preventDefault();
    ev.stopPropagation();
    _cfDragActive = true;
    try { handleEl.setPointerCapture(ev.pointerId); } catch (_) {}
    try { window.getSelection().removeAllRanges(); } catch (_) {}

    const startRect = row.getBoundingClientRect();
    const startY = ev.clientY;
    const ghost = row.cloneNode(true);
    ghost.classList.add('cf-drag-ghost');
    ghost.style.width = startRect.width + 'px';
    ghost.style.left = startRect.left + 'px';
    ghost.style.top = startRect.top + 'px';
    document.body.appendChild(ghost);
    document.body.classList.add('cf-dragging-body');
    row.classList.add('is-placeholder');
    if (navigator.vibrate) navigator.vibrate(10);

    const onMove = function (e) {
        e.preventDefault();
        const dy = e.clientY - startY;
        ghost.style.transform = 'translate3d(0,' + dy + 'px,0) scale(1.02)';
        const midY = startRect.top + startRect.height / 2 + dy;
        const siblings = [...list.querySelectorAll('.cf-drag-row:not(.is-placeholder)')];
        let targetBefore = null;
        for (const sib of siblings) {
            const r = sib.getBoundingClientRect();
            if (midY < r.top + r.height / 2) {
                targetBefore = sib;
                break;
            }
        }
        if (targetBefore) {
            if (row.nextSibling !== targetBefore) {
                list.insertBefore(row, targetBefore);
                if (navigator.vibrate) navigator.vibrate(6);
            }
        } else if (list.lastElementChild !== row) {
            list.appendChild(row);
            if (navigator.vibrate) navigator.vibrate(6);
        }
    };

    const onEnd = function () {
        if (!_cfDragActive) return;
        _cfDragActive = false;
        handleEl.removeEventListener('pointermove', onMove);
        handleEl.removeEventListener('pointerup', onEnd);
        handleEl.removeEventListener('pointercancel', onEnd);
        handleEl.removeEventListener('lostpointercapture', onEnd);
        try { handleEl.releasePointerCapture(ev.pointerId); } catch (_) {}
        document.body.classList.remove('cf-dragging-body');
        if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
        row.classList.remove('is-placeholder');
        const ordered = [...list.querySelectorAll('.cf-drag-row')].map(el => el.dataset.key).filter(Boolean);
        _childModalCtx.cfg = reorderFieldInSection(_childModalCtx.cfg, _activeChildFormSec, ordered).cfg;
    };

    handleEl.addEventListener('pointermove', onMove);
    handleEl.addEventListener('pointerup', onEnd);
    handleEl.addEventListener('pointercancel', onEnd);
    handleEl.addEventListener('lostpointercapture', onEnd);
}

function cfMoveField(key, dir) {
    _childModalCtx.cfg = moveFieldInSection(_childModalCtx.cfg, _activeChildFormSec, key, dir).cfg;
    renderChildModalView();
}

function cfHideField(key) {
    const res = hideFieldInCfg(_childModalCtx.cfg, key);
    if (res.error) { toast(res.error, 'warning'); return; }
    _childModalCtx.cfg = res.cfg;
    renderChildModalView();
}

function cfRestoreField(key) {
    _childModalCtx.cfg = restoreFieldInCfg(_childModalCtx.cfg, key).cfg;
    renderChildModalView();
}

function cfHideSection(secId) {
    const res = hideSectionInCfg(_childModalCtx.cfg, secId);
    if (res.error) { toast(res.error, 'warning'); return; }
    _childModalCtx.cfg = res.cfg;
    _activeChildFormSec = 'child';
    renderChildModalView();
}

function cfRestoreSection(secId) {
    _childModalCtx.cfg = restoreSectionInCfg(_childModalCtx.cfg, secId).cfg;
    _activeChildFormSec = secId;
    renderChildModalView();
}

function updateSizePreview() {
    const el = document.getElementById('cf_sizePreview');
    const ht = document.getElementById('cf_heightCm');
    if (el && ht) el.textContent = sizeFromHeight(ht.value) || '—';
}

async function openChildModal(editId, initialSection) {
    const cfg = await loadChildSchemaConfig();
    const existing = editId ? (await dbGetAll('children')).find(x => x.id === editId) : null;
    _activeChildFormSec = initialSection || 'child';
    _childModalCtx = {
        editId: editId || '',
        templateMode: false,
        draft: existing ? normalizeChild(existing) : { status: 'active', level: 'experienced', nearUnits: [], custom: {}, consent: { given: false, date: '' } },
        cfg: cfg
    };
    renderChildModalView();
}

const FORM_TEXT_FIELDS = ['serverId', 'name', 'dob', 'class', 'school', 'phone1', 'phone2', 'fatherName', 'fatherJob', 'motherName', 'motherJob', 'unit', 'joinedUnder', 'joinedOn', 'notes', 'level', 'status'];

/** Read the form into a record (safely preserves hidden fields & reads custom fields). Returns { data, error }. */
function readChildForm(previous) {
    const prev = previous || {};
    const data = { custom: Object.assign({}, prev.custom || {}) };
    FORM_TEXT_FIELDS.forEach(f => {
        const el = document.getElementById('cf_' + f);
        data[f] = el ? el.value.trim() : (prev[f] || '');
    });
    const nuEl = document.getElementById('cf_nearUnits');
    data.nearUnits = nuEl ? nuEl.value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 3) : (prev.nearUnits || []);
    const htEl = document.getElementById('cf_heightCm');
    data.heightCm = htEl ? htEl.value : (prev.heightCm || '');
    getActiveCustomFields(getChildSchemaSync()).forEach(cf => {
        const el = document.getElementById('cf_custom_' + cf.key);
        if (el) data.custom[cf.key] = el.value.trim();
    });
    if (prev.consent) data.consent = prev.consent;
    data.serverId = String(data.serverId || '').toUpperCase();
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

let _activeProfileTab = 'overview';

function switchProfileTab(tab) {
    _activeProfileTab = tab || 'overview';
    document.querySelectorAll('#pf2Tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    document.querySelectorAll('.pf2-pane').forEach(el => {
        el.style.display = (el.dataset.tab === tab) ? 'block' : 'none';
    });
}

function editChildFromProfile(id) {
    const secMap = { overview: 'child', family: 'family', parish: 'parish' };
    const targetSec = secMap[_activeProfileTab] || _activeProfileTab || 'child';
    closeModal();
    openChildModal(id, targetSec);
}

/** Safe 'Hide Server' / 'Restore Server' (never erases attendance history or backups). */
async function toggleHideChild(id) {
    const all = await dbGetAll('children');
    const raw = all.find(x => x.id === id);
    if (!raw) return;
    const c = normalizeChild(raw);
    const isHidden = c.status === 'archived';
    const ok = await askConfirm(
        isHidden
            ? 'Restore ' + c.name + ' back to Active servers?'
            : 'Hide ' + c.name + ' from active lists?\n\nAll attendance records and backup history will stay completely safe and can be restored anytime.',
        { danger: false, okLabel: isHidden ? 'Restore' : 'Hide' }
    );
    if (!ok) return;
    c.status = isHidden ? 'active' : 'archived';
    await dbPut('children', c);
    await auditLog(isHidden ? 'RESTORE_CHILD' : 'HIDE_CHILD', (isHidden ? 'Restored ' : 'Hidden ') + c.name);
    toast(c.name + (isHidden ? ' restored to Active' : ' hidden (data kept safe)'), 'success');
    closeModal();
    renderChildrenTable();
}

function pf2Row(label, value) {
    if (!value) return '';
    return '<div class="pf2-row"><span class="pf2-lbl">' + esc(label) + '</span><span class="pf2-val">' + esc(value) + '</span></div>';
}

function pf2PhoneRow(label, num) {
    if (!num) return '';
    const d = String(num).replace(/\D/g, '').slice(-10);
    const acts = d.length >= 10
        ? '<span class="pf2-qacts">' +
            '<a class="pf2-qbtn" href="tel:+91' + d + '" title="Call ' + esc(label) + '" aria-label="Call">' +
              '<svg class="ic" viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>' +
            '</a>' +
            '<a class="pf2-qbtn is-wa" href="https://wa.me/91' + d + '" target="_blank" rel="noopener" title="WhatsApp ' + esc(label) + '" aria-label="WhatsApp">' +
              '<svg class="ic" viewBox="0 0 24 24"><use href="#i-message"/></svg>' +
            '</a></span>'
        : '';
    return '<div class="pf2-row"><span class="pf2-lbl">' + esc(label) + '</span><span class="pf2-val pf2-phone-v"><span class="tnum">' + esc(num) + '</span>' + acts + '</span></div>';
}

async function openProfile(id) {
    const raw = (await dbGetAll('children')).find(x => x.id === id);
    if (!raw) return;
    const c = normalizeChild(raw), attendance = await dbGetAll('attendance');
    const age = getAge(c.dob), mass = attendance.filter(a => a.cid === id && a.type === 'mass'), meet = attendance.filter(a => a.cid === id && a.type === 'meeting');
    const massPresent = mass.filter(a => a.status === 'present').length, meetPresent = meet.filter(a => a.status === 'present').length;
    const bars = monthlyMassPercentages(attendance, id, 6).map(s => {
        const h = Math.max(3, Math.round(s.pct / 100 * 28)), col = s.pct >= 75 ? 'var(--present-mid)' : s.pct >= 50 ? 'var(--late-mid)' : 'var(--absent-mid)';
        return '<div class="pf2-spark-col"><div class="pf2-spark-bar" style="height:' + h + 'px;background:' + col + '"></div><span>' + s.label + '</span></div>';
    }).join('');
    const size = sizeFromHeight(c.heightCm), birthday = nextBirthday(c.dob, new Date());
    const lvlTag = c.level === 'senior' ? 'Senior' : (c.level === 'experienced' ? 'Senior · Exp' : 'Junior');
    const lvlCls = c.level === 'beginner' ? 'is-jr' : 'is-sr';
    const metaBits = [c.serverId || '', c.class ? 'Class ' + c.class : '', age !== null ? age + 'y' : ''].filter(Boolean).join(' · ');

    const cfg = getChildSchemaSync();
    const customRowsFor = secId => getFieldsForSection(secId, cfg, false)
        .filter(f => f.custom && c.custom && c.custom[f.key])
        .map(f => pf2Row(f.label, f.type === 'date' ? formatDate(c.custom[f.key]) : c.custom[f.key]))
        .join('');

    const phonesHtml = pf2PhoneRow('Phone 1', c.phone1) + (!isFieldHidden('phone2', cfg) ? pf2PhoneRow('Phone 2', c.phone2) : '');
    const ovInfoHtml = [
        birthday ? pf2Row('Birthday', formatDate(c.dob) + ' · ' + daysLabel(birthday.days)) : pf2Row('Date of birth', formatDate(c.dob)),
        !isFieldHidden('school', cfg) ? pf2Row('School', c.school) : '',
        !isFieldHidden('heightCm', cfg) ? pf2Row('Uniform', [c.heightCm ? c.heightCm + ' cm' : '', size ? 'Size ' + size : ''].filter(Boolean).join(' · ')) : '',
        customRowsFor('child'),
        customRowsFor('serving')
    ].join('');

    const famInfoHtml = [
        pf2PhoneRow('Parent phone', c.phone1),
        !isFieldHidden('phone2', cfg) ? pf2PhoneRow('Second phone', c.phone2) : '',
        !isFieldHidden('fatherName', cfg) ? pf2Row('Father', c.fatherName) : '',
        !isFieldHidden('fatherJob', cfg) ? pf2Row('Father\'s job', c.fatherJob) : '',
        !isFieldHidden('motherName', cfg) ? pf2Row('Mother', c.motherName) : '',
        !isFieldHidden('motherJob', cfg) ? pf2Row('Mother\'s job', c.motherJob) : '',
        customRowsFor('family')
    ].join('');

    const parInfoHtml = [
        pf2Row('Prayer unit', c.unit),
        !isFieldHidden('nearUnits', cfg) ? pf2Row('Nearby units', (c.nearUnits || []).join(', ')) : '',
        !isFieldHidden('joinedUnder', cfg) ? pf2Row('Joined during', c.joinedUnder) : '',
        !isFieldHidden('joinedOn', cfg) ? pf2Row('Joined on', formatDate(c.joinedOn)) : '',
        pf2Row('Level', (LEVELS.find(l => l[0] === c.level) || ['', ''])[1]),
        !isFieldHidden('notes', cfg) ? pf2Row('Notes', c.notes) : '',
        customRowsFor('parish')
    ].join('');

    const customSecTabs = getVisibleSections(cfg).filter(s => !s.builtIn).map(s => ({
        sec: s,
        html: customRowsFor(s.id)
    })).filter(x => x.html);

    const hideBtnHtml = '<button type="button" class="btn btn-secondary btn-block mt-12" style="color:' + (c.status === 'archived' ? 'var(--present)' : 'var(--absent)') + '" onclick="toggleHideChild(\'' + id + '\')">' +
        (c.status === 'archived' ? 'Restore Server to Active' : 'Hide Server (Keep Data Safe)') + '</button>';

    const body =
        '<div class="pf2-head">' +
          '<div class="pf2-avatar">' + esc(childInitials(c.name)) + '</div>' +
          '<div class="pf2-head-info">' +
            '<div class="pf2-name">' + esc(c.name) + '</div>' +
            '<div class="pf2-meta">' +
              (metaBits ? '<span>' + esc(metaBits) + '</span>' : '') +
              '<span class="pf2-badge ' + lvlCls + '">' + lvlTag + '</span>' +
              '<span class="chip ' + statusChipClass(c.status) + '" style="padding:1px 7px;font-size:10.5px">' + CHILD_STATUS_LABEL[c.status] + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="pf2-tabs' + (customSecTabs.length ? ' is-scroll' : '') + '" id="pf2Tabs" role="tablist">' +
          '<button type="button" class="on" data-tab="overview" onclick="switchProfileTab(\'overview\')">Overview</button>' +
          '<button type="button" data-tab="family" onclick="switchProfileTab(\'family\')">Family</button>' +
          '<button type="button" data-tab="parish" onclick="switchProfileTab(\'parish\')">Parish</button>' +
          customSecTabs.map(x => '<button type="button" data-tab="' + esc(x.sec.id) + '" onclick="switchProfileTab(\'' + esc(x.sec.id) + '\')">' + esc(x.sec.label) + '</button>').join('') +
        '</div>' +

        '<div id="pf2Tab-overview" data-tab="overview" class="pf2-pane">' +
          '<div class="pf2-card">' +
            '<div class="pf2-stats">' +
              '<div class="pf2-st"><div class="pf2-st-v is-green">' + (mass.length ? Math.round(massPresent / mass.length * 100) + '%' : '—') + '</div><div class="pf2-st-l">Mass</div></div>' +
              '<div class="pf2-st"><div class="pf2-st-v">' + presentStreak(attendance, id) + '</div><div class="pf2-st-l">In a row</div></div>' +
              '<div class="pf2-st"><div class="pf2-st-v">' + (meet.length ? Math.round(meetPresent / meet.length * 100) + '%' : '—') + '</div><div class="pf2-st-l">Meetings</div></div>' +
            '</div>' +
            '<div class="pf2-spark">' + bars + '</div>' +
          '</div>' +
          (phonesHtml ? '<div class="pf2-card pf2-list">' + phonesHtml + '</div>' : '') +
          (ovInfoHtml ? '<div class="pf2-card pf2-list">' + ovInfoHtml + '</div>' : '') +
        '</div>' +

        '<div id="pf2Tab-family" data-tab="family" class="pf2-pane" style="display:none">' +
          (famInfoHtml ? '<div class="pf2-card pf2-list">' + famInfoHtml + '</div>' : '<div class="text-sm text-muted" style="text-align:center;padding:16px 0">No family details added yet. Tap Edit to add them.</div>') +
        '</div>' +

        '<div id="pf2Tab-parish" data-tab="parish" class="pf2-pane" style="display:none">' +
          (parInfoHtml ? '<div class="pf2-card pf2-list">' + parInfoHtml + '</div>' : '<div class="text-sm text-muted" style="text-align:center;padding:16px 0">No parish details added yet.</div>') +
          hideBtnHtml +
        '</div>' +
        customSecTabs.map(x => '<div id="pf2Tab-' + esc(x.sec.id) + '" data-tab="' + esc(x.sec.id) + '" class="pf2-pane" style="display:none"><div class="pf2-card pf2-list">' + x.html + '</div></div>').join('');

    _activeProfileTab = 'overview';
    const footer =
        '<button type="button" class="btn btn-secondary" onclick="openLeaveFor(\'' + id + '\')">Leave</button>' +
        (c.phone1 ? '<button type="button" class="btn btn-secondary" onclick="openMessagePicker(\'' + id + '\')">Message</button>' : '') +
        '<button type="button" class="btn btn-primary" onclick="editChildFromProfile(\'' + id + '\')">Edit</button>';

    openModal('Server Profile', body, footer);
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

