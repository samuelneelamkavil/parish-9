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
    out.fatherJob = out.fatherJob || '';
    out.motherJob = out.motherJob || '';
    out.custom = (out.custom && typeof out.custom === 'object' && !Array.isArray(out.custom)) ? Object.assign({}, out.custom) : {};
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

/** Academic year identifier (rolls over on June 1 each year: Jun 2026–May 2027 => 2026). */
function currentAcademicYear(date) {
    const d = date || new Date();
    return d.getMonth() >= 5 ? d.getFullYear() : (d.getFullYear() - 1);
}

/** Safely increments a numeric school class (1..11 -> +1, 12 -> 12+); preserves prefix/suffix like "Class 8" or "8th". */
function promoteClassValue(klass) {
    const raw = String(klass || '').trim();
    if (!raw || /\+$/.test(raw)) return raw;
    const m = raw.match(/^(.*?)(\d{1,2})(st|nd|rd|th)?$/i);
    if (!m) return raw;
    const prefix = m[1] || '', n = parseInt(m[2], 10), hadOrd = !!m[3];
    if (n < 1 || n > 12) return raw;
    if (n === 12) return prefix + '12+';
    const next = n + 1;
    const ord = hadOrd ? (next === 1 ? 'st' : next === 2 ? 'nd' : next === 3 ? 'rd' : 'th') : '';
    return prefix + next + ord;
}

/**
 * Automatic Academic Year Class Promotion (Option A — June 1st).
 * - First run baselines the current academic year without altering existing classes.
 * - On/after June 1 of each new academic year, creates a safety snapshot and promotes active servers once.
 */
async function checkAcademicYearPromotion(now) {
    const acadYear = currentAcademicYear(now || new Date());
    const lastYear = await getSetting('lastAcademicPromotionYear', null);
    if (lastYear === null || lastYear === undefined) {
        await setSetting('lastAcademicPromotionYear', acadYear);
        return { promoted: 0, initialized: true, acadYear };
    }
    if (acadYear <= parseInt(lastYear, 10)) {
        return { promoted: 0, initialized: false, acadYear };
    }
    const all = (await dbGetAll('children')).map(normalizeChild);
    let promoted = 0;
    all.forEach(c => {
        if ((c.status || 'active') !== 'active') return;
        if (c.lastPromotedYear === acadYear) return;
        const nextCls = promoteClassValue(c.class);
        if (nextCls && nextCls !== c.class) {
            c.class = nextCls;
            c.lastPromotedYear = acadYear;
            promoted++;
        }
    });
    if (promoted > 0) {
        if (typeof makeSnapshot === 'function') await makeSnapshot('before-class-promotion');
        await dbReplaceAll({ children: all });
        await auditLog('PROMOTION', 'Auto-promoted ' + promoted + ' active server(s) for academic year ' + acadYear + '–' + String(acadYear + 1).slice(-2));
        toast('New academic year: promoted ' + promoted + ' server(s) (backup saved)', 'success');
    }
    await setSetting('lastAcademicPromotionYear', acadYear);
    return { promoted, initialized: false, acadYear };
}

async function refreshPromotionStatusUI() {
    const el = document.getElementById('promoStatus');
    if (!el) return;
    const ay = currentAcademicYear(new Date());
    const last = await getSetting('lastAcademicPromotionYear', ay);
    el.textContent = 'Auto-promotes active servers every June 1 (capped at 12+). Current cycle: ' + last + '–' + String(Number(last) + 1).slice(-2) + ' · Next auto-run: June ' + (Number(last) + 1) + '.';
}

async function openManualPromotePreview() {
    const all = (await dbGetAll('children')).map(normalizeChild);
    const changes = all
        .filter(c => (c.status || 'active') === 'active')
        .map(c => ({ c, next: promoteClassValue(c.class) }))
        .filter(x => x.next && x.next !== x.c.class);
    if (!changes.length) {
        toast('No active servers with numeric classes (1–12) to promote', 'info');
        return;
    }
    const listHtml = changes.slice(0, 12).map(x =>
        '<div class="ar-rule-row"><span class="ar-rule-txt"><b>' + esc(x.c.name) + '</b></span><span class="text-sm" style="color:var(--ink-p);font-weight:700">' + esc(x.c.class) + ' → ' + esc(x.next) + '</span></div>'
    ).join('') + (changes.length > 12 ? '<div class="text-sm text-muted mt-8">… and ' + (changes.length - 12) + ' more server(s)</div>' : '');
    openModal('Promote Classes (' + changes.length + ')',
        '<div class="text-sm text-muted mb-10">A safety backup will be saved automatically before promoting these active servers:</div>' +
        '<div class="ar-list" style="margin-top:0">' + listHtml + '</div>',
        '<button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>' +
        '<button type="button" class="btn btn-primary" onclick="confirmManualPromote()">Promote ' + changes.length + '</button>');
}

async function confirmManualPromote() {
    const all = (await dbGetAll('children')).map(normalizeChild);
    const ay = currentAcademicYear(new Date());
    let promoted = 0;
    all.forEach(c => {
        if ((c.status || 'active') !== 'active') return;
        const nextCls = promoteClassValue(c.class);
        if (nextCls && nextCls !== c.class) {
            c.class = nextCls;
            c.lastPromotedYear = ay;
            promoted++;
        }
    });
    if (!promoted) { closeModal(); return; }
    if (typeof makeSnapshot === 'function') await makeSnapshot('before-class-promotion');
    await dbReplaceAll({ children: all });
    await setSetting('lastAcademicPromotionYear', ay);
    await auditLog('PROMOTION', 'Manually promoted ' + promoted + ' active server(s)');
    closeModal();
    refreshPromotionStatusUI();
    if (typeof renderChildrenTable === 'function') renderChildrenTable();
    toast('Promoted ' + promoted + ' server(s) (backup saved)', 'success');
}

