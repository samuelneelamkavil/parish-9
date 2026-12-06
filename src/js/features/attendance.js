/* ===== features/attendance.js ===== */
/**
 * Mass attendance register (whole-month grid) with:
 *   - Undo bar for single cell taps and bulk marks
 *   - Automatic local draft autosave and restore
 *   - Exact P / L / D duty rotation shared with the Duties screen
 */

let attDay = '', attTime = '';
let regState = {};
let attUndoStack = [];
const ATT_UNDO_MAX = 30;

function attDraftKey(day, mt, month, year) {
    return 'attDraft_v1_' + day + '_' + mt + '_' + year + '_' + month;
}

function attReadDraft(day, mt, month, year) {
    try {
        const raw = localStorage.getItem(attDraftKey(day, mt, month, year));
        if (!raw)
            return null;
        const parsed = JSON.parse(raw);
        return (parsed && parsed.attMap && typeof parsed.attMap === 'object') ? parsed : null;
    } catch (_) {
        return null;
    }
}

function attWriteDraft() {
    if (!regState || !regState.day || !regState.mt)
        return;
    try {
        const now = Date.now();
        localStorage.setItem(attDraftKey(regState.day, regState.mt, regState.month, regState.year), JSON.stringify({
            savedAt: now,
            day: regState.day,
            mt: regState.mt,
            month: regState.month,
            year: regState.year,
            attMap: regState.attMap
        }));
        regState.draftSavedAt = now;
    } catch (_) {
        /* localStorage unavailable */
    }
}

function attClearDraft(day, mt, month, year) {
    try {
        localStorage.removeItem(attDraftKey(day, mt, month, year));
    } catch (_) {
    }
}

function fmtClockTime(ts) {
    const d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function mapsDiffer(a, b) {
    const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    for (const k of keys) {
        if ((a[k] || '') !== (b[k] || ''))
            return true;
    }
    return false;
}

function getAttPeriod() {
    const now = new Date();
    const mEl = document.getElementById('attMonthSel');
    const yEl = document.getElementById('attYearSel');
    const month = mEl && mEl.value ? parseInt(mEl.value, 10) : (now.getMonth() + 1);
    const year = yEl && yEl.value ? parseInt(yEl.value, 10) : now.getFullYear();
    return { month, year };
}

async function initMassAttendance() {
    const masses = await getMasses(), now = new Date();
    const days = massDays(masses);
    if (!attDay || !days.includes(attDay)) {
        const todayName = DAYS[now.getDay()];
        attDay = days.includes(todayName) ? todayName : (days[0] || '');
    }
    let dH = '';
    days.forEach(d => dH += '<button class="selector-pill ' + (d === attDay ? 'active' : '') + '" onclick="pickAttDay(\'' + d + '\')">' + d.substring(0, 3) + '</button>');
    document.getElementById('attDayPills').innerHTML = dH;
    const times = (attDay && masses[attDay]) || [];
    if (!attTime || !times.includes(attTime))
        attTime = times[0] || '';
    renderAttTimePills(masses);
    const mSel = document.getElementById('attMonthSel');
    const ySel = document.getElementById('attYearSel');
    if (mSel && !mSel.options.length)
        populateMonthSel('attMonthSel', now.getMonth() + 1);
    if (ySel && !ySel.options.length)
        populateYearSel('attYearSel', now.getFullYear());
    hideAttUndoBar();
    if (attDay && attTime)
        await loadMassAttendance();
}

async function renderAttTimePills(masses) {
    if (!masses)
        masses = await getMasses();
    const times = (attDay && masses[attDay]) || [];
    let h = '';
    times.forEach(t => h += '<button class="selector-pill ' + (t === attTime ? 'active' : '') + '" onclick="pickAttTime(\'' + t + '\')">' + t + '</button>');
    document.getElementById('attTimePills').innerHTML = h || '<span class="text-muted text-sm">Select a day first</span>';
}

async function pickAttDay(d) {
    attDay = d;
    const masses = await getMasses();
    const times = masses[attDay] || [];
    attTime = times[0] || '';
    document.querySelectorAll('#attDayPills .selector-pill').forEach(p => p.classList.toggle('active', p.textContent === d.substring(0, 3)));
    await renderAttTimePills(masses);
    if (attTime)
        await loadMassAttendance();
    else
        document.getElementById('massAttContent').innerHTML = '';
}

async function pickAttTime(t) {
    attTime = t;
    document.querySelectorAll('#attTimePills .selector-pill').forEach(p => p.classList.toggle('active', p.textContent === t));
    await loadMassAttendance();
}

async function onAttPeriodChange() {
    if (attDay && attTime)
        await loadMassAttendance();
}

async function stepAttMonth(delta) {
    const { month, year } = getAttPeriod();
    const d = new Date(year, month - 1 + delta, 1);
    const mSel = document.getElementById('attMonthSel');
    const ySel = document.getElementById('attYearSel');
    if (mSel) mSel.value = String(d.getMonth() + 1);
    if (ySel) ySel.value = String(d.getFullYear());
    await onAttPeriodChange();
}

async function loadMassAttendance() {
    if (!attDay || !attTime) {
        toast('Select day and mass time', 'warning');
        return;
    }
    const { month, year } = getAttPeriod();
    const dates = getDatesForDay(attDay, month, year);
    if (!dates.length) {
        toast('No dates found', 'info');
        return;
    }
    const assignments = await dbGetAll('assignments');
    const allChildren = await dbGetAll('children');
    const cids = assignments.filter(a => a.day === attDay && a.mt === attTime).map(a => a.cid);
    const children = allChildren.filter(c => cids.includes(c.id)).sort((a, b) => (getAge(b.dob) || 0) - (getAge(a.dob) || 0));
    if (!children.length) {
        regState = {};
        attUndoStack = [];
        hideAttUndoBar();
        unsavedChanges = false;
        document.getElementById('massAttContent').innerHTML = '<div class="empty-state"><div class="empty-icon">📋</div><div>No children assigned.<br>Go to ⛪ Assign first.</div></div>';
        return;
    }
    const att = await dbGetAll('attendance'), dbMap = {};
    children.forEach(c => {
        dates.forEach(d => {
            const ds = fmtDateISO(d), key = c.id + '_' + ds;
            // Priority 1: exact match on date + child + this mass time
            let ex = att.find(a => a.type === 'mass' && a.cid === c.id && a.date === ds && a.mt === attTime);
            // Priority 2: a leave record on this date for this child (any mass time, from leave management)
            if (!ex)
                ex = att.find(a => a.type === 'mass' && a.cid === c.id && a.date === ds && a.status === 'leave');
            dbMap[key] = ex ? ex.status : '';
        });
    });

    const attMap = { ...dbMap };
    let restoredDraftAt = null;
    const draft = attReadDraft(attDay, attTime, month, year);
    if (draft && mapsDiffer(dbMap, draft.attMap)) {
        Object.keys(dbMap).forEach(k => {
            if (Object.prototype.hasOwnProperty.call(draft.attMap, k))
                attMap[k] = draft.attMap[k];
        });
        restoredDraftAt = draft.savedAt || Date.now();
    }

    regState = {
        day: attDay,
        mt: attTime,
        month,
        year,
        dates,
        children,
        attMap,
        savedMap: dbMap,
        draftSavedAt: restoredDraftAt,
        restoredDraft: !!restoredDraftAt
    };
    attUndoStack = [];
    hideAttUndoBar();
    unsavedChanges = mapsDiffer(dbMap, attMap);
    renderRegister();
}

function globalMassIndex(date, dayName) {
    const EPOCH = new Date('2024-01-01'), dayIdx = DAYS.indexOf(dayName), epochDay = EPOCH.getDay();
    let diff = dayIdx - epochDay;
    if (diff < 0)
        diff += 7;
    const firstOcc = new Date(EPOCH);
    firstOcc.setDate(EPOCH.getDate() + diff);
    const diffMs = date - firstOcc;
    if (diffMs < 0)
        return 0;
    return Math.round(diffMs / (7 * 24 * 60 * 60 * 1000));
}

function getDutyForCell(childIdx, totalChildren, dateObj, dayName) {
    const massOffset = globalMassIndex(dateObj, dayName), n = totalChildren || 1;
    const pos = ((childIdx - massOffset) % n + n) % n;
    return pos < 3 ? DUTIES[pos] : '';
}

function pushAttUndo(label) {
    if (!regState || !regState.attMap)
        return;
    attUndoStack.push({ label, prevMap: { ...regState.attMap } });
    if (attUndoStack.length > ATT_UNDO_MAX)
        attUndoStack.shift();
    showAttUndoBar(label);
}

function showAttUndoBar(msg) {
    const bar = document.getElementById('attUndoBar');
    const lbl = document.getElementById('attUndoMsg');
    if (!bar || !lbl)
        return;
    lbl.textContent = msg;
    bar.classList.add('show');
}

function hideAttUndoBar() {
    const bar = document.getElementById('attUndoBar');
    if (bar)
        bar.classList.remove('show');
}

function undoAttAction() {
    if (!attUndoStack.length || !regState || !regState.attMap)
        return;
    if (navigator.vibrate)
        navigator.vibrate(15);
    const last = attUndoStack.pop();
    regState.attMap = { ...last.prevMap };
    const dirty = mapsDiffer(regState.savedMap, regState.attMap);
    unsavedChanges = dirty;
    if (dirty) {
        attWriteDraft();
    } else {
        attClearDraft(regState.day, regState.mt, regState.month, regState.year);
        regState.draftSavedAt = null;
        regState.restoredDraft = false;
    }
    if (attUndoStack.length)
        showAttUndoBar(attUndoStack[attUndoStack.length - 1].label);
    else
        hideAttUndoBar();
    renderRegister();
    toast('Undid: ' + last.label, 'info');
}

function discardAttDraft() {
    if (!regState || !regState.day)
        return;
    attClearDraft(regState.day, regState.mt, regState.month, regState.year);
    regState.attMap = { ...regState.savedMap };
    regState.draftSavedAt = null;
    regState.restoredDraft = false;
    attUndoStack = [];
    hideAttUndoBar();
    unsavedChanges = false;
    renderRegister();
    toast('Draft discarded', 'info');
}

function renderDraftBannerHTML() {
    if (!regState.restoredDraft)
        return '';
    const when = regState.draftSavedAt ? ' (' + fmtClockTime(regState.draftSavedAt) + ')' : '';
    return '<div class="att-draft-banner" id="attDraftBanner"><span>Unsaved draft restored' + when + '</span><button type="button" class="att-draft-discard" onclick="discardAttDraft()">Discard</button></div>';
}

function renderDraftPillHTML() {
    const dirty = mapsDiffer(regState.savedMap, regState.attMap);
    if (dirty) {
        const t = regState.draftSavedAt ? ' · ' + fmtClockTime(regState.draftSavedAt) : '';
        return '<span class="att-draft-pill is-draft" id="attDraftPill">Draft' + t + '</span>';
    }
    return '<span class="att-draft-pill is-saved" id="attDraftPill">Saved</span>';
}

function syncDraftStatusUI() {
    const pill = document.getElementById('attDraftPill');
    if (pill) {
        const dirty = mapsDiffer(regState.savedMap, regState.attMap);
        pill.className = 'att-draft-pill ' + (dirty ? 'is-draft' : 'is-saved');
        pill.textContent = dirty ? ('Draft' + (regState.draftSavedAt ? ' · ' + fmtClockTime(regState.draftSavedAt) : '')) : 'Saved';
    }
    const banner = document.getElementById('attDraftBanner');
    if (banner && !regState.restoredDraft)
        banner.remove();
}

/* ── "One date" view: big Present / Absent / Leave buttons for ONE Mass day (works on the same data as the month table) ── */

let attViewMode = (function () {
    try { const v = localStorage.getItem('attViewMode'); if (v === 'table' || v === 'date') return v; } catch (e) { /* storage unavailable */ }
    return window.innerWidth < 700 ? 'date' : 'table';
})();

function attViewToggleHTML() {
    const on = attViewMode === 'date';
    return '<div class="segmented mb-12" role="radiogroup" aria-label="Register view">' +
        '<button type="button" role="radio" aria-checked="' + on + '" class="' + (on ? 'on' : '') + '" onclick="setAttView(\'date\')">One date</button>' +
        '<button type="button" role="radio" aria-checked="' + !on + '" class="' + (on ? '' : 'on') + '" onclick="setAttView(\'table\')">Whole month</button></div>';
}

function setAttView(mode) {
    attViewMode = mode;
    try { localStorage.setItem('attViewMode', mode); } catch (e) { /* storage unavailable */ }
    renderRegister();
}

/** The date being marked: the latest Mass date up to today, otherwise the first one of the month. */
function attFocusDateISO() {
    const dates = regState.dates || [];
    if (regState.focusDate && dates.some(d => fmtDateISO(d) === regState.focusDate))
        return regState.focusDate;
    const today = fmtDateISO(new Date());
    const past = dates.filter(d => fmtDateISO(d) <= today);
    const pick = past.length ? past[past.length - 1] : dates[0];
    regState.focusDate = fmtDateISO(pick);
    return regState.focusDate;
}

function setAttFocusDate(iso) {
    regState.focusDate = iso;
    renderRegister();
}

function attAfterChange() {
    regState.restoredDraft = false;
    unsavedChanges = mapsDiffer(regState.savedMap, regState.attMap);
    if (unsavedChanges)
        attWriteDraft();
    else
        attClearDraft(regState.day, regState.mt, regState.month, regState.year);
    renderRegister();
}

/** Tap a status; tapping the same status again clears it. */
function setAttStatus(key, status) {
    if (navigator.vibrate)
        navigator.vibrate(18);
    const cur = regState.attMap[key] || '', next = cur === status ? '' : status;
    const ch = (regState.children || []).find(c => c.id === key.split('_')[0]);
    pushAttUndo((ch ? ch.name : 'Server') + ' → ' + ({ present: 'Present', absent: 'Absent', leave: 'Leave', '': 'Cleared' })[next]);
    regState.attMap[key] = next;
    attAfterChange();
}

/** "All present" / "All absent" / "Clear" for the date on screen only. Leave records from Leave Management are never changed. */
function attMarkAllOnDate(status) {
    if (navigator.vibrate)
        navigator.vibrate(20);
    const iso = attFocusDateISO();
    const labelMap = { present: 'All Present (this date)', absent: 'All Absent (this date)', clear: 'Cleared (this date)' };
    pushAttUndo(labelMap[status] || 'Bulk mark');
    let skipped = 0;
    regState.children.forEach(c => {
        const key = c.id + '_' + iso;
        if (regState.attMap[key] === 'leave') { skipped++; return; }
        regState.attMap[key] = (status === 'clear') ? '' : status;
    });
    attAfterChange();
    const msg = status === 'present' ? 'All marked Present' : status === 'absent' ? 'All marked Absent' : 'Cleared this date';
    toast(msg + (skipped ? ' — ' + skipped + ' on leave kept' : ''), status === 'present' ? 'success' : status === 'absent' ? 'warning' : 'info');
}

function shareDateAbsenteesWA() {
    if (!regState || !regState.children) return;
    const iso = attFocusDateISO();
    const rows = [];
    regState.children.forEach(c => {
        const st = regState.attMap[c.id + '_' + iso] || '';
        if (st === 'absent' || st === 'leave') {
            rows.push({ cid: c.id, date: iso, mt: regState.mt, status: st });
        }
    });
    const lbl = (typeof niceDate === 'function' ? niceDate(iso) : iso) + ' · ' + regState.mt;
    if (typeof showAbsenceModal === 'function') {
        showAbsenceModal(regState.children, rows, lbl);
    }
}

function renderDateView() {
    const { day, mt, month, year, dates, children, attMap } = regState;
    const iso = attFocusDateISO(), focus = dates.find(d => fmtDateISO(d) === iso) || dates[0];
    const dutyName = { P: 'Prayer', L: 'Lekhanam', D: 'Dhoopam' };
    let h = '<div class="card-solid" style="padding:14px"><div class="flex-between mb-10"><div class="card-title" style="margin:0;font-size:var(--fs-3)">' + esc(day) + ' ' + esc(mt) + ' — ' + MONTHS[month - 1] + ' ' + year + '</div>' + renderDraftPillHTML() + '</div>';
    h += renderDraftBannerHTML() + attViewToggleHTML();
    h += '<div class="att-date-chips" role="radiogroup" aria-label="Mass date">' + dates.map(d => {
        const v = fmtDateISO(d);
        return '<button type="button" role="radio" aria-checked="' + (v === iso) + '" class="selector-pill ' + (v === iso ? 'active' : '') + '" onclick="setAttFocusDate(\'' + v + '\')">' + fmtShort(d) + '</button>';
    }).join('') + '</div>';
    let p = 0, a = 0, l = 0, n = 0;
    children.forEach(c => { const s = attMap[c.id + '_' + iso] || ''; if (s === 'present') p++; else if (s === 'absent') a++; else if (s === 'leave') l++; else n++; });
    h += '<div class="att-sum" aria-live="polite">' +
        '<span class="s-present" title="Present"><i class="att-dot-i"></i>P ' + p + '</span>' +
        '<span class="s-absent" title="Absent"><i class="att-dot-i"></i>A ' + a + '</span>' +
        '<span class="s-leave" title="Leave"><i class="att-dot-i"></i>L ' + l + '</span>' +
        '<span class="s-none" title="Unmarked"><i class="att-dot-i"></i>U ' + n + '</span></div>';
    h += '<div class="bulk-mark-bar">' +
        '<button type="button" class="bulk-mark-btn bulk-present" onclick="attMarkAllOnDate(\'present\')">All P</button>' +
        '<button type="button" class="bulk-mark-btn bulk-absent" onclick="attMarkAllOnDate(\'absent\')">All A</button>' +
        '<button type="button" class="bulk-mark-btn bulk-clear" onclick="attMarkAllOnDate(\'clear\')">Clear</button></div>';
    children.forEach((c, ci) => {
        const key = c.id + '_' + iso, st = attMap[key] || '', duty = getDutyForCell(ci, children.length, focus, day);
        const btn = (status, label, text) => '<button type="button" class="att-btn s-' + status + (st === status ? ' on' : '') + '" aria-pressed="' + (st === status) + '" aria-label="' + esc(c.name) + ': ' + label + '" onclick="setAttStatus(\'' + key + '\',\'' + status + '\')">' + text + '</button>';
        h += '<div class="att-card"><div class="att-card-name">' + esc(c.name) + (duty ? '<span class="duty-letter duty-' + duty + '" title="' + dutyName[duty] + '">' + duty + '</span>' : '') + '</div>' +
            '<div class="att-btns">' + btn('present', 'Present', 'P') + btn('absent', 'Absent', 'A') + btn('leave', 'Leave', 'L') + '</div></div>';
    });
    h += '<div class="data-grid-2 mt-12">' +
        '<button type="button" class="btn btn-primary" onclick="saveMassAtt()">Save Register</button>' +
        '<button type="button" class="btn btn-secondary" onclick="shareDateAbsenteesWA()"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-message"/></svg> Absentees</button>' +
        '</div></div>';
    document.getElementById('massAttContent').innerHTML = h;
}

/** Collapses ONLY Month & Year + Weekday; Select Mass (③) ALWAYS stays separate and visible below. */
function setAttSelectorCollapsed(collapsed) {
    const wrap = document.getElementById('attPeriodDayWrap');
    const bar = document.getElementById('attOpenSummaryBar');
    if (!wrap || !bar) return;
    if (collapsed && regState && regState.day) {
        wrap.style.display = 'none';
        bar.style.display = 'flex';
        bar.innerHTML = '<span>' + MONTHS[regState.month - 1] + ' ' + regState.year + ' · ' + esc(regState.day) + '</span>' +
            '<button type="button" class="btn btn-ghost btn-sm" onclick="setAttSelectorCollapsed(false)" style="min-height:28px;padding:2px 10px">Change</button>';
    } else {
        wrap.style.display = '';
        bar.style.display = 'none';
    }
}

function renderRegister() {
    setAttSelectorCollapsed(true);
    if (attViewMode === 'date') {
        renderDateView();
        return;
    }
    const { day, mt, month, year, dates, children, attMap } = regState;
    let h = '<div class="card-solid" style="padding:14px"><div class="flex-between mb-10"><div class="card-title" style="margin:0;font-size:var(--fs-3)">' + esc(day) + ' ' + esc(mt) + ' — ' + MONTHS[month - 1] + ' ' + year + '</div>' + renderDraftPillHTML() + '</div>';
    h += renderDraftBannerHTML() + attViewToggleHTML();
    let totP = 0, totA = 0, totL = 0, totN = 0;
    const perDateCounts = dates.map(d => {
        const ds = fmtDateISO(d);
        let p = 0, a = 0, l = 0;
        children.forEach(c => {
            const s = attMap[c.id + '_' + ds] || '';
            if (s === 'present') { p++; totP++; }
            else if (s === 'absent') { a++; totA++; }
            else if (s === 'leave') { l++; totL++; }
            else totN++;
        });
        return { p, a, l };
    });
    h += '<div class="att-sum" aria-live="polite">' +
        '<span class="s-present" title="Present"><i class="att-dot-i"></i>P ' + totP + '</span>' +
        '<span class="s-absent" title="Absent"><i class="att-dot-i"></i>A ' + totA + '</span>' +
        '<span class="s-leave" title="Leave"><i class="att-dot-i"></i>L ' + totL + '</span>' +
        '<span class="s-none" title="Unmarked"><i class="att-dot-i"></i>U ' + totN + '</span></div>';
    // Clean borderless bulk action strip
    h += '<div class="bulk-mark-bar">';
    h += '<button type="button" class="bulk-mark-btn bulk-present" onclick="bulkMarkMass(\'present\')">All P</button>';
    h += '<button type="button" class="bulk-mark-btn bulk-absent" onclick="bulkMarkMass(\'absent\')">All A</button>';
    h += '<button type="button" class="bulk-mark-btn bulk-clear" onclick="bulkMarkMass(\'clear\')">Clear</button>';
    h += '</div>';
    h += '<div class="register-wrap"><table class="register-table"><thead><tr><th class="name-col">Name</th>';
    dates.forEach(d => h += '<th>' + fmtShort(d) + '</th>');
    h += '</tr></thead><tbody>';
    children.forEach((c, ci) => {
        h += '<tr><td class="name-col">' + esc(c.name) + '</td>';
        dates.forEach(d => {
            const duty = getDutyForCell(ci, children.length, d, day);
            const ds = fmtDateISO(d), key = c.id + '_' + ds, st = attMap[key] || '';
            let tc = '', tt = '';
            if (st === 'present') {
                tc = 'present';
                tt = '✓';
            } else if (st === 'absent') {
                tc = 'absent';
                tt = '✗';
            } else if (st === 'leave') {
                tc = 'leave';
                tt = 'L';
            }
            if (!duty)
                h += '<td><div class="att-cell"><span class="duty-letter" style="color:var(--t3);font-size:var(--fs-2)">—</span><div class="att-toggle ' + tc + '" onclick="cycleAtt(\'' + key + '\',this)" data-key="' + key + '" data-duty="">' + tt + '</div></div></td>';
            else
                h += '<td><div class="att-cell"><span class="duty-letter duty-' + duty + '">' + duty + '</span><div class="att-toggle ' + tc + '" onclick="cycleAtt(\'' + key + '\',this)" data-key="' + key + '" data-duty="' + duty + '">' + tt + '</div></div></td>';
        });
        h += '</tr>';
    });
    h += '</tbody><tfoot><tr style="background:var(--surface-2);font-size:10.5px;font-weight:700"><td class="name-col" style="background:var(--surface-2);color:var(--t2)">Daily Count</td>';
    perDateCounts.forEach(c => {
        h += '<td style="text-align:center;padding:5px 2px;line-height:1.35"><span style="color:var(--present)">P:' + c.p + '</span><br><span style="color:var(--absent)">A:' + c.a + '</span>' + (c.l ? '<br><span style="color:var(--leave-fg)">L:' + c.l + '</span>' : '') + '</td>';
    });
    h += '</tr></tfoot></table></div><button type="button" class="btn btn-primary btn-block mt-12" onclick="saveMassAtt()">Save Register</button></div>';
    document.getElementById('massAttContent').innerHTML = h;
}

function bulkMarkMass(status) {
    if (navigator.vibrate)
        navigator.vibrate(20);
    const { dates, children } = regState;
    const undoLabels = { present: 'All Present', absent: 'All Absent', clear: 'Cleared All' };
    pushAttUndo(undoLabels[status] || 'Bulk mark');
    let skippedLeave = 0;
    children.forEach(c => {
        dates.forEach(d => {
            const key = c.id + '_' + fmtDateISO(d);
            // Slots with a leave record (from Leave Management) are never changed by bulk actions
            if (regState.attMap[key] === 'leave') {
                skippedLeave++;
                return;
            }
            regState.attMap[key] = (status === 'clear') ? '' : status;
        });
    });
    regState.restoredDraft = false;
    unsavedChanges = mapsDiffer(regState.savedMap, regState.attMap);
    if (unsavedChanges)
        attWriteDraft();
    else
        attClearDraft(regState.day, regState.mt, regState.month, regState.year);
    renderRegister();
    const labels = {
        present: 'All marked Present ✅', absent: 'All marked Absent ✗', clear: 'Attendance cleared ↺'
    };
    toast((labels[status] || 'Done') + (skippedLeave ? ' — ' + skippedLeave + ' leave slot' + (skippedLeave !== 1 ? 's' : '') + ' skipped' : ''), status === 'present' ? 'success' : status === 'absent' ? 'warning' : 'info');
}

function cycleAtt(key, el) {
    if (navigator.vibrate)
        navigator.vibrate(18);
    const cur = regState.attMap[key] || '';
    let next = '';
    if (cur === '')
        next = 'present';
    else if (cur === 'present')
        next = 'absent';
    else if (cur === 'absent')
        next = 'leave';
    else
        next = '';
    const cid = key.split('_')[0];
    const ch = (regState.children || []).find(c => c.id === cid);
    const labelMap = { present: 'Present', absent: 'Absent', leave: 'Leave', '': 'Cleared' };
    pushAttUndo((ch ? ch.name : 'Server') + ' → ' + labelMap[next]);
    regState.attMap[key] = next;
    regState.restoredDraft = false;
    el.className = 'att-toggle';
    el.textContent = '';
    if (next === 'present') {
        el.classList.add('present');
        el.textContent = '✓';
    } else if (next === 'absent') {
        el.classList.add('absent');
        el.textContent = '✗';
    } else if (next === 'leave') {
        el.classList.add('leave');
        el.textContent = 'L';
    }
    unsavedChanges = mapsDiffer(regState.savedMap, regState.attMap);
    if (unsavedChanges)
        attWriteDraft();
    else
        attClearDraft(regState.day, regState.mt, regState.month, regState.year);
    syncDraftStatusUI();
}

async function saveMassAtt() {
    if (!regState || !regState.day || !regState.mt)
        return;
    const { day, mt, month, year, dates, children, attMap } = regState;
    const dutyLookup = {};
    children.forEach((c, ci) => {
        dates.forEach(d => {
            dutyLookup[c.id + '_' + fmtDateISO(d)] = getDutyForCell(ci, children.length, d, day);
        });
    });
    const nw = [];
    for (const [key, status] of Object.entries(attMap)) {
        if (!status)
            continue;
        const parts = key.split('_');
        const cid = parts[0];
        const dateStr = parts.slice(1).join('_');
        const duty = dutyLookup[key] || '';
        nw.push({
            id: uuid(), type: 'mass', date: dateStr, year, month, cid, status, mt, day, duty
        });
    }
    await dbReplaceWhere('attendance', a => a.type === 'mass' && a.mt === mt && a.day === day && a.month === month && a.year === year, nw);
    await auditLog('MASS_ATT', 'Saved ' + day + ' ' + mt + ' ' + MONTHS[month - 1] + ' ' + year);
    attClearDraft(day, mt, month, year);
    regState.savedMap = { ...attMap };
    regState.draftSavedAt = null;
    regState.restoredDraft = false;
    attUndoStack = [];
    hideAttUndoBar();
    unsavedChanges = false;
    renderRegister();
    toast('Register saved!', 'success');
}

/** Home > "Take attendance": open the monthly register for one Mass of this month, ready to mark. */
async function takeAttendance(day, time) {
    const now = new Date();
    attDay = day;
    attTime = time;
    populateMonthSel('attMonthSel', now.getMonth() + 1);
    populateYearSel('attYearSel', now.getFullYear());
    navTo('attendance');
}
