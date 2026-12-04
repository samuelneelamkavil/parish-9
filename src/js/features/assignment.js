/* ===== features/assignment.js ===== */
/**
 * Mass duty assignment — Stage 3 & Stage 6:
 *   - 3 duties per Mass (Prayer, Lekhanam, Dhoopam), coverage & experience warnings
 *   - "On leave this Sunday" list with shortage check
 *   - Same-day conflict warnings
 *   - Share weekly duty list on WhatsApp (Malayalam / English template)
 */

let assignDay = '', assignTime = '';
let assignBulkSel = new Set(), assignBulkAvail = [];

async function initAssignment() {
    const masses = await getMasses();
    let dayH = '';
    massDays(masses).forEach(d => dayH += '<button class="selector-pill ' + (d === assignDay ? 'active' : '') + '" onclick="pickAssignDay(\'' + d + '\')">' + d.substring(0, 3) + '</button>');
    document.getElementById('assignDayPills').innerHTML = dayH;
    renderAssignTimePills(masses);
    renderAssignments();
}

async function renderAssignTimePills(masses) {
    if (!masses)
        masses = await getMasses();
    const times = (assignDay && masses[assignDay]) || [];
    let h = '';
    times.forEach(t => h += '<button class="selector-pill ' + (t === assignTime ? 'active' : '') + '" onclick="pickAssignTime(\'' + t + '\')">' + t + '</button>');
    document.getElementById('assignTimePills').innerHTML = h || '<span class="text-muted text-sm">Select a day first</span>';
}

function pickAssignDay(d) {
    assignDay = d;
    assignTime = '';
    initAssignment();
}

function pickAssignTime(t) {
    assignTime = t;
    renderAssignments();
    document.querySelectorAll('#assignTimePills .selector-pill').forEach(p => p.classList.toggle('active', p.textContent === t));
}

/** Number of Masses a child serves each week: "2/wk". */
function dutyCountMap(assignments) {
    const counts = {};
    assignments.forEach(a => { counts[a.cid] = (counts[a.cid] || 0) + 1; });
    return counts;
}

function dutyChip(counts, childId) {
    return ' <span class="duty-chip" title="Masses served each week">' + (counts[childId] || 0) + '/wk</span>';
}

/** Every Mass needs at least one Experienced or Senior server. */
function hasExperiencedServer(assigned, children) {
    return assigned.some(a => { const c = children.find(x => x.id === a.cid); return c && ['experienced', 'senior'].includes(normalizeChild(c).level); });
}

/** The three duties of every Mass. Each needs ONE server, so a Mass needs at least 3 servers. */
const DUTY_NAMES = { P: 'Prayer', L: 'Lekhanam', D: 'Dhoopam' };
const SERVERS_PER_MASS = DUTIES.length;

/** Upcoming Sunday date (today if Sunday, otherwise next Sunday). */
function getUpcomingSunday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const diff = (7 - d.getDay()) % 7;
    d.setDate(d.getDate() + diff);
    return d;
}

/** Stage 6: "On leave this Sunday" card + shortage check. */
function renderSundayLeave(children, assignments, attendance) {
    const sun = getUpcomingSunday();
    const sunISO = fmtDateISO(sun);
    const leaveRecs = attendance.filter(a => a.type === 'mass' && a.date === sunISO && a.status === 'leave');
    const leaveIds = [...new Set(leaveRecs.map(a => a.cid))];

    let h = '<div class="card"><div class="flex-between mb-8"><div class="card-title" style="margin:0"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-leave"/></svg></span> On leave this Sunday (' + fmtShort(sun) + ')</div></div>';
    if (!leaveIds.length) {
        h += '<div class="text-sm text-muted">No servers on leave for Sunday ' + fmtShort(sun) + '.</div>';
    } else {
        const impactedMasses = {};
        leaveIds.forEach(cid => {
            const ch = children.find(c => c.id === cid);
            if (!ch)
                return;
            const sunMasses = assignments.filter(a => a.cid === cid && a.day === 'Sunday').map(a => a.mt);
            sunMasses.forEach(mt => { impactedMasses[mt] = (impactedMasses[mt] || 0) + 1; });
            const mtLabel = sunMasses.length ? sunMasses.join(', ') : 'No Sunday Mass assigned';
            h += '<div class="duty-leave-row"><span class="fw-700">' + esc(ch.name) + '</span><span class="text-sm text-muted">' + esc(mtLabel) + '</span></div>';
        });
        Object.keys(impactedMasses).forEach(mt => {
            const assignedCount = assignments.filter(a => a.day === 'Sunday' && a.mt === mt).length;
            const remaining = assignedCount - impactedMasses[mt];
            if (remaining < SERVERS_PER_MASS) {
                h += '<div class="warn-note">Sunday ' + esc(mt) + ': only ' + Math.max(0, remaining) + ' of ' + SERVERS_PER_MASS + ' servers available after leave.</div>';
            }
        });
    }
    h += '<button type="button" class="btn btn-primary btn-block mt-12" onclick="shareWeeklyRosterWA()">💬 Share Sunday Duty List (WhatsApp)</button>';
    return h + '</div>';
}

/** Stage 6: Conflict warnings — same-day double-bookings across all Masses. */
function renderConflicts(children, assignments) {
    const byChildDay = {};
    assignments.forEach(a => {
        const k = a.cid + '||' + a.day;
        if (!byChildDay[k])
            byChildDay[k] = [];
        if (!byChildDay[k].includes(a.mt))
            byChildDay[k].push(a.mt);
    });
    const conflicts = [];
    Object.entries(byChildDay).forEach(([k, mts]) => {
        if (mts.length < 2)
            return;
        const parts = k.split('||');
        const ch = children.find(c => c.id === parts[0]);
        if (ch)
            conflicts.push({ name: ch.name, day: parts[1], mts });
    });
    if (!conflicts.length)
        return '';
    let h = '<div class="card"><div class="card-title"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-alert"/></svg></span> Schedule Conflicts (' + conflicts.length + ')</div>';
    conflicts.forEach(c => {
        h += '<div class="duty-conflict-item"><b>' + esc(c.name) + '</b> is assigned to ' + c.mts.length + ' Masses on ' + esc(c.day) + ': ' + esc(c.mts.join(', ')) + '</div>';
    });
    return h + '</div>';
}

/** Stage 6: Share upcoming Sunday's duty list on WhatsApp using domain/messages.js template. */
async function shareWeeklyRosterWA() {
    const masses = await getMasses();
    const children = await dbGetAll('children');
    const assignments = await dbGetAll('assignments');
    const attendance = await dbGetAll('attendance');
    const sun = getUpcomingSunday();
    const sunISO = fmtDateISO(sun);
    const sunTimes = masses.Sunday || [];
    const leaveSet = new Set(attendance.filter(a => a.type === 'mass' && a.date === sunISO && a.status === 'leave').map(a => a.cid));
    const s = await messageSettings();
    const ml = s.lang === 'ml';
    const dLabels = ml ? { P: 'പ്രയർ', L: 'ലേഖനം', D: 'ധൂപം' } : { P: 'Prayer', L: 'Lekhanam', D: 'Dhoopam' };

    const lines = [];
    sunTimes.forEach(t => {
        const list = rosList(children, assignments, 'Sunday', rosNorm(t));
        const r = rosDuty(list, new Date(sun), 'Sunday');
        const assigned = assignments.filter(a => a.day === 'Sunday' && a.mt === t);
        const onLeaveNames = assigned
            .filter(a => leaveSet.has(a.cid))
            .map(a => { const c = children.find(x => x.id === a.cid); return c ? c.name : ''; })
            .filter(Boolean);

        lines.push('⛪ ' + t);
        ['P', 'L', 'D'].forEach(k => {
            const name = r[k] || (ml ? '— (ആവശ്യമുണ്ട്)' : '— (needed)');
            const isLv = r[k] && onLeaveNames.includes(r[k]);
            lines.push('  • ' + dLabels[k] + ': ' + name + (isLv ? (ml ? ' (ലീവ്)' : ' (Leave)') : ''));
        });
        if (onLeaveNames.length)
            lines.push('  ' + (ml ? 'ലീവ്: ' : 'On leave: ') + onLeaveNames.join(', '));
        lines.push('');
    });

    const listText = lines.length ? lines.join('\n').trim() : (ml ? 'കുർബാനകൾ ക്രമീകരിച്ചിട്ടില്ല.' : 'No Sunday Masses configured.');
    const text = fillTemplate(templateText('weeklyRoster', s.lang, s.edits), {
        parish: PN(),
        date: formatDate(sunISO) + ' (Sunday)',
        list: listText
    });

    openModal('Weekly Duty List (WhatsApp)',
        '<div class="text-sm text-muted mb-8">Uses your template from Gear → Messages (' + (ml ? 'മലയാളം' : 'English') + ').</div>' +
        '<div class="wa-preview">' + esc(text) + '</div>' +
        '<div class="flex gap-8 mt-12"><button type="button" class="btn btn-primary btn-block" onclick="copyText(document.querySelector(\'.wa-preview\').textContent)">📋 Copy</button><a class="btn btn-secondary btn-block" href="https://wa.me/?text=' + encodeURIComponent(text) + '" target="_blank" rel="noopener noreferrer">💬 WhatsApp</a></div>');
}

/** Coverage of every Mass: how many servers are assigned against the 3 needed. */
async function renderCoverage(assignments) {
    const masses = await getMasses();
    let rows = '', short = 0, total = 0;
    massDays(masses).forEach(d => (masses[d] || []).forEach(t => {
        const n = assignments.filter(a => a.day === d && a.mt === t).length;
        total++;
        const ok = n >= SERVERS_PER_MASS;
        if (!ok)
            short++;
        rows += '<div class="checklist-item" style="cursor:pointer" onclick="pickAssignDay(\'' + d + '\');pickAssignTime(\'' + t + '\')"><span class="checklist-name">' + d.substring(0, 3) + ' ' + esc(t) + '</span><span class="text-sm" style="font-weight:700;color:' + (ok ? 'var(--present)' : 'var(--late)') + '">' + (ok ? '✓ ' + n + ' servers' : '⚠ ' + n + '/' + SERVERS_PER_MASS + ' — ' + (SERVERS_PER_MASS - n) + ' more needed') + '</span></div>';
    }));
    if (!total)
        return '';
    const head = short ? '<div class="warn-note">' + short + ' of ' + total + ' Masses have fewer than ' + SERVERS_PER_MASS + ' servers. Every Mass needs one for Prayer, one for Lekhanam and one for Dhoopam.</div>' : '<div class="text-sm text-muted mb-8">All Masses have the ' + SERVERS_PER_MASS + ' servers they need.</div>';
    return '<div class="card"><div class="card-title"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"/></svg></span> Mass coverage (3 duties each)</div>' + head + rows + '</div>';
}

/** Who does Prayer / Lekhanam / Dhoopam at the next Masses (same rotation as the Attendance register). */
function renderNextDuties(children, assignments) {
    const list = rosList(children, assignments, assignDay, rosNorm(assignTime));
    if (!list || !list.length)
        return '';
    const di = DAYS.indexOf(assignDay), d = new Date();
    d.setHours(0, 0, 0, 0);
    while (d.getDay() !== di)
        d.setDate(d.getDate() + 1);
    let rows = '';
    for (let i = 0; i < 4; i++, d.setDate(d.getDate() + 7)) {
        const r = rosDuty(list, new Date(d), assignDay);
        rows += '<div class="duty-row"><b>' + fmtShort(d) + '</b>' + ['P', 'L', 'D'].map(k => '<span><i>' + DUTY_NAMES[k] + '</i> ' + (r[k] ? esc(r[k]) : '<em style="color:var(--late)">— needed</em>') + '</span>').join('') + '</div>';
    }
    return '<div class="card"><div class="card-title"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-users"/></svg></span> Next Masses — duties</div>' + rows + '</div>';
}

async function renderAssignments() {
    const assignments = await dbGetAll('assignments');
    const children = await dbGetAll('children');
    const attendance = await dbGetAll('attendance');
    const sundayLeaveHTML = renderSundayLeave(children, assignments, attendance);
    const conflictsHTML = renderConflicts(children, assignments);

    if (!assignDay || !assignTime) {
        document.getElementById('assignmentContent').innerHTML = sundayLeaveHTML + conflictsHTML + await renderCoverage(assignments) + '<div class="empty-state"><div class="empty-icon">⛪</div><div>Select day and time above</div></div>';
        return;
    }
    const assigned = assignments.filter(a => a.day === assignDay && a.mt === assignTime), counts = dutyCountMap(assignments);
    let h = '<div class="card"><div class="card-title"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-users"/></svg></span> Assigned Servers</div>';
    if (!assigned.length)
        h += '<div class="text-muted text-sm mb-12">No one assigned yet</div>';
    else
        assigned.forEach(a => {
            const ch = children.find(c => c.id === a.cid);
            if (!ch)
                return;
            const sameDay = assignments.filter(x => x.cid === ch.id && x.day === assignDay && x.mt !== assignTime);
            const conflictTag = sameDay.length ? ' <span class="text-sm" style="color:var(--absent);font-weight:700">⚠ ' + esc(sameDay.map(x => x.mt).join(', ')) + '</span>' : '';
            h += '<div class="checklist-item"><span class="checklist-name">' + (a.isHeadBoy ? '👑 ' : '') + esc(ch.name) + dutyChip(counts, ch.id) + conflictTag + '</span><button class="btn btn-xs ' + (a.isHeadBoy ? 'btn-primary' : 'btn-secondary') + '" onclick="toggleHB(\'' + a.id + '\')">👑</button><button class="btn btn-xs btn-danger" onclick="rmAssign(\'' + a.id + '\')">✕</button></div>';
        });
    if (assigned.length < SERVERS_PER_MASS)
        h += '<div class="warn-note">This Mass needs ' + SERVERS_PER_MASS + ' servers (Prayer, Lekhanam, Dhoopam). ' + (SERVERS_PER_MASS - assigned.length) + ' more to add.</div>';
    if (assigned.length && !hasExperiencedServer(assigned, children))
        h += '<div class="warn-note">No Experienced or Senior server is assigned to this Mass yet.</div>';
    h += '<button class="btn btn-primary btn-block mt-12" onclick="openBulkAssign()">+ Add Servers</button>';
    h += '</div>';
    document.getElementById('assignmentContent').innerHTML = h + renderNextDuties(children, assignments) + sundayLeaveHTML + conflictsHTML + await renderCoverage(assignments);
}

async function openBulkAssign() {
    const children = (await dbGetAll('children')).filter(c => c.status === 'active'), assignments = await dbGetAll('assignments'), counts = dutyCountMap(assignments), taken = new Set(assignments.filter(a => a.day === assignDay && a.mt === assignTime).map(a => a.cid)), avail = children.filter(c => !taken.has(c.id));
    if (!avail.length) {
        toast('All active children assigned', 'info');
        return;
    }
    assignBulkSel = new Set();
    assignBulkAvail = avail;
    let body = '<p class="text-sm text-muted mb-8">' + assignDay + ' — ' + assignTime + '</p>';
    body += '<div class="search-bar mb-10"><input class="form-input" id="bulkSearch" placeholder="🔍 Search children..." oninput="filterBulkList()" autocomplete="off" style="border-radius:var(--r-pill)"></div>';
    body += '<div id="bulkList">';
    avail.forEach(c => {
        const warn = assignments.filter(a => a.day === assignDay && a.cid === c.id && a.mt !== assignTime);
        body += '<div class="checklist-item bulk-row" data-name="' + c.name.toLowerCase() + '" onclick="togBulk(this,\'' + c.id + '\')"><div class="checklist-check">✓</div><span class="checklist-name">' + esc(c.name) + dutyChip(counts, c.id) + '</span>' + (warn.length ? '<span class="text-sm" style="color:var(--late)">⚠️ ' + warn.map(a => a.mt).join(', ') + '</span>' : '') + '</div>';
    });
    body += '</div>';
    openModal('Add Servers', body, '<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveBulkAssign()">Assign Selected</button>');
    setTimeout(function () {
        var s = document.getElementById('bulkSearch');
        if (s)
            s.focus();
    }, 200);
}

function togBulk(el, id) {
    el.classList.toggle('selected');
    if (assignBulkSel.has(id))
        assignBulkSel.delete(id);
    else
        assignBulkSel.add(id);
}

function filterBulkList() {
    const q = (document.getElementById('bulkSearch').value || '').toLowerCase().trim();
    document.querySelectorAll('.bulk-row').forEach(r => r.style.display = (!q || r.dataset.name.includes(q)) ? 'flex' : 'none');
}

async function saveBulkAssign() {
    if (!assignBulkSel.size) {
        toast('Select at least one child', 'warning');
        return;
    }
    const nw = [];
    assignBulkSel.forEach(cid => nw.push({
        id: uuid(), day: assignDay, mt: assignTime, cid: cid, isHeadBoy: false
    }));
    await dbPut('assignments', nw);
    await auditLog('ASSIGN', 'Assigned ' + nw.length + ' to ' + assignDay + ' ' + assignTime);
    toast(nw.length + ' assigned', 'success');
    assignBulkSel = new Set();
    closeModal();
    renderAssignments();
    lvInvalidateSlots();
}

async function rmAssign(id) {
    await dbDelete('assignments', id);
    await auditLog('UNASSIGN', 'Removed assignment');
    toast('Removed', 'info');
    renderAssignments();
    lvInvalidateSlots();
}

async function toggleHB(id) {
    const all = await dbGetAll('assignments');
    const a = all.find(x => x.id === id);
    if (a) {
        a.isHeadBoy = !a.isHeadBoy;
        await dbPut('assignments', a);
        renderAssignments();
    }
}
