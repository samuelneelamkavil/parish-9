/* ===== features/reports.js ===== */
/**
 * Reports — Weekly / Monthly / Yearly:
 *   - Weekly mirrors all Monthly features + cohesive Mon–Sun Weekly Roster preview & A4 Landscape PDF
 *   - 100% attendance honour list
 *   - Duty fairness breakdown (Prayer / Lekhanam / Dhoopam)
 *   - Priest's one-page A4 summary PDF
 *   - WhatsApp summaries (Malayalam / English template from domain/messages.js)
 */

let reportMode = 'monthly';
let reportWeekStart = null;
let pendingOpenRoster = false;

function mondayOfDate(d) {
    const dt = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const back = (dt.getDay() + 6) % 7;
    dt.setDate(dt.getDate() - back);
    return dt;
}

function getReportWeekStart() {
    if (!reportWeekStart)
        reportWeekStart = mondayOfDate(new Date());
    return new Date(reportWeekStart.getFullYear(), reportWeekStart.getMonth(), reportWeekStart.getDate());
}

function formatWeekRangeLabel(mon) {
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    const m1 = MONTHS[mon.getMonth()].substring(0, 3);
    const m2 = MONTHS[sun.getMonth()].substring(0, 3);
    if (mon.getMonth() === sun.getMonth())
        return mon.getDate() + ' – ' + sun.getDate() + ' ' + m2 + ' ' + sun.getFullYear();
    return mon.getDate() + ' ' + m1 + ' – ' + sun.getDate() + ' ' + m2 + ' ' + sun.getFullYear();
}

function updateWeekLabelUI() {
    const lbl = document.getElementById('reportWeekLabel');
    if (lbl)
        lbl.textContent = formatWeekRangeLabel(getReportWeekStart());
}

function stepReportWeek(delta) {
    const mon = getReportWeekStart();
    mon.setDate(mon.getDate() + delta * 7);
    reportWeekStart = mon;
    updateWeekLabelUI();
    generateWeeklyReport();
}

function resetReportWeek() {
    reportWeekStart = mondayOfDate(new Date());
    updateWeekLabelUI();
    generateWeeklyReport();
}

function toggleReportExports(forceOpen) {
    const panel = document.getElementById('reportExportsPanel');
    const btn = document.getElementById('repExportsToggleBtn');
    if (!panel) return;
    const willOpen = (typeof forceOpen === 'boolean') ? forceOpen : (panel.style.display === 'none' || !panel.style.display);
    panel.style.display = willOpen ? 'block' : 'none';
    if (btn) {
        btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        btn.innerHTML = willOpen
            ? '✕ Close PDFs'
            : '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-file"/></svg> PDFs &amp; Share ▾';
    }
}

function renderReportMetricsStrip(mPct, mtPct, low, prefix) {
    const pre = prefix ? esc(prefix) + ' ' : '';
    return '<div class="rep-metrics-strip">' +
        '<div class="rep-m-col"><div class="rep-m-val">' + mPct + '%</div><div class="rep-m-lbl">' + pre + 'Mass</div></div>' +
        '<div class="rep-m-col"><div class="rep-m-val is-green">' + mtPct + '%</div><div class="rep-m-lbl">' + pre + 'Meeting</div></div>' +
        '<div class="rep-m-col"><div class="rep-m-val' + (low > 0 ? ' is-red' : '') + '">' + low + '</div><div class="rep-m-lbl">Low &lt;50%</div></div>' +
        '</div>';
}

function initReports() {
    const n = new Date();
    const mSel = document.getElementById('reportMonth');
    const ySel = document.getElementById('reportYear');
    if (mSel && !mSel.options.length)
        populateMonthSel('reportMonth', n.getMonth() + 1);
    if (ySel && !ySel.options.length)
        populateYearSel('reportYear', n.getFullYear());
    if (!reportWeekStart)
        reportWeekStart = mondayOfDate(n);
    updateWeekLabelUI();
    syncReportModeUI();
    renderCurrentReport();
    if (pendingOpenRoster) {
        pendingOpenRoster = false;
        toggleReportExports(true);
    }
}

function syncReportModeUI() {
    document.querySelectorAll('#reportModeSeg button').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === reportMode);
    });
    const wkBar = document.getElementById('reportWeekBar');
    if (wkBar)
        wkBar.style.display = (reportMode === 'weekly') ? '' : 'none';
    const perRow = document.getElementById('reportPeriodRow');
    if (perRow)
        perRow.style.display = (reportMode === 'weekly') ? 'none' : '';
    const mWrap = document.getElementById('reportMonthWrap');
    if (mWrap)
        mWrap.style.display = (reportMode === 'yearly') ? 'none' : '';
    const pBtn = document.getElementById('repPrevMonthBtn');
    const nBtn = document.getElementById('repNextMonthBtn');
    if (pBtn) pBtn.style.display = (reportMode === 'weekly') ? 'none' : '';
    if (nBtn) nBtn.style.display = (reportMode === 'weekly') ? 'none' : '';
    const wkAct = document.getElementById('reportWeeklyActions');
    if (wkAct)
        wkAct.style.display = (reportMode === 'weekly') ? '' : 'none';
    const moAct = document.getElementById('reportMonthlyActions');
    if (moAct)
        moAct.style.display = (reportMode === 'monthly') ? '' : 'none';
    const pSec = document.getElementById('reportParishSection');
    if (pSec)
        pSec.style.display = (reportMode === 'yearly') ? 'none' : '';
    const expBtn = document.getElementById('repExportsToggleBtn');
    if (expBtn)
        expBtn.style.display = (reportMode === 'yearly') ? 'none' : '';
    if (reportMode === 'yearly')
        toggleReportExports(false);
}

function setReportMode(mode) {
    if (!['weekly', 'monthly', 'yearly'].includes(mode))
        return;
    reportMode = mode;
    syncReportModeUI();
    renderCurrentReport();
    if (pendingOpenRoster) {
        pendingOpenRoster = false;
        toggleReportExports(true);
    }
}

function onReportPeriodChange() {
    renderCurrentReport();
}

function stepReportPeriod(delta) {
    if (reportMode === 'yearly') {
        const ySel = document.getElementById('reportYear');
        if (!ySel) return;
        const nextY = String((parseInt(ySel.value, 10) || new Date().getFullYear()) + delta);
        if (![...ySel.options].some(o => o.value === nextY)) {
            const opt = document.createElement('option');
            opt.value = nextY;
            opt.textContent = nextY;
            ySel.appendChild(opt);
        }
        ySel.value = nextY;
        onReportPeriodChange();
        return;
    }
    stepReportMonth(delta);
}

function stepReportMonth(delta) {
    const mSel = document.getElementById('reportMonth');
    const ySel = document.getElementById('reportYear');
    if (!mSel || !ySel)
        return;
    const d = new Date(parseInt(ySel.value, 10), parseInt(mSel.value, 10) - 1 + delta, 1);
    mSel.value = String(d.getMonth() + 1);
    ySel.value = String(d.getFullYear());
    onReportPeriodChange();
}

function renderCurrentReport() {
    if (reportMode === 'weekly')
        generateWeeklyReport();
    else if (reportMode === 'monthly')
        generateReport();
    else
        generateYearlyReport();
}

function computeDutyFairness(active, massRecords) {
    const rows = active.map(c => {
        const present = massRecords.filter(a => a.cid === c.id && a.status === 'present');
        let p = 0, l = 0, d = 0;
        present.forEach(a => {
            if (a.duty === 'P') p++;
            else if (a.duty === 'L') l++;
            else if (a.duty === 'D') d++;
        });
        return { id: c.id, name: c.name, p, l, d, totalDuties: p + l + d, served: present.length };
    }).sort((a, b) => b.totalDuties - a.totalDuties || b.served - a.served || a.name.localeCompare(b.name));

    const counts = rows.map(r => r.totalDuties);
    const max = counts.length ? Math.max(...counts) : 0;
    const min = counts.length ? Math.min(...counts) : 0;
    const spread = max - min;
    return { rows, max, min, spread };
}

let repShowAllRows = false;
function toggleReportAllRows() {
    repShowAllRows = !repShowAllRows;
    renderCurrentReport();
}

function renderFairnessCard(fair, periodLabel) {
    const withRec = fair.rows.filter(r => r.totalDuties > 0 || r.served > 0);
    const list = (repShowAllRows || !withRec.length) ? fair.rows : withRec;
    const toggleBtn = (withRec.length && withRec.length < fair.rows.length)
        ? '<button type="button" class="btn btn-ghost btn-xs" onclick="toggleReportAllRows()">' + (repShowAllRows ? 'Active only (' + withRec.length + ')' : 'Show all (' + fair.rows.length + ')') + '</button>'
        : '';
    let h = '<details class="card rep-acc">' +
        '<summary class="rep-acc-sum"><span class="rep-acc-title">Duty Fairness — ' + esc(periodLabel) + '</span>' +
        '<span class="rep-acc-meta"><span class="rep-acc-count">' + withRec.length + '</span><span class="rep-acc-chev">▾</span></span></summary>' +
        '<div class="rep-acc-body">';
    if (!withRec.length) {
        h += '<div class="text-sm text-muted">No served Mass duties recorded for this period yet.</div></div></details>';
        return h;
    }
    h += '<div class="flex-between mb-10">';
    if (fair.spread >= 3) {
        h += '<span class="text-sm" style="color:var(--late);font-weight:600">Spread: ' + fair.spread + ' (max ' + fair.max + ', min ' + fair.min + ')</span>';
    } else {
        h += '<span class="text-sm text-muted">Balanced (spread: ' + fair.spread + ')</span>';
    }
    h += toggleBtn + '</div>';
    h += '<div class="table-wrap"><table><thead><tr><th>Name</th><th>P</th><th>L</th><th>D</th><th>Total</th></tr></thead><tbody>';
    list.forEach(r => {
        h += '<tr><td>' + esc(r.name) + '</td><td><span class="rep-duty-pill p">' + r.p + '</span></td><td><span class="rep-duty-pill l">' + r.l + '</span></td><td><span class="rep-duty-pill d">' + r.d + '</span></td><td class="fw-700">' + r.totalDuties + '</td></tr>';
    });
    h += '</tbody></table></div></div></details>';
    return h;
}

function renderAttendanceTableCard(rows, periodLabel) {
    const withRec = rows.filter(r => r.mt > 0 || r.ett > 0);
    const list = (repShowAllRows || !withRec.length) ? rows : withRec;
    const toggleBtn = (withRec.length && withRec.length < rows.length)
        ? '<button type="button" class="btn btn-ghost btn-xs" onclick="toggleReportAllRows()">' + (repShowAllRows ? 'Active only (' + withRec.length + ')' : 'Show all (' + rows.length + ')') + '</button>'
        : '';
    let h = '<details class="card rep-acc" open>' +
        '<summary class="rep-acc-sum"><span class="rep-acc-title">Attendance — ' + esc(periodLabel) + '</span>' +
        '<span class="rep-acc-meta"><span class="rep-acc-count">' + withRec.length + '</span><span class="rep-acc-chev">▾</span></span></summary>' +
        '<div class="rep-acc-body">';
    if (toggleBtn) {
        h += '<div class="flex-between mb-10"><span class="text-sm text-muted">Showing ' + list.length + ' servers</span>' + toggleBtn + '</div>';
    }
    h += '<div class="table-wrap"><table><thead><tr><th>Name</th><th>Mass</th><th>Meet</th><th>Late</th><th>Overall</th></tr></thead><tbody>';
    list.forEach(r => {
        const bc = r.pct >= 75 ? 'green' : r.pct >= 50 ? 'amber' : 'red';
        h += '<tr><td>' + esc(r.name) + '</td><td>' + r.mp + '/' + r.mt + '</td><td>' + r.etp + '/' + r.ett + '</td><td>' + r.late + '</td><td><div class="flex gap-8" style="align-items:center"><span class="fw-700" style="min-width:34px">' + r.pct + '%</span><div class="pct-bar-wrap" style="width:50px"><div class="pct-bar ' + bc + '" style="width:' + r.pct + '%"></div></div></div></td></tr>';
    });
    return h + '</tbody></table></div></div></details>';
}

function buildMetricsFromRecords(active, massA, meetA) {
    const mPct = massA.length ? Math.round(massA.filter(a => a.status === 'present').length / massA.length * 100) : 0;
    const mtPct = meetA.length ? Math.round(meetA.filter(a => a.status === 'present').length / meetA.length * 100) : 0;
    let low = 0;
    const rows = active.map(c => {
        const cm = massA.filter(a => a.cid === c.id);
        const cmp = cm.filter(a => a.status === 'present').length;
        const ct = meetA.filter(a => a.cid === c.id);
        const ctp = ct.filter(a => a.status === 'present').length;
        const late = [...cm, ...ct].filter(a => a.status === 'late').length;
        const total = cm.length + ct.length;
        const tp = cmp + ctp;
        const pct = total ? Math.round(tp / total * 100) : 0;
        if (pct < 50 && total > 0)
            low++;
        return {
            id: c.id, name: c.name, mp: cmp, mt: cm.length, etp: ctp, ett: ct.length, late, total, pct
        };
    }).sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name));
    const perfect = rows.filter(r => r.total > 0 && r.pct === 100);
    const fair = computeDutyFairness(active, massA);
    return { active, massA, meetA, mPct, mtPct, low, rows, perfect, fair };
}

async function computeMonthlyMetrics(month, year) {
    const children = await dbGetAll('children');
    const att = await dbGetAll('attendance');
    const active = children.filter(c => c.status === 'active');
    const massA = att.filter(a => a.type === 'mass' && a.month === month && a.year === year);
    const meetA = att.filter(a => a.type === 'meeting' && a.month === month && a.year === year);
    return Object.assign({ month, year, label: MONTHS[month - 1] + ' ' + year }, buildMetricsFromRecords(active, massA, meetA));
}

async function computeWeeklyMetrics(mon) {
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    const startISO = fmtDateISO(mon), endISO = fmtDateISO(sun);
    const children = await dbGetAll('children');
    const att = await dbGetAll('attendance');
    const active = children.filter(c => c.status === 'active');
    const massA = att.filter(a => a.type === 'mass' && a.date >= startISO && a.date <= endISO);
    const meetA = att.filter(a => a.type === 'meeting' && a.date >= startISO && a.date <= endISO);
    return Object.assign({
        weekStart: mon, weekEnd: sun, startISO, endISO, label: formatWeekRangeLabel(mon)
    }, buildMetricsFromRecords(active, massA, meetA));
}

async function generateWeeklyReport() {
    const mon = getReportWeekStart();
    updateWeekLabelUI();
    const d = await computeWeeklyMetrics(mon);

    const parishEl = document.getElementById('reportParishActions');
    if (parishEl) {
        parishEl.innerHTML =
            '<div class="data-grid-2 mb-8">' +
            '<button type="button" class="btn btn-secondary" onclick="genWeeklyAbsenceWA(\'' + d.startISO + '\')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-message"/></svg> Mass</button>' +
            '<button type="button" class="btn btn-secondary" onclick="genWeeklyMeetWA(\'' + d.startISO + '\')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-message"/></svg> Meeting</button>' +
            '</div>' +
            '<button type="button" class="btn btn-primary btn-block" onclick="downloadPriestWeeklySummaryPdf(\'' + d.startISO + '\')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-file"/></svg> Priest Summary (PDF)</button>';
    }

    const mSlot = document.getElementById('reportMetricsSlot');
    if (mSlot) mSlot.innerHTML = renderReportMetricsStrip(d.mPct, d.mtPct, d.low);
    let h = renderAttendanceTableCard(d.rows, d.label);
    h += renderFairnessCard(d.fair, d.label);
    document.getElementById('reportContent').innerHTML = h;
}

async function generateReport() {
    const month = parseInt(document.getElementById('reportMonth').value, 10);
    const year = parseInt(document.getElementById('reportYear').value, 10);
    const d = await computeMonthlyMetrics(month, year);

    const parishEl = document.getElementById('reportParishActions');
    if (parishEl) {
        parishEl.innerHTML =
            '<div class="data-grid-2 mb-8">' +
            '<button type="button" class="btn btn-secondary" onclick="genWAReport(' + month + ',' + year + ')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-message"/></svg> Mass</button>' +
            '<button type="button" class="btn btn-secondary" onclick="genMeetMonthWA(' + month + ',' + year + ')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-message"/></svg> Meeting</button>' +
            '</div>' +
            '<button type="button" class="btn btn-primary btn-block" onclick="downloadPriestSummaryPdf(' + month + ',' + year + ')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-file"/></svg> Priest Summary (PDF)</button>';
    }

    const mSlot = document.getElementById('reportMetricsSlot');
    if (mSlot) mSlot.innerHTML = renderReportMetricsStrip(d.mPct, d.mtPct, d.low);
    let h = renderAttendanceTableCard(d.rows, d.label);
    h += renderFairnessCard(d.fair, d.label);
    document.getElementById('reportContent').innerHTML = h;
}

async function generateYearlyReport() {
    const year = parseInt(document.getElementById('reportYear').value, 10);
    const children = await dbGetAll('children');
    const att = await dbGetAll('attendance');
    const active = children.filter(c => c.status === 'active');
    const massA = att.filter(a => a.type === 'mass' && a.year === year);
    const meetA = att.filter(a => a.type === 'meeting' && a.year === year);
    const d = buildMetricsFromRecords(active, massA, meetA);

    const mSlot = document.getElementById('reportMetricsSlot');
    if (mSlot) mSlot.innerHTML = renderReportMetricsStrip(d.mPct, d.mtPct, d.low, String(year));
    let h = '';

    h += '<div class="card"><div class="card-title"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-chart"/></svg></span> Monthly Mass Trend — ' + year + '</div><div class="rep-trend-grid">';
    for (let m = 1; m <= 12; m++) {
        const mm = massA.filter(a => a.month === m);
        const pct = mm.length ? Math.round(mm.filter(a => a.status === 'present').length / mm.length * 100) : 0;
        h += '<div class="rep-trend-col"><div class="rep-trend-val">' + (mm.length ? pct + '%' : '—') + '</div><div class="rep-trend-track"><div class="rep-trend-fill" style="height:' + (mm.length ? Math.max(pct, 4) : 0) + '%"></div></div><div class="rep-trend-lbl">' + MONTHS[m - 1].substring(0, 3) + '</div></div>';
    }
    h += '</div></div>';

    h += renderAttendanceTableCard(d.rows, String(year));
    h += renderFairnessCard(d.fair, String(year));
    document.getElementById('reportContent').innerHTML = h;
}

/** Complete multi-page Priest Summary PDF (all active children + duty assignments, never truncating). */
async function buildAndSavePriestSummaryPdf(d, subtitle, filename) {
    const assignments = await dbGetAll('assignments');
    const assignMap = {};
    assignments.forEach(a => {
        if (!assignMap[a.cid])
            assignMap[a.cid] = [];
        assignMap[a.cid].push(a.day.substring(0, 3) + ' ' + rosNorm(a.mt));
    });

    const doc = new PdfDocument(595, 842);
    const margin = 36, bottom = 795, tableW = 595 - margin * 2;
    const navy = pdfColor('#0f1c5e'), accent = pdfColor('#1a4fbd'), grey = pdfColor('#64748b'), line = pdfColor('#e2e8f0');
    const green = pdfColor('#065f46'), greenBg = pdfColor('#ecfdf5'), softBg = pdfColor('#f1f5f9'), red = pdfColor('#991b1b');

    let page, y;

    function startContinuationPage() {
        page = doc.addPage();
        page.text(margin, 32, pdfSafe(PN() + ' - ' + subtitle + ' (' + d.label + ')'), { size: 9, bold: true, color: navy });
        page.line(margin, 40, 595 - margin, 40, { color: line });
        y = 54;
    }

    function drawTableHeader() {
        page.rect(margin, y, tableW, 20, { fill: navy });
        page.text(margin + 6, y + 14, 'SERVER', { size: 8.5, bold: true, color: [1, 1, 1] });
        page.text(margin + 175, y + 14, 'ASSIGNED MASSES', { size: 8.5, bold: true, color: [1, 1, 1] });
        page.text(margin + 335, y + 14, 'MASS', { size: 8.5, bold: true, color: [1, 1, 1], align: 'center' });
        page.text(margin + 382, y + 14, 'MEET', { size: 8.5, bold: true, color: [1, 1, 1], align: 'center' });
        page.text(margin + 440, y + 14, 'P / L / D', { size: 8.5, bold: true, color: [1, 1, 1], align: 'center' });
        page.text(595 - margin - 6, y + 14, 'OVERALL', { size: 8.5, bold: true, color: [1, 1, 1], align: 'right' });
        y += 24;
    }

    // Page 1 Header
    page = doc.addPage();
    page.rect(0, 0, 595, 84, { fill: navy });
    page.text(margin, 36, pdfSafe(PN()), { size: 19, bold: true, color: [1, 1, 1] });
    page.text(margin, 58, pdfSafe((PARISH.group || 'Altar Boys') + ' - ' + subtitle), { size: 11.5, color: pdfColor('#c7d2fe') });
    page.text(595 - margin, 58, pdfSafe(d.label), { size: 12, bold: true, color: [1, 1, 1], align: 'right' });

    // 4 KPI boxes (concise labels, zero overflow)
    y = 98;
    const boxW = (tableW - 24) / 4;
    const kpis = [
        { val: d.mPct + '%', lbl: 'Mass', col: accent },
        { val: d.mtPct + '%', lbl: 'Meeting', col: pdfColor('#6d28d9') },
        { val: String(d.perfect.length), lbl: '100% Attendance', col: green },
        { val: String(d.low), lbl: 'Low (<50%)', col: red }
    ];
    kpis.forEach((k, i) => {
        const bx = margin + i * (boxW + 8);
        page.rect(bx, y, boxW, 50, { fill: softBg, stroke: line });
        page.text(bx + boxW / 2, y + 24, k.val, { size: 17, bold: true, color: k.col, align: 'center' });
        page.text(bx + boxW / 2, y + 40, k.lbl, { size: 8.5, color: grey, align: 'center' });
    });

    // Complete 100% Attendance Honour Roll (no truncation)
    y += 64;
    page.rect(margin, y, tableW, 20, { fill: greenBg });
    page.text(margin + 8, y + 14, '100% ATTENDANCE (' + d.perfect.length + ')', { size: 9.5, bold: true, color: green });
    y += 28;
    const perfText = d.perfect.length ? d.perfect.map(r => pdfSafe(r.name)).join(', ') : 'None recorded for this period.';
    const perfLines = doc.wrap(perfText, tableW, 9.5, false);
    perfLines.forEach(ln => {
        if (y > bottom)
            startContinuationPage();
        page.text(margin, y, ln, { size: 9.5 });
        y += 13;
    });

    // Duty Fairness overview
    y += 8;
    if (y + 44 > bottom)
        startContinuationPage();
    page.rect(margin, y, tableW, 20, { fill: pdfColor('#eef2ff') });
    page.text(margin + 8, y + 14, 'DUTY FAIRNESS (P / L / D)', { size: 9.5, bold: true, color: accent });
    y += 28;
    const fairNote = d.fair.rows.some(r => r.totalDuties > 0)
        ? ('Active: ' + d.active.length + '  |  Max: ' + d.fair.max + '  |  Min: ' + d.fair.min + '  |  Spread: ' + d.fair.spread)
        : ('Active: ' + d.active.length + '  |  No duty records logged.');
    page.text(margin, y, fairNote, { size: 9.5, color: grey });
    y += 18;

    // Complete Server Details & Duty Assignments Table (paginates across all children)
    if (y + 42 > bottom)
        startContinuationPage();
    drawTableHeader();

    const fairMap = {};
    d.fair.rows.forEach(r => { fairMap[r.id] = r; });

    d.rows.forEach((r, idx) => {
        const f = fairMap[r.id] || { p: 0, l: 0, d: 0 };
        const assignedStr = (assignMap[r.id] && assignMap[r.id].length) ? assignMap[r.id].join(', ') : '-';
        const assignLines = doc.wrap(pdfSafe(assignedStr), 140, 8, false);
        const nameLines = doc.wrap(pdfSafe(r.name), 162, 9, false);
        const lineCount = Math.max(assignLines.length, nameLines.length);
        const rowH = Math.max(18, lineCount * 11.5 + 6);

        if (y + rowH > bottom) {
            startContinuationPage();
            drawTableHeader();
        }
        if (idx % 2 === 1)
            page.rect(margin, y - 11, tableW, rowH, { fill: softBg });

        nameLines.forEach((ln, li) => {
            page.text(margin + 6, y + li * 11.5, ln, { size: 9, bold: li === 0 });
        });
        assignLines.forEach((ln, li) => {
            page.text(margin + 175, y + li * 11.5, ln, { size: 8, color: grey });
        });
        page.text(margin + 335, y, r.mp + '/' + r.mt, { size: 9, align: 'center' });
        page.text(margin + 382, y, r.etp + '/' + r.ett, { size: 9, align: 'center' });
        page.text(margin + 440, y, f.p + ' / ' + f.l + ' / ' + f.d, { size: 9, align: 'center', color: grey });
        const col = r.pct >= 75 ? green : r.pct >= 50 ? pdfColor('#b45309') : red;
        page.text(595 - margin - 6, y, r.pct + '%', { size: 9, bold: true, color: col, align: 'right' });
        page.line(margin, y + rowH - 11, 595 - margin, y + rowH - 11, { color: line, lineWidth: 0.4 });
        y += rowH;
    });

    // Page footers
    const totalPages = doc.pages.length;
    doc.pages.forEach((pg, pi) => {
        pg.line(margin, 810, 595 - margin, 810, { color: line });
        pg.text(margin, 824, pdfSafe(PN() + ' - Generated ' + formatDate(fmtDateISO(new Date()))), { size: 8, color: grey });
        pg.text(595 - margin, 824, 'Page ' + (pi + 1) + ' of ' + totalPages, { size: 8, color: grey, align: 'right' });
    });

    try {
        await saveBlobFile(doc.toBlob(), filename);
    } catch (e) {
        toast('Could not save PDF: ' + e.message, 'error');
    }
}

async function downloadPriestSummaryPdf(month, year) {
    const d = await computeMonthlyMetrics(month, year);
    await buildAndSavePriestSummaryPdf(d, 'Priest Summary', PSLUG() + '_Priest_Summary_' + MONTHS[month - 1] + '_' + year + '.pdf');
}

async function downloadPriestWeeklySummaryPdf(startISO) {
    const p = startISO.split('-');
    const mon = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    const d = await computeWeeklyMetrics(mon);
    await buildAndSavePriestSummaryPdf(d, 'Priest Summary', PSLUG() + '_Priest_Summary_' + startISO + '.pdf');
}

function showAbsenceModal(children, massA, periodLabel) {
    const grouped = {};
    massA.filter(a => a.status === 'absent' || a.status === 'leave').forEach(a => {
        if (!grouped[a.cid])
            grouped[a.cid] = [];
        grouped[a.cid].push(a);
    });
    let msg = '🔔 Altar Servers Attendance - ' + periodLabel + ' 🔔\n\nDear Parents,\n\nThe following children were absent for Masses in ' + periodLabel + ':\n\n';
    let tA = 0, tL = 0, idx = 1;
    for (const [cid, recs] of Object.entries(grouped)) {
        const ch = children.find(c => c.id === cid);
        if (!ch)
            continue;
        msg += idx + '. ' + ch.name + '\n';
        recs.sort((a, b) => a.date.localeCompare(b.date)).forEach(r => {
            const dt = new Date(r.date), dn = DAYS[dt.getDay()], li = r.status === 'leave' ? ' ✅' : '';
            msg += '   - ' + formatDate(r.date) + ' - ' + dn + ' - ' + r.mt + li + '\n';
            if (r.status === 'absent') tA++;
            if (r.status === 'leave') tL++;
        });
        msg += '\n';
        idx++;
    }
    if (idx === 1)
        msg += '✅ No absences!\n\n';
    msg += 'Total Absentees: ' + tA + '\nTotal leave: ' + tL + '\nഅറിയിച്ചവർ ✅\n\n📌 Note: Regular attendance is mandatory for altar servers. If there was a genuine reason, kindly inform the committee. Thank you for your support.\n\n📢 - Altar Servers Committee';
    openModal('WhatsApp Report', '<div class="wa-preview">' + esc(msg) + '</div><div class="flex gap-8 mt-12"><button type="button" class="btn btn-primary btn-block" onclick="copyText(document.querySelector(\'.wa-preview\').textContent)">📋 Copy</button><a class="btn btn-secondary btn-block" href="https://wa.me/?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener noreferrer">💬 Send</a></div>');
}

async function genWAReport(month, year) {
    const children = await dbGetAll('children'), att = await dbGetAll('attendance');
    const massA = att.filter(a => a.type === 'mass' && a.month === month && a.year === year);
    showAbsenceModal(children, massA, MONTHS[month - 1] + ' ' + year);
}

async function genWeeklyAbsenceWA(startISO) {
    const p = startISO.split('-');
    const mon = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    const d = await computeWeeklyMetrics(mon);
    const children = await dbGetAll('children');
    showAbsenceModal(children, d.massA, d.label);
}

function showMeetingReportModal(children, att, periodLabel) {
    const dates = att.map(a => a.date).filter((v, i, arr) => arr.indexOf(v) === i).sort();
    let msg = '📋 *MEETING ATTENDANCE - ' + periodLabel + '* 📋\n\n';
    dates.forEach(ds => {
        const dt = new Date(ds), dn = DAYS[dt.getDay()];
        const da = att.filter(a => a.date === ds);
        const ab = da.filter(a => a.status === 'absent').map(a => {
            const ch = children.find(c => c.id === a.cid);
            return ch ? ch.name : null;
        }).filter(Boolean);
        const lt = da.filter(a => a.status === 'late').map(a => {
            const ch = children.find(c => c.id === a.cid);
            return ch ? ch.name : null;
        }).filter(Boolean);
        msg += '🔔 ' + formatDate(ds) + ' (' + dn + ')\n';
        if (ab.length) msg += 'Absent: ' + ab.join(', ') + '\n';
        if (lt.length) msg += 'Late: ' + lt.join(', ') + '\n';
        if (!ab.length && !lt.length) msg += '✅ All Present\n';
        msg += '\n';
    });
    if (!dates.length)
        msg += 'No meetings recorded.\n\n';
    msg += '- Altar Servers Committee';
    openModal('Meeting Report', '<div class="wa-preview">' + esc(msg) + '</div><div class="flex gap-8 mt-12"><button type="button" class="btn btn-primary btn-block" onclick="copyText(document.querySelector(\'.wa-preview\').textContent)">📋 Copy</button></div>');
}

async function genMeetMonthWA(month, year) {
    const children = await dbGetAll('children');
    const att = (await dbGetAll('attendance')).filter(a => a.type === 'meeting' && a.month === month && a.year === year);
    showMeetingReportModal(children, att, MONTHS[month - 1] + ' ' + year);
}

async function genWeeklyMeetWA(startISO) {
    const p = startISO.split('-');
    const mon = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    const d = await computeWeeklyMetrics(mon);
    const children = await dbGetAll('children');
    showMeetingReportModal(children, d.meetA, d.label);
}
