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

let eventsView = { mode: 'month', anchor: new Date() };

function setEventsMode(mode) {
    eventsView.mode = mode;
    renderEvents();
}

function stepEvents(direction) {
    eventsView.anchor = shiftAnchor(eventsView.mode, eventsView.anchor, direction);
    renderEvents();
}

function eventsToday() {
    eventsView.anchor = new Date();
    renderEvents();
}

/* ── List ──────────────────────────────────────────────────────────────── */

function attendanceChips(stats) {
    if (!stats.total) return '';
    const part = (n, label, cls) => n ? '<span class="chip ' + cls + '">' + n + ' ' + label + '</span>' : '';
    return '<div class="ev-stats">' + part(stats.present, 'present', 'chip-green') + part(stats.late, 'late', 'chip-amber') + part(stats.absent, 'absent', 'chip-red') + part(stats.leave, 'leave', 'chip-blue') +
        '<span class="ev-percent">' + stats.percent + '%</span></div>';
}

function eventCardHTML(g, today) {
    const e = g.event, d = parseIsoDate(e.date), days = daysBetween(today, e.date);
    const when = days >= 0 ? '<span class="cal-when ' + (days <= 7 ? 'soon' : '') + '">' + daysLabel(days) + '</span>' : '';
    const action = e.type === 'holiday' ? '' :
        '<button class="btn btn-sm ' + (g.stats.total ? 'btn-secondary' : 'btn-primary') + '" onclick="event.stopPropagation();openEventAttendance(\'' + e.id + '\')">' + (g.stats.total ? 'Edit attendance' : 'Take attendance') + '</button>';
    return '<div class="ev-card ev-' + esc(e.type || 'other') + '" ' + (e.legacy ? '' : 'onclick="openEventModal(\'' + e.id + '\')"') + '>' +
        '<div class="date-badge"><b>' + d.getDate() + '</b><span>' + MONTHS[d.getMonth()].substring(0, 3) + '</span></div>' +
        '<div class="ev-main"><div class="ev-title">' + esc(e.title) + '</div>' +
        '<div class="ev-sub"><span class="chip chip-gray">' + esc(eventTypeLabel(e.type)) + '</span> ' + esc(DAYS[d.getDay()].substring(0, 3)) + (e.time ? ' · ' + esc(e.time) : '') + '</div>' +
        attendanceChips(g.stats) + (action ? '<div class="ev-actions">' + action + '</div>' : '') + '</div>' + when + '</div>';
}

/** "Today" / "In 3 days" for a birthday that has not passed yet. */
function birthdayWhen(b, today) {
    const days = daysBetween(today, isoDate(b.date));
    return days >= 0 ? '<span class="cal-when ' + (days <= 7 ? 'soon' : '') + '">' + daysLabel(days) + '</span>' : '';
}

async function renderEvents() {
    const today = new Date(), range = rangeBounds(eventsView.mode, eventsView.anchor);
    const events = await dbGetAll('events'), attendance = await dbGetAll('attendance'), children = (await dbGetAll('children')).map(normalizeChild);
    document.querySelectorAll('#eventsMode button').forEach(b => b.classList.toggle('on', b.dataset.mode === eventsView.mode));
    document.getElementById('eventsLabel').textContent = range.label;

    const inRange = buildGatherings(events, attendance).filter(g => g.event.date >= range.from && g.event.date <= range.to);
    document.getElementById('eventsList').innerHTML = inRange.length
        ? inRange.map(g => eventCardHTML(g, today)).join('')
        : '<div class="card"><div class="empty-state"><div class="empty-icon"><svg class="ic" viewBox="0 0 24 24"><use href="#i-calendar"/></svg></div><div>No events in this ' + eventsView.mode + '</div>' +
          '<div class="text-muted text-sm mt-8">Add an event, set up a repeating one, or import your year plan.</div></div></div>';

    const birthdays = birthdaysInRange(children, range.from, range.to);
    document.getElementById('eventsBirthdays').innerHTML = birthdays.length
        ? birthdays.map(b => '<div class="cal-row"><div class="avatar">' + esc(childInitials(b.child.name)) + '</div><div class="cal-main"><div class="cal-title">' + esc(b.child.name) +
            '</div><div class="cal-sub">Turns ' + b.turning + ' · ' + shortDay(b.date) + '</div></div>' + birthdayWhen(b, today) +
            (b.child.phone1 ? '<button class="icon-btn" aria-label="Send birthday wish" onclick="sendMessage(\'' + b.child.id + '\',\'birthday\')"><svg class="ic" viewBox="0 0 24 24"><use href="#i-message"/></svg></button>' : '') + '</div>').join('')
        : '<div class="text-muted text-sm">No birthdays in this ' + eventsView.mode + '.</div>';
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
    const current = eventAttendance.statuses[c.id] || '';
    return '<div class="ea-row" data-cid="' + c.id + '"><div class="ea-who"><div class="avatar">' + esc(childInitials(c.name)) + '</div><div class="ea-name">' + esc(c.name) + '</div></div>' +
        '<div class="seg4">' + EVENT_STATUSES.map(s => '<button type="button" class="s-' + s[0] + (current === s[0] ? ' on' : '') + '" onclick="setEventStatus(\'' + c.id + '\',\'' + s[0] + '\')">' + s[1] + '</button>').join('') + '</div></div>';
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

function setEventStatus(childId, status) {
    const same = eventAttendance.statuses[childId] === status;
    if (same) delete eventAttendance.statuses[childId]; else eventAttendance.statuses[childId] = status;
    document.querySelectorAll('#eaList .ea-row[data-cid="' + childId + '"] .seg4 button').forEach(b => b.classList.toggle('on', !same && b.classList.contains('s-' + status)));
    updateEventAttendanceSummary();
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

