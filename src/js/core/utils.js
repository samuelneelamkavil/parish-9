/* ===== core/utils.js ===== */
/**
 * Small pure helpers: ids, escaping, dates, Mass-time formatting.
 */

function uuid() {
    return crypto.randomUUID ? crypto.randomUUID() : 'xxxx-xxxx-xxxx-xxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16));
}

function getAge(dob) {
    if (!dob)
        return null;
    const b = new Date(dob), n = new Date();
    let a = n.getFullYear() - b.getFullYear();
    if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate()))
        a--;
    return a;
}

function ageChipClass(a) {
    if (a === null)
        return '';
    if (a <= 9)
        return 'chip-age-pink';
    if (a <= 13)
        return 'chip-age-blue';
    if (a <= 17)
        return 'chip-age-green';
    return 'chip-age-purple';
}

function statusChipClass(s) {
    return 'chip-' + s;
}

function formatDate(d) {
    if (!d)
        return '-';
    const p = d.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
}

function getDayName(ds) {
    return DAYS[new Date(ds).getDay()];
}

function getDatesForDay(dayName, month, year) {
    const di = DAYS.indexOf(dayName), dates = [];
    const d = new Date(year, month - 1, 1);
    while (d.getMonth() === month - 1) {
        if (d.getDay() === di)
            dates.push(new Date(d));
        d.setDate(d.getDate() + 1);
    }
    return dates;
}

function fmtShort(d) {
    return d.getDate() + '/' + (d.getMonth() + 1);
}

function fmtDateISO(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function esc(s) {
    const d = document.createElement('div');
    d.textContent = s || '';
    return d.innerHTML;
}

function copyText(t) {
    navigator.clipboard.writeText(t).then(() => toast('Copied!', 'success')).catch(() => {
        const a = document.createElement('textarea');
        a.value = t;
        document.body.appendChild(a);
        a.select();
        document.execCommand('copy');
        a.remove();
        toast('Copied!', 'success');
    });
}

function populateMonthSel(id, sel) {
    const s = document.getElementById(id);
    if (!s)
        return;
    s.innerHTML = '';
    MONTHS.forEach((m, i) => s.innerHTML += '<option value="' + (i + 1) + '" ' + (i + 1 === sel ? 'selected' : '') + '>' + m + '</option>');
}

function populateYearSel(id, sel) {
    const s = document.getElementById(id);
    if (!s)
        return;
    s.innerHTML = '';
    for (let y = 2020; y <= 2040; y++)
        s.innerHTML += '<option value="' + y + '" ' + (y === sel ? 'selected' : '') + '>' + y + '</option>';
}

function pdfSafe(t) {
    return String(t).replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '');
}

function timeToMins(t) {
    var m = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(String(t).trim());
    if (!m)
        return 0;
    var h = parseInt(m[1], 10) % 12;
    if (m[3].toLowerCase() === 'pm')
        h += 12;
    return h * 60 + parseInt(m[2], 10);
}

function fmtMassTime(v) {
    var p = String(v).split(':'), h = parseInt(p[0], 10), mi = parseInt(p[1], 10);
    if (isNaN(h) || isNaN(mi))
        return '';
    var sfx = h >= 12 ? 'pm' : 'am';
    h = h % 12 || 12;
    return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi + ' ' + sfx;
}

