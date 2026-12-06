/* ===== features/events.js ===== */
/**
 * EVENTS: the year plan and the attendance of meetings, trainings, retreats and feasts.
 *
 * - The list shows one week, month or year at a time (a week is Sunday to Saturday).
 * - An event has a name chosen by the coordinator; its attendance is saved under that name.
 * - Attendance is stored with type 'meeting' + eventId + eventTitle (so reports keep working);
 *   older meeting records without an event appear as a plain "Meeting" on their date.
 * Rules (ranges, repeating dates, grouping) are in domain/calendar.js.
 */

let eventsView = { mode: 'month', anchor: new Date(), selectedDate: '' };

function setEventsMode(mode) {
    eventsView.mode = mode;
    eventsView.selectedDate = '';
    renderEvents();
}

function stepEvents(direction) {
    eventsView.anchor = shiftAnchor(eventsView.mode, eventsView.anchor, direction);
    eventsView.selectedDate = '';
    renderEvents();
}

function eventsToday() {
    eventsView.anchor = new Date();
    eventsView.selectedDate = '';
    renderEvents();
}

function selectCalendarDate(iso) {
    eventsView.selectedDate = (eventsView.selectedDate === iso) ? '' : iso;
    renderEvents();
}

function renderEventsCalendarGrid(anchor, inRange, today) {
    const box = document.getElementById('eventsCalGrid');
    if (!box) return;
    if (eventsView.mode !== 'month') { box.innerHTML = ''; return; }
    const y = anchor.getFullYear(), m = anchor.getMonth();
    const firstDow = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const todayIso = isoDate(today);
    const byDate = {};
    inRange.forEach(g => { (byDate[g.event.date] = byDate[g.event.date] || []).push(g.event.type || 'meeting'); });

    let h = '<div class="ev-cal-dows">' + ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => '<span>' + d + '</span>').join('') + '</div><div class="ev-cal-grid">';
    for (let i = 0; i < firstDow; i++) h += '<div class="ev-cal-cell blank"></div>';
    for (let day = 1; day <= daysInMonth; day++) {
        const iso = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        const types = byDate[iso] || [];
        const cls = 'ev-cal-cell' + (iso === todayIso ? ' today' : '') + (iso === eventsView.selectedDate ? ' sel' : '');
        const dots = types.slice(0, 3).map(t => '<i class="ev-cal-dot ' + esc(t) + '"></i>').join('');
        h += '<button type="button" class="' + cls + '" onclick="selectCalendarDate(\'' + iso + '\')"><span>' + day + '</span><span class="ev-cal-dots">' + dots + '</span></button>';
    }
    h += '</div>';
    if (eventsView.selectedDate) {
        h += '<div class="ev-cal-filter-bar"><span>Filtered: ' + niceDate(eventsView.selectedDate) + '</span><button type="button" class="btn btn-ghost btn-sm" onclick="selectCalendarDate(\'\')" style="min-height:26px;padding:2px 8px;font-size:11.5px">Show all month</button></div>';
    }
    box.innerHTML = h;
}

/* ── List ──────────────────────────────────────────────────────────────── */

function attendanceChips(stats) {
    if (!stats.total) return '';
    const part = (n, label, cls) => n ? '<span class="chip ' + cls + '">' + n + ' ' + label + '</span>' : '';
    return '<div class="ev-stats">' + part(stats.present, 'present', 'chip-green') + part(stats.late, 'late', 'chip-amber') + part(stats.absent, 'absent', 'chip-red') + part(stats.leave, 'leave', 'chip-blue') +
        '<span class="ev-percent">' + stats.percent + '%</span></div>';
}

/** Dynamic urgency color tier: 0–5d = red (urgent), 6–14d = orange (~7d), 15–30d = blue (~30d). */
function eventUrgencyClass(days) {
    if (days < 0 || days > 30) return '';
    if (days <= 5) return 'urg-red';
    if (days <= 14) return 'urg-orange';
    return 'urg-blue';
}

function eventCardHTML(g, today) {
    const e = g.event, d = parseIsoDate(e.date), days = daysBetween(today, e.date);
    const urg = eventUrgencyClass(days);
    const whenTxt = days >= 0 && days <= 30 ? daysLabel(days) : (DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3));
    let statusBtn = '';
    if (e.type === 'holiday') {
        statusBtn = '<span class="ev-att-badge holiday" title="Holiday">Holiday</span>';
    } else if (g.stats && g.stats.total > 0) {
        statusBtn = '<button type="button" class="ev-att-badge done" title="Attendance marked" onclick="event.stopPropagation();openEventAttendance(\'' + e.id + '\')">✓ ' + g.stats.percent + '%</button>';
    } else {
        statusBtn = '<button type="button" class="ev-att-badge pending" title="Attendance pending — tap to mark" onclick="event.stopPropagation();openEventAttendance(\'' + e.id + '\')">Mark</button>';
    }
    return '<div class="ev-slim-box ev-' + esc(e.type || 'other') + (urg ? ' ' + urg : '') + '" ' + (e.legacy ? '' : 'onclick="openEventModal(\'' + e.id + '\')"') + '>' +
        '<div class="ev-slim-date"><b>' + d.getDate() + '</b><span>' + MONTHS[d.getMonth()].slice(0, 3) + '</span></div>' +
        '<div class="ev-slim-mid">' +
          '<div class="ev-slim-title">' + esc(e.title) + '</div>' +
          '<div class="ev-slim-meta"><span class="chip chip-gray" style="padding:1px 6px;font-size:10px">' + esc(eventTypeLabel(e.type)) + '</span><span class="urg-pill ' + urg + '">' + esc(whenTxt) + '</span>' + (e.time ? '<span>· ' + esc(e.time) + '</span>' : '') + '</div>' +
        '</div>' + statusBtn + '</div>';
}

/** "Today" / "In 3 days" within 30 days with dynamic urgency color; clean date ("12 Feb") when further out. */
function birthdayWhen(b, today) {
    const days = daysBetween(today, isoDate(b.date));
    if (days < 0) return '';
    const urg = eventUrgencyClass(days);
    const txt = days <= 30 ? daysLabel(days) : (b.date.getDate() + ' ' + MONTHS[b.date.getMonth()].slice(0, 3));
    return '<span class="urg-pill ' + urg + '">' + txt + '</span>';
}

async function renderEvents() {
    const today = new Date(), range = rangeBounds(eventsView.mode, eventsView.anchor);
    const events = await dbGetAll('events'), attendance = await dbGetAll('attendance'), children = (await dbGetAll('children')).map(normalizeChild);
    document.querySelectorAll('#eventsMode button').forEach(b => b.classList.toggle('on', b.dataset.mode === eventsView.mode));
    document.getElementById('eventsLabel').textContent = range.label;

    const inRange = buildGatherings(events, attendance).filter(g => g.event.date >= range.from && g.event.date <= range.to);
    renderEventsCalendarGrid(eventsView.anchor, inRange, today);
    const shown = eventsView.selectedDate ? inRange.filter(g => g.event.date === eventsView.selectedDate) : inRange;
    const evCnt = document.getElementById('eventsListCount');
    if (evCnt) evCnt.textContent = String(shown.length);
    document.getElementById('eventsList').innerHTML = shown.length
        ? shown.map(g => eventCardHTML(g, today)).join('')
        : '<div class="text-muted text-sm" style="text-align:center;padding:12px 4px">No events ' + (eventsView.selectedDate ? 'on ' + niceDate(eventsView.selectedDate) : 'in this ' + eventsView.mode) + '.</div>';

    const birthdays = birthdaysInRange(children, range.from, range.to);
    const bCnt = document.getElementById('eventsBdayCount');
    if (bCnt) bCnt.textContent = birthdays.length + ' ▾';
    document.getElementById('eventsBirthdays').innerHTML = birthdays.length
        ? birthdays.map(b => {
            const bDays = daysBetween(today, isoDate(b.date));
            const bUrg = eventUrgencyClass(bDays);
            return '<div class="ev-bday-box' + (bUrg ? ' ' + bUrg : '') + '"><div class="avatar" style="width:28px;height:28px;font-size:10.5px">' + esc(childInitials(b.child.name)) + '</div><div class="ev-slim-mid"><div class="ev-slim-title">' + esc(b.child.name) +
                '</div><div class="ev-slim-meta"><span>Turns ' + b.turning + ' · ' + shortDay(b.date) + '</span></div></div>' + birthdayWhen(b, today) +
                (b.child.phone1 ? '<button class="icon-btn" style="width:30px;height:30px" aria-label="Send birthday wish" onclick="sendMessage(\'' + b.child.id + '\',\'birthday\')"><svg class="ic" viewBox="0 0 24 24"><use href="#i-message"/></svg></button>' : '') + '</div>';
        }).join('')
        : '<div class="text-muted text-sm" style="text-align:center;padding:8px 0">No birthdays in this ' + eventsView.mode + '.</div>';
}

/* ── Add / edit an event ───────────────────────────────────────────────── */

function eventTypeOptions(selected) {
    return EVENT_TYPES.map(t => '<option value="' + t[0] + '"' + (selected === t[0] ? ' selected' : '') + '>' + t[1] + '</option>').join('');
}

async function openEventModal(id) {
    const event = id ? (await dbGetAll('events')).find(e => e.id === id) : null;
    const v = event || { date: isoDate(eventsView.anchor), title: '', type: 'meeting', time: '', notes: '' };
    const body = formGroup('ev_date', 'Date *', textInput('ev_date', v.date, 'type="date"')) +
        formGroup('ev_title', 'Event name *', textInput('ev_title', v.title, 'autocomplete="off" placeholder="e.g. Christmas rehearsal"')) +
        formGroup('ev_type', 'Type', '<select class="form-select" id="ev_type">' + eventTypeOptions(v.type) + '</select>') +
        formGroup('ev_time', 'Time', textInput('ev_time', v.time, 'placeholder="e.g. 5:00 pm"')) +
        formGroup('ev_notes', 'Notes', '<textarea class="form-textarea" id="ev_notes">' + esc(v.notes) + '</textarea>');
    const footer = (event ? '<button class="btn btn-secondary" style="color:var(--absent)" onclick="deleteEvent(\'' + id + '\')">Delete</button>' : '<button class="btn btn-secondary" onclick="closeModal()">Cancel</button>') +
        '<button class="btn btn-primary" onclick="saveEvent(' + (id ? '\'' + id + '\'' : '') + ')">Save</button>';
    openModal(event ? 'Edit event' : 'Add event', body + (event && event.seriesId ? '<button class="wz-lnk" style="color:var(--absent)" onclick="deleteEventSeries(\'' + event.seriesId + '\')">Delete every event in this repeating series</button>' : ''), footer);
}

async function saveEvent(id) {
    const existing = id ? (await dbGetAll('events')).find(e => e.id === id) : null;
    const record = Object.assign({}, existing || {}, normalizeEvent({
        id: id || uuid(), date: document.getElementById('ev_date').value, title: document.getElementById('ev_title').value,
        type: document.getElementById('ev_type').value, time: document.getElementById('ev_time').value, notes: document.getElementById('ev_notes').value
    }));
    if (!record.title) { toast('Please enter the event name', 'error'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date)) { toast('Please choose a date', 'error'); return; }
    await dbPut('events', record);
    await auditLog('EVENT', (id ? 'Updated ' : 'Added ') + 'event ' + record.title);
    toast('Event saved', 'success');
    closeModal();
    renderEvents();
}

async function deleteEvent(id) {
    const attendance = (await dbGetAll('attendance')).filter(a => a.eventId === id);
    if (!(await askConfirm('Delete this event?' + (attendance.length ? '\n\nIts ' + attendance.length + ' attendance records are deleted too.' : '')))) return;
    await dbReplaceAll({ events: (await dbGetAll('events')).filter(e => e.id !== id), attendance: (await dbGetAll('attendance')).filter(a => a.eventId !== id) });
    toast('Event deleted', 'info');
    closeModal();
    renderEvents();
}

async function deleteEventSeries(seriesId) {
    const events = await dbGetAll('events'), ids = events.filter(e => e.seriesId === seriesId).map(e => e.id);
    if (!(await askConfirm('Delete all ' + ids.length + ' events of this repeating series, with their attendance?'))) return;
    await dbReplaceAll({ events: events.filter(e => e.seriesId !== seriesId), attendance: (await dbGetAll('attendance')).filter(a => !ids.includes(a.eventId)) });
    toast(ids.length + ' events deleted', 'info');
    closeModal();
    renderEvents();
}

/* ── Repeating events ──────────────────────────────────────────────────── */

function weekdayOptions(selected) {
    return DAYS.map((d, i) => '<option value="' + i + '"' + (i === selected ? ' selected' : '') + '>' + d + '</option>').join('');
}

function openRepeatingEvent() {
    const start = new Date(), end = new Date(start.getFullYear(), 11, 31);
    const body = formGroup('rp_title', 'Event name *', textInput('rp_title', '', 'placeholder="e.g. Monthly meeting"')) +
        formGroup('rp_type', 'Type', '<select class="form-select" id="rp_type">' + eventTypeOptions('meeting') + '</select>') +
        formGroup('rp_time', 'Time', textInput('rp_time', '', 'placeholder="e.g. 5:00 pm"')) +
        formGroup('rp_kind', 'Repeats', '<select class="form-select" id="rp_kind" onchange="previewRepeating()"><option value="monthly">Every month</option><option value="weekly">Every week</option></select>') +
        '<div id="rp_nthRow">' + formGroup('rp_nth', 'Which one', '<select class="form-select" id="rp_nth" onchange="previewRepeating()">' + NTH_LABELS.map(n => '<option value="' + n[0] + '">The ' + n[1] + '</option>').join('') + '</select>') + '</div>' +
        formGroup('rp_weekday', 'On', '<select class="form-select" id="rp_weekday" onchange="previewRepeating()">' + weekdayOptions(6) + '</select>') +
        formGroup('rp_from', 'From', textInput('rp_from', isoDate(start), 'type="date" onchange="previewRepeating()"')) +
        formGroup('rp_until', 'Until', textInput('rp_until', isoDate(end), 'type="date" onchange="previewRepeating()"')) +
        '<div class="rp-preview" id="rp_preview"></div>';
    openModal('Repeating event', body, '<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="createRepeating()">Create</button>');
    previewRepeating();
}

function readRepeatingRule() {
    return {
        kind: document.getElementById('rp_kind').value, weekday: parseInt(document.getElementById('rp_weekday').value, 10), nth: parseInt(document.getElementById('rp_nth').value, 10),
        from: document.getElementById('rp_from').value, until: document.getElementById('rp_until').value
    };
}

function previewRepeating() {
    const rule = readRepeatingRule();
    document.getElementById('rp_nthRow').style.display = rule.kind === 'monthly' ? '' : 'none';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.from) || !/^\d{4}-\d{2}-\d{2}$/.test(rule.until)) { document.getElementById('rp_preview').textContent = ''; return; }
    const dates = generateRecurrence(rule);
    document.getElementById('rp_preview').innerHTML = dates.length
        ? '<b>' + dates.length + ' events</b>: ' + dates.slice(0, 4).map(d => shortDay(parseIsoDate(d))).join(', ') + (dates.length > 4 ? ' …' : '')
        : 'No dates in this period.';
}

async function createRepeating() {
    const title = document.getElementById('rp_title').value.trim(), dates = generateRecurrence(readRepeatingRule());
    if (!title) { toast('Please enter the event name', 'error'); return; }
    if (!dates.length) { toast('No dates in this period', 'error'); return; }
    const seriesId = uuid(), type = document.getElementById('rp_type').value, time = document.getElementById('rp_time').value;
    const existing = await dbGetAll('events');
    const added = dates.filter(d => !existing.some(e => e.date === d && e.title.toLowerCase() === title.toLowerCase()))
        .map(d => Object.assign(normalizeEvent({ id: uuid(), date: d, title: title, type: type, time: time, notes: '' }), { seriesId: seriesId }));
    await dbPut('events', added);
    await auditLog('EVENT', 'Added ' + added.length + ' repeating events: ' + title);
    toast(added.length + ' events added', 'success');
    closeModal();
    renderEvents();
}

/* ── Attendance ────────────────────────────────────────────────────────── */

const EVENT_STATUSES = [['present', 'Present'], ['absent', 'Absent'], ['late', 'Late'], ['leave', 'Leave']];
let eventAttendance = null;     /* { event, children, statuses: {childId: status}, search } */

/** Start attendance for an event that does not exist yet (typed name, saved under that name). */
function openQuickAttendance() {
    const body = formGroup('qa_title', 'Event name *', textInput('qa_title', '', 'autocomplete="off" placeholder="e.g. Altar servers retreat"')) +
        formGroup('qa_date', 'Date', textInput('qa_date', fmtDateISO(new Date()), 'type="date"')) +
        formGroup('qa_type', 'Type', '<select class="form-select" id="qa_type">' + eventTypeOptions('meeting') + '</select>') +
        formGroup('qa_time', 'Time', textInput('qa_time', '', 'placeholder="optional"'));
    openModal('New event attendance', body, '<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="startQuickAttendance()">Start</button>');
}

async function startQuickAttendance() {
    const title = document.getElementById('qa_title').value.trim(), date = document.getElementById('qa_date').value;
    if (!title) { toast('Please enter the event name', 'error'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Please choose a date', 'error'); return; }
    const event = normalizeEvent({ id: uuid(), date: date, title: title, type: document.getElementById('qa_type').value, time: document.getElementById('qa_time').value, notes: '' });
    await dbPut('events', event);
    await auditLog('EVENT', 'Added event ' + title);
    renderEvents();
    openEventAttendance(event.id);
}

async function openEventAttendance(eventId) {
    const events = await dbGetAll('events'), attendance = await dbGetAll('attendance');
    const gathering = buildGatherings(events, attendance).find(g => g.event.id === eventId);
    if (!gathering) return;
    const children = (await dbGetAll('children')).map(normalizeChild).filter(c => c.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
    const statuses = {};
    gathering.rows.forEach(r => { statuses[r.cid] = r.status; });
    eventAttendance = { event: gathering.event, children: children, statuses: statuses, search: '' };
    renderEventAttendance();
}

function eventAttendanceRowHTML(c) {
    const cur = eventAttendance.statuses[c.id] || '';
    const isLv = cur === 'leave';
    const alCls = isLv ? 's-leave on' : (cur === 'absent' ? 's-absent on' : 's-absent');
    const alTxt = isLv ? 'Lv' : 'A';
    return '<div class="ea-row ea-inline" data-cid="' + c.id + '">' +
        '<div class="ea-inline-who">' + esc(c.name) + '</div>' +
        '<div class="ea-toggles">' +
          '<button type="button" class="ea-tbtn s-present' + (cur === 'present' ? ' on' : '') + '" onclick="setEventStatus(\'' + c.id + '\',\'present\')" title="Present">P</button>' +
          '<button type="button" class="ea-tbtn s-late' + (cur === 'late' ? ' on' : '') + '" onclick="setEventStatus(\'' + c.id + '\',\'late\')" title="Late">Lt</button>' +
          '<button type="button" class="ea-tbtn ' + alCls + '" onclick="cycleEventAbsentLeave(\'' + c.id + '\')" title="Tap once: Absent · Tap again: Leave">' + alTxt + '</button>' +
        '</div></div>';
}

function eventAttendanceCounts() {
    const counts = { present: 0, absent: 0, late: 0, leave: 0 }, st = eventAttendance.statuses;
    Object.keys(st).forEach(id => { if (counts[st[id]] !== undefined) counts[st[id]]++; });
    return counts;
}

function updateEventAttendanceSummary() {
    const c = eventAttendanceCounts(), left = eventAttendance.children.length - (c.present + c.absent + c.late + c.leave);
    document.getElementById('eaSummary').textContent = c.present + ' present · ' + c.late + ' late · ' + c.absent + ' absent · ' + c.leave + ' leave' + (left ? ' · ' + left + ' not marked' : '');
}

function renderEventAttendance() {
    const e = eventAttendance.event, d = parseIsoDate(e.date);
    const body = '<div class="ea-head"><b>' + esc(e.title) + '</b><span>' + esc(DAYS[d.getDay()]) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + (e.time ? ' · ' + esc(e.time) : '') + '</span></div>' +
        '<div class="ea-bulk"><button class="btn btn-sm btn-secondary" onclick="setAllEventStatus(\'present\')">All present</button><button class="btn btn-sm btn-secondary" onclick="setAllEventStatus(\'absent\')">All absent</button></div>' +
        '<input class="form-input mb-8" type="search" placeholder="Search name…" oninput="eventAttendance.search=this.value;filterEventAttendance()">' +
        '<div class="ea-summary" id="eaSummary"></div><div id="eaList">' + eventAttendance.children.map(eventAttendanceRowHTML).join('') + '</div>';
    openModal('Attendance', eventAttendance.children.length ? body : '<div class="empty-state">Add children first.</div>',
        '<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveEventAttendance()">Save</button>');
    updateEventAttendanceSummary();
}

function filterEventAttendance() {
    const q = eventAttendance.search.toLowerCase().trim();
    document.querySelectorAll('#eaList .ea-row').forEach(row => {
        const c = eventAttendance.children.find(x => x.id === row.dataset.cid);
        row.style.display = !q || c.name.toLowerCase().includes(q) ? '' : 'none';
    });
}

function refreshEventAttendanceRow(childId) {
    const row = document.querySelector('#eaList .ea-row[data-cid="' + childId + '"]');
    const c = eventAttendance.children.find(x => x.id === childId);
    if (row && c) row.outerHTML = eventAttendanceRowHTML(c);
    updateEventAttendanceSummary();
}

function setEventStatus(childId, status) {
    if (eventAttendance.statuses[childId] === status) delete eventAttendance.statuses[childId];
    else eventAttendance.statuses[childId] = status;
    refreshEventAttendanceRow(childId);
}

/** Smart 2-state cycle: 1st tap = Absent (A), 2nd tap = Leave (Lv), 3rd tap = clear. */
function cycleEventAbsentLeave(childId) {
    const cur = eventAttendance.statuses[childId] || '';
    if (cur === 'absent') eventAttendance.statuses[childId] = 'leave';
    else if (cur === 'leave') delete eventAttendance.statuses[childId];
    else eventAttendance.statuses[childId] = 'absent';
    refreshEventAttendanceRow(childId);
}

function setAllEventStatus(status) {
    eventAttendance.children.forEach(c => { eventAttendance.statuses[c.id] = status; });
    document.getElementById('eaList').innerHTML = eventAttendance.children.map(eventAttendanceRowHTML).join('');
    filterEventAttendance();
    updateEventAttendanceSummary();
}

async function saveEventAttendance() {
    const e = eventAttendance.event, d = parseIsoDate(e.date);
    const rows = Object.keys(eventAttendance.statuses).map(cid => {
        const row = { id: uuid(), type: 'meeting', date: e.date, year: d.getFullYear(), month: d.getMonth() + 1, cid: cid, status: eventAttendance.statuses[cid], eventTitle: e.title };
        if (!e.legacy) row.eventId = e.id;
        return row;
    });
    const belongs = a => a.type === 'meeting' && (e.legacy ? (!a.eventId && a.date === e.date) : a.eventId === e.id);
    try {
        await dbReplaceWhere('attendance', belongs, rows);
        await auditLog('EVENT_ATT', 'Attendance saved for ' + e.title + ' (' + rows.length + ' children)');
        toast('Attendance saved for ' + e.title, 'success');
        const saved = eventAttendance;
        closeModal();
        renderEvents();
        if (typeof offerAttendanceShare === 'function') offerAttendanceShare('event', saved);
    } catch (err) {
        toast('Could not save: ' + err.message, 'error');
    }
}

