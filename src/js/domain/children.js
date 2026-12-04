/* ===== domain/children.js ===== */
/**
 * CHILD RECORD RULES (no screen code)
 * ---------------------------------------------------------------------------
 * Record shape (store "children"):
 *   id, name, dob (YYYY-MM-DD), class, school, unit, nearUnits [up to 3 names],
 *   phone1, phone2, fatherName, motherName,
 *   joinedUnder   which parish priest was in office when the child joined (gives seniority),
 *   joinedOn      date the child joined (YYYY-MM-DD, optional),
 *   level         'beginner' | 'experienced' | 'senior',
 *   heightCm      number or null  ->  uniform size (XS / S / M / L) from SIZE_BANDS,
 *   consent       { given: boolean, date: YYYY-MM-DD }   guardian's consent to keep the child's details,
 *   notes, status ('active' | 'inactive' | 'retired' (shown as Alumni) | 'archived').
 * Parents' occupations are no longer collected (data minimisation); old values are left untouched in the data.
 */

const LEVELS = [['beginner', 'Beginner'], ['experienced', 'Experienced'], ['senior', 'Senior']];

/** Uniform size by height: first band whose max is above the height. Editable later in Settings. */
const SIZE_BANDS_DEFAULT = [{ label: 'XS', below: 130 }, { label: 'S', below: 145 }, { label: 'M', below: 160 }, { label: 'L', below: 999 }];

function sizeFromHeight(cm, bands) {
    const h = parseFloat(cm);
    if (!isFinite(h) || h <= 0) return '';
    const list = bands || SIZE_BANDS_DEFAULT;
    for (const band of list) if (h < band.below) return band.label;
    return list[list.length - 1].label;
}

/** Bring any stored record (old or new) to the current shape. Idempotent. Unknown fields are kept. */
function normalizeChild(c) {
    const out = Object.assign({}, c);
    if (out.joinedFathersTime !== undefined) {
        if (!out.joinedUnder) out.joinedUnder = out.joinedFathersTime || '';
        delete out.joinedFathersTime;
    }
    if (!Array.isArray(out.nearUnits)) {
        out.nearUnits = [out.nearUnit1, out.nearUnit2, out.nearUnit3].filter(Boolean);
    }
    delete out.nearUnit1; delete out.nearUnit2; delete out.nearUnit3;
    out.nearUnits = out.nearUnits.map(x => String(x).trim()).filter(Boolean).slice(0, 3);
    if (!['beginner', 'experienced', 'senior'].includes(out.level)) out.level = 'experienced';
    out.heightCm = isFinite(parseFloat(out.heightCm)) && parseFloat(out.heightCm) > 0 ? parseFloat(out.heightCm) : null;
    out.consent = out.consent && typeof out.consent === 'object' ? { given: !!out.consent.given, date: out.consent.date || '' } : { given: false, date: '' };
    out.joinedUnder = out.joinedUnder || '';
    out.joinedOn = out.joinedOn || '';
    out.status = out.status || 'active';
    out.serverId = (out.serverId || '').toString().trim().toUpperCase();
    return out;
}


/** Gives every child missing one a short, easy-to-say Server ID (AB01, AB02 ...). Existing IDs are kept. */
async function assignServerIds() {
    const all = (await dbGetAll('children')).map(normalizeChild);
    let maxN = 0;
    all.forEach(c => { const m = c.serverId.match(/^AB(\d+)$/); if (m) maxN = Math.max(maxN, parseInt(m[1], 10)); });
    const missing = all.filter(c => !c.serverId).sort((a, b) => a.name.localeCompare(b.name));
    missing.forEach(c => { maxN++; c.serverId = 'AB' + String(maxN).padStart(2, '0'); });
    if (missing.length) await dbReplaceAll({ children: all });
    return missing.length;
}

function childInitials(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Whole days from day `a` to day `b` (both YYYY-MM-DD or Date), ignoring the time of day. */
function daysBetween(a, b) {
    const toUtc = d => { const x = typeof d === 'string' ? new Date(d + 'T00:00:00') : d; return Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()); };
    return Math.round((toUtc(b) - toUtc(a)) / 86400000);
}

/** Next birthday on or after `today`: { date: Date, days, turning } or null when the date of birth is unknown. */
function nextBirthday(dob, today) {
    if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
    const [y, m, d] = dob.split('-').map(Number);
    let year = today.getFullYear();
    const make = yr => new Date(yr, m - 1, d === 29 && m === 2 && !(new Date(yr, 1, 29).getMonth() === 1) ? 28 : d);
    let next = make(year);
    if (daysBetween(today, next) < 0) { year++; next = make(year); }
    return { date: next, days: daysBetween(today, next), turning: year - y };
}

/** Children with a birthday soonest first: [{ child, days, turning, date }] (active children only). */
function upcomingBirthdays(children, today, limit) {
    return children
        .filter(c => (c.status || 'active') === 'active')
        .map(c => { const b = nextBirthday(c.dob, today); return b ? { child: c, days: b.days, turning: b.turning, date: b.date } : null; })
        .filter(Boolean)
        .sort((a, b) => a.days - b.days || a.child.name.localeCompare(b.child.name))
        .slice(0, limit || 5);
}

/** Birthdays that fall between two days (YYYY-MM-DD, inclusive): [{ child, date, turning }] in date order. Active children only. */
function birthdaysInRange(children, from, to) {
    const start = new Date(from + 'T00:00:00'), end = new Date(to + 'T00:00:00'), out = [];
    children.filter(c => (c.status || 'active') === 'active' && /^\d{4}-\d{2}-\d{2}$/.test(c.dob || '')).forEach(c => {
        const [y, m, d] = c.dob.split('-').map(Number);
        for (let year = start.getFullYear(); year <= end.getFullYear(); year++) {
            const date = new Date(year, m - 1, d === 29 && m === 2 && new Date(year, 1, 29).getMonth() !== 1 ? 28 : d);
            if (date >= start && date <= end && year > y) out.push({ child: c, date: date, turning: year - y });
        }
    });
    return out.sort((a, b) => a.date - b.date || a.child.name.localeCompare(b.child.name));
}

