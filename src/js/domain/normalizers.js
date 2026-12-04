/* ===== domain/normalizers.js ===== */
/**
 * Normalisers for dates and Mass times used by imports.
 */

/* ── Dates: understands almost any way people write a date ─────────────────────
 * 14/05/2012  14-5-12  14.05.2012  2012-05-14  2012/5/14  14 May 2012  May 14, 2012  14-May-12
 * 20120514  14052012  Excel serial numbers (e.g. 41043)  dates followed by a time  Malayalam/Arabic digits.
 * importDateOrder says how 05/06/2012 is read: 'dmy' (day first, default) or 'mdy' (month first).
 * A day above 12 always decides by itself (25/12 can only be day/month).  Returns 'YYYY-MM-DD' or ''. */
let importDateOrder = 'dmy';
const MONTH_WORDS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function parseFlexibleDate(raw, order) {
    order = order || importDateOrder || 'dmy';
    let t = String(raw === undefined || raw === null ? '' : raw).trim();
    if (!t) return '';
    t = t.replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F\u0D66-\u0D6F]/g, ch => {
        const c = ch.charCodeAt(0);
        return String(c >= 0x0D66 ? c - 0x0D66 : c >= 0x0966 ? c - 0x0966 : c >= 0x06F0 ? c - 0x06F0 : c - 0x0660);
    });
    const ok = (y, m, d) => {
        y = +y; m = +m; d = +d;
        if (!(y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
        return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    };
    const year2 = yy => { yy = +yy; const cur = new Date().getFullYear() % 100; return yy <= cur + 10 ? 2000 + yy : 1900 + yy; };
    const yearOf = v => (String(v).length === 2 ? year2(v) : +v);
    const pick = (a, b, y) => {                            /* a / b / year, day first or month first */
        a = +a; b = +b;
        let d = a, m = b;
        if (order === 'mdy') { m = a; d = b; }
        if (a > 12 && b <= 12) { d = a; m = b; }
        else if (b > 12 && a <= 12) { m = a; d = b; }
        return ok(yearOf(y), m, d);
    };
    /* Excel serial number (days since 1899-12-30) */
    if (/^\d{5}(\.\d+)?$/.test(t) && +t > 10000 && +t < 80000) {
        const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 86400000);
        return ok(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    }
    /* drop a time of day, ordinals, commas and weekday names */
    t = t.replace(/[T\s]+\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*([ap]\.?m\.?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i, '')
         .replace(/(\d)(st|nd|rd|th)\b/gi, '$1').replace(/,/g, ' ')
         .replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?\s+/i, '').replace(/\s+/g, ' ').trim();
    let m;
    if ((m = t.match(/^(\d{4})(\d{2})(\d{2})$/))) { const r = ok(m[1], m[2], m[3]); if (r) return r; }
    if ((m = t.match(/^(\d{2})(\d{2})(\d{4})$/))) return pick(m[1], m[2], m[3]);
    if ((m = t.match(/^(\d{4})\s*[\/.\-\s]\s*(\d{1,2})\s*[\/.\-\s]\s*(\d{1,2})$/))) return ok(m[1], m[2], m[3]);
    if ((m = t.match(/^(\d{1,2})\s*[\/.\-\s]\s*(\d{1,2})\s*[\/.\-\s]\s*(\d{4}|\d{2})$/))) return pick(m[1], m[2], m[3]);
    if ((m = t.match(/^(\d{1,2})\s*[\-\/.\s]\s*([A-Za-z]{3,9})\.?\s*[\-\/.\s]?\s*(\d{4}|\d{2})$/))) {
        const mo = MONTH_WORDS[m[2].slice(0, 3).toLowerCase()];
        return mo ? ok(yearOf(m[3]), mo, m[1]) : '';
    }
    if ((m = t.match(/^([A-Za-z]{3,9})\.?\s*[\-\/.\s]?\s*(\d{1,2})\s*[\-\/.\s]?\s*(\d{4}|\d{2})$/))) {
        const mo = MONTH_WORDS[m[1].slice(0, 3).toLowerCase()];
        return mo ? ok(yearOf(m[3]), mo, m[2]) : '';
    }
    return '';
}

/** Which order does this file use? Looks for a value that can only be day/month or month/day. */
function detectDateOrder(values) {
    let dmy = 0, mdy = 0;
    values.forEach(v => {
        const m = String(v || '').trim().match(/^(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{2}|\d{4})$/);
        if (!m) return;
        if (+m[1] > 12 && +m[2] <= 12) dmy++;
        else if (+m[2] > 12 && +m[1] <= 12) mdy++;
    });
    return mdy > dmy ? 'mdy' : 'dmy';
}

function normalizeDate(raw) {
    if (!raw) return '';
    const text = String(raw).trim();
    return parseFlexibleDate(text) || text;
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

