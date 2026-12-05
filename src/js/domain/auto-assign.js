/* ===== domain/auto-assign.js ===== */
/**
 * SMART AUTO-ASSIGN & ROTATION ENGINE (Pure Domain Module — Zero DOM Coupling)
 *
 * Rules stored in settings under 'assignRules':
 *   - defaultCapacity: minimum servers required per Mass (3; having more is allowed)
 *   - massCapacities:  { "Sunday|10:00 am": 5, "Monday|05:30 am": 4 }
 *   - classQuotas:     { "10": { max: 3, minMorning: 1, minNight: 1 }, ... } (also accepts legacy number)
 *   - mandatoryRules:  [{ day, mt, cid }]
 *   - defaultQuota:    default max Masses/week for classes without a custom rule (3)
 *   - rotationMode:    'weekly' | 'monthly'
 *
 * Time Buckets (auto-detected from Mass clock time):
 *   - 'morning': before 12:00 PM (AM Masses, e.g. 5:30 am, 7:30 am, 10:00 am)
 *   - 'night':   4:00 PM or later (Evening/Night Masses, e.g. 5:00 pm, 7:00 pm)
 */

const DEFAULT_ASSIGN_RULES = {
    defaultCapacity: 3,
    massCapacities: {},
    classQuotas: {},
    mandatoryRules: [],
    defaultQuota: 3,
    rotationMode: 'weekly'
};

function normalizeClassRule(raw, defaultMax) {
    const defM = Math.max(1, Math.min(14, parseInt(defaultMax, 10) || 3));
    if (typeof raw === 'number' || typeof raw === 'string') {
        const m = parseInt(raw, 10);
        return { max: isFinite(m) ? Math.max(0, Math.min(14, m)) : defM, minMorning: 0, minNight: 0 };
    }
    if (raw && typeof raw === 'object') {
        const m = parseInt(raw.max, 10);
        const am = parseInt(raw.minMorning, 10);
        const pm = parseInt(raw.minNight, 10);
        return {
            max: isFinite(m) ? Math.max(0, Math.min(14, m)) : defM,
            minMorning: isFinite(am) ? Math.max(0, Math.min(7, am)) : 0,
            minNight: isFinite(pm) ? Math.max(0, Math.min(7, pm)) : 0
        };
    }
    return { max: defM, minMorning: 0, minNight: 0 };
}

function normalizeAssignRules(raw) {
    const r = Object.assign({}, DEFAULT_ASSIGN_RULES, raw || {});
    r.defaultCapacity = Math.max(1, Math.min(12, parseInt(r.defaultCapacity, 10) || 3));
    r.defaultQuota = Math.max(1, Math.min(14, parseInt(r.defaultQuota, 10) || 3));
    r.rotationMode = r.rotationMode === 'monthly' ? 'monthly' : 'weekly';
    r.massCapacities = (r.massCapacities && typeof r.massCapacities === 'object') ? Object.assign({}, r.massCapacities) : {};
    const normCQ = {};
    if (r.classQuotas && typeof r.classQuotas === 'object') {
        Object.keys(r.classQuotas).forEach(k => {
            const ck = String(k || '').replace(/[^0-9a-z]/gi, '').trim();
            if (ck) normCQ[ck] = normalizeClassRule(r.classQuotas[k], r.defaultQuota);
        });
    }
    r.classQuotas = normCQ;
    r.mandatoryRules = Array.isArray(r.mandatoryRules)
        ? r.mandatoryRules.filter(x => x && x.day && x.mt && x.cid).map(x => ({ day: String(x.day), mt: String(x.mt), cid: String(x.cid) }))
        : [];
    return r;
}

function massSlotKey(day, mt) {
    return String(day || '') + '|' + String(mt || '').trim().toLowerCase();
}

function getMassCapacity(day, mt, rules) {
    const r = normalizeAssignRules(rules);
    const custom = parseInt(r.massCapacities[massSlotKey(day, mt)], 10);
    return (custom >= 1 && custom <= 12) ? custom : r.defaultCapacity;
}

function getClassRule(klass, rules) {
    const r = normalizeAssignRules(rules);
    const k = String(klass || '').replace(/[^0-9a-z]/gi, '').trim();
    if (k && r.classQuotas[k]) return r.classQuotas[k];
    return { max: r.defaultQuota, minMorning: 0, minNight: 0 };
}

function getClassWeeklyQuota(klass, rules) {
    return getClassRule(klass, rules).max;
}

/** Auto-detects 'morning' (<12:00 PM) vs 'night' (>=4:00 PM) from Mass time string. */
function getMassTimeBucket(mt) {
    const m = String(mt || '').trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
    if (!m) return 'morning';
    let h = parseInt(m[1], 10);
    const ap = m[3] || '';
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (h < 12) return 'morning';
    if (h >= 16) return 'night';
    return 'afternoon';
}

function nextDateISOForWeekday(dayName, fromDate) {
    const di = DAYS.indexOf(dayName);
    if (di < 0) return '';
    const d = fromDate ? new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate()) : new Date();
    d.setHours(0, 0, 0, 0);
    while (d.getDay() !== di) d.setDate(d.getDate() + 1);
    return fmtDateISO(d);
}

function isSeniorOrExperienced(child) {
    return child && (child.level === 'senior' || child.level === 'experienced');
}

function computeSmartAssignments(opts) {
    const rules = normalizeAssignRules(opts.rules);
    const mode = opts.mode === 'rotate' ? 'rotate' : 'fill';
    const active = (opts.children || []).filter(c => c.status === 'active');
    const masses = opts.masses || {};
    const existing = Array.isArray(opts.existing) ? opts.existing : [];
    const attendance = Array.isArray(opts.attendance) ? opts.attendance : [];
    const fromDate = opts.fromDate || new Date();

    const leaveSet = new Set();
    massDays(masses).forEach(day => {
        const ds = nextDateISOForWeekday(day, fromDate);
        attendance.forEach(a => {
            if (a.type === 'mass' && a.status === 'leave' && a.date === ds) {
                leaveSet.add(a.cid + '|' + day + '|' + String(a.mt || '').trim().toLowerCase());
            }
        });
    });

    const prevSlotOwners = new Set();
    existing.forEach(a => prevSlotOwners.add(a.cid + '|' + massSlotKey(a.day, a.mt)));

    const result = mode === 'fill' ? existing.map(a => Object.assign({}, a)) : [];
    const dutyCounts = {}, morningCounts = {}, nightCounts = {};
    const dayBusy = new Set();
    active.forEach(c => { dutyCounts[c.id] = 0; morningCounts[c.id] = 0; nightCounts[c.id] = 0; });

    const trackAdd = (cid, day, mt) => {
        if (dutyCounts[cid] !== undefined) dutyCounts[cid]++;
        const b = getMassTimeBucket(mt);
        if (b === 'morning' && morningCounts[cid] !== undefined) morningCounts[cid]++;
        if (b === 'night' && nightCounts[cid] !== undefined) nightCounts[cid]++;
        dayBusy.add(cid + '|' + day);
    };
    result.forEach(a => trackAdd(a.cid, a.day, a.mt));

    let addedCount = 0, leaveExcluded = 0, seniorCovered = 0, totalSlots = 0, quotaCapped = 0, mandatoryApplied = 0;
    const warnings = [];

    /* Step 1: Apply Mandatory Child-to-Mass Rules FIRST (compulsory unless on Leave) */
    rules.mandatoryRules.forEach(mr => {
        const child = active.find(c => c.id === mr.cid);
        if (!child) return;
        const slotNorm = String(mr.mt || '').trim().toLowerCase();
        if (leaveSet.has(child.id + '|' + mr.day + '|' + slotNorm)) { leaveExcluded++; return; }
        if (result.some(a => a.day === mr.day && a.mt === mr.mt && a.cid === child.id)) { mandatoryApplied++; return; }
        result.push({ id: uuid(), day: mr.day, mt: mr.mt, cid: child.id, isHeadBoy: false });
        trackAdd(child.id, mr.day, mr.mt);
        addedCount++;
        mandatoryApplied++;
    });

    /* Step 2: Fill every Mass up to at least its MINIMUM server count, prioritizing Senior + AM/PM class timing goals */
    massDays(masses).forEach(day => {
        (masses[day] || []).forEach(mt => {
            totalSlots++;
            const cap = getMassCapacity(day, mt, rules);
            const bucket = getMassTimeBucket(mt);
            const slotNorm = String(mt || '').trim().toLowerCase();
            const current = result.filter(a => a.day === day && a.mt === mt);
            let hasSenior = current.some(a => isSeniorOrExperienced(active.find(x => x.id === a.cid)));

            while (current.length < cap) {
                const needSeniorNow = !hasSenior;
                const candidates = active.filter(c => {
                    if (current.some(a => a.cid === c.id)) return false;
                    if (dayBusy.has(c.id + '|' + day)) return false;
                    if (leaveSet.has(c.id + '|' + day + '|' + slotNorm)) { leaveExcluded++; return false; }
                    const cr = getClassRule(c.class, rules);
                    if ((dutyCounts[c.id] || 0) >= cr.max) { quotaCapped++; return false; }
                    return true;
                });
                if (!candidates.length) {
                    warnings.push(day.slice(0, 3) + ' ' + mt + ': only ' + current.length + '/' + cap + ' servers available');
                    break;
                }

                /* Soft-priority bucket score:
                   0 = child needs this time bucket (AM/PM) -> boost to front
                   1 = neutral (no unmet timing conflict)
                   2 = child still needs the OTHER time bucket -> save for that bucket
                   3 = child's remaining weekly quota is strictly needed for the OTHER bucket -> hold back */
                const needsBucket = c => {
                    const cr = getClassRule(c.class, rules);
                    const rem = cr.max - (dutyCounts[c.id] || 0);
                    const needAM = Math.max(0, cr.minMorning - (morningCounts[c.id] || 0));
                    const needPM = Math.max(0, cr.minNight - (nightCounts[c.id] || 0));
                    if (bucket === 'morning' && needAM > 0) return 0;
                    if (bucket === 'night' && needPM > 0) return 0;
                    if (bucket !== 'night' && needPM > 0) return rem <= needPM ? 3 : 2;
                    if (bucket !== 'morning' && needAM > 0) return rem <= needAM ? 3 : 2;
                    return 1;
                };

                candidates.sort((a, b) => {
                    if (needSeniorNow) {
                        const sa = isSeniorOrExperienced(a) ? 0 : 1, sb = isSeniorOrExperienced(b) ? 0 : 1;
                        if (sa !== sb) return sa - sb;
                    }
                    const ba = needsBucket(a), bb = needsBucket(b);
                    if (ba !== bb) return ba - bb;
                    if (mode === 'rotate') {
                        const ra = prevSlotOwners.has(a.id + '|' + massSlotKey(day, mt)) ? 1 : 0;
                        const rb = prevSlotOwners.has(b.id + '|' + massSlotKey(day, mt)) ? 1 : 0;
                        if (ra !== rb) return ra - rb;
                    }
                    const ca = dutyCounts[a.id] || 0, cb = dutyCounts[b.id] || 0;
                    if (ca !== cb) return ca - cb;
                    return a.name.localeCompare(b.name);
                });

                const pick = candidates[0];
                const rec = { id: uuid(), day: day, mt: mt, cid: pick.id, isHeadBoy: false };
                result.push(rec);
                current.push(rec);
                trackAdd(pick.id, day, mt);
                if (isSeniorOrExperienced(pick)) hasSenior = true;
                addedCount++;
            }

            if (hasSenior) seniorCovered++;
        });
    });

    /* Step 3: Soft validation report for any unmet Morning/Night class timing goals */
    let unmetTiming = 0;
    active.forEach(c => {
        const cr = getClassRule(c.class, rules);
        if ((cr.minMorning > 0 && (morningCounts[c.id] || 0) < cr.minMorning) ||
            (cr.minNight > 0 && (nightCounts[c.id] || 0) < cr.minNight)) {
            unmetTiming++;
        }
    });
    if (unmetTiming > 0) {
        warnings.push(unmetTiming + ' server(s) could not meet all Morning/Night class timing goals due to limited parish slots.');
    }

    return {
        assignments: result,
        addedCount,
        mandatoryApplied,
        seniorCovered,
        totalSlots,
        leaveExcluded,
        quotaCapped,
        unmetTiming,
        rotationMode: rules.rotationMode,
        warnings
    };
}
