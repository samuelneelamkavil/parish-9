/* ===== domain/calendar.js ===== */
/**
 * YEAR PLAN (events) RULES (no screen code)
 * Record (store "events"): id, date (YYYY-MM-DD), title, type, time (free text, optional), notes (optional).
 */

const EVENT_TYPES = [['feast', 'Feast'], ['meeting', 'Meeting'], ['training', 'Training'], ['retreat', 'Retreat'], ['holiday', 'Holiday'], ['other', 'Other']];
/** Types that can have attendance taken. */
const ATTENDANCE_EVENT_TYPES = ['meeting', 'training', 'retreat'];

function eventTypeLabel(type) {
    const found = EVENT_TYPES.find(t => t[0] === type);
    return found ? found[1] : 'Other';
}

function normalizeEvent(e) {
    return { id: e.id, date: e.date, title: String(e.title || '').trim(), type: EVENT_TYPES.some(t => t[0] === e.type) ? e.type : 'other', time: String(e.time || '').trim(), notes: String(e.notes || '').trim() };
}

/** Events on or after `today`, soonest first: [{ event, days }]. */
function upcomingEvents(events, today, limit) {
    return events
        .filter(e => e.date && /^\d{4}-\d{2}-\d{2}$/.test(e.date))
        .map(e => ({ event: e, days: daysBetween(today, e.date) }))
        .filter(x => x.days >= 0)
        .sort((a, b) => a.days - b.days || a.event.title.localeCompare(b.event.title))
        .slice(0, limit || 10);
}

/** "Today", "Tomorrow", "In 5 days". */
function daysLabel(days) {
    return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + days + ' days';
}

/** The small "Next up" lines of the Home screen: birthdays today / the next one, and the next year-plan event. */
function nextUpItems(events, children, today) {
    const items = [];
    const birthdays = upcomingBirthdays(children, today, 3);
    const todays = birthdays.filter(b => b.days === 0);
    if (todays.length) todays.forEach(b => items.push({ kind: 'birthday', days: 0, child: b.child, turning: b.turning }));
    else if (birthdays.length) items.push({ kind: 'birthday', days: birthdays[0].days, child: birthdays[0].child, turning: birthdays[0].turning });
    const ev = upcomingEvents(events, today, 1)[0];
    if (ev) items.push({ kind: 'event', days: ev.days, event: ev.event });
    return items;
}

/* ── Time ranges (Events screen, reports) ─────────────────────────────── */

function isoDate(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function parseIsoDate(text) {
    const [y, m, d] = text.split('-').map(Number);
    return new Date(y, m - 1, d);
}

function shortDay(date) {
    return DAYS[date.getDay()].substring(0, 3) + ' ' + date.getDate() + ' ' + MONTHS[date.getMonth()].substring(0, 3);
}

/**
 * The days a screen should cover, for mode 'day' | 'week' | 'month' | 'year' around `anchor`.
 * A week always runs Sunday to Saturday. Returns { from, to (YYYY-MM-DD, inclusive), label }.
 */
function rangeBounds(mode, anchor) {
    const y = anchor.getFullYear(), m = anchor.getMonth(), d = anchor.getDate();
    if (mode === 'day') {
        return { from: isoDate(anchor), to: isoDate(anchor), label: DAYS[anchor.getDay()] + ' ' + d + ' ' + MONTHS[m] + ' ' + y };
    }
    if (mode === 'week') {
        const start = new Date(y, m, d - anchor.getDay()), end = new Date(y, m, d - anchor.getDay() + 6);
        const label = shortDay(start) + (start.getFullYear() !== end.getFullYear() ? ' ' + start.getFullYear() : '') + ' – ' + shortDay(end) + ' ' + end.getFullYear();
        return { from: isoDate(start), to: isoDate(end), label: label };
    }
    if (mode === 'year') {
        return { from: y + '-01-01', to: y + '-12-31', label: String(y) };
    }
    return { from: isoDate(new Date(y, m, 1)), to: isoDate(new Date(y, m + 1, 0)), label: MONTHS[m] + ' ' + y };
}

/** Move the anchor one step back (-1) or forward (+1) in the given mode. */
function shiftAnchor(mode, anchor, direction) {
    const y = anchor.getFullYear(), m = anchor.getMonth(), d = anchor.getDate();
    if (mode === 'day') return new Date(y, m, d + direction);
    if (mode === 'week') return new Date(y, m, d + 7 * direction);
    if (mode === 'year') return new Date(y + direction, m, 1);
    return new Date(y, m + direction, 1);
}

/* ── Repeating events ─────────────────────────────────────────────────── */

const NTH_LABELS = [[1, 'first'], [2, 'second'], [3, 'third'], [4, 'fourth'], [5, 'last']];

/**
 * Dates of a repeating event between `from` and `until` (inclusive, YYYY-MM-DD).
 *   kind 'weekly'  : every `weekday` (0 = Sunday)
 *   kind 'monthly' : the `nth` `weekday` of each month (nth 5 = the last one)
 * At most 400 dates are produced.
 */
function generateRecurrence(rule) {
    const from = parseIsoDate(rule.from), until = parseIsoDate(rule.until), out = [];
    if (until < from) return out;
    if (rule.kind === 'weekly') {
        const first = new Date(from.getFullYear(), from.getMonth(), from.getDate() + (rule.weekday - from.getDay() + 7) % 7);
        for (let d = first; d <= until && out.length < 400; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) out.push(isoDate(d));
        return out;
    }
    for (let month = new Date(from.getFullYear(), from.getMonth(), 1); month <= until && out.length < 400; month = new Date(month.getFullYear(), month.getMonth() + 1, 1)) {
        const y = month.getFullYear(), m = month.getMonth();
        const firstHit = 1 + (rule.weekday - new Date(y, m, 1).getDay() + 7) % 7;
        let day = rule.nth >= 5 ? firstHit + 7 * Math.floor((new Date(y, m + 1, 0).getDate() - firstHit) / 7) : firstHit + 7 * (rule.nth - 1);
        const date = new Date(y, m, day);
        if (date.getMonth() === m && date >= from && date <= until) out.push(isoDate(date));
    }
    return out;
}

/* ── Gatherings: events plus their attendance ──────────────────────────── */

/**
 * Attendance for meetings, trainings, retreats ... is stored with type 'meeting' (so reports keep working).
 * A record with an eventId belongs to that year-plan event; older records without one are grouped by date into a
 * plain "Meeting" so no history is lost.
 * Returns [{ event, rows, stats }] sorted by date.
 */
function buildGatherings(events, attendance) {
    const gatherings = events.map(e => ({ event: e, rows: attendance.filter(a => a.type === 'meeting' && a.eventId === e.id) }));
    const byDate = {};
    attendance.filter(a => a.type === 'meeting' && !a.eventId).forEach(a => { (byDate[a.date] = byDate[a.date] || []).push(a); });
    Object.keys(byDate).forEach(date => {
        gatherings.push({ event: { id: 'legacy:' + date, legacy: true, date: date, title: 'Meeting', type: 'meeting', time: '', notes: '' }, rows: byDate[date] });
    });
    gatherings.forEach(g => { g.stats = attendanceStats(g.rows); });
    return gatherings.sort((a, b) => a.event.date < b.event.date ? -1 : a.event.date > b.event.date ? 1 : a.event.title.localeCompare(b.event.title));
}

function attendanceStats(rows) {
    const s = { present: 0, absent: 0, late: 0, leave: 0, total: rows.length };
    rows.forEach(r => { if (s[r.status] !== undefined) s[r.status]++; });
    s.percent = s.total ? Math.round((s.present + s.late) / s.total * 100) : null;
    return s;
}

