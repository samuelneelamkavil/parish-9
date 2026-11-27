/* ===== features/roster-pdf.js ===== */
/**
 * One-page duty roster PDFs (hand-written PDF writer, no dependencies).
 */

/* generateDutyRosterPDF removed — replaced by generateMonSatRoster and generateSundayRoster */
/* ═══════════════════════════════════════════════════════════════════════
   MONTHLY PLD DUTY ROSTER — PDF GENERATOR  (no external libraries)

   HOW IT WORKS
   1. DUTIES ARE NEVER STORED SEPARATELY. They are calculated with the exact
      same rotation the Mass Register uses (getAge sort + globalMassIndex +
      DUTIES), so the roster always matches the P / L / D letters you see
      above the register checkboxes.
   2. Every PDF is ONE A4-landscape page. A fitting solver picks the largest
      readable name size (14 pt down to 11 pt) that fits; only if a month is
      truly extreme does it go below 11 pt, so a roster NEVER spills to page 2.

   SECTIONS
     1. Constants & colours          5. Duty data (register rotation)
     2. Font metrics & text wrap     6. Fit solver
     3. Drawing primitives           7. Monday–Saturday renderer
     4. Page header / footer         8. Sunday renderer
                                     9. PDF file assembly
═══════════════════════════════════════════════════════════════════════ */
/* ── 1. CONSTANTS & COLOURS ─────────────────────────────────────────── */
var ROS_PW = 842, ROS_PH = 595; /* A4 landscape, points            */

var ROS_MX = 30; /* left / right margin             */

var ROS_TOP = 66, ROS_BOT = 566; /* table area (below header)       */

var ROS_SIZES = [14, 13.5, 13, 12.5, 12, 11.5, 11, 10.5, 10, 9.5, 9, 8.5, 8, 7.5, 7];

var ROS_NAVY = [0.102, 0.227, 0.486], ROS_NAVYD = [0.05, 0.12, 0.30];

var ROS_INK = [0.07, 0.07, 0.09], ROS_GRAY = [0.35, 0.37, 0.42], ROS_LGRAY = [0.60, 0.62, 0.66];

var ROS_LINE = [0.62, 0.67, 0.77], ROS_WHITE = [1, 1, 1];

var ROS_BAND = [0.90, 0.93, 0.97], ROS_OUT = [0.955, 0.96, 0.97];

var ROS_RC = {
    P: [0.11, 0.37, 0.13], L: [0.55, 0.10, 0.10], D: [0.10, 0.14, 0.55]
}; /* letter colours */

var ROS_RT = {
    P: [0.94, 0.98, 0.94], L: [0.99, 0.95, 0.95], D: [0.95, 0.95, 0.99]
}; /* row tints      */

var ROS_RN = {
    P: 'Prayer', L: 'Lekhanam', D: 'Dhoopam'
};

var ROS_ROLES = ['P', 'L', 'D'];

var ROS_LAST = {}; /* last layout choice (diagnostics) */

/* ── 2. FONT METRICS (Helvetica / Helvetica-Bold, chars 32..126) ────── */
var ROS_W_REG = [].concat([278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278], [556, 556, 556, 556, 556, 556, 556, 556, 556, 556], [278, 278, 584, 584, 584, 556, 1015], [667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611], [278, 278, 278, 469, 556, 333], [556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500], [334, 260, 334, 584]);

var ROS_W_BOLD = [].concat([278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278], [556, 556, 556, 556, 556, 556, 556, 556, 556, 556], [333, 333, 584, 584, 584, 611, 975], [722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611], [333, 278, 333, 584, 556, 333], [556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500], [389, 280, 389, 584]);

function rosCharW(c, bold) {
    var t = bold ? ROS_W_BOLD : ROS_W_REG;
    if (c >= 32 && c <= 126)
        return t[c - 32];
    if (c === 0x2014)
        return 1000;
    if (c === 0x2013)
        return 556;
    if (c === 0x2022)
        return 350;
    if (c === 0xB7)
        return 278;
    return 556;
}

function rosW(s, size, bold) {
    var w = 0;
    s = String(s);
    for (var i = 0; i < s.length; i++)
        w += rosCharW(s.charCodeAt(i), bold);
    return w * size / 1000;
}

/* Convert JS text to PDF WinAnsi bytes (escaped for a PDF string) */
function rosEnc(s) {
    var out = '';
    s = String(s);
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i), b;
        if (c === 0x2014)
            b = 0x97;
        else if (c === 0x2013)
            b = 0x96;
        else if (c === 0x2022)
            b = 0x95;
        else if (c === 0x2019 || c === 0x2018)
            b = 39;
        else if (c === 0x201C || c === 0x201D)
            b = 34;
        else if (c < 256)
            b = c;
        else
            b = 63;
        if (b === 40 || b === 41 || b === 92)
            out += '\\' + String.fromCharCode(b);
        else if (b < 32)
            out += ' ';
        else
            out += String.fromCharCode(b);
    }
    return out;
}

/* Word-wrap a name to a width; over-long single words are split safely */
function rosWrap(str, maxW, size, bold) {
    str = String(str || '').replace(/\s+/g, ' ').replace(/^ | $/g, '');
    if (!str)
        return [''];
    var words = str.split(' '), lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
        var w = words[i];
        while (rosW(w, size, bold) > maxW && w.length > 1) {
            var k = w.length - 1;
            while (k > 1 && rosW(w.substring(0, k), size, bold) > maxW)
                k--;
            if (cur) {
                lines.push(cur);
                cur = '';
            }
            lines.push(w.substring(0, k));
            w = w.substring(k);
        }
        var test = cur ? cur + ' ' + w : w;
        if (rosW(test, size, bold) <= maxW)
            cur = test;
        else {
            if (cur)
                lines.push(cur);
            cur = w;
        }
    }
    if (cur)
        lines.push(cur);
    return lines;
}

/* ── 3. DRAWING PRIMITIVES (y is measured from the TOP of the page) ──── */
function rf(n) {
    return String(Math.round(n * 100) / 100);
}

function rosCol(c, op) {
    return rf(c[0] * 1000) / 1000 + ' ' + rf(c[1] * 1000) / 1000 + ' ' + rf(c[2] * 1000) / 1000 + ' ' + op;
}

function rosRect(p, x, top, w, h, fill, stroke, lw) {
    var y = ROS_PH - top - h, s = '';
    if (fill)
        s += rosCol(fill, 'rg') + '\n' + rf(x) + ' ' + rf(y) + ' ' + rf(w) + ' ' + rf(h) + ' re f\n';
    if (stroke)
        s += rosCol(stroke, 'RG') + '\n' + rf(lw || 0.5) + ' w ' + rf(x) + ' ' + rf(y) + ' ' + rf(w) + ' ' + rf(h) + ' re S\n';
    p.s += s;
}

function rosLine(p, x1, t1, x2, t2, col, lw) {
    p.s += rosCol(col, 'RG') + '\n' + rf(lw) + ' w ' + rf(x1) + ' ' + rf(ROS_PH - t1) + ' m ' + rf(x2) + ' ' + rf(ROS_PH - t2) + ' l S\n';
}

function rosText(p, x, base, str, size, bold, col, align) {
    var w = rosW(str, size, bold);
    if (align === 'center')
        x = x - w / 2;
    else if (align === 'right')
        x = x - w;
    p.s += 'BT ' + (bold ? '/F2 ' : '/F1 ') + rf(size) + ' Tf ' + rosCol(col, 'rg') + ' ' + rf(x) + ' ' + rf(ROS_PH - base) + ' Td (' + rosEnc(str) + ') Tj ET\n';
}

/* Several differently-styled pieces on one line. parts = [[text,bold,colour],…] */
function rosParts(p, ax, base, parts, size, align) {
    var tot = 0, i;
    for (i = 0; i < parts.length; i++)
        tot += rosW(parts[i][0], size, parts[i][1]);
    var x = (align === 'right') ? ax - tot : (align === 'center') ? ax - tot / 2 : ax;
    for (i = 0; i < parts.length; i++) {
        rosText(p, x, base, parts[i][0], size, parts[i][1], parts[i][2], 'left');
        x += rosW(parts[i][0], size, parts[i][1]);
    }
}

/* ── 4. PAGE HEADER / FOOTER ─────────────────────────────────────────── */
function rosNewPage(subtitle) {
    var p = {
        s: ''
    };
    rosParts(p, ROS_PW / 2, 33, [['PAVARATTY PARISH', true, ROS_NAVYD], ['   \u00B7   MONTHLY PLD DUTY ROSTER', true, ROS_GRAY]], 14, 'center');
    rosText(p, ROS_PW / 2, 51, subtitle, 11.5, true, ROS_NAVY, 'center');
    rosParts(p, ROS_PW - ROS_MX, 51, [
        ['P', true, ROS_RC.P], [' \u2013 Prayer', false, ROS_GRAY], ['   |   ', false, ROS_LGRAY],
        ['L', true, ROS_RC.L], [' \u2013 Lekhanam', false, ROS_GRAY], ['   |   ', false, ROS_LGRAY],
        ['D', true, ROS_RC.D], [' \u2013 Dhoopam', false, ROS_GRAY]
    ], 8.5, 'right');
    rosLine(p, ROS_MX, 58, ROS_PW - ROS_MX, 58, ROS_NAVY, 1.2);
    /* footer */
    rosText(p, ROS_MX, 581, 'Generated ' + new Date().toLocaleDateString('en-IN', {
        day: 'numeric', month: 'long', year: 'numeric'
    }) + ' \u00B7 ' + pdfSafe(PNG()) + ' Manager', 7.5, false, ROS_LGRAY, 'left');
    return p;
}

/* ── 5. DUTY DATA — identical to the Mass Register rotation ──────────── */
function rosNorm(mt) {
    return String(mt || '').replace(/^\s+|\s+$/g, '').replace(/^0(\d)/, '$1').toUpperCase();
}

function rosMins(k) {
    var m = String(k).match(/(\d+):(\d+)\s*(AM|PM)/i);
    if (!m)
        return 0;
    var h = parseInt(m[1], 10), mn = parseInt(m[2], 10), pm = m[3].toUpperCase() === 'PM';
    if (pm && h !== 12)
        h += 12;
    if (!pm && h === 12)
        h = 0;
    return h * 60 + mn;
}

/* Children assigned to one (weekday, Mass time) — oldest first, as in the register */
function rosList(children, assignments, day, key) {
    var cids = assignments.filter(function (a) {
        return a.day === day && rosNorm(a.mt) === key;
    }).map(function (a) {
        return a.cid;
    });
    if (!cids.length)
        return null;
    return children.filter(function (c) {
        return cids.indexOf(c.id) > -1;
    })
        .sort(function (a, b) {
        return (getAge(b.dob) || 0) - (getAge(a.dob) || 0);
    });
}

function rosDuty(list, date, day) {
    var r = {
        P: '', L: '', D: ''
    };
    if (!list || !list.length)
        return r;
    var n = list.length || 1, off = globalMassIndex(date, day);
    for (var ci = 0; ci < list.length; ci++) {
        var pos = ((ci - off) % n + n) % n;
        if (pos < 3)
            r[DUTIES[pos]] = list[ci].name || '';
    }
    return r;
}

/* ── 6. FIT SOLVER — largest readable size that fits ONE page ────────── */
/* measure(size,tight) must return {total:heightNeeded,…}. Sizes of 11 pt and
   above are tried in normal spacing first, then compact spacing; below 11 pt
   only compact spacing is used (extreme months only). */
function rosSolve(measure, avail) {
    var i, t, r, size;
    /* pass 1: prefer a size (12 pt or more) where every name stays on ONE line */
    for (i = 0; i < ROS_SIZES.length; i++) {
        size = ROS_SIZES[i];
        if (size < 12)
            break;
        for (t = 0; t < 2; t++) {
            r = measure(size, t === 1);
            if (r.total <= avail && r.wraps === 0)
                return {
                    size: size, tight: t === 1, m: r
                };
        }
    }
    /* pass 2: largest size that fits the page (names may wrap) */
    for (i = 0; i < ROS_SIZES.length; i++) {
        size = ROS_SIZES[i];
        var modes = (size >= 11) ? [false, true] : [true];
        for (t = 0; t < modes.length; t++) {
            r = measure(size, modes[t]);
            if (r.total <= avail)
                return {
                    size: size, tight: modes[t], m: r
                };
        }
    }
    return {
        size: size, tight: true, m: r
    };
}

/* ── 7. MONDAY–SATURDAY RENDERER (one Mass time, one page) ───────────── */
function rosRenderMonSat(ctx) {
    var month = ctx.month, year = ctx.year, key = ctx.key, monthName = MONTHS[month - 1];
    var wd = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    /* calendar weeks (Mon..Sat only); keep a week if it has a date in this month */
    var first = new Date(year, month - 1, 1), back = (first.getDay() + 6) % 7;
    var start = new Date(year, month - 1, 1 - back), last = new Date(year, month, 0), weeks = [];
    while (start <= last) {
        var row = [], any = false;
        for (var i = 0; i < 6; i++) {
            var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), inM = (d.getMonth() === month - 1);
            if (inM)
                any = true;
            row.push({
                d: d, inM: inM
            });
        }
        if (any)
            weeks.push(row);
        start = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
    }
    /* duties for every in-month date */
    var lists = {};
    wd.forEach(function (day) {
        lists[day] = rosList(ctx.children, ctx.assignments, day, key);
    });
    var cells = weeks.map(function (row) {
        return row.map(function (c, i) {
            if (!c.inM)
                return {
                    inM: false
                };
            return {
                inM: true, d: c.d, duty: rosDuty(lists[wd[i]], c.d, wd[i])
            };
        });
    });
    /* geometry + fit */
    var colW = (ROS_PW - 2 * ROS_MX) / 6, hdrH = 21, NX = 19, maxW = colW - NX - 4, avail = ROS_BOT - ROS_TOP;
    function mode(t) {
        return {
            DH: t ? 17 : 19, LH: t ? 1.12 : 1.18, RG: t ? 3 : 5, TOP: t ? 2 : 3, PADB: t ? 4 : 6, MINH: t ? 46 : 54
        };
    }
    function measure(size, t) {
        var wraps = 0, m = mode(t), rows = cells.map(function (row) {
            var mh = 0;
            row.forEach(function (c) {
                if (!c.inM)
                    return;
                var h = m.DH + m.PADB;
                ROS_ROLES.forEach(function (r) {
                    var n = rosWrap(c.duty[r] || '\u2014', maxW, size, false).length;
                    if (n > 1)
                        wraps += n - 1;
                    h += n * size * m.LH + m.RG;
                });
                if (h > mh)
                    mh = h;
            });
            return Math.max(mh, m.MINH);
        });
        var tot = hdrH;
        rows.forEach(function (h) {
            tot += h;
        });
        return {
            rows: rows, total: tot, wraps: wraps
        };
    }
    var fit = rosSolve(measure, avail), S = fit.size, M = mode(fit.tight), rows = fit.m.rows;
    var pad = Math.max(0, Math.min((avail - fit.m.total) / rows.length, 26));
    ROS_LAST = {
        type: 'monsat', size: S, tight: fit.tight, rows: rows.length
    };
    /* draw */
    var p = rosNewPage(monthName.toUpperCase() + ' ' + year + ' \u00B7 MONDAY\u2013SATURDAY \u00B7 ' + key), y = ROS_TOP;
    for (var h = 0; h < 6; h++) {
        var hx = ROS_MX + h * colW;
        rosRect(p, hx, y, colW, hdrH, ROS_NAVY, ROS_NAVYD, 0.6);
        rosText(p, hx + colW / 2, y + 14.5, wd[h].toUpperCase(), 10, true, ROS_WHITE, 'center');
    }
    y += hdrH;
    var mShort = monthName.substring(0, 3).toUpperCase();
    cells.forEach(function (row, ri) {
        var rh = rows[ri] + pad;
        row.forEach(function (c, i) {
            var x = ROS_MX + i * colW;
            if (!c.inM) {
                rosRect(p, x, y, colW, rh, ROS_OUT, ROS_LINE, 0.5);
                return;
            }
            rosRect(p, x, y, colW, rh, ROS_WHITE, ROS_LINE, 0.6);
            rosRect(p, x, y, colW, M.DH, ROS_BAND, null);
            rosLine(p, x, y + M.DH, x + colW, y + M.DH, ROS_LINE, 0.5);
            var label = wd[i].toUpperCase() + ' \u00B7 ' + c.d.getDate() + ' ' + mShort;
            if (rosW(label, 9.5, true) > colW - 12)
                label = wd[i].substring(0, 3).toUpperCase() + ' \u00B7 ' + c.d.getDate() + ' ' + mShort;
            rosText(p, x + 6, y + M.DH * 0.72, label, 9.5, true, ROS_NAVYD, 'left');
            var gap = pad / 3, cy = y + M.DH + M.TOP + gap / 2;
            ROS_ROLES.forEach(function (r) {
                var txt = c.duty[r], lines = rosWrap(txt || '\u2014', maxW, S, false);
                rosText(p, x + 6, cy + S * 0.95, r, S > 12 ? 11 : (S > 9 ? 10 : S), true, ROS_RC[r], 'left');
                for (var li = 0; li < lines.length; li++)
                    rosText(p, x + NX, cy + S * 0.95 + li * S * M.LH, lines[li], S, false, txt ? ROS_INK : ROS_LGRAY, 'left');
                cy += lines.length * S * M.LH + M.RG + gap;
            });
        });
        y += rh;
    });
    return p;
}

/* ── 8. SUNDAY RENDERER (every Sunday × every Mass, one page) ────────── */
function rosRenderSunday(ctx) {
    var month = ctx.month, year = ctx.year, monthName = MONTHS[month - 1], keys = ctx.keys, nM = keys.length;
    var suns = [], dd = new Date(year, month - 1, 1);
    while (dd.getMonth() === month - 1) {
        if (dd.getDay() === 0)
            suns.push(new Date(dd.getFullYear(), dd.getMonth(), dd.getDate()));
        dd.setDate(dd.getDate() + 1);
    }
    var lists = {};
    keys.forEach(function (k) {
        lists[k] = rosList(ctx.children, ctx.assignments, 'Sunday', k);
    });
    var data = suns.map(function (s) {
        return keys.map(function (k) {
            return rosDuty(lists[k], s, 'Sunday');
        });
    });
    var labW = 112, colW = (ROS_PW - 2 * ROS_MX - labW) / nM, hdrH = 21, maxW = colW - 12, avail = ROS_BOT - ROS_TOP;
    function mode(t) {
        return {
            BH: t ? 19 : 21, GAP: t ? 3 : 5, LH: t ? 1.12 : 1.18, RP: t ? 8 : 11, MINR: t ? 22 : 24
        };
    }
    function measure(size, t) {
        var wraps = 0, m = mode(t), tot = hdrH, blocks = data.map(function (row, i) {
            var hs = ROS_ROLES.map(function (r) {
                var ml = 1;
                row.forEach(function (du) {
                    var n = rosWrap(du[r] || '\u2014', maxW, size, false).length;
                    if (n > 1)
                        wraps += n - 1;
                    if (n > ml)
                        ml = n;
                });
                return Math.max(ml * size * m.LH + m.RP, m.MINR);
            });
            tot += m.BH + hs[0] + hs[1] + hs[2] + (i < data.length - 1 ? m.GAP : 0);
            return hs;
        });
        return {
            blocks: blocks, total: tot, wraps: wraps
        };
    }
    var fit = rosSolve(measure, avail), S = fit.size, M = mode(fit.tight), blocks = fit.m.blocks;
    var pad = Math.max(0, Math.min((avail - fit.m.total) / (3 * suns.length), 14));
    ROS_LAST = {
        type: 'sunday', size: S, tight: fit.tight, sundays: suns.length
    };
    var p = rosNewPage(monthName.toUpperCase() + ' ' + year + ' \u00B7 SUNDAY \u2014 ALL MASSES'), y = ROS_TOP;
    rosRect(p, ROS_MX, y, labW, hdrH, ROS_NAVY, ROS_NAVYD, 0.6);
    rosText(p, ROS_MX + labW / 2, y + 14.5, 'DUTY', 10, true, ROS_WHITE, 'center');
    keys.forEach(function (k, i) {
        var x = ROS_MX + labW + i * colW;
        rosRect(p, x, y, colW, hdrH, ROS_NAVY, ROS_NAVYD, 0.6);
        rosText(p, x + colW / 2, y + 14.5, k, 10.5, true, ROS_WHITE, 'center');
    });
    y += hdrH;
    suns.forEach(function (s, si) {
        rosRect(p, ROS_MX, y, ROS_PW - 2 * ROS_MX, M.BH, ROS_BAND, ROS_LINE, 0.6);
        rosText(p, ROS_MX + 8, y + M.BH * 0.69, 'SUNDAY \u00B7 ' + s.getDate() + ' ' + monthName.toUpperCase() + ' ' + year, 11, true, ROS_NAVYD, 'left');
        y += M.BH;
        ROS_ROLES.forEach(function (r, ri) {
            var h = blocks[si][ri] + pad;
            rosRect(p, ROS_MX, y, labW, h, ROS_RT[r], ROS_LINE, 0.5);
            rosParts(p, ROS_MX + labW / 2, y + h / 2 + 4, [[r, true, ROS_RC[r]], [' \u2013 ' + ROS_RN[r], true, ROS_RC[r]]], 10.5, 'center');
            keys.forEach(function (k, ki) {
                var x = ROS_MX + labW + ki * colW, txt = data[si][ki][r];
                rosRect(p, x, y, colW, h, ROS_RT[r], ROS_LINE, 0.5);
                var lines = rosWrap(txt || '\u2014', maxW, S, false), bl = lines.length * S * M.LH, y0 = y + (h - bl) / 2;
                for (var li = 0; li < lines.length; li++)
                    rosText(p, x + colW / 2, y0 + S * 0.95 + li * S * M.LH, lines[li], S, false, txt ? ROS_INK : ROS_LGRAY, 'center');
            });
            y += h;
        });
        y += M.GAP;
    });
    return p;
}

/* ── 9. PDF FILE ASSEMBLY (valid PDF 1.4, standard fonts) ────────────── */
function rosBuildPdf(pages) {
    var n = pages.length, objs = [], i;
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    var kids = [];
    for (i = 0; i < n; i++)
        kids.push((5 + 2 * i) + ' 0 R');
    objs[2] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    for (i = 0; i < n; i++) {
        objs[5 + 2 * i] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + ROS_PW + ' ' + ROS_PH + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + 2 * i) + ' 0 R >>';
        objs[6 + 2 * i] = '<< /Length ' + pages[i].s.length + ' >>\nstream\n' + pages[i].s + 'endstream';
    }
    var N = objs.length - 1, out = '%PDF-1.4\n', offs = [];
    for (i = 1; i <= N; i++) {
        offs[i] = out.length;
        out += i + ' 0 obj\n' + objs[i] + '\nendobj\n';
    }
    var xref = out.length;
    out += 'xref\n0 ' + (N + 1) + '\n0000000000 65535 f \n';
    for (i = 1; i <= N; i++) {
        var o = String(offs[i]);
        while (o.length < 10)
            o = '0' + o;
        out += o + ' 00000 n \n';
    }
    out += 'trailer\n<< /Size ' + (N + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    var u = new Uint8Array(out.length);
    for (i = 0; i < out.length; i++)
        u[i] = out.charCodeAt(i) & 255;
    return u;
}

function rosBuildMonSatPdf(ctx) {
    return rosBuildPdf([rosRenderMonSat(ctx)]);
}

function rosBuildSundayPdf(ctx) {
    return rosBuildPdf([rosRenderSunday(ctx)]);
}

/* ── 8B. WEEKLY RENDERER (Mon–Sat + Sunday cohesive table, A4 Landscape) ── */
var ROS_WEEKDAY_TIMES = ['5:30 AM', '7:30 AM', '7:00 PM'];
var ROS_SUNDAY_TIMES = ['5:30 AM', '7:00 AM', '10:00 AM', '5:00 PM', '7:00 PM'];

function rosRenderWeekly(ctx) {
    var mon = new Date(ctx.weekStart.getFullYear(), ctx.weekStart.getMonth(), ctx.weekStart.getDate());
    var sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    var wd = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var wdTimes = ROS_WEEKDAY_TIMES.slice();
    var sunTimes = ROS_SUNDAY_TIMES.slice();

    var lbHead = [0.87, 0.93, 0.99];
    var lbSoft = [0.945, 0.972, 1.0];
    var mx = 24, tw = ROS_PW - 2 * mx; // 794 pt

    var subRange = mon.getDate() + ' ' + MONTHS[mon.getMonth()].substring(0, 3).toUpperCase() + ' \u2013 ' +
        sun.getDate() + ' ' + MONTHS[sun.getMonth()].substring(0, 3).toUpperCase() + ' ' + sun.getFullYear();

    var p = { s: '' };
    // Page Header
    rosParts(p, ROS_PW / 2, 26, [[pdfSafe(PN()).toUpperCase(), true, ROS_NAVYD], ['   \u00B7   WEEKLY DUTY ROSTER', true, ROS_NAVY]], 13.5, 'center');
    rosText(p, mx, 44, subRange, 10.5, true, ROS_NAVY, 'left');
    rosParts(p, ROS_PW - mx, 44, [
        ['P', true, ROS_NAVYD], [' \u2013 Prayer', false, ROS_GRAY], ['   |   ', false, ROS_LGRAY],
        ['L', true, ROS_NAVYD], [' \u2013 Lekhanam', false, ROS_GRAY], ['   |   ', false, ROS_LGRAY],
        ['D', true, ROS_NAVYD], [' \u2013 Dhoopam', false, ROS_GRAY]
    ], 8.5, 'right');
    rosLine(p, mx, 50, ROS_PW - mx, 50, ROS_NAVY, 1.2);

    // Table geometry
    var topY = 56;
    var y = topY;
    var cDay = 128, cMass = 78, cRole = (tw - cDay - cMass) / 3; // 196 pt each
    var hdrH = 20, rowH = 19.5;
    var nameSize = 11;

    // Mon–Sat Header Row
    var cols = [
        { x: mx, w: cDay, label: 'DAY / DATE', align: 'left' },
        { x: mx + cDay, w: cMass, label: 'MASS', align: 'center' },
        { x: mx + cDay + cMass, w: cRole, label: 'P (PRAYER)', align: 'left' },
        { x: mx + cDay + cMass + cRole, w: cRole, label: 'L (LEKHANAM)', align: 'left' },
        { x: mx + cDay + cMass + cRole * 2, w: cRole, label: 'D (DHOOPAM)', align: 'left' }
    ];
    cols.forEach(function (c) {
        rosRect(p, c.x, y, c.w, hdrH, ROS_NAVY, ROS_NAVYD, 0.6);
        var tx = c.align === 'center' ? c.x + c.w / 2 : c.x + 8;
        rosText(p, tx, y + 13.5, c.label, 9.5, true, ROS_WHITE, c.align);
    });
    y += hdrH;

    // Mon–Sat Body Rows (6 days × 3 Mass times = 18 rows)
    wd.forEach(function (dayName, di) {
        var dObj = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + di);
        var dayBlockH = rowH * wdTimes.length;
        var rowFill = (di % 2 === 1) ? lbSoft : ROS_WHITE;
        var dayFill = (di % 2 === 1) ? lbHead : lbSoft;

        // Grouped DAY / DATE cell
        rosRect(p, mx, y, cDay, dayBlockH, dayFill, ROS_LINE, 0.55);
        rosText(p, mx + 8, y + dayBlockH / 2 - 2, dayName.toUpperCase(), 10.5, true, ROS_NAVYD, 'left');
        rosText(p, mx + 8, y + dayBlockH / 2 + 12, dObj.getDate() + ' ' + MONTHS[dObj.getMonth()].substring(0, 3) + ' ' + dObj.getFullYear(), 9, false, ROS_NAVY, 'left');

        wdTimes.forEach(function (mt, mi) {
            var ry = y + mi * rowH;
            var list = rosList(ctx.children, ctx.assignments, dayName, rosNorm(mt));
            var duty = rosDuty(list, dObj, dayName);

            // MASS cell
            rosRect(p, mx + cDay, ry, cMass, rowH, rowFill, ROS_LINE, 0.5);
            rosText(p, mx + cDay + cMass / 2, ry + 13.2, mt, 9.5, true, ROS_NAVY, 'center');

            // P / L / D cells (minimum 11 pt)
            ROS_ROLES.forEach(function (role, ri) {
                var rx = mx + cDay + cMass + ri * cRole;
                var txt = duty[role] ? pdfSafe(duty[role]) : '';
                rosRect(p, rx, ry, cRole, rowH, rowFill, ROS_LINE, 0.5);
                var display = txt || '\u2014';
                if (txt && rosW(display, nameSize, false) > cRole - 12) {
                    var cut = display.length - 1;
                    while (cut > 3 && rosW(display.substring(0, cut) + '...', nameSize, false) > cRole - 12)
                        cut--;
                    display = display.substring(0, cut) + '...';
                }
                rosText(p, rx + 8, ry + 13.5, display, nameSize, false, txt ? ROS_INK : ROS_LGRAY, 'left');
            });
        });

        // Subtle stronger divider between days
        rosLine(p, mx, y + dayBlockH, mx + tw, y + dayBlockH, ROS_NAVY, 0.7);
        y += dayBlockH;
    });

    // Integrated Sunday Section (bottom of the same cohesive table)
    var sunBannerH = 20, sunHdrH = 20, sunRowH = 34;
    var sunLabW = 104, sunColW = (tw - sunLabW) / sunTimes.length; // 138 pt each
    var sunNameSize = 11.5;

    rosRect(p, mx, y, tw, sunBannerH, ROS_NAVY, ROS_NAVYD, 0.6);
    rosText(p, mx + 10, y + 13.8, 'SUNDAY \u00B7 ' + sun.getDate() + ' ' + MONTHS[sun.getMonth()].toUpperCase() + ' ' + sun.getFullYear(), 10.5, true, ROS_WHITE, 'left');
    y += sunBannerH;

    // Sunday Mass column headers
    rosRect(p, mx, y, sunLabW, sunHdrH, lbHead, ROS_LINE, 0.55);
    rosText(p, mx + sunLabW / 2, y + 13.5, 'DUTY', 9.5, true, ROS_NAVYD, 'center');
    sunTimes.forEach(function (mt, si) {
        var sx = mx + sunLabW + si * sunColW;
        rosRect(p, sx, y, sunColW, sunHdrH, lbHead, ROS_LINE, 0.55);
        rosText(p, sx + sunColW / 2, y + 13.5, mt, 10, true, ROS_NAVYD, 'center');
    });
    y += sunHdrH;

    // Precompute Sunday duties for each Mass
    var sunDuties = sunTimes.map(function (mt) {
        var list = rosList(ctx.children, ctx.assignments, 'Sunday', rosNorm(mt));
        return rosDuty(list, sun, 'Sunday');
    });

    // 3 Duty Rows: P, L, D
    ROS_ROLES.forEach(function (role, ri) {
        var rFill = (ri % 2 === 1) ? lbSoft : ROS_WHITE;
        rosRect(p, mx, y, sunLabW, sunRowH, lbSoft, ROS_LINE, 0.55);
        rosText(p, mx + 10, y + sunRowH / 2 + 4, role + ' \u2013 ' + ROS_RN[role], 10.5, true, ROS_NAVYD, 'left');

        sunTimes.forEach(function (mt, si) {
            var sx = mx + sunLabW + si * sunColW;
            var txt = sunDuties[si][role] ? pdfSafe(sunDuties[si][role]) : '';
            rosRect(p, sx, y, sunColW, sunRowH, rFill, ROS_LINE, 0.55);
            var lines = rosWrap(txt || '\u2014', sunColW - 10, sunNameSize, false).slice(0, 2);
            var lh = sunNameSize * 1.15;
            var bl = lines.length * lh;
            var y0 = y + (sunRowH - bl) / 2;
            for (var li = 0; li < lines.length; li++) {
                rosText(p, sx + sunColW / 2, y0 + sunNameSize * 0.9 + li * lh, lines[li], sunNameSize, false, txt ? ROS_INK : ROS_LGRAY, 'center');
            }
        });
        y += sunRowH;
    });

    // Outer navy border around the entire cohesive table
    rosRect(p, mx, topY, tw, y - topY, null, ROS_NAVYD, 1.2);

    // Footer
    rosText(p, mx, 584, 'Generated ' + new Date().toLocaleDateString('en-IN', {
        day: 'numeric', month: 'long', year: 'numeric'
    }) + ' \u00B7 ' + pdfSafe(PNG()) + ' Manager', 7.5, false, ROS_LGRAY, 'left');

    return p;
}

function rosBuildWeeklyPdf(ctx) {
    return rosBuildPdf([rosRenderWeekly(ctx)]);
}

async function generateWeeklyRoster(weekStartISO) {
    try {
        var ws;
        if (weekStartISO) {
            var p = String(weekStartISO).split('-');
            ws = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
        } else if (typeof getReportWeekStart === 'function') {
            ws = getReportWeekStart();
        } else {
            var n = new Date();
            var back = (n.getDay() + 6) % 7;
            ws = new Date(n.getFullYear(), n.getMonth(), n.getDate() - back);
        }
        var children = await dbGetAll('children'), assignments = await dbGetAll('assignments');
        var bytes = rosBuildWeeklyPdf({
            weekStart: ws, children: children, assignments: assignments
        });
        var file = PSLUG() + '_Weekly_Duty_Roster_' + fmtDateISO(ws) + '.pdf';
        rosDownload(bytes, file);
        await auditLog('ROSTER_PDF', 'Weekly ' + fmtDateISO(ws));
        toast('Weekly roster PDF downloaded', 'success');
    } catch (e) {
        toast('Weekly roster failed: ' + e.message, 'error');
    }
}

/* ═══════════════════════════════════════════════════════════════════════
   UI GLUE — Monthly Report › 📄 Duty Roster PDF
   Month & year come from the Monthly Report selectors (reportMonth /
   reportYear). Duties come from the Mass Register rotation. Nothing is
   stored; the PDF is simply a print-ready view of the register's duties.
═══════════════════════════════════════════════════════════════════════ */
function rosReadPeriod() {
    var m = parseInt(document.getElementById('reportMonth').value, 10);
    var y = parseInt(document.getElementById('reportYear').value, 10);
    if (isNaN(m) || isNaN(y)) {
        toast('Select a month and year in Reports first', 'warning');
        return null;
    }
    return {
        month: m, year: y
    };
}

function rosDownload(bytes, filename) {
    saveBlobFile(new Blob([bytes], {
        type: 'application/pdf'
    }), filename).catch(function (e) {
        toast('Save failed: ' + e.message, 'error');
    });
}

function rosClosePanel() {
    var el = document.getElementById('rosterMassOptions');
    if (el)
        el.style.display = 'none';
    var c = document.getElementById('rosterMonSatMasses');
    if (c) {
        c.style.display = 'none';
        c.innerHTML = '';
    }
}

function showRosterOptions() {
    var el = document.getElementById('rosterMassOptions'), btn = document.getElementById('rosterBtn');
    if (!el)
        return;
    var open = (el.style.display === 'block');
    el.style.display = open ? 'none' : 'block';
    if (btn)
        btn.style.background = open ? '' : 'rgba(var(--p2-rgb),.06)';
    var c = document.getElementById('rosterMonSatMasses');
    if (c) {
        c.style.display = 'none';
        c.innerHTML = '';
    }
}

/* Monday–Saturday: show clickable Mass time filter buttons (5:30 AM, 7:30 AM, 7:00 PM + any others) */
async function rosChooseMonSat() {
    if (!rosReadPeriod())
        return;
    var c = document.getElementById('rosterMonSatMasses');
    if (c && c.style.display === 'block') {
        c.style.display = 'none';
        return;
    }
    try {
        var assignments = await dbGetAll('assignments');
        var masses = await getMasses();
        var keys = ROS_WEEKDAY_TIMES.slice();
        ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].forEach(function (d) {
            (masses[d] || []).forEach(function (mt) {
                var k = rosNorm(mt);
                if (k && keys.indexOf(k) < 0)
                    keys.push(k);
            });
        });
        assignments.forEach(function (a) {
            if (a.day !== 'Sunday' && a.mt) {
                var k = rosNorm(a.mt);
                if (k && keys.indexOf(k) < 0)
                    keys.push(k);
            }
        });
        keys.sort(function (a, b) {
            return rosMins(a) - rosMins(b);
        });
        var h = '<div class="wk-mass-grid">';
        keys.forEach(function (k) {
            h += '<button type="button" class="wk-mass-btn" data-key="' + k + '" onclick="rosPickMonSat(this)">' + k + '</button>';
        });
        h += '</div>';
        c.innerHTML = h;
        c.style.display = 'block';
    } catch (e) {
        toast('Could not read assignments: ' + e.message, 'error');
    }
}

function rosPickMonSat(btn) {
    generateMonSatRoster(btn.getAttribute('data-key'));
}

async function generateMonSatRoster(key) {
    var per = rosReadPeriod();
    if (!per)
        return;
    try {
        var children = await dbGetAll('children'), assignments = await dbGetAll('assignments');
        var bytes = rosBuildMonSatPdf({
            month: per.month, year: per.year, children: children, assignments: assignments, key: key
        });
        var file = PSLUG() + '_PL_Duty_Roster_' + MONTHS[per.month - 1] + '_' + per.year + '_Mon-Sat_' + key.replace(/[: ]/g, '') + '.pdf';
        rosDownload(bytes, file);
        await auditLog('ROSTER_PDF', 'Mon-Sat ' + key + ' ' + MONTHS[per.month - 1] + ' ' + per.year);
        toast('Mon–Sat roster (' + key + ') downloaded', 'success');
        rosClosePanel();
    } catch (e) {
        toast('Roster failed: ' + e.message, 'error');
    }
}

/* Sunday: every Sunday × every Sunday Mass, one page */
async function generateSundayRoster() {
    var per = rosReadPeriod();
    if (!per)
        return;
    try {
        var children = await dbGetAll('children'), assignments = await dbGetAll('assignments'), masses = await getMasses();
        var keys = [];
        (masses.Sunday || []).forEach(function (mt) {
            var k = rosNorm(mt);
            if (k && keys.indexOf(k) < 0)
                keys.push(k);
        });
        assignments.forEach(function (a) {
            if (a.day === 'Sunday' && a.mt) {
                var k = rosNorm(a.mt);
                if (keys.indexOf(k) < 0)
                    keys.push(k);
            }
        });
        keys.sort(function (a, b) {
            return rosMins(a) - rosMins(b);
        });
        if (!keys.length) {
            toast('No Sunday Masses found. Assign servers in ⛪ Assign first.', 'warning');
            return;
        }
        var bytes = rosBuildSundayPdf({
            month: per.month, year: per.year, children: children, assignments: assignments, keys: keys
        });
        var file = PSLUG() + '_PL_Duty_Roster_' + MONTHS[per.month - 1] + '_' + per.year + '_Sunday_All-Masses.pdf';
        rosDownload(bytes, file);
        await auditLog('ROSTER_PDF', 'Sunday ' + MONTHS[per.month - 1] + ' ' + per.year);
        toast('Sunday roster downloaded', 'success');
        rosClosePanel();
    } catch (e) {
        toast('Roster failed: ' + e.message, 'error');
    }
}

