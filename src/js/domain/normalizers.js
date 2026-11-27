/* ===== domain/normalizers.js ===== */
/**
 * Normalisers for dates and Mass times used by imports.
 */

/* ── Normalize date: accepts DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, D/M/YYYY etc ── */
function normalizeDate(raw) {
    if (!raw)
        return '';
    raw = raw.trim();
    // Already ISO YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw))
        return raw;
    // DD/MM/YYYY or DD-MM-YYYY or D/M/YYYY or D-M-YYYY
    const m = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    if (m)
        return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    // MM/DD/YYYY fallback
    const m2 = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m2)
        return m2[3] + '-' + m2[1].padStart(2, '0') + '-' + m2[2].padStart(2, '0');
    return raw;
}

/**
 * Mass time in the app's standard form "hh:mm am|pm".
 * "5.30 AM" -> "05:30 am",  "7 am" -> "07:00 am",  "7:30 a.m." -> "07:30 am".  Unrecognised text is returned lower-cased.
 */
function normalizeMassTime(raw) {
    if (!raw)
        return '';
    const text = String(raw).trim().toLowerCase().replace(/\b([ap])\.?m\.?/g, '$1m').replace(/(\d)\.(\d{2})/g, '$1:$2').replace(/\s+/g, ' ');
    const m = text.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/);
    if (!m)
        return text;
    return String(parseInt(m[1], 10)).padStart(2, '0') + ':' + (m[2] || '00') + ' ' + m[3];
}

function findMatchingMassTime(normalizedTime, allMassTimes) {
    if (!normalizedTime)
        return '';
    // Exact match first
    var exact = allMassTimes.find(function (t) {
        return t.toLowerCase() === normalizedTime;
    });
    if (exact)
        return exact;
    // Match just hours:minutes ignoring am/pm
    var hm = normalizedTime.replace(/\s*(am|pm)$/, '');
    var partMatch = allMassTimes.find(function (t) {
        return t.toLowerCase().replace(/\s*(am|pm)$/, '') === hm;
    });
    if (partMatch)
        return partMatch;
    return normalizedTime;
}

